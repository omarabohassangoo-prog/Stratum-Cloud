import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseEngine } from '../../core/database/index.ts';
import type { EnvironmentManagementSystem } from '../../core/environment/EnvironmentManagementSystem.ts';
import type { AccessRole, ActorContext, OperationalMode } from '../../core/environment/types.ts';
import type { RbacAction } from '../../core/environment/ServiceAccessControl.ts';
import type { EmsAuthStore } from '../environment/authStore.ts';
import type { EmailManagementEngine } from '../../core/enterprise/EmailManagementEngine.ts';
import type { NotificationChannelKey, NotificationEngine } from '../../core/enterprise/NotificationEngine.ts';
import type { ErrorWarningEngine } from '../../core/enterprise/ErrorWarningEngine.ts';
import type { SystemStatusEngine } from '../../core/enterprise/SystemStatusEngine.ts';
import type { CrudEngine } from '../../core/enterprise/CrudEngine.ts';
import type { InvoiceEngine } from '../../core/enterprise/InvoiceEngine.ts';
import type { ReportEngine } from '../../core/enterprise/ReportEngine.ts';
import type { PerformanceMonitorEngine } from '../../core/enterprise/PerformanceMonitorEngine.ts';
import type { PrivacyGdprEngine } from '../../core/enterprise/PrivacyGdprEngine.ts';

interface AuthenticatedRequest extends Request {
  actor?: ActorContext;
}

export interface EnterpriseSuite {
  emailEngine: EmailManagementEngine;
  notifications: NotificationEngine;
  errorsWarnings: ErrorWarningEngine;
  systemStatus: SystemStatusEngine;
  crud: CrudEngine;
  invoices: InvoiceEngine;
  reports: ReportEngine;
  performance: PerformanceMonitorEngine;
  privacy: PrivacyGdprEngine;
}

function sendSafeError(res: Response, errorsWarnings: ErrorWarningEngine, err: unknown, endpoint: string) {
  const e = err as Error & { statusCode?: number; code?: string };
  const status = e?.statusCode && e.statusCode >= 400 && e.statusCode < 600 ? e.statusCode : 400;
  if (status >= 500) {
    const cap = errorsWarnings.captureError({
      category: 'API',
      errorCode: e?.code || 'ERR-API-0500',
      severity: 'high',
      title: e?.message || 'Internal Enterprise API Error',
      safeMessageEn: 'An unexpected error occurred while processing the request.',
      safeMessageAr: 'حدث خطأ غير متوقع أثناء معالجة الطلب.',
      technicalDetail: e?.message,
      stack: e?.stack,
      serviceName: 'api_gateway',
      endpoint,
      httpStatus: status,
    });
    res.status(status).json(cap.safeResponse);
    return;
  }
  res.status(status).json({
    error: e?.message || 'Request failed.',
    errorCode: e?.code || 'ERR-VALIDATION-0400',
  });
}

export function createEnterpriseRouter(deps: {
  db: DatabaseEngine;
  ems: EnvironmentManagementSystem;
  authStore: EmsAuthStore;
  suite: EnterpriseSuite;
}): express.Router {
  const router = express.Router();
  const { db, ems, authStore, suite } = deps;

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const cookieToken =
      typeof req.headers.cookie === 'string'
        ? req.headers.cookie
            .split(';')
            .map((p) => p.trim())
            .find((p) => p.startsWith('stratum_session='))
            ?.slice('stratum_session='.length)
        : undefined;
    const rawToken =
      header && header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : cookieToken ? decodeURIComponent(cookieToken) : '';

    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.', errorCode: 'ERR-AUTH-0401' });
      return;
    }

    // If cookie auth used on mutation, verify origin or X-Requested-With header (CSRF defense)
    if (!header && req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin;
      const host = req.headers.host;
      const xrw = req.headers['x-requested-with'];
      if (origin && host && !origin.includes(host) && xrw !== 'StratumPortal') {
        res.status(403).json({ error: 'CSRF validation failed.', errorCode: 'ERR-PERMISSION-CSRF' });
        return;
      }
    }

    const actor = authStore.verifyToken(rawToken);
    if (!actor) {
      res.status(401).json({ error: 'Session expired or invalid.', errorCode: 'ERR-AUTH-0401' });
      return;
    }
    req.actor = actor;
    next();
  };

  // ── 1. PUBLIC SYSTEM OPERATIONAL STATUS ──────────────────────────────────
  router.get('/system-status', (_req, res) => {
    res.json({ status: suite.systemStatus.getStatus() });
  });

  router.put('/system-status/mode', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'system:mode_manage');
      const updated = suite.systemStatus.setMode({
        mode: String(req.body?.mode || 'READY') as OperationalMode,
        readOnly: req.body?.readOnly !== undefined ? Boolean(req.body.readOnly) : undefined,
        allowedRoles: Array.isArray(req.body?.allowedRoles) ? req.body.allowedRoles : undefined,
        customBannerEn: typeof req.body?.customBannerEn === 'string' ? req.body.customBannerEn : undefined,
        customBannerAr: typeof req.body?.customBannerAr === 'string' ? req.body.customBannerAr : undefined,
        reasonEn: typeof req.body?.reasonEn === 'string' ? req.body.reasonEn : undefined,
        reasonAr: typeof req.body?.reasonAr === 'string' ? req.body.reasonAr : undefined,
        timezone: typeof req.body?.timezone === 'string' ? req.body.timezone : undefined,
        actorEmail: req.actor!.email,
      });
      res.json({ status: updated });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/system-status/schedules', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json({
        schedules: suite.systemStatus.listSchedules(),
        history: suite.systemStatus.listHistory(),
      });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/system-status/schedules', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'system:mode_manage');
      const sched = suite.systemStatus.addSchedule({
        titleEn: String(req.body?.titleEn || 'Scheduled Window'),
        titleAr: String(req.body?.titleAr || 'نافذة صيانة مجدولة'),
        mode: String(req.body?.mode || 'MAINTENANCE') as OperationalMode,
        timezone: String(req.body?.timezone || 'UTC'),
        startsAt: String(req.body?.startsAt || new Date().toISOString()),
        endsAt: String(req.body?.endsAt || new Date(Date.now() + 3600_000).toISOString()),
        actorEmail: req.actor!.email,
      });
      res.status(201).json({ schedule: sched });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 2. EMAIL ENGINE & 20 BILINGUAL TEMPLATES ─────────────────────────────
  router.get('/email/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      res.json(suite.emailEngine.getOverview());
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/email/templates', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      res.json({
        templates: suite.emailEngine.listTemplates({
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
        }),
      });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/email/templates/:key/preview', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      const locale = req.query.locale === 'ar' ? 'ar' : 'en';
      res.json(
        suite.emailEngine.renderTemplate(String(req.params.key), locale, {
          userName: req.actor!.name || req.actor!.email,
          userEmail: req.actor!.email,
          code: '482910',
          actionUrl: 'https://stratum.cloud/auth/verify-email',
          expiresMinutes: '15',
          invoiceNumber: 'INV-2026-1042',
          amountFormatted: '$249.00',
          planName: 'Enterprise Global',
        })
      );
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.put('/email/templates/:key', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      const updated = suite.emailEngine.updateTemplate(String(req.params.key), req.body || {}, req.actor!.email);
      res.json({ template: updated });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/email/send', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      const result = await suite.emailEngine.sendTemplatedEmail({
        templateKey: String(req.body?.templateKey || 'general_notification'),
        recipientEmail: String(req.body?.recipientEmail || req.actor!.email),
        locale: req.body?.locale === 'ar' ? 'ar' : 'en',
        variables: typeof req.body?.variables === 'object' ? req.body.variables : {},
      });
      res.json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/email/test-provider', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      const result = await suite.emailEngine.testProviderConnectivity(String(req.body?.providerId || 'prov_primary_smtp'));
      res.json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/email/suppression', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'email:manage');
      suite.emailEngine.addSuppression(String(req.body?.email || ''), req.body?.reason || 'manual', String(req.body?.notes || ''));
      res.status(201).json({ suppressed: true });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 3. CENTRALIZED NOTIFICATIONS & 10 CHANNELS ───────────────────────────
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:read');
      const result = suite.notifications.listNotifications({
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
        unreadOnly: req.query.unreadOnly === 'true',
        limit: Number(req.query.limit || 40),
        offset: Number(req.query.offset || 0),
      });
      res.json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:manage');
      const result = await suite.notifications.dispatch({
        type: String(req.body?.type || 'admin.announcement'),
        category: String(req.body?.category || 'admin'),
        severity: req.body?.severity || 'info',
        titleEn: String(req.body?.titleEn || 'System Notification'),
        titleAr: String(req.body?.titleAr || 'إشعار نظام'),
        descriptionEn: String(req.body?.descriptionEn || ''),
        descriptionAr: String(req.body?.descriptionAr || ''),
        sourceService: String(req.body?.sourceService || 'application'),
        relatedUserId: req.body?.relatedUserId ? String(req.body.relatedUserId) : req.actor!.id,
        relatedUserEmail: req.body?.relatedUserEmail ? String(req.body.relatedUserEmail) : req.actor!.email,
        channels: Array.isArray(req.body?.channels) ? req.body.channels : ['in_app', 'websocket'],
        mandatorySecurity: Boolean(req.body?.mandatorySecurity),
      });
      res.status(201).json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:read');
      const updated = suite.notifications.markAllRead();
      res.json({ updated });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:read');
      const ok = suite.notifications.markRead(String(req.params.id));
      res.json({ updated: ok });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/notifications/channels', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:read');
      res.json({
        channels: suite.notifications.listChannels(),
        logs: suite.notifications.listChannelLogs(80),
        preferences: suite.notifications.getUserPreferences(req.actor!.id),
      });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.put('/notifications/channels/:key', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:manage');
      const channel = suite.notifications.updateChannel(String(req.params.key) as NotificationChannelKey, req.body || {});
      res.json({ channel });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/notifications/channels/:key/test', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:manage');
      res.json(suite.notifications.testChannel(String(req.params.key) as NotificationChannelKey));
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.put('/notifications/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'notifications:read');
      suite.notifications.upsertPreference(
        req.actor!.id,
        String(req.body?.category || 'general'),
        String(req.body?.channelKey || 'email') as NotificationChannelKey,
        Boolean(req.body?.enabled),
        req.body?.consentGranted !== false
      );
      res.json({ preferences: suite.notifications.getUserPreferences(req.actor!.id) });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 4. CENTRALIZED ERRORS & SEPARATE WARNINGS ────────────────────────────
  router.get('/errors', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'errors:read');
      const includeProtectedDiagnostics = ems.accessControl.can(req.actor!, 'errors:manage');
      const data = suite.errorsWarnings.listErrors({
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        limit: Number(req.query.limit || 40),
        offset: Number(req.query.offset || 0),
        includeProtectedDiagnostics,
      });
      res.json({ ...data, includeProtectedDiagnostics });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.patch('/errors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'errors:manage');
      const errorRecord = suite.errorsWarnings.updateErrorWorkflow(String(req.params.id), {
        status: req.body?.status,
        assignedTo: typeof req.body?.assignedTo === 'string' ? req.body.assignedTo : undefined,
        resolutionNotes: typeof req.body?.resolutionNotes === 'string' ? req.body.resolutionNotes : undefined,
      });
      res.json({ errorRecord });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/warnings', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'warnings:read');
      const data = suite.errorsWarnings.listWarnings({
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        limit: Number(req.query.limit || 40),
        offset: Number(req.query.offset || 0),
      });
      res.json(data);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/warnings', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'warnings:manage');
      const warning = suite.errorsWarnings.createWarning({
        category: req.body?.category || 'configuration',
        severity: req.body?.severity || 'medium',
        sourceService: String(req.body?.sourceService || 'monitoring'),
        titleEn: String(req.body?.titleEn || 'System Warning'),
        titleAr: String(req.body?.titleAr || 'تحذير نظام'),
        descriptionEn: String(req.body?.descriptionEn || ''),
        descriptionAr: String(req.body?.descriptionAr || ''),
        affectedResource: typeof req.body?.affectedResource === 'string' ? req.body.affectedResource : undefined,
        recommendedActionEn: typeof req.body?.recommendedActionEn === 'string' ? req.body.recommendedActionEn : undefined,
        recommendedActionAr: typeof req.body?.recommendedActionAr === 'string' ? req.body.recommendedActionAr : undefined,
      });
      res.status(201).json({ warning });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/warnings/:id/:action', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'warnings:manage');
      const action = String(req.params.action) as 'acknowledge' | 'resolve' | 'escalate' | 'suppress';
      const warning = suite.errorsWarnings.updateWarning(String(req.params.id), action, req.actor!, req.body?.escalateTo);
      res.json({ warning });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 5. RBAC, POLICIES & CONFIGURABLE DASHBOARD ROUTE REGISTRY ────────────
  router.get('/rbac/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      const policies = db.connection.all<Record<string, unknown>>('SELECT * FROM rbac_policies ORDER BY updated_at DESC LIMIT 100', [], 'rbac_policies');
      const unauthorizedAttempts = db.connection.all<Record<string, unknown>>(
        'SELECT * FROM unauthorized_access_events ORDER BY created_at DESC LIMIT 50',
        [],
        'unauthorized_access_events'
      );
      res.json({
        roleMatrix: ems.accessControl.getRoleMatrix(),
        inheritance: ems.accessControl.getRoleInheritance(),
        policies,
        unauthorizedAttempts,
        dashboardRoutes: authStore.listDashboardRoutes(),
      });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/rbac/policies', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'rbac:manage');
      const id = `rbp_${crypto.randomBytes(5).toString('hex')}`;
      const now = new Date().toISOString();
      db.connection.run(
        `INSERT INTO rbac_policies (id, role_id, resource, action, effect, conditions_json, allowed_fields_json, denied_fields_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(req.body?.roleId || 'viewer'),
          String(req.body?.resource || '*'),
          String(req.body?.action || 'read'),
          req.body?.effect === 'deny' ? 'deny' : 'allow',
          JSON.stringify(req.body?.conditions ?? {}),
          JSON.stringify(req.body?.allowedFields ?? ['*']),
          JSON.stringify(req.body?.deniedFields ?? []),
          now,
          now,
        ],
        'rbac_policies',
        'INSERT'
      );
      res.status(201).json({ id, createdAt: now });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/rbac/test-access', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      const role = String(req.body?.role || req.actor!.role) as AccessRole;
      const resource = String(req.body?.resource || 'invoices');
      const action = String(req.body?.action || 'read') as RbacAction;
      const permission = req.body?.permission;
      const syntheticActor: ActorContext = { id: 'sim', email: 'sim@stratum.local', role };
      const hasPermission = permission ? ems.accessControl.can(syntheticActor, permission) : true;
      const policyEval = ems.accessControl.evaluatePolicy({ actor: syntheticActor, resource, action });
      res.json({ role, resource, action, permission: permission || null, allowed: hasPermission && policyEval.allowed, reason: hasPermission ? policyEval.reason : `Role "${role}" lacks "${permission}"` });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.put('/rbac/dashboard-routes/:role', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'rbac:manage');
      const updated = authStore.updateDashboardRoute(
        String(req.params.role) as AccessRole,
        String(req.body?.routePath || '/admin'),
        typeof req.body?.labelEn === 'string' ? req.body.labelEn : undefined,
        typeof req.body?.labelAr === 'string' ? req.body.labelAr : undefined
      );
      res.json({ route: updated });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 6. GENERIC ENTERPRISE CRUD ENGINE (LIMIT/OFFSET + CURSOR) ────────────
  router.get('/crud/:resource', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      const result = suite.crud.list(String(req.params.resource), req.actor!, {
        page: req.query.page ? Number(req.query.page) : undefined,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        offset: req.query.offset ? Number(req.query.offset) : undefined,
        cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : undefined,
        sortOrder: req.query.sortOrder === 'ASC' ? 'ASC' : 'DESC',
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      });
      res.json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/crud/:resource/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      const record = suite.crud.getById(String(req.params.resource), String(req.params.id));
      if (!record) {
        res.status(404).json({ error: 'Record not found.', errorCode: 'ERR-API-0404' });
        return;
      }
      res.json({ data: record });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.patch('/crud/:resource/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const updated = suite.crud.updateById(String(req.params.resource), String(req.params.id), req.body || {}, req.actor!);
      res.json({ data: updated });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.delete('/crud/:resource/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:delete');
      res.json(suite.crud.deleteById(String(req.params.resource), String(req.params.id), req.actor!));
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 7. INVOICES & BILINGUAL TEMPLATES + PDF/HTML RENDER ──────────────────
  router.get('/invoices/templates', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'billing:read');
      res.json({ templates: suite.invoices.listTemplates() });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.put('/invoices/templates/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'billing:manage');
      const template = suite.invoices.updateTemplate(String(req.params.id), req.body || {});
      res.json({ template });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/invoices', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'billing:read');
      res.json(suite.invoices.listInvoices(Number(req.query.limit || 40), Number(req.query.offset || 0)));
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/invoices', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'billing:manage');
      const created = suite.invoices.createInvoice({
        currency: req.body?.currency || 'USD',
        status: req.body?.status || 'issued',
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        recipientEmail: typeof req.body?.recipientEmail === 'string' ? req.body.recipientEmail : undefined,
      });
      res.status(201).json(created);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/invoices/:id/render', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'billing:read');
      const format = req.query.format === 'pdf' ? 'pdf' : 'html';
      const locale = req.query.locale === 'ar' ? 'ar' : 'en';
      if (format === 'pdf') {
        const pdf = suite.invoices.generateInvoicePdfBuffer(String(req.params.id));
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="invoice-${String(req.params.id)}.pdf"`);
        res.send(pdf);
        return;
      }
      const html = suite.invoices.renderInvoiceHtml(String(req.params.id), locale, typeof req.query.templateId === 'string' ? req.query.templateId : undefined);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 8. REPORTS (19 SOURCES, CSV / EXCEL / HTML-PDF) ──────────────────────
  router.get('/reports/templates', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'reports:read');
      res.json({
        templates: suite.reports.listTemplates(),
        executions: suite.reports.listExecutions(),
      });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/reports/run', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = suite.reports.executeReport({
        templateKeyOrSource: String(req.body?.dataSource || req.body?.templateKey || 'services'),
        format: req.body?.format || 'json',
        limit: Number(req.body?.limit || 100),
        actor: req.actor!,
        locale: req.body?.locale === 'ar' ? 'ar' : 'en',
      });
      res.json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.get('/reports/:source/export', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const format = (req.query.format === 'excel_xls' || req.query.format === 'html_pdf' ? req.query.format : 'csv') as 'csv' | 'excel_xls' | 'html_pdf';
      const result = suite.reports.executeReport({
        templateKeyOrSource: String(req.params.source),
        format,
        limit: Number(req.query.limit || 250),
        actor: req.actor!,
        locale: req.query.locale === 'ar' ? 'ar' : 'en',
      });
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      res.send(result.body);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 9. PERFORMANCE METRICS & BENCHMARK ───────────────────────────────────
  router.get('/performance/metrics', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json(suite.performance.getMetrics());
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/performance/benchmark', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'diagnostics:read');
      const iterations = Math.min(1000, Math.max(20, Number(req.body?.iterations || 200)));
      res.json({ benchmark: suite.performance.runMicroBenchmark(iterations) });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  // ── 10. GDPR & PRIVACY COMPLIANCE ────────────────────────────────────────
  router.get('/privacy/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'privacy:read');
      res.json(suite.privacy.getOverview());
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/privacy/requests', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'privacy:read');
      const created = suite.privacy.createSubjectRequest({
        subjectEmail: String(req.body?.subjectEmail || req.actor!.email),
        requestType: req.body?.requestType || 'access',
        notes: typeof req.body?.notes === 'string' ? req.body.notes : '',
        userId: req.actor!.id,
      });
      res.status(201).json({ request: created });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/privacy/requests/:id/process', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'privacy:manage');
      const action = req.body?.action === 'reject' ? 'reject' : 'complete';
      const result = suite.privacy.processSubjectRequest(
        String(req.params.id),
        action,
        req.actor!,
        typeof req.body?.resolutionSummary === 'string' ? req.body.resolutionSummary : undefined
      );
      res.json(result);
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  router.post('/privacy/breaches', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'privacy:manage');
      const incident = suite.privacy.reportBreachIncident({
        titleEn: String(req.body?.titleEn || 'Privacy Incident'),
        titleAr: String(req.body?.titleAr || 'حادثة خصوصية'),
        severity: req.body?.severity || 'medium',
        affectedRecordsEstimate: Number(req.body?.affectedRecordsEstimate || 0),
        affectedCategories: Array.isArray(req.body?.affectedCategories) ? req.body.affectedCategories : ['identity'],
        authorityNotificationRequired: Boolean(req.body?.authorityNotificationRequired),
        actorEmail: req.actor!.email,
      });
      res.status(201).json({ incident });
    } catch (err) {
      sendSafeError(res, suite.errorsWarnings, err, req.originalUrl);
    }
  });

  return router;
}
