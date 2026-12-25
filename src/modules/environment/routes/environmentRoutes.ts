import express, { type NextFunction, type Request, type Response } from 'express';
import type { AccessRole, ActorContext } from '../../../core/environment/types.ts';
import type { EnvironmentManagementSystem } from '../../../core/environment/EnvironmentManagementSystem.ts';
import type { EmsAuthStore } from '../authStore.ts';
import {
  assertEnvKey,
  assertEnvironmentProfile,
  assertServiceId,
  assertString,
  parseLogCategory,
  parseLogLevel,
} from '../validators/requestValidators.ts';

interface AuthenticatedRequest extends Request {
  actor?: ActorContext;
}

/**
 * Simple in-memory sliding-window rate limiter protecting auth and mutation endpoints.
 */
function createRateLimiter(windowMs: number, maxRequests: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || 'local';
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait and try again.', errorCode: 'RATE_LIMITED' });
      return;
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}

function handleError(res: Response, error: unknown) {
  const err = error as Error & { statusCode?: number; code?: string };
  const status = err?.statusCode ?? 400;
  res.status(status).json({
    error: err?.message || 'Request failed.',
    errorCode: err?.code ?? 'REQUEST_ERROR',
  });
}

export function createEnvironmentRouter(ems: EnvironmentManagementSystem, authStore: EmsAuthStore): express.Router {
  const router = express.Router();
  const authLimiter = createRateLimiter(60_000, 30);
  const mutationLimiter = createRateLimiter(60_000, 120);

  // Public auth status & summary count (no secrets, no variable values)
  router.get('/auth/status', (_req, res) => {
    const snap = ems.envManager.getCurrentSnapshot();
    res.json({
      setupRequired: authStore.isSetupRequired(),
      envPasscodeConfigured: authStore.isEnvPasscodeConfigured(),
      summary: {
        totalServices: ems.registry.getAll().length,
        totalVariables: Object.keys(snap.values).length,
        environment: ems.envManager.getEnvironment(),
      },
    });
  });

  router.post('/auth/setup', authLimiter, (req, res) => {
    try {
      const email = assertString(req.body?.email, 'email', 160);
      const name = typeof req.body?.name === 'string' ? req.body.name : 'Administrator';
      const password = assertString(req.body?.password, 'password', 128);
      const result = authStore.claimInitialAdmin(email, name, password);
      ems.logger.info('authentication', `Initial administrator claimed: ${result.actor.email}`, 'security', undefined, result.actor.email);
      res.status(201).json({
        token: result.token,
        user: result.actor,
        permissions: ems.accessControl.getPermissionsForRole(result.actor.role),
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/login', authLimiter, (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email : 'admin@platform.local';
      const password = assertString(req.body?.password, 'password', 128);
      const mfaCode = typeof req.body?.mfaCode === 'string' ? req.body.mfaCode : undefined;
      const result = authStore.authenticate(email, password, req.ip, mfaCode);
      if (!result) {
        ems.logger.warn('authentication', `Failed sign-in attempt for ${email.slice(0, 64)}`, 'security');
        res.status(401).json({ error: 'Invalid credentials.', errorCode: 'UNAUTHORIZED' });
        return;
      }
      const consentDevice = req.body?.deviceConsent !== false;
      const deviceId = authStore.registerDevice({
        userId: result.actor.id,
        userAgent: String(req.headers['user-agent'] || ''),
        ip: req.ip,
        consentGranted: consentDevice,
      });
      ems.logger.info('authentication', `Administrator signed in: ${result.actor.email}`, 'security', undefined, result.actor.email);
      res.setHeader(
        'Set-Cookie',
        `stratum_session=${encodeURIComponent(result.token)}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${8 * 3600}`
      );
      res.json({
        token: result.token,
        user: result.actor,
        redirectPath: result.redirectPath,
        deviceId,
        permissions: ems.accessControl.getPermissionsForRole(result.actor.role),
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/logout', (req, res) => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Bearer ')) {
      authStore.revokeToken(header.slice('Bearer '.length).trim());
    }
    res.setHeader('Set-Cookie', 'stratum_session=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0');
    res.json({ loggedOut: true });
  });

  // Protected route middleware (supports Bearer token or HttpOnly session cookie)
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
    const token =
      header && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : cookieToken
          ? decodeURIComponent(cookieToken)
          : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required.', errorCode: 'UNAUTHORIZED' });
      return;
    }
    const actor = authStore.verifyToken(token);
    if (!actor) {
      res.status(401).json({ error: 'Session expired or invalid.', errorCode: 'UNAUTHORIZED' });
      return;
    }
    req.actor = actor;
    next();
  };

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.actor!;
    res.json({
      user: actor,
      redirectPath: authStore.resolveDashboardRoute(actor.role),
      permissions: ems.accessControl.getPermissionsForRole(actor.role),
    });
  });

  router.post('/auth/mfa/enroll', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const enrolled = authStore.enrollMfa(req.actor!.id, req.actor!.email);
      res.json(enrolled);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/mfa/verify', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const code = assertString(req.body?.code, 'code', 16);
      const ok = authStore.verifyAndEnableMfa(req.actor!.id, code);
      if (!ok) {
        res.status(400).json({ error: 'Invalid TOTP verification code.', errorCode: 'INVALID_MFA_CODE' });
        return;
      }
      res.json({ mfaEnabled: true });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/mfa/disable', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      authStore.disableMfa(req.actor!.id);
      res.json({ mfaEnabled: false });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/auth/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const all = ems.accessControl.can(req.actor!, 'rbac:manage');
      res.json({
        sessions: authStore.listSessions(all ? undefined : req.actor!.id),
        devices: authStore.listDevices(all ? undefined : req.actor!.id),
      });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/sessions/revoke-all', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const targetUserId =
        typeof req.body?.userId === 'string' && ems.accessControl.can(req.actor!, 'rbac:manage')
          ? req.body.userId
          : req.actor!.id;
      const count = authStore.revokeAllUserSessions(targetUserId);
      res.json({ revokedCount: count, userId: targetUserId });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/devices/:id/revoke', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const ok = authStore.revokeDevice(String(req.params.id));
      res.json({ revoked: ok });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/auth/users', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'secret:read_metadata');
      res.json({ users: authStore.listUsers(), roleMatrix: ems.accessControl.getRoleMatrix() });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/auth/users', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:unregister'); // super_admin only
      const email = assertString(req.body?.email, 'email', 160);
      const name = assertString(req.body?.name, 'name', 80);
      const password = assertString(req.body?.password, 'password', 128);
      const role = assertString(req.body?.role, 'role', 32) as AccessRole;
      const user = authStore.createUser({ email, name, role, password });
      ems.logger.info('authorization_rbac', `Provisioned user ${user.email} (${user.role})`, 'security', undefined, req.actor!.email);
      res.status(201).json({ user });
    } catch (error) {
      handleError(res, error);
    }
  });

  // ── EMS Protected Endpoints ──────────────────────────────────────────────
  router.get('/ems/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const overview = ems.getOverviewMetrics(req.actor!);
      const validation = ems.validateConfiguration(req.actor!);
      const snapshots = ems.envManager.snapshots.listMetadata().slice(0, 10);
      res.json({ overview, validation, snapshots });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/profile', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
    try {
      const profile = assertEnvironmentProfile(req.body?.environment);
      const result = ems.switchEnvironmentProfile(profile, req.actor!);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/reload', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'env:write');
      const { snapshot, report } = ems.envManager.reload('Administrator reload');
      res.json({ snapshotVersion: snapshot.version, checksum: snapshot.checksum, report });
    } catch (error) {
      handleError(res, error);
    }
  });

  // Variables
  router.get('/ems/variables', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const variables = ems.getAllVariables(req.actor!);
      const validation = ems.validateConfiguration(req.actor!);
      res.json({ variables, validation });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/variables', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const key = assertEnvKey(req.body?.key);
      const value = assertString(req.body?.value ?? '', 'value', 4096);
      const section = typeof req.body?.section === 'string' ? req.body.section.slice(0, 80) : undefined;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : 'Created variable';
      const result = await ems.addVariable({ key, value, section, reason }, req.actor!);
      res.status(result.success ? 201 : 400).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.put('/ems/variables/:key', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const key = assertEnvKey(req.params.key);
      const value = assertString(req.body?.value ?? '', 'value', 4096);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : 'Updated variable';
      const restartService = Boolean(req.body?.restartService);
      const result = await ems.updateVariable({ key, value, reason, restartService }, req.actor!);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.delete('/ems/variables/:key', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const key = assertEnvKey(req.params.key);
      const confirm = Boolean(req.body?.confirm ?? req.query.confirm === 'true');
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : 'Deleted variable';
      const result = await ems.deleteVariable({ key, reason, confirm }, req.actor!);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Services
  router.get('/ems/services', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const services = ems.getAllServices(req.actor!);
      res.json({ services });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/ems/services/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const detail = ems.getServiceDetail(id, req.actor!);
      if (!detail) {
        res.status(404).json({ error: `Service "${id}" not found.` });
        return;
      }
      res.json(detail);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/open', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const result = await ems.openService(id, req.actor!);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/close', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const result = await ems.closeService(id, req.actor!);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/restart', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const result = await ems.restartService(id, req.actor!);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/test', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const results = await ems.testService(id, req.actor!);
      res.json({ serviceId: id, results });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/health', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const report = await ems.checkServiceHealth(id, req.actor!);
      res.json({ report });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/ems/services/:id/diagnostics', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const id = assertServiceId(req.params.id);
      const diagnostics = await ems.diagnoseService(id, req.actor!);
      res.json({ diagnostics });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/maintenance', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:maintenance');
      const id = assertServiceId(req.params.id);
      const active = Boolean(req.body?.active);
      const reasonEn = typeof req.body?.reasonEn === 'string' ? req.body.reasonEn.slice(0, 200) : 'Maintenance toggle';
      const reasonAr = typeof req.body?.reasonAr === 'string' ? req.body.reasonAr.slice(0, 200) : 'تبديل وضع الصيانة';
      const result = ems.lifecycleManager.setServiceMaintenance(id, active, req.actor!, reasonEn, reasonAr);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/services/:id/recover', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      ems.accessControl.assertPermission(req.actor!, 'service:lifecycle');
      const id = assertServiceId(req.params.id);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : 'Manual recovery check';
      const result = await ems.lifecycleManager.handleFailureWithRecovery(id, reason, req.actor!);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Batch Testing & Test History
  router.post('/ems/testing/batch', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const requested = Array.isArray(req.body?.serviceIds)
        ? req.body.serviceIds.map((id: unknown) => assertServiceId(id)).slice(0, 75)
        : ems.registry.getAll().map((s) => s.id);
      const results = await ems.testServices(requested, req.actor!);
      res.json({ testedCount: Object.keys(results).length, results });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/ems/testing/history', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
      const history = ems.getTestHistory(req.actor!, serviceId, 300);
      res.json({ history });
    } catch (error) {
      handleError(res, error);
    }
  });

  // Dependencies & Lifecycle Events
  router.get('/ems/dependencies', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json(ems.getDependencyOverview(req.actor!));
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/ems/lifecycle/events', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
      res.json({ events: ems.getLifecycleEvents(req.actor!, serviceId) });
    } catch (error) {
      handleError(res, error);
    }
  });

  // History & Backups
  router.get('/ems/history', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const key = typeof req.query.key === 'string' ? req.query.key : undefined;
      const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
      const history = ems.getHistory(req.actor!, { key, serviceId, limit: 250 });
      res.json({ history });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.get('/ems/backups', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json({ backups: ems.listBackups(req.actor!) });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/backups', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : 'Manual backup';
      const backup = ems.createManualBackup(reason, req.actor!);
      res.status(201).json({ backup });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/backups/:id/rollback', requireAuth, mutationLimiter, (req: AuthenticatedRequest, res) => {
    try {
      const id = assertString(req.params.id, 'backupId', 80);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : `Rollback to ${id}`;
      const result = ems.rollbackToBackup(id, req.actor!, reason);
      res.json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Import & Safe Export (never exports secret values)
  router.get('/ems/export', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const format = req.query.format === 'env' ? 'env' : 'json';
      if (format === 'env') {
        res.type('text/plain').send(ems.exportConfigEnvExample(req.actor!));
        return;
      }
      res.json(ems.exportConfigJson(req.actor!));
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/import', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const content = assertString(req.body?.content, 'content', 120_000);
      const format = req.body?.format === 'env' ? 'env' : 'json';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 240) : 'Imported configuration';
      const result = await ems.importConfiguration({ content, format, reason }, req.actor!);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  // Logs
  router.get('/ems/logs', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const serviceId = typeof req.query.serviceId === 'string' ? req.query.serviceId : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const logs = ems.getLogs(req.actor!, {
        serviceId,
        level: parseLogLevel(req.query.level),
        category: parseLogCategory(req.query.category),
        search,
        limit: 250,
      });
      res.json({ logs });
    } catch (error) {
      handleError(res, error);
    }
  });

  // Secrets & Security
  router.get('/ems/secrets', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const secrets = ems.getSecretInventory(req.actor!);
      res.json({ secrets, roleMatrix: ems.accessControl.getRoleMatrix() });
    } catch (error) {
      handleError(res, error);
    }
  });

  router.post('/ems/secrets/:key/rotate', requireAuth, mutationLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const key = assertEnvKey(req.params.key);
      const result = await ems.rotateSecret(key, req.actor!);
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      handleError(res, error);
    }
  });

  return router;
}
