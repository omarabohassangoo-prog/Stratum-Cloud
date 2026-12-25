import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type { RequiredPageComponent } from '../../../core/page/PageSchema.ts';
import type { ActorContext } from '../../../core/environment/types.ts';
import type { EnvironmentManagementSystem } from '../../../core/environment/EnvironmentManagementSystem.ts';
import type { EmsAuthStore } from '../../environment/authStore.ts';
import type { WebsiteStore } from '../WebsiteStore.ts';
import type { AnalyticsEventType, ContentStatus, Lang } from '../types.ts';

interface WebsiteAuthedReq extends Request {
  actor?: ActorContext;
  correlationId?: string;
}

const VALID_EVENT_TYPES = new Set<AnalyticsEventType>([
  'page_view',
  'navigation',
  'scroll_depth',
  'button_click',
  'form_submit',
  'registration',
  'login',
  'subscription',
  'purchase',
  'download',
  'search',
  'custom',
]);

const VALID_STATUSES = new Set<ContentStatus>([
  'draft',
  'review',
  'approved',
  'published',
  'scheduled',
  'archived',
]);

/**
 * Mounts all dedicated Public Website, Auth Portal, SEO, Analytics, Consent,
 * Google AdSense, Maintenance, and Website Management APIs under `/api/v1/*`.
 * Reuses the single centralized `EmsAuthStore` and `EnvironmentManagementSystem`.
 */
export function createWebsiteApiRouter(deps: {
  store: WebsiteStore;
  ems: EnvironmentManagementSystem;
  authStore: EmsAuthStore;
}): express.Router {
  const { store, ems, authStore } = deps;
  const router = express.Router();

  // Simple sliding-window rate limiter for public write / auth routes
  const hits = new Map<string, number[]>();
  const loginFailures = new Map<string, { count: number; lockUntil: number }>();

  const rateLimit = (bucket: string, maxPerMin: number) => (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucket}:${req.ip || 'local'}`;
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= maxPerMin) {
      res.status(429).json({
        error: 'Too many requests. Please slow down and try again shortly.',
        errorCode: 'RATE_LIMITED',
      });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };

  // Correlation ID header on every response
  router.use((req: WebsiteAuthedReq, res: Response, next: NextFunction) => {
    const incoming = req.headers['x-correlation-id'];
    const cid =
      typeof incoming === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(incoming)
        ? incoming
        : `web_${crypto.randomBytes(6).toString('hex')}`;
    req.correlationId = cid;
    res.setHeader('x-correlation-id', cid);
    next();
  });

  const requireAdmin = (req: WebsiteAuthedReq, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.', errorCode: 'UNAUTHORIZED' });
      return;
    }
    const actor = authStore.verifyToken(authHeader.slice('Bearer '.length).trim());
    if (!actor) {
      res.status(401).json({ error: 'Session expired or invalid.', errorCode: 'UNAUTHORIZED' });
      return;
    }
    req.actor = actor;
    next();
  };

  const baseUrlFromReq = (req: Request): string => {
    const configured = store.getSettings().siteBaseUrl;
    if (configured && configured.startsWith('http')) return configured;
    return `${req.protocol}://${req.get('host')}`;
  };

  // =========================================================================
  // 1. PUBLIC READ-ONLY CONTENT ENDPOINTS (`/api/v1/public/*`)
  // =========================================================================
  router.get('/public/settings', (_req, res) => {
    res.setHeader('Cache-Control', `public, max-age=${store.getSettings().performanceSettings.publicCacheSeconds}`);
    res.json(store.getPublicSettings());
  });

  router.get('/public/navigation', (_req, res) => {
    res.setHeader('Cache-Control', `public, max-age=${store.getSettings().performanceSettings.publicCacheSeconds}`);
    res.json(store.getState().navigation);
  });

  router.get('/public/pages', (req, res) => {
    const pages = store.getPublishedPages().map((p) => ({
      id: p.id,
      slug: p.slug,
      path: p.path,
      category: p.category,
      template: p.template,
      title: p.title,
      description: p.description,
      allowAds: p.allowAds,
      updatedAt: p.updatedAt,
    }));
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    res.json({ pages: category ? pages.filter((p) => p.category === category) : pages });
  });

  router.get('/public/pages/:slug', (req, res) => {
    const slug = String(req.params.slug).replace(/[^a-zA-Z0-9_-]/g, '');
    const page = store.getPageBySlug(slug);
    if (!page) {
      res.status(404).json({ error: 'Page not found.', errorCode: 'NOT_FOUND', correlationId: (req as WebsiteAuthedReq).correlationId });
      return;
    }
    const lang: Lang = req.query.lang === 'en' ? 'en' : 'ar';
    res.json({
      page,
      meta: store.buildPageMeta(page.slug, lang, baseUrlFromReq(req)),
    });
  });

  router.get('/public/content', (req, res) => {
    const state = store.getState();
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
    const articles = state.articles.filter((a) => a.status === 'published' && (!kind || a.kind === kind));
    res.json({
      articles,
      jobs: state.jobs.filter((j) => j.status === 'published'),
      faqs: state.faqs.filter((f) => f.published).sort((a, b) => a.order - b.order),
      testimonials: state.testimonials,
      media: state.media,
    });
  });

  router.get('/public/locales/:lang', (req, res) => {
    const lang: Lang = req.params.lang === 'en' ? 'en' : 'ar';
    res.json({ lang, namespaces: store.getAllLocales(lang) });
  });

  router.get('/public/locales/:lang/:ns', (req, res) => {
    const lang: Lang = req.params.lang === 'en' ? 'en' : 'ar';
    const ns = String(req.params.ns);
    res.json({ lang, namespace: ns, data: store.getLocaleNamespace(lang, ns) });
  });

  // Real live status pulled directly from Service Management Application (zero secrets)
  router.get('/public/status', (_req, res) => {
    const maintenance = store.getMaintenanceState();
    const services = ems.registry.getAll().map((def) => {
      const state = ems.lifecycleManager.getState(def.id);
      const maint = maintenance.serviceMaintenance[def.id];
      return {
        id: def.id,
        categoryNumber: def.categoryNumber,
        name: def.name,
        nameAr: def.nameAr,
        category: def.category,
        categoryAr: def.categoryAr,
        state,
        maintenanceActive: Boolean(maint?.active),
        maintenanceReason: maint?.reason,
      };
    });
    const summary = {
      total: services.length,
      running: services.filter((s) => s.state === 'RUNNING').length,
      degraded: services.filter((s) => s.state === 'DEGRADED').length,
      failed: services.filter((s) => s.state === 'FAILED').length,
      stopped: services.filter((s) => ['STOPPED', 'REGISTERED', 'DISABLED', 'CONFIGURED'].includes(s.state)).length,
    };
    res.json({ summary, maintenance: { globalActive: maintenance.globalActive, emergencyActive: maintenance.emergencyActive, variant: maintenance.variant }, services });
  });

  router.get('/public/errors/:code', (req, res) => {
    const code = String(req.params.code);
    const template = store.getErrorTemplate(code);
    if (req.query.track === '1') {
      try {
        store.recordErrorEvent({
          code,
          path: typeof req.query.path === 'string' ? req.query.path : req.path,
          correlationId: (req as WebsiteAuthedReq).correlationId,
          safeSummary: template.title.en,
        });
      } catch {
        // Non-blocking error telemetry
      }
    }
    res.json({ template, correlationId: (req as WebsiteAuthedReq).correlationId });
  });

  router.get('/public/maintenance', (_req, res) => {
    res.json(store.getMaintenanceState());
  });

  router.post('/public/contact', rateLimit('contact', 10), (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    const message = String(req.body?.message ?? '').trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
      res.status(422).json({ error: 'Please provide a valid name, email, and message (at least 10 characters).' });
      return;
    }
    const submission = store.addContactSubmission({
      name,
      email,
      company: String(req.body?.company ?? ''),
      topic: String(req.body?.topic ?? 'general'),
      message,
    });
    res.status(201).json({ received: true, id: submission.id });
  });

  // =========================================================================
  // 2. CENTRALIZED AUTH PORTAL API (`/api/v1/auth/portal/*`)
  //    Reuses the single `EmsAuthStore` (never creates a second auth database)
  // =========================================================================
  router.get('/auth/portal/status', (_req, res) => {
    const settings = store.getSettings().authSettings;
    res.json({
      registrationEnabled: settings.registrationEnabled,
      requireEmailVerification: settings.requireEmailVerification,
      mfaRecommended: settings.mfaRecommended,
      oauthConfigured: settings.oauthConfigured,
      captchaMode: settings.captchaMode,
      setupRequired: authStore.isSetupRequired(),
      smtpConfigured: Boolean(ems.envManager.getRawValue('SMTP_HOST') && ems.envManager.getRawValue('SMTP_USER')),
      smsConfigured: Boolean(ems.envManager.getRawValue('SMS_API_KEY')),
    });
  });

  router.post('/auth/portal/login', rateLimit('portal_login', 20), (req: WebsiteAuthedReq, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const lockKey = `${req.ip || 'local'}:${email}`;
    const lock = loginFailures.get(lockKey);
    if (lock && lock.lockUntil > Date.now()) {
      res.status(429).json({
        error: 'Account temporarily locked due to multiple failed attempts. Please try again later.',
        errorCode: 'ACCOUNT_LOCKED',
        retryAfterSeconds: Math.ceil((lock.lockUntil - Date.now()) / 1000),
      });
      return;
    }

    const result = authStore.authenticate(email, password, req.ip);
    if (!result) {
      const cfg = store.getSettings().authSettings;
      const nextCount = (lock?.count ?? 0) + 1;
      const shouldLock = nextCount >= Math.max(3, cfg.lockoutAttempts);
      loginFailures.set(lockKey, {
        count: shouldLock ? 0 : nextCount,
        lockUntil: shouldLock ? Date.now() + Math.max(1, cfg.lockoutWindowMinutes) * 60_000 : 0,
      });
      res.status(401).json({
        error: shouldLock
          ? 'Too many failed login attempts. Access temporarily locked.'
          : 'Invalid email or password.',
        errorCode: shouldLock ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
      });
      return;
    }

    loginFailures.delete(lockKey);
    res.json({
      token: result.token,
      user: result.actor,
      permissions: ems.accessControl.getPermissionsForRole(result.actor.role),
    });
  });

  router.post('/auth/portal/register', rateLimit('portal_register', 10), (req, res) => {
    const cfg = store.getSettings().authSettings;
    if (!cfg.registrationEnabled) {
      res.status(403).json({ error: 'Public registration is currently disabled by administrator policy.' });
      return;
    }
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const name = String(req.body?.name ?? '').trim();
    const password = String(req.body?.password ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(422).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 10) {
      res.status(422).json({ error: 'Password must be at least 10 characters long.' });
      return;
    }
    try {
      // Self-registered accounts always receive the lowest-privilege `viewer` role
      const user = authStore.createUser({ email, name, role: 'viewer', password });
      const smtpConfigured = Boolean(ems.envManager.getRawValue('SMTP_HOST'));
      res.status(201).json({
        user,
        emailVerificationRequired: cfg.requireEmailVerification,
        verificationEmailSent: false,
        notice: smtpConfigured
          ? 'Account created. Verification email dispatch pending SMTP check.'
          : 'Account created with viewer access. Configure SMTP credentials to send automated verification emails.',
      });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to register account.' });
    }
  });

  router.post('/auth/portal/forgot-password', rateLimit('portal_forgot', 8), (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(422).json({ error: 'Please provide a valid email address.' });
      return;
    }
    authStore.requestPasswordReset(email);
    const smtpConfigured = Boolean(ems.envManager.getRawValue('SMTP_HOST'));
    // Always return generic non-enumerating message
    res.json({
      accepted: true,
      emailDelivered: false,
      notice: smtpConfigured
        ? 'If an account matches that address, reset instructions are queued.'
        : 'Password reset email delivery requires configured SMTP credentials. Contact your platform administrator for immediate recovery.',
    });
  });

  router.post('/auth/portal/logout', (req, res) => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      authStore.revokeToken(header.slice('Bearer '.length).trim());
    }
    res.json({ loggedOut: true });
  });

  // =========================================================================
  // 3. SEO ENGINE API (`/api/v1/seo/*`)
  // =========================================================================
  router.get('/seo/meta/:slug', (req, res) => {
    const lang: Lang = req.query.lang === 'en' ? 'en' : 'ar';
    res.json(store.buildPageMeta(String(req.params.slug), lang, baseUrlFromReq(req)));
  });

  router.get('/seo/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(store.generateSitemapXml(baseUrlFromReq(req)));
  });

  router.get('/seo/sitemap-index.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(store.generateSitemapIndexXml(baseUrlFromReq(req)));
  });

  router.get('/seo/robots.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(store.getState().seo.robotsTxt);
  });

  router.get('/seo/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json({ seo: store.getState().seo, redirects: store.getState().redirects });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.put('/seo/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      res.json({ seo: store.updateSeoSettings(req.body ?? {}, req.actor!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.get('/seo/audit', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json(store.runSeoAudit());
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.get('/seo/redirects', (_req, res) => {
    res.json({ redirects: store.getState().redirects.filter((r) => r.enabled) });
  });

  router.post('/seo/redirects', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const rule = store.addRedirect(
        {
          fromPath: String(req.body?.fromPath ?? ''),
          toPath: String(req.body?.toPath ?? ''),
          statusCode: req.body?.statusCode === 302 ? 302 : 301,
        },
        req.actor!
      );
      res.status(201).json({ redirect: rule });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.delete('/seo/redirects/:id', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const deleted = store.deleteRedirect(String(req.params.id), req.actor!);
      res.json({ deleted });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // 4. VISITOR ANALYTICS & CONSENT API (`/api/v1/analytics/*`, `/api/v1/consent/*`)
  // =========================================================================
  router.get('/consent/config', (_req, res) => {
    const analytics = store.getState().analytics;
    const adsense = store.getState().adsense;
    res.json({
      essential: true,
      analyticsAvailable: analytics.firstPartyEnabled,
      advertisingAvailable: adsense.enabled && adsense.accountApprovalStatus === 'verified',
      respectDoNotTrack: analytics.respectDoNotTrack,
      privacyPolicyUrl: '/privacy',
      cookiePolicyUrl: '/cookies',
    });
  });

  router.post('/consent/preferences', rateLimit('consent', 30), (req, res) => {
    const analytics = Boolean(req.body?.analytics);
    const advertising = Boolean(req.body?.advertising);
    const record = store.recordConsent({ ip: req.ip, analytics, advertising });
    res.json({
      id: record.id,
      essential: true,
      analytics,
      advertising,
      updatedAt: record.recorded_at,
    });
  });

  router.post('/analytics/events', rateLimit('analytics', 120), (req, res) => {
    const rawType = String(req.body?.type ?? 'page_view') as AnalyticsEventType;
    if (!VALID_EVENT_TYPES.has(rawType)) {
      res.status(422).json({ error: 'Invalid analytics event type.' });
      return;
    }
    const dntHeader = req.headers.dnt === '1' || req.body?.dnt === true;
    const outcome = store.recordAnalyticsEvent({
      type: rawType,
      path: String(req.body?.path ?? '/'),
      referrer: typeof req.body?.referrer === 'string' ? req.body.referrer : undefined,
      language: req.body?.language === 'en' ? 'en' : 'ar',
      userAgent: req.headers['user-agent'],
      ip: req.ip,
      dnt: dntHeader,
      consentAnalytics: Boolean(req.body?.consentAnalytics),
      campaign: typeof req.body?.campaign === 'string' ? req.body.campaign : undefined,
      label: typeof req.body?.label === 'string' ? req.body.label : undefined,
      extra: req.body?.extra && typeof req.body.extra === 'object' ? req.body.extra : undefined,
    });
    res.status(outcome.accepted ? 202 : 200).json(outcome);
  });

  router.get('/analytics/dashboard', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json(store.getAnalyticsSummary());
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.put('/analytics/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      res.json({ settings: store.updateAnalyticsSettings(req.body ?? {}, req.actor!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // 5. GOOGLE ADSENSE COMPLIANCE API (`/api/v1/adsense/*`)
  // =========================================================================
  router.get('/adsense/ads.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(store.getState().adsense.adsTxtContent);
  });

  router.post('/adsense/evaluate', (req, res) => {
    const decision = store.evaluateAdPlacements({
      pageType: String(req.body?.pageType ?? 'unknown'),
      path: String(req.body?.path ?? '/'),
      lang: req.body?.lang === 'en' ? 'en' : 'ar',
      device: req.body?.device === 'mobile' ? 'mobile' : req.body?.device === 'tablet' ? 'tablet' : 'desktop',
      consentAdvertising: Boolean(req.body?.consentAdvertising),
      placementId: typeof req.body?.placementId === 'string' ? req.body.placementId : undefined,
    });
    res.json(decision);
  });

  router.get('/adsense/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json({
        adsense: store.getState().adsense,
        diagnostics: store.getAdSenseDiagnostics(),
      });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.put('/adsense/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const adsense = store.updateAdSenseSettings(req.body ?? {}, req.actor!);
      res.json({ adsense, diagnostics: store.getAdSenseDiagnostics() });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.get('/adsense/diagnostics', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json(store.getAdSenseDiagnostics());
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // 6. MAINTENANCE MANAGEMENT API (`/api/v1/maintenance/*`)
  // =========================================================================
  router.get('/maintenance/status', (_req, res) => {
    res.json(store.getMaintenanceState());
  });

  router.put('/maintenance/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:lifecycle');
      res.json({ maintenance: store.updateMaintenanceState(req.body ?? {}, req.actor!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/maintenance/updates', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:lifecycle');
      const status = String(req.body?.status ?? 'monitoring') as 'investigating' | 'in_progress' | 'monitoring' | 'resolved';
      const message = req.body?.message ?? { en: 'Status updated.', ar: 'تم تحديث الحالة.' };
      res.json({ maintenance: store.addMaintenanceUpdate({ status, message }, req.actor!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // =========================================================================
  // 7. WEBSITE MANAGEMENT ADMIN API (`/api/v1/website-management/*`)
  // =========================================================================
  router.get('/website-management/overview', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      const s = store.getState();
      res.json({
        summary: {
          totalPages: s.pages.length,
          publishedPages: store.getPublishedPages().length,
          draftPages: s.pages.filter((p) => p.status === 'draft').length,
          articlesCount: s.articles.length,
          jobsCount: s.jobs.length,
          faqsCount: s.faqs.length,
          errorTemplatesCount: s.errorTemplates.length,
          redirectsCount: s.redirects.length,
          mediaCount: s.media.length,
          contactSubmissionsCount: s.contactSubmissions.length,
          globalMaintenanceActive: s.maintenance.globalActive,
          adsenseStatus: s.adsense.accountApprovalStatus,
        },
        settings: s.settings,
        navigation: s.navigation,
        seoAudit: store.runSeoAudit(),
        analytics: store.getAnalyticsSummary(),
        adsenseDiagnostics: store.getAdSenseDiagnostics(),
        maintenance: s.maintenance,
        auditLog: s.auditLog.slice(0, 60),
        contactSubmissions: s.contactSubmissions.slice(0, 40),
      });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.get('/website-management/pages', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json({ pages: store.getState().pages });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.post('/website-management/pages', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const page = store.upsertPage(req.body ?? {}, req.actor!);
      res.status(201).json({ page });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.put('/website-management/pages/:slug', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const page = store.upsertPage({ ...(req.body ?? {}), slug: String(req.params.slug) }, req.actor!);
      res.json({ page });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.post('/website-management/pages/:slug/workflow', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const status = String(req.body?.status ?? 'draft') as ContentStatus;
      if (!VALID_STATUSES.has(status)) {
        res.status(422).json({ error: 'Invalid workflow status.' });
        return;
      }
      const page = store.updatePageWorkflow(String(req.params.slug), status, req.actor!, req.body?.publishAt);
      res.json({ page });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.post('/website-management/pages/:slug/rollback', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const version = Number(req.body?.version);
      const page = store.rollbackPageVersion(String(req.params.slug), version, req.actor!);
      res.json({ page });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.delete('/website-management/pages/:slug', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const deleted = store.deletePage(String(req.params.slug), req.actor!);
      res.json({ deleted });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.get('/website-management/pages/:slug/components', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      const components = store.getPageComponents(String(req.params.slug));
      res.json({ slug: String(req.params.slug), components });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  router.put('/website-management/pages/:slug/components/:componentName', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const componentName = String(req.params.componentName) as RequiredPageComponent;
      const config = req.body?.config && typeof req.body.config === 'object' ? req.body.config : {};
      const content = req.body?.content && typeof req.body.content === 'object' ? req.body.content : {};
      const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : true;
      const components = store.updatePageComponent(
        String(req.params.slug),
        componentName,
        config,
        content,
        enabled,
        req.actor!
      );
      res.json({ slug: String(req.params.slug), components });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.put('/website-management/settings', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      res.json({ settings: store.updateSettings(req.body ?? {}, req.actor!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.put('/website-management/navigation', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      res.json({ navigation: store.updateNavigation(req.body, req.actor!) });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  router.post('/website-management/articles', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const article = store.addArticle(req.body, req.actor!);
      res.status(201).json({ article });
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  router.get('/website-management/error-templates', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:read');
      res.json({ errorTemplates: store.getState().errorTemplates });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  router.get('/website-management/audit', requireAdmin, (req: WebsiteAuthedReq, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'history:read');
      res.json({ auditLog: store.getState().auditLog });
    } catch (err) {
      res.status(403).json({ error: (err as Error).message });
    }
  });

  return router;
}
