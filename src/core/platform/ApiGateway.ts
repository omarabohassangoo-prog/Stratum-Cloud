import crypto from 'node:crypto';
import express, { type NextFunction, type Response } from 'express';
import type { ActorContext } from '../environment/types.ts';
import type { EnvironmentManagementSystem } from '../environment/EnvironmentManagementSystem.ts';
import type { EmsAuthStore } from '../../modules/environment/authStore.ts';
import type { ServiceApplication, ServiceAppRequest } from '../../services/apps/ServiceApplication.ts';
import { IdempotencyStore } from './IdempotencyStore.ts';
import type { PlatformEventBus } from './PlatformEventBus.ts';
import type { ServiceHttpClient } from './ServiceHttpClient.ts';
import type { OpenApiSpec } from './types.ts';

/**
 * Central versioned API Gateway & Service Discovery router.
 * Mounts every independent ServiceApplication at `/api/v1/<slug>/*` with
 * correlation ID propagation, idempotency deduplication, dual authentication
 * (user Bearer token or internal service token), rate limiting, metrics, and
 * aggregated OpenAPI 3.1 / deployment blueprint generation.
 */
export class ApiGateway {
  public readonly apps: ServiceApplication[];
  private readonly appById = new Map<string, ServiceApplication>();
  private readonly appBySlug = new Map<string, ServiceApplication>();
  private readonly ems: EnvironmentManagementSystem;
  private readonly authStore: EmsAuthStore;
  public readonly eventBus: PlatformEventBus;
  public readonly httpClient: ServiceHttpClient;
  public readonly idempotency: IdempotencyStore;
  private readonly rateHits = new Map<string, number[]>();

  constructor(deps: {
    apps: ServiceApplication[];
    ems: EnvironmentManagementSystem;
    authStore: EmsAuthStore;
    eventBus: PlatformEventBus;
    httpClient: ServiceHttpClient;
  }) {
    this.apps = deps.apps;
    this.ems = deps.ems;
    this.authStore = deps.authStore;
    this.eventBus = deps.eventBus;
    this.httpClient = deps.httpClient;
    this.idempotency = new IdempotencyStore();

    for (const app of deps.apps) {
      if (this.appBySlug.has(app.slug)) {
        throw new Error(`Duplicate API Gateway slug detected: "${app.slug}" (${app.id}).`);
      }
      this.appById.set(app.id, app);
      this.appBySlug.set(app.slug, app);
    }
  }

  public getApp(idOrSlug: string): ServiceApplication | undefined {
    return this.appById.get(idOrSlug) ?? this.appBySlug.get(idOrSlug);
  }

  public buildAggregatedOpenApi(): OpenApiSpec {
    const paths: Record<string, Record<string, unknown>> = {};
    for (const app of this.apps) {
      const spec = app.buildOpenApiSpec();
      Object.assign(paths, spec.paths);
    }
    return {
      openapi: '3.1.0',
      info: {
        title: 'Enterprise Cloud Platform — Unified Service API Gateway',
        version: '1.0.0',
        description: `Aggregated OpenAPI 3.1 contract covering ${this.apps.length} independent service applications.`,
      },
      servers: [{ url: '/', description: 'Platform API Gateway' }],
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'HMAC' },
          internalServiceAuth: { type: 'apiKey', in: 'header', name: 'x-internal-token' },
        },
      },
      paths,
    };
  }

  public generateDockerfile(app: ServiceApplication): string {
    const port = app.id === 'http_server' ? 3000 : 4000 + app.definition.categoryNumber;
    return [
      `# Independent Service Container: ${app.definition.name} (${app.id})`,
      'FROM node:22-alpine AS runtime',
      'WORKDIR /app',
      'COPY package.json bun.lock* ./',
      'RUN npm install --omit=dev',
      'COPY src/ ./src/',
      'COPY config/enterprise.env.example ./config/',
      `ENV SERVICE_ID=${app.id}`,
      `ENV PORT=${port}`,
      'ENV NODE_ENV=production',
      `EXPOSE ${port}`,
      `HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:${port}${app.basePath}/health || exit 1`,
      'USER node',
      'CMD ["npx", "tsx", "server.ts"]',
      '',
    ].join('\n');
  }

  public generateDockerComposeSnippet(selectedIds?: string[]): string {
    const targets = selectedIds
      ? this.apps.filter((a) => selectedIds.includes(a.id))
      : this.apps.filter((a) => a.hasDedicatedLogic);

    const lines: string[] = [
      'services:',
    ];
    for (const app of targets) {
      const port = app.id === 'http_server' ? 3000 : 4000 + app.definition.categoryNumber;
      lines.push(`  svc-${app.slug}:`);
      lines.push(`    build:`);
      lines.push(`      context: .`);
      lines.push(`      dockerfile: services/${app.slug}/Dockerfile`);
      lines.push(`    environment:`);
      lines.push(`      - SERVICE_ID=${app.id}`);
      lines.push(`      - PORT=${port}`);
      lines.push(`      - NODE_ENV=production`);
      lines.push(`    ports:`);
      lines.push(`      - "${port}:${port}"`);
      if (app.definition.dependencies.length > 0) {
        const validDeps = app.definition.dependencies
          .map((id) => this.appById.get(id))
          .filter((d): d is ServiceApplication => Boolean(d && targets.some((t) => t.id === d.id)));
        if (validDeps.length > 0) {
          lines.push(`    depends_on:`);
          for (const d of validDeps) {
            lines.push(`      - svc-${d.slug}`);
          }
        }
      }
      lines.push(`    restart: unless-stopped`);
    }
    return lines.join('\n') + '\n';
  }

  public createRouter(): express.Router {
    const router = express.Router();

    // Attach correlation ID and trace header on every `/api/v1/*` request
    router.use((req: ServiceAppRequest, res: Response, next: NextFunction) => {
      const incoming = req.headers['x-correlation-id'];
      const correlationId =
        typeof incoming === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(incoming)
          ? incoming
          : `cor_${crypto.randomBytes(6).toString('hex')}`;
      req.correlationId = correlationId;
      res.setHeader('x-correlation-id', correlationId);
      res.setHeader('x-api-version', 'v1');
      next();
    });

    // Enforce either valid user Bearer token OR verified internal service token
    const requireAuth = (req: ServiceAppRequest, res: Response, next: NextFunction) => {
      const internalToken = req.headers['x-internal-token'];
      const callerId = req.headers['x-service-id'];
      if (
        typeof internalToken === 'string' &&
        typeof callerId === 'string' &&
        this.httpClient.verifyInternalToken(internalToken)
      ) {
        req.actor = {
          id: `svc_${callerId}`,
          email: `${callerId}@service.internal`,
          name: `Service: ${callerId}`,
          role: 'admin',
        };
        next();
        return;
      }

      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Authentication required for API Gateway.', errorCode: 'UNAUTHORIZED' });
        return;
      }

      const actor = this.authStore.verifyToken(authHeader.slice('Bearer '.length).trim());
      if (!actor) {
        res.status(401).json({ error: 'Session expired or invalid.', errorCode: 'UNAUTHORIZED' });
        return;
      }
      req.actor = actor;
      next();
    };

    // Gateway platform discovery endpoints
    router.get('/openapi.json', requireAuth, (_req, res) => {
      res.json(this.buildAggregatedOpenApi());
    });

    router.get('/platform/services', requireAuth, (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const services = this.apps.map((app) => app.getSummary(req.actor));
        const counts = {
          total: services.length,
          integrated: services.filter((s) => s.implementationStatus === 'INTEGRATED').length,
          implemented: services.filter((s) => s.implementationStatus === 'IMPLEMENTED').length,
          tested: services.filter((s) => s.implementationStatus === 'TESTED').length,
          designed: services.filter((s) => s.implementationStatus === 'DESIGNED').length,
          blocked: services.filter((s) => s.implementationStatus === 'BLOCKED').length,
          productionReady: services.filter((s) => s.implementationStatus === 'PRODUCTION_READY').length,
        };
        res.json({ counts, services });
      } catch (err) {
        const error = err as Error & { statusCode?: number };
        res.status(error?.statusCode ?? 403).json({ error: error.message });
      }
    });

    router.get('/platform/deployment', requireAuth, (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
        if (serviceId) {
          const app = this.getApp(serviceId);
          if (!app) {
            res.status(404).json({ error: `Service "${serviceId}" not found.` });
            return;
          }
          res.json({
            serviceId: app.id,
            slug: app.slug,
            dockerfile: this.generateDockerfile(app),
            compose: this.generateDockerComposeSnippet([app.id]),
          });
          return;
        }
        res.json({
          compose: this.generateDockerComposeSnippet(),
          totalServices: this.apps.length,
          independentLogicServices: this.apps.filter((a) => a.hasDedicatedLogic).length,
        });
      } catch (err) {
        const error = err as Error & { statusCode?: number };
        res.status(error?.statusCode ?? 403).json({ error: error.message });
      }
    });

    // Mount every independent ServiceApplication at `/api/v1/<slug>`
    for (const app of this.apps) {
      const mountRouter = express.Router();

      // Per-service sliding window rate limiter + latency metrics + idempotency
      mountRouter.use((req: ServiceAppRequest, res: Response, next: NextFunction) => {
        const start = Date.now();
        const key = `${app.id}:${req.ip || 'local'}`;
        const now = Date.now();
        const maxPerMin = Number(this.ems.envManager.getRawValue('RATE_LIMIT_MAX_REQUESTS') || 120);
        const recent = (this.rateHits.get(key) ?? []).filter((t) => now - t < 60_000);
        if (recent.length >= Math.max(30, maxPerMin)) {
          res.status(429).json({ error: `Rate limit exceeded for service "${app.slug}".`, errorCode: 'RATE_LIMITED' });
          return;
        }
        recent.push(now);
        this.rateHits.set(key, recent);

        // Optional idempotency replay for mutating calls
        const idemHeader = req.headers['idempotency-key'];
        if (
          typeof idemHeader === 'string' &&
          idemHeader.trim().length >= 8 &&
          ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
        ) {
          const storeKey = `${app.id}:${req.method}:${req.path}:${idemHeader.trim()}`;
          const cached = this.idempotency.get(storeKey);
          if (cached) {
            res.setHeader('x-idempotent-replay', 'true');
            res.status(cached.statusCode).json(cached.body);
            return;
          }
          const origJson = res.json.bind(res);
          res.json = (body: unknown) => {
            if (res.statusCode < 500) {
              this.idempotency.set(storeKey, res.statusCode, body);
            }
            return origJson(body);
          };
        }

        res.on('finish', () => {
          app.recordRequest(Date.now() - start, res.statusCode >= 500);
        });
        next();
      });

      mountRouter.use(app.createRouter(requireAuth));
      router.use(`/${app.slug}`, mountRouter);
    }

    return router;
  }
}
