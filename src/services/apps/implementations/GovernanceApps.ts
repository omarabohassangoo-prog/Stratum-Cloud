import type express from 'express';
import type { AccessRole } from '../../../core/environment/types.ts';
import type { EmsAuthStore } from '../../../modules/environment/authStore.ts';
import type { PlatformRepositories } from '../../../repositories/index.ts';
import { ServiceApplication, type ServiceAppOptions, type ServiceAppRequest } from '../ServiceApplication.ts';

/**
 * Independent Authentication Service Application (`/api/v1/auth/*`)
 */
export class AuthServiceApp extends ServiceApplication {
  private readonly authStore: EmsAuthStore;

  constructor(options: ServiceAppOptions, authStore: EmsAuthStore) {
    super(options);
    this.authStore = authStore;
    this.registerEndpointDoc({ method: 'GET', path: '/whoami', summary: 'Verify current caller identity and permissions', summaryAr: 'التحقق من هوية وصلاحيات المستخدم الحالي', authRequired: true });
    this.registerEndpointDoc({ method: 'GET', path: '/roles', summary: 'Inspect RBAC role permission matrix', summaryAr: 'عرض مصفوفة الصلاحيات حسب الدور', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/policy', summary: 'Active authentication policy configuration', summaryAr: 'سياسة المصادقة النشطة', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/whoami', (req: ServiceAppRequest, res) => {
      res.json({
        user: req.actor,
        permissions: this.ems.accessControl.getPermissionsForRole(req.actor!.role),
        envPasscodeOverride: this.authStore.isEnvPasscodeConfigured(),
      });
    });

    router.get('/roles', (_req: ServiceAppRequest, res) => {
      res.json({ roleMatrix: this.ems.accessControl.getRoleMatrix() });
    });

    router.get('/policy', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const c = this.ems.getModuleConfig('authentication');
        res.json({
          provider: c.AUTH_PROVIDER || 'local',
          algorithm: c.AUTH_TOKEN_ALGORITHM || 'HS256',
          accessTokenTtl: c.AUTH_ACCESS_TOKEN_TTL || '15m',
          refreshTokenTtl: c.AUTH_REFRESH_TOKEN_TTL || '7d',
          passwordMinLength: Number(c.AUTH_PASSWORD_MIN_LENGTH || 12),
          twoFactorEnabled: c.AUTH_TWO_FACTOR === 'true',
          maxLoginAttempts: Number(c.AUTH_MAX_LOGIN_ATTEMPTS || 5),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Users & Accounts Application (`/api/v1/users/*`)
 */
export class UsersServiceApp extends ServiceApplication {
  private readonly authStore: EmsAuthStore;

  constructor(options: ServiceAppOptions, authStore: EmsAuthStore) {
    super(options);
    this.authStore = authStore;
    this.registerEndpointDoc({ method: 'GET', path: '/list', summary: 'List registered accounts (no password hashes)', summaryAr: 'عرض الحسابات المسجلة', authRequired: true, permission: 'secret:read_metadata' });
    this.registerEndpointDoc({ method: 'POST', path: '/create', summary: 'Provision a new scoped user account', summaryAr: 'إنشاء حساب مستخدم جديد', authRequired: true, permission: 'service:unregister' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/list', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'secret:read_metadata');
        res.json({ users: this.authStore.listUsers() });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/create', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:unregister');
        const user = this.authStore.createUser({
          email: String(req.body?.email ?? ''),
          name: String(req.body?.name ?? ''),
          role: String(req.body?.role ?? 'viewer') as AccessRole,
          password: String(req.body?.password ?? ''),
        });
        await this.eventBus.publish({
          topic: 'users.created',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { userId: user.id, role: user.role },
        });
        res.status(201).json({ user });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Feature Flags Application (`/api/v1/feature-flags/*`)
 */
export class FeatureFlagsServiceApp extends ServiceApplication {
  private readonly repos?: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos?: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.registerEndpointDoc({ method: 'GET', path: '/flags', summary: 'List all platform feature flags and current states', summaryAr: 'عرض جميع رايات الميزات وحالتها', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/flags/:key/toggle', summary: 'Toggle a boolean feature flag atomically in .env and SQLite', summaryAr: 'تبديل حالة راية ميزة بأمان', authRequired: true, permission: 'env:write', sampleBody: { enabled: true } });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/flags', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const snap = this.ems.envManager.getCurrentSnapshot();
        const flags = this.definition.allKeys
          .filter((k) => k.startsWith('FEATURE_'))
          .map((key) => ({
            key,
            label: key.replace(/^FEATURE_/, '').replace(/_/g, ' '),
            enabled: snap.values[key] === 'true',
          }));
        res.json({ flags });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/flags/:key/toggle', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const key = String(req.params.key).trim().toUpperCase();
        if (!key.startsWith('FEATURE_') || !this.definition.allKeys.includes(key)) {
          res.status(404).json({ error: `Feature flag "${key}" not found.` });
          return;
        }
        const current = this.ems.envManager.getRawValue(key) === 'true';
        const nextVal = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !current;
        const result = await this.ems.updateVariable(
          { key, value: nextVal ? 'true' : 'false', reason: 'Toggled via Feature Flags API' },
          req.actor!
        );
        if (!result.success) {
          res.status(400).json(result);
          return;
        }
        this.repos?.featureFlags.syncFlag(key, nextVal, req.actor!.email);
        this.repos?.auditLogs.append({
          actorId: req.actor!.id,
          actorEmail: req.actor!.email,
          actorRole: req.actor!.role,
          area: 'feature_flags',
          action: 'TOGGLE_FLAG',
          targetType: 'feature_flag',
          targetId: key,
          summary: `${key} = ${nextVal}`,
        });
        await this.eventBus.publish({
          topic: 'feature_flags.toggled',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { key, enabled: nextVal },
        });
        res.json({ key, enabled: nextVal, snapshotVersion: result.snapshotVersion });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Localization & Translation Application (`/api/v1/i18n/*`)
 */
export class I18nServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/locales', summary: 'Supported languages, directionality, and default locale', summaryAr: 'اللغات المدعومة واتجاه العرض واللغة الافتراضية', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/locales', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const c = this.ems.getModuleConfig('localization_translation');
        res.json({
          defaultLanguage: c.I18N_DEFAULT_LANGUAGE || 'ar',
          fallbackLanguage: c.I18N_TRANSLATION_FALLBACK || 'en',
          supported: [
            { code: 'ar', name: 'العربية', dir: 'rtl' },
            { code: 'en', name: 'English', dir: 'ltr' },
          ],
          rtlEnabled: c.I18N_RTL_ENABLED === 'true',
          dateFormat: c.I18N_DATE_FORMAT || 'YYYY-MM-DD',
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Audit Logs Application (`/api/v1/audit-logs/*`)
 */
export class AuditServiceApp extends ServiceApplication {
  private readonly repos?: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos?: PlatformRepositories) {
    super(options);
    this.repos = repos;
    this.registerEndpointDoc({ method: 'GET', path: '/entries', summary: 'Query immutable masked configuration and SQLite audit history', summaryAr: 'عرض سجل التدقيق غير القابل للتعديل', authRequired: true, permission: 'history:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/entries', (req: ServiceAppRequest, res) => {
      try {
        const entries = this.ems.getHistory(req.actor!, { limit: 150 });
        const dbEntries = this.repos ? this.repos.auditLogs.findAll({ limit: 150, sortBy: 'created_at', sortOrder: 'DESC' }).items : [];
        res.json({ entries, dbEntries });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Logging Application (`/api/v1/logging/*`)
 */
export class LoggingServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/entries', summary: 'Query redacted structured runtime logs', summaryAr: 'عرض السجلات المنظمة المحجوبة للأسرار', authRequired: true, permission: 'logs:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/entries', (req: ServiceAppRequest, res) => {
      try {
        const entries = this.ems.getLogs(req.actor!, { limit: 200 });
        res.json({ entries });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Backup & Restore Application (`/api/v1/backup/*`)
 */
export class BackupServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/list', summary: 'List encrypted configuration backups', summaryAr: 'عرض النسخ الاحتياطية المشفرة', authRequired: true, permission: 'backup:manage' });
    this.registerEndpointDoc({ method: 'POST', path: '/create', summary: 'Create a new AES-256-GCM encrypted backup', summaryAr: 'إنشاء نسخة احتياطية مشفرة جديدة', authRequired: true, permission: 'backup:manage', sampleBody: { reason: 'API triggered backup' } });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/list', (req: ServiceAppRequest, res) => {
      try {
        res.json({ backups: this.ems.listBackups(req.actor!) });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/create', (req: ServiceAppRequest, res) => {
      try {
        const reason = String(req.body?.reason ?? 'Created via Backup Service API').slice(0, 200);
        const backup = this.ems.createManualBackup(reason, req.actor!);
        res.status(201).json({ backup });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Health Checks Application (`/api/v1/health-checks/*`)
 */
export class HealthServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/summary', summary: 'Aggregated health status across all registered services', summaryAr: 'ملخص الحالة لجميع الخدمات المسجلة', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/summary', (req: ServiceAppRequest, res) => {
      try {
        const overview = this.ems.getOverviewMetrics(req.actor!);
        res.json({ overview });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Rate Limiting Application (`/api/v1/rate-limiting/*`)
 */
export class RateLimitServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/rules', summary: 'Inspect active throttling windows and quotas', summaryAr: 'عرض قواعد تحديد معدل الطلبات', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/rules', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const c = this.ems.getModuleConfig('rate_limiting');
        res.json({
          enabled: c.RATE_LIMIT_ENABLED === 'true',
          driver: c.RATE_LIMIT_DRIVER || 'redis',
          windowMs: Number(c.RATE_LIMIT_WINDOW_MS || 60000),
          maxRequests: Number(c.RATE_LIMIT_MAX_REQUESTS || 100),
          authMax: Number(c.RATE_LIMIT_AUTH_MAX || 10),
          apiMax: Number(c.RATE_LIMIT_API_MAX || 100),
          uploadMax: Number(c.RATE_LIMIT_UPLOAD_MAX || 20),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}
