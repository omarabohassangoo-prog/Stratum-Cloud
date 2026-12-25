import express, { type Request, type Response } from 'express';
import type { ActorContext, ServiceDefinition } from '../../core/environment/types.ts';
import type { EnvironmentManagementSystem } from '../../core/environment/EnvironmentManagementSystem.ts';
import { CircuitBreaker } from '../../core/platform/CircuitBreaker.ts';
import type { PlatformEventBus } from '../../core/platform/PlatformEventBus.ts';
import { getServiceSlug } from '../../core/platform/serviceSlugs.ts';
import type {
  ImplementationStatus,
  OpenApiSpec,
  ServiceApiMetrics,
  ServiceAppSummary,
  ServiceEndpointDoc,
} from '../../core/platform/types.ts';

export interface ServiceAppRequest extends Request {
  actor?: ActorContext;
  correlationId?: string;
}

export interface ServiceAppOptions {
  definition: ServiceDefinition;
  ems: EnvironmentManagementSystem;
  eventBus: PlatformEventBus;
  implementationStatus: ImplementationStatus;
  hasDedicatedLogic: boolean;
  requiresDatabase: boolean;
  blockerReason?: string;
  blockerReasonAr?: string;
}

/**
 * Base class representing a self-contained, independently addressable service
 * application with isolated config, OpenAPI 3.1 contract, health/readiness probes,
 * circuit breaker, event publishing, metrics, and dedicated Express router.
 */
export class ServiceApplication {
  public readonly id: string;
  public readonly slug: string;
  public readonly basePath: string;
  public readonly definition: ServiceDefinition;
  public readonly ems: EnvironmentManagementSystem;
  public readonly eventBus: PlatformEventBus;
  public readonly breaker: CircuitBreaker;
  public readonly implementationStatus: ImplementationStatus;
  public readonly hasDedicatedLogic: boolean;
  public readonly requiresDatabase: boolean;
  public readonly blockerReason?: string;
  public readonly blockerReasonAr?: string;

  protected readonly endpoints: ServiceEndpointDoc[] = [];
  private totalRequests = 0;
  private errorCount = 0;
  private totalLatencyMs = 0;
  private lastRequestAt: string | null = null;

  constructor(options: ServiceAppOptions) {
    this.definition = options.definition;
    this.id = options.definition.id;
    this.slug = getServiceSlug(this.id);
    this.basePath = `/api/v1/${this.slug}`;
    this.ems = options.ems;
    this.eventBus = options.eventBus;
    this.breaker = new CircuitBreaker(this.id, { failureThreshold: 5, resetTimeoutMs: 25_000 });
    this.implementationStatus = options.implementationStatus;
    this.hasDedicatedLogic = options.hasDedicatedLogic;
    this.requiresDatabase = options.requiresDatabase;
    this.blockerReason = options.blockerReason;
    this.blockerReasonAr = options.blockerReasonAr;

    // Standard contract endpoints shared by every independent service application
    this.registerEndpointDoc({
      method: 'GET',
      path: '/',
      summary: 'Service metadata and API contract overview',
      summaryAr: 'بيانات الخدمة ونطاق الواجهة البرمجية',
      authRequired: true,
      permission: 'service:read',
    });
    this.registerEndpointDoc({
      method: 'GET',
      path: '/health',
      summary: 'Real non-destructive health probe',
      summaryAr: 'فحص حالة الخدمة الفعلي',
      authRequired: false,
    });
    this.registerEndpointDoc({
      method: 'GET',
      path: '/ready',
      summary: 'Service readiness probe',
      summaryAr: 'فحص جاهزية الخدمة',
      authRequired: false,
    });
    this.registerEndpointDoc({
      method: 'GET',
      path: '/config',
      summary: 'Masked service-owned environment variables',
      summaryAr: 'إعدادات الخدمة المحجوبة للأسرار',
      authRequired: true,
      permission: 'env:read',
    });
    this.registerEndpointDoc({
      method: 'GET',
      path: '/metrics',
      summary: 'Live gateway request count, latency, and circuit breaker state',
      summaryAr: 'مقاييس الطلبات وزمن الاستجابة وقاطع الدائرة',
      authRequired: true,
      permission: 'service:read',
    });
    this.registerEndpointDoc({
      method: 'GET',
      path: '/events',
      summary: 'Recent domain events published by this service',
      summaryAr: 'أحدث أحداث النطاق الصادرة من الخدمة',
      authRequired: true,
      permission: 'service:read',
    });
    this.registerEndpointDoc({
      method: 'GET',
      path: '/openapi.json',
      summary: 'OpenAPI 3.1 specification for this service',
      summaryAr: 'توثيق OpenAPI 3.1 الخاص بالخدمة',
      authRequired: true,
      permission: 'service:read',
    });
    this.registerEndpointDoc({
      method: 'POST',
      path: '/test',
      summary: 'Run service-specific validation and connectivity tests',
      summaryAr: 'تشغيل اختبارات التحقق والاتصال للخدمة',
      authRequired: true,
      permission: 'service:test',
    });
    this.registerEndpointDoc({
      method: 'POST',
      path: '/lifecycle/open',
      summary: 'Initialize and start this service',
      summaryAr: 'تشغيل وتهيئة الخدمة',
      authRequired: true,
      permission: 'service:lifecycle',
    });
    this.registerEndpointDoc({
      method: 'POST',
      path: '/lifecycle/close',
      summary: 'Gracefully stop this service',
      summaryAr: 'إيقاف الخدمة بأمان',
      authRequired: true,
      permission: 'service:lifecycle',
    });
    this.registerEndpointDoc({
      method: 'POST',
      path: '/lifecycle/restart',
      summary: 'Restart this service safely',
      summaryAr: 'إعادة تشغيل الخدمة بأمان',
      authRequired: true,
      permission: 'service:lifecycle',
    });
  }

  protected registerEndpointDoc(doc: ServiceEndpointDoc): void {
    this.endpoints.push(doc);
  }

  /**
   * Hook for subclasses to attach service-specific domain REST routes.
   */
  protected mountDomainRoutes(_router: express.Router): void {
    // Subclasses register real domain logic routes here
  }

  public recordRequest(latencyMs: number, isError: boolean): void {
    this.totalRequests += 1;
    this.totalLatencyMs += Math.max(0, latencyMs);
    this.lastRequestAt = new Date().toISOString();
    if (isError) {
      this.errorCount += 1;
      this.breaker.recordFailure();
    } else {
      this.breaker.recordSuccess();
    }
  }

  public getMetrics(): ServiceApiMetrics {
    return {
      serviceId: this.id,
      slug: this.slug,
      basePath: this.basePath,
      totalRequests: this.totalRequests,
      errorCount: this.errorCount,
      avgLatencyMs: this.totalRequests > 0 ? Math.round(this.totalLatencyMs / this.totalRequests) : 0,
      lastRequestAt: this.lastRequestAt,
      circuitBreaker: this.breaker.getSnapshot(),
    };
  }

  public getSummary(actor?: ActorContext): ServiceAppSummary {
    const status = this.ems.serviceManager.getServiceStatus(this.id);
    void actor;
    return {
      id: this.id,
      slug: this.slug,
      basePath: this.basePath,
      categoryNumber: this.definition.categoryNumber,
      name: this.definition.name,
      nameAr: this.definition.nameAr,
      category: this.definition.category,
      categoryAr: this.definition.categoryAr,
      description: this.definition.description,
      descriptionAr: this.definition.descriptionAr,
      version: this.definition.version,
      implementationStatus: this.implementationStatus,
      hasDedicatedLogic: this.hasDedicatedLogic,
      requiresDatabase: this.requiresDatabase,
      enabled: status?.enabled ?? false,
      state: status?.state ?? 'REGISTERED',
      adapterCapability: this.definition.adapter.capability,
      blockerReason: this.blockerReason,
      blockerReasonAr: this.blockerReasonAr,
      endpoints: [...this.endpoints],
      dependencies: [...this.definition.dependencies],
      configKeysCount: this.definition.allKeys.length,
      missingRequiredKeys: status?.missingRequiredKeys ?? [],
      metrics: this.getMetrics(),
    };
  }

  public buildOpenApiSpec(): OpenApiSpec {
    const paths: Record<string, Record<string, unknown>> = {};
    for (const ep of this.endpoints) {
      const fullPath = ep.path === '/' ? this.basePath : `${this.basePath}${ep.path}`;
      const methodKey = ep.method.toLowerCase();
      paths[fullPath] = paths[fullPath] ?? {};
      paths[fullPath][methodKey] = {
        summary: ep.summary,
        tags: [this.definition.name],
        security: ep.authRequired ? [{ bearerAuth: [] }, { internalServiceAuth: [] }] : [],
        responses: {
          '200': { description: 'OK' },
          ...(ep.authRequired ? { '401': { description: 'Unauthorized' }, '403': { description: 'Forbidden' } } : {}),
        },
        ...(ep.sampleBody
          ? {
              requestBody: {
                required: true,
                content: { 'application/json': { example: ep.sampleBody } },
              },
            }
          : {}),
      };
    }

    return {
      openapi: '3.1.0',
      info: {
        title: `${this.definition.name} API`,
        version: this.definition.version,
        description: `${this.definition.description} (Status: ${this.implementationStatus})`,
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

  public createRouter(requireAuth: express.RequestHandler): express.Router {
    const router = express.Router();

    // Public minimal liveness / readiness / health probes (no config or secrets)
    router.get('/health', async (_req: Request, res: Response) => {
      try {
        const report = await this.ems.healthManager.checkService(this.id);
        res.status(report.healthy || report.state === 'DISABLED' ? 200 : 503).json({
          serviceId: this.id,
          slug: this.slug,
          healthy: report.healthy,
          state: report.state,
          latencyMs: report.latencyMs,
          checkedAt: report.checkedAt,
          summary: report.summary,
        });
      } catch (err) {
        res.status(503).json({
          serviceId: this.id,
          healthy: false,
          error: err instanceof Error ? err.message : 'Health check failed.',
        });
      }
    });

    router.get('/ready', (_req: Request, res: Response) => {
      const status = this.ems.serviceManager.getServiceStatus(this.id);
      const ready = status ? status.missingRequiredKeys.length === 0 && status.state !== 'FAILED' : false;
      res.status(ready ? 200 : 503).json({
        serviceId: this.id,
        slug: this.slug,
        ready,
        state: status?.state ?? 'REGISTERED',
        missingRequiredKeys: status?.missingRequiredKeys ?? [],
      });
    });

    // Protected endpoints require valid user Bearer token OR internal service token
    router.use(requireAuth);

    router.get('/', (req: ServiceAppRequest, res: Response) => {
      res.json(this.getSummary(req.actor));
    });

    router.get('/config', (req: ServiceAppRequest, res: Response) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:read');
        const allVars = this.ems.getAllVariables(req.actor!);
        const owned = allVars.filter((v) => this.definition.allKeys.includes(v.key));
        res.json({
          serviceId: this.id,
          slug: this.slug,
          environment: this.ems.envManager.getEnvironment(),
          variables: owned,
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/metrics', (req: ServiceAppRequest, res: Response) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json(this.getMetrics());
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/events', (req: ServiceAppRequest, res: Response) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json({
          serviceId: this.id,
          events: this.eventBus.getEvents({ sourceServiceId: this.id, limit: 50 }),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/openapi.json', (req: ServiceAppRequest, res: Response) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json(this.buildOpenApiSpec());
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/test', async (req: ServiceAppRequest, res: Response) => {
      try {
        const results = await this.ems.testService(this.id, req.actor!);
        await this.eventBus.publish({
          topic: `service.${this.slug}.tested`,
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { checks: results.length },
        });
        res.json({ serviceId: this.id, results });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/lifecycle/open', async (req: ServiceAppRequest, res: Response) => {
      try {
        const result = await this.ems.openService(this.id, req.actor!);
        await this.eventBus.publish({
          topic: `service.${this.slug}.opened`,
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { success: result.success, state: result.state },
        });
        res.json(result);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/lifecycle/close', async (req: ServiceAppRequest, res: Response) => {
      try {
        const result = await this.ems.closeService(this.id, req.actor!);
        await this.eventBus.publish({
          topic: `service.${this.slug}.closed`,
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { success: result.success, state: result.state },
        });
        res.json(result);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/lifecycle/restart', async (req: ServiceAppRequest, res: Response) => {
      try {
        const result = await this.ems.restartService(this.id, req.actor!);
        await this.eventBus.publish({
          topic: `service.${this.slug}.restarted`,
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { success: result.success, state: result.state },
        });
        res.json(result);
      } catch (err) {
        this.sendError(res, err);
      }
    });

    // Attach service-specific domain API routes
    this.mountDomainRoutes(router);

    return router;
  }

  protected sendError(res: Response, err: unknown): void {
    const error = err as Error & { statusCode?: number; code?: string };
    res.status(error?.statusCode ?? 400).json({
      error: error?.message || 'Service request failed.',
      errorCode: error?.code ?? 'SERVICE_ERROR',
    });
  }
}
