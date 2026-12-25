import dotenv from 'dotenv';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { EnvironmentManagementSystem } from './src/core/environment/EnvironmentManagementSystem.ts';
import { DatabaseEngine } from './src/core/database/index.ts';
import { createRepositories } from './src/repositories/index.ts';
import { EmsAuthStore } from './src/modules/environment/authStore.ts';
import { PlatformConfigProvider } from './src/modules/environment/configProvider.ts';
import { createEnvironmentRouter } from './src/modules/environment/routes/environmentRoutes.ts';
import { buildServiceCatalog } from './src/services/definitions/serviceCatalog.ts';
import { ApiGateway } from './src/core/platform/ApiGateway.ts';
import { PlatformEventBus } from './src/core/platform/PlatformEventBus.ts';
import { RealtimeHub } from './src/core/platform/RealtimeHub.ts';
import { ServiceHttpClient } from './src/core/platform/ServiceHttpClient.ts';
import { buildServiceApplications } from './src/services/apps/ServiceAppsFactory.ts';
import { WebsiteStore } from './src/modules/website/WebsiteStore.ts';
import { createWebsiteApiRouter } from './src/modules/website/routes/websiteRoutes.ts';
import { EmailManagementEngine } from './src/core/enterprise/EmailManagementEngine.ts';
import { NotificationEngine } from './src/core/enterprise/NotificationEngine.ts';
import { ErrorWarningEngine } from './src/core/enterprise/ErrorWarningEngine.ts';
import { SystemStatusEngine } from './src/core/enterprise/SystemStatusEngine.ts';
import { CrudEngine } from './src/core/enterprise/CrudEngine.ts';
import { InvoiceEngine } from './src/core/enterprise/InvoiceEngine.ts';
import { ReportEngine } from './src/core/enterprise/ReportEngine.ts';
import { PerformanceMonitorEngine } from './src/core/enterprise/PerformanceMonitorEngine.ts';
import { PrivacyGdprEngine } from './src/core/enterprise/PrivacyGdprEngine.ts';
import { createEnterpriseRouter, type EnterpriseSuite } from './src/modules/enterprise/enterpriseRoutes.ts';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname);
const DATA_DIR = path.resolve(WORKSPACE_ROOT, '.ems-data');
const TEMPLATE_PATH = 'config/enterprise.env.example';

async function bootstrap() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Build real dynamic catalog for all 75 enterprise categories
  const services = buildServiceCatalog(WORKSPACE_ROOT, TEMPLATE_PATH);

  // Initialize centralized Environment Management System (reads managed .env without mutating process.env)
  const ems = new EnvironmentManagementSystem({
    baseDir: WORKSPACE_ROOT,
    envFileName: '.env.platform.local',
    templateFilePath: TEMPLATE_PATH,
    dataDir: DATA_DIR,
    services,
  });

  // Expose isolated typed config provider for platform modules
  const configProvider = new PlatformConfigProvider(ems);
  void configProvider.getDatabaseConfig();

  // Initialize core real runtime services (never faking external daemons as RUNNING)
  await ems.initializeCoreServices();

  // Initialize central Enterprise SQLite Database Engine (WAL, FK enforcement, versioned migrations v1+v2, seed)
  const dbEngine = new DatabaseEngine({
    dataDir: DATA_DIR,
    dbFileName: 'platform.db',
  });
  const dbBoot = dbEngine.initialize();
  const repos = createRepositories(dbEngine);

  // Create scrypt-backed SQLite authentication store with env passcode override support
  const authStore = new EmsAuthStore(DATA_DIR, process.env.EMS_HISTORY_KEY, repos);

  // Initialize shared service communication layer (Event Bus + Internal Auth Client + API Gateway + Realtime WS Hub)
  const eventBus = new PlatformEventBus({ maxEvents: 500, maxRetries: 3, security: ems.security });
  const httpClient = new ServiceHttpClient(process.env.EMS_INTERNAL_TOKEN);
  const realtimeHub = new RealtimeHub(authStore);

  // Instantiate centralized Enterprise Enhancement Engines
  const emailEngine = new EmailManagementEngine(dbEngine, ems);
  const notifications = new NotificationEngine({ db: dbEngine, ems, eventBus, emailEngine, realtimeHub });
  const errorsWarnings = new ErrorWarningEngine(dbEngine, notifications);
  const systemStatus = new SystemStatusEngine(dbEngine, notifications, realtimeHub);
  const crud = new CrudEngine(dbEngine);
  const invoices = new InvoiceEngine(dbEngine, emailEngine);
  const reports = new ReportEngine(dbEngine, ems.accessControl);
  const performance = new PerformanceMonitorEngine(dbEngine, realtimeHub);
  const privacy = new PrivacyGdprEngine(dbEngine);

  const enterpriseSuite: EnterpriseSuite = {
    emailEngine,
    notifications,
    errorsWarnings,
    systemStatus,
    crud,
    invoices,
    reports,
    performance,
    privacy,
  };

  // Record unauthorized access attempts into security telemetry + notifications
  ems.accessControl.onUnauthorized(({ actor, permission, reason }) => {
    try {
      dbEngine.connection.run(
        `INSERT INTO unauthorized_access_events (id, user_id, actor_email, role_id, permission_or_resource, endpoint, method, reason, created_at)
         VALUES (?, ?, ?, ?, ?, '', '', ?, ?)`,
        [`uae_${crypto.randomBytes(5).toString('hex')}`, actor.id, actor.email, actor.role, permission, reason, new Date().toISOString()],
        'unauthorized_access_events',
        'INSERT'
      );
      void notifications.dispatch({
        dedupeKey: `unauth:${actor.email}:${permission}`,
        type: 'security.unauthorized_attempt',
        category: 'security',
        severity: 'high',
        titleEn: `Unauthorized permission attempt: ${permission}`,
        titleAr: `محاولة وصول غير مصرح بها: ${permission}`,
        descriptionEn: reason,
        descriptionAr: reason,
        sourceService: 'authorization_rbac',
        relatedUserId: actor.id,
        relatedUserEmail: actor.email,
        mandatorySecurity: true,
        channels: ['in_app', 'websocket', 'admin_alerts'],
      });
    } catch {
      // Never block error flow
    }
  });

  const serviceApps = buildServiceApplications({
    ems,
    eventBus,
    authStore,
    workspaceRoot: WORKSPACE_ROOT,
    repos,
  });
  const apiGateway = new ApiGateway({
    apps: serviceApps,
    ems,
    authStore,
    eventBus,
    httpClient,
  });

  // Initialize SQLite-backed Public Website CMS, SEO, Privacy Analytics, AdSense & Maintenance engine
  const websiteStore = new WebsiteStore(DATA_DIR, WORKSPACE_ROOT, repos);

  // Sync all 75 service metadata, API endpoints, dependencies, feature flags, and non-secret env variable descriptors into SQLite
  dbEngine.runInTransaction(() => {
    const summaries = serviceApps.map((svc) => svc.getSummary());
    repos.services.syncServiceCatalog(
      summaries.map((s) => ({
        id: s.id,
        categoryNumber: s.categoryNumber,
        slug: s.slug,
        name: s.name,
        nameAr: s.nameAr,
        category: s.category,
        categoryAr: s.categoryAr,
        state: s.state,
        implementationStatus: s.implementationStatus,
        requiresDatabase: s.requiresDatabase,
        version: s.version,
        description: s.description,
        descriptionAr: s.descriptionAr,
        dependencies: s.dependencies,
        endpoints: s.endpoints.map((ep) => ({
          method: ep.method,
          path: ep.path,
          summary: ep.summary,
          summaryAr: ep.summaryAr,
          authRequired: ep.authRequired,
          permission: ep.permission,
        })),
      }))
    );

    const bootActor = { id: 'system', email: 'system@stratum.local', role: 'super_admin' as const };
    const envVars = ems.getAllVariables(bootActor);
    const now = new Date().toISOString();
    for (const s of summaries) {
      dbEngine.connection.run(
        `INSERT OR IGNORE INTO service_policies (service_id, api_base_url, maintenance_mode, auto_recover, max_recovery_attempts, failure_threshold, updated_at)
         VALUES (?, ?, 0, 1, 3, 3, ?)`,
        [s.id, `/api/v1/${s.slug}`, now],
        'service_policies',
        'SYNC_POLICY'
      );
    }
    for (const v of envVars) {
      if (v.key.startsWith('FEATURE_')) {
        repos.featureFlags.syncFlag(v.key, v.value === 'true', 'system_boot');
      }
      dbEngine.connection.run(
        `INSERT INTO env_configuration_metadata (env_key, service_id, section, value_type, required, sensitive, is_configured, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(env_key) DO UPDATE SET
           service_id = excluded.service_id,
           section = excluded.section,
           value_type = excluded.value_type,
           required = excluded.required,
           sensitive = excluded.sensitive,
           is_configured = excluded.is_configured,
           updated_at = excluded.updated_at`,
        [
          v.key,
          v.serviceId || 'environment_configuration',
          v.section || 'General',
          v.type || 'string',
          v.required ? 1 : 0,
          v.isSensitive ? 1 : 0,
          v.isSet && !v.isEmpty ? 1 : 0,
          now,
        ],
        'env_configuration_metadata',
        'SYNC_ENV_META'
      );
    }
  });

  // Persist domain bus events and service lifecycle transitions into SQLite + live WS broadcast
  eventBus.subscribe('*', (ev) => {
    try {
      repos.services.recordServiceEvent({
        serviceId: ev.sourceServiceId,
        topic: ev.topic,
        correlationId: ev.correlationId,
        payload: ev.payload,
      });
      if (ev.topic.endsWith('.opened') || ev.topic.endsWith('.closed') || ev.topic.endsWith('.restarted')) {
        const nextState = String(ev.payload?.state ?? ems.lifecycleManager.getState(ev.sourceServiceId));
        repos.services.recordLifecycleTransition({
          serviceId: ev.sourceServiceId,
          fromState: 'PREVIOUS',
          toState: nextState,
          actorEmail: 'platform-bus',
          reason: ev.topic,
        });
        realtimeHub.broadcast('services', 'service:lifecycle', { serviceId: ev.sourceServiceId, state: nextState, topic: ev.topic });
      }
    } catch {
      // Event persistence must never block bus dispatch
    }
  });

  // Publish boot event onto the platform event bus
  await eventBus.publish({
    topic: 'platform.boot.completed',
    sourceServiceId: 'api_gateway',
    payload: {
      servicesMounted: serviceApps.length,
      sqliteSchemaVersion: dbBoot.schemaVersion,
      sqliteIntegrityOk: dbBoot.integrityOk,
    },
  });

  // Security headers + API latency tracker + Operational Mode READ_ONLY guard
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(performance.createRequestTrackerMiddleware());
  app.use('/api', systemStatus.createReadOnlyGuardMiddleware());

  // Public minimal health endpoints (no config or secret exposure)
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'enterprise-environment-manager', mode: systemStatus.getStatus().currentMode, timestamp: new Date().toISOString() });
  });
  app.get('/live', (_req, res) => {
    res.json({ live: true });
  });
  app.get('/ready', (_req, res) => {
    res.json({
      ready: true,
      servicesRegistered: ems.registry.getAll().length,
      apiAppsMounted: serviceApps.length,
      sqliteEngine: 'active',
      sqliteSchemaVersion: dbBoot.schemaVersion,
      sqliteIntegrityOk: dbBoot.integrityOk,
      operationalMode: systemStatus.getStatus().currentMode,
    });
  });

  // Root technical SEO & AdSense verification endpoints
  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(websiteStore.getState().seo.robotsTxt);
  });
  app.get('/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(websiteStore.generateSitemapXml(`${req.protocol}://${req.get('host')}`));
  });
  app.get('/sitemap-index.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(websiteStore.generateSitemapIndexXml(`${req.protocol}://${req.get('host')}`));
  });
  app.get('/ads.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(websiteStore.getState().adsense.adsTxtContent);
  });

  // Mount Enterprise Enhancement APIs (Email, Notifications, Errors/Warnings, Modes, RBAC, CRUD, Invoices, Reports, Performance, GDPR)
  app.use('/api/v1/enterprise', createEnterpriseRouter({ db: dbEngine, ems, authStore, suite: enterpriseSuite }));

  // Mount Public Website, Auth Portal, SEO, Analytics, Consent, AdSense, Maintenance & CMS APIs
  app.use('/api/v1', createWebsiteApiRouter({ store: websiteStore, ems, authStore }));

  // Mount independent versioned service APIs under /api/v1/<slug>/*
  app.use('/api/v1', apiGateway.createRouter());

  // Mount secured EMS management API router
  app.use('/api', createEnvironmentRouter(ems, authStore));

  // Ensure unmatched /api/* endpoints return JSON 404 rather than SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', errorCode: 'ERR-API-0404' });
  });

  // Redacting global API error middleware
  app.use('/api', errorsWarnings.createExpressErrorMiddleware());

  // Execute configured 301/302 SEO redirects on non-API GET requests
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/@') && !req.path.startsWith('/src/') && !req.path.startsWith('/assets/')) {
      const rule = websiteStore.matchRedirect(req.path);
      if (rule) {
        res.redirect(rule.statusCode, rule.toPath);
        return;
      }
    }
    next();
  });

  // Block any accidental direct request for .env, .ems-data, SQLite database files, or raw SQL migrations
  app.use((req, res, next) => {
    if (/(^|\/)(\.env|\.ems-data(\/|$)|database\/)/i.test(req.path) || /\.(db|sqlite|sqlite3)(-wal|-shm)?$/i.test(req.path)) {
      res.status(403).json({ error: 'Direct access to protected system files is forbidden.' });
      return;
    }
    next();
  });

  // Mount Vite middleware in dev or static dist/ in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(WORKSPACE_ROOT, 'dist', 'index.html'));
  if (isProd) {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  const httpServer = http.createServer(app);
  realtimeHub.attachToServer(httpServer);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Enterprise Environment & Services Manager running on http://0.0.0.0:${port} (WebSocket /ws active)`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

