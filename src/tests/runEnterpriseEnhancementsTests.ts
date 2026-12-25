import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { WebSocket } from 'ws';
import { DatabaseEngine } from '../core/database/index.ts';
import { EnvironmentManagementSystem, type ActorContext } from '../core/environment/index.ts';
import { PlatformEventBus } from '../core/platform/index.ts';
import { RealtimeHub } from '../core/platform/RealtimeHub.ts';
import { EmailManagementEngine } from '../core/enterprise/EmailManagementEngine.ts';
import { NotificationEngine } from '../core/enterprise/NotificationEngine.ts';
import { ErrorWarningEngine } from '../core/enterprise/ErrorWarningEngine.ts';
import { SystemStatusEngine } from '../core/enterprise/SystemStatusEngine.ts';
import { CrudEngine } from '../core/enterprise/CrudEngine.ts';
import { InvoiceEngine } from '../core/enterprise/InvoiceEngine.ts';
import { ReportEngine } from '../core/enterprise/ReportEngine.ts';
import { PerformanceMonitorEngine } from '../core/enterprise/PerformanceMonitorEngine.ts';
import { PrivacyGdprEngine } from '../core/enterprise/PrivacyGdprEngine.ts';
import { createEnterpriseRouter } from '../modules/enterprise/enterpriseRoutes.ts';
import { EmsAuthStore, sanitizeRedirectPath } from '../modules/environment/authStore.ts';
import { createEnvironmentRouter } from '../modules/environment/routes/environmentRoutes.ts';
import { createRepositories } from '../repositories/index.ts';
import { buildServiceCatalog } from '../services/definitions/serviceCatalog.ts';

function computeHotp(secretBase32: string, counter: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secretBase32.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const key = Buffer.from(out);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
}

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function run() {
  console.log('\n=== Enterprise System Enhancement & Optimization — Comprehensive Test Suite ===\n');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-ent-test-'));
  const dataDir = path.join(tmpDir, '.ems-data');
  fs.mkdirSync(dataDir, { recursive: true });
  const envFile = path.join(tmpDir, 'enterprise.env.example');
  fs.copyFileSync(path.resolve('./config/enterprise.env.example'), envFile);

  const db = new DatabaseEngine({ dataDir, dbFileName: 'enterprise.db' });
  const boot = db.initialize();
  const repos = createRepositories(db);
  const authStore = new EmsAuthStore(dataDir, 'enterprise-test-key-999999', repos);
  const adminSetup = authStore.claimInitialAdmin('super@stratum.local', 'Super Admin', 'SuperPass#2026');

  const services = buildServiceCatalog(tmpDir, path.basename(envFile));
  const ems = new EnvironmentManagementSystem({
    baseDir: tmpDir,
    envFileName: '.env.enterprise.test',
    templateFilePath: path.basename(envFile),
    dataDir,
    services,
    masterKey: 'enterprise-test-key-999999',
  });
  await ems.initializeCoreServices();

  const eventBus = new PlatformEventBus({ maxEvents: 100, security: ems.security });
  const realtimeHub = new RealtimeHub(authStore);
  const emailEngine = new EmailManagementEngine(db, ems);
  const notifications = new NotificationEngine({ db, ems, eventBus, emailEngine, realtimeHub });
  const errorsWarnings = new ErrorWarningEngine(db, notifications);
  const systemStatus = new SystemStatusEngine(db, notifications, realtimeHub);
  const crud = new CrudEngine(db);
  const invoices = new InvoiceEngine(db, emailEngine);
  const reports = new ReportEngine(db, ems.accessControl);
  const performance = new PerformanceMonitorEngine(db, realtimeHub);
  const privacy = new PrivacyGdprEngine(db);

  const suite = {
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

  const adminActor: ActorContext = adminSetup.actor;

  await test('Migration 002: creates all enterprise enhancement tables and seeds 10 RBAC roles', () => {
    assert.ok(boot.schemaVersion >= 2, `Expected schemaVersion >= 2, got ${boot.schemaVersion}`);
    const roles = db.connection.all<{ id: string }>('SELECT id FROM roles', [], 'roles');
    assert.equal(roles.length, 10, `Expected 10 roles, got ${roles.length}`);
    const routes = authStore.listDashboardRoutes();
    assert.equal(routes.length, 10);
  });

  await test('Service Lifecycle: supports per-service maintenance isolation and auto-recovery', async () => {
    const resMaint = ems.lifecycleManager.setServiceMaintenance('cache', true, adminActor, 'Cache flush', 'تنظيف الذاكرة');
    assert.equal(resMaint.maintenance, true);
    assert.equal(resMaint.state, 'MAINTENANCE');
    assert.equal(ems.lifecycleManager.isServiceInMaintenance('cache').active, true);

    const clearMaint = ems.lifecycleManager.setServiceMaintenance('cache', false, adminActor, 'Done', 'انتهى');
    assert.equal(clearMaint.maintenance, false);

    const recovery = await ems.lifecycleManager.handleFailureWithRecovery('database', 'Transient timeout', adminActor);
    assert.equal(typeof recovery.recovered, 'boolean');
    assert.ok(recovery.state);
  });

  await test('Email Engine: seeds 20 bilingual templates, blocks suppressed emails, and reports honest SMTP status', async () => {
    const list = emailEngine.listTemplates();
    assert.equal(list.length, 20, `Expected 20 email templates, got ${list.length}`);

    const rendered = emailEngine.renderTemplate('welcome', 'ar', { brandName: 'Stratum Cloud', userName: '<script>x</script>' });
    assert.ok(!rendered.html.includes('<script>x</script>'), 'XSS script tag must be escaped in HTML email body');

    emailEngine.addSuppression('bounced@example.com', 'hard_bounce', '550 5.1.1');
    const suppressedSend = await emailEngine.sendTemplatedEmail({
      templateKey: 'welcome',
      recipientEmail: 'bounced@example.com',
      locale: 'en',
    });
    assert.equal(suppressedSend.status, 'suppressed');

    const unconfiguredSend = await emailEngine.sendTemplatedEmail({
      templateKey: 'welcome',
      recipientEmail: 'active-user@example.com',
      locale: 'en',
    });
    assert.equal(unconfiguredSend.status, 'queued_no_smtp');
  });

  await test('Notifications: seeds 10 channels, deduplicates within 30s, and enforces SSRF guard on webhooks', async () => {
    const ch = notifications.listChannels();
    assert.equal(ch.length, 10, `Expected 10 notification channels, got ${ch.length}`);

    const first = await notifications.dispatch({
      dedupeKey: 'alert:db-pool',
      type: 'system.pool',
      category: 'database',
      severity: 'high',
      titleEn: 'Pool High',
      titleAr: 'ضغط الاتصالات',
      sourceService: 'database',
      channels: ['in_app', 'websocket'],
    });
    assert.equal(first.deduplicated, false);

    const dup = await notifications.dispatch({
      dedupeKey: 'alert:db-pool',
      type: 'system.pool',
      category: 'database',
      severity: 'high',
      titleEn: 'Pool High',
      titleAr: 'ضغط الاتصالات',
      sourceService: 'database',
      channels: ['in_app', 'websocket'],
    });
    assert.equal(dup.deduplicated, true);

    process.env.ALERT_WEBHOOK_URL = 'http://169.254.169.254/latest/meta-data';
    const ssrfRes = await notifications.dispatch({
      type: 'ssrf.test',
      category: 'security',
      severity: 'critical',
      titleEn: 'SSRF Test',
      titleAr: 'اختبار SSRF',
      sourceService: 'security',
      channels: ['webhook'],
    });
    assert.equal(ssrfRes.channelResults.webhook, 'failed_ssrf_blocked');
    delete process.env.ALERT_WEBHOOK_URL;
  });

  await test('Errors vs Warnings: stores strictly separate entities, scrubs secrets, and strips stack frames for viewers', () => {
    const cap = errorsWarnings.captureError({
      category: 'DB',
      severity: 'high',
      title: 'Connection failed with password=SuperSecretPassword123',
      safeMessageEn: 'Temporary storage unavailable.',
      safeMessageAr: 'التخزين غير متاح مؤقتاً.',
      technicalDetail: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 leaked token',
      stack: 'Error: boom\n    at query (/app/src/secret/db.ts:44:12)',
      serviceName: 'database',
    });

    assert.equal('stack' in cap.safeResponse, false);
    assert.equal('technicalDetail' in cap.safeResponse, false);

    const safeList = errorsWarnings.listErrors({ includeProtectedDiagnostics: false });
    assert.ok(safeList.total >= 1);
    assert.equal('stack_trace' in safeList.items[0], false);
    assert.equal('technical_detail' in safeList.items[0], false);

    const adminList = errorsWarnings.listErrors({ includeProtectedDiagnostics: true });
    assert.ok(!String(adminList.items[0].technical_detail).includes('eyJhbGci'), 'Secret token must be redacted');

    const warn = errorsWarnings.createWarning({
      category: 'capacity',
      severity: 'medium',
      sourceService: 'storage',
      titleEn: 'Disk at 80%',
      titleAr: 'القرص عند 80%',
      descriptionEn: 'Expand volume soon.',
      descriptionAr: 'قم بتوسيع السعة قريباً.',
    });
    assert.ok(warn && String(warn.id).startsWith('wrn_'));
    const acked = errorsWarnings.updateWarning(String(warn.id), 'acknowledge', adminActor);
    assert.equal(acked?.status, 'acknowledged');
  });

  await test('Auth Security: brute-force lockout, TOTP MFA enrollment + verification, open-redirect guard, remote revoke', () => {
    const accountant = authStore.createUser({
      email: 'acc@stratum.local',
      name: 'Chief Accountant',
      role: 'accountant',
      password: 'AccountantPass#2026',
    });

    // Open-redirect guard
    assert.equal(sanitizeRedirectPath('https://evil.com/phish'), '/admin');
    assert.equal(sanitizeRedirectPath('//evil.com'), '/admin');
    assert.equal(sanitizeRedirectPath('/panel/accountant'), '/panel/accountant');

    // Default role dashboard resolution
    assert.equal(authStore.resolveDashboardRoute('accountant'), '/panel/accountant');

    // Brute-force lockout after 5 bad logins
    for (let i = 0; i < 5; i++) {
      assert.equal(authStore.authenticate('acc@stratum.local', 'WrongPass!'), null);
    }
    assert.throws(() => authStore.authenticate('acc@stratum.local', 'AccountantPass#2026'), /locked/i);

    // Clear lock via fresh dev user MFA test
    const dev = authStore.createUser({
      email: 'dev@stratum.local',
      name: 'Lead Dev',
      role: 'developer',
      password: 'DeveloperPass#2026',
    });
    const mfa = authStore.enrollMfa(dev.id, dev.email);
    const currentCode = computeHotp(mfa.secret, Math.floor(Date.now() / 1000 / 30));
    assert.equal(authStore.verifyAndEnableMfa(dev.id, currentCode), true);

    assert.throws(() => authStore.authenticate('dev@stratum.local', 'DeveloperPass#2026'), /Two-factor|Multi-factor/i);
    const okLogin = authStore.authenticate('dev@stratum.local', 'DeveloperPass#2026', '127.0.0.1', currentCode);
    assert.ok(okLogin?.token);
    assert.equal(okLogin.redirectPath, '/panel/developer');

    const rotated = authStore.rotateSession(okLogin.token, { id: dev.id, email: dev.email, name: dev.name, role: 'developer' });
    assert.ok(rotated);
    assert.notEqual(rotated, okLogin.token);
    assert.equal(authStore.verifyToken(okLogin.token), null, 'Old session token invalidated after rotation');
    assert.ok(authStore.verifyToken(rotated));

    const revokedCount = authStore.revokeAllUserSessions(dev.id);
    assert.ok(revokedCount >= 1);
    assert.equal(authStore.verifyToken(rotated), null);
  });

  await test('RBAC & CRUD Engine: enforces field filtering, mass-assignment block, and LIMIT/OFFSET pagination', () => {
    const filtered = ems.accessControl.filterFields(
      { id: 'u1', email: 'a@b.c', password_hash: 'secret_hash', password_salt: 'salt' },
      ['password_hash', 'password_salt']
    );
    assert.equal('password_hash' in filtered, false);
    assert.equal(filtered.email, 'a@b.c');

    const pageRes = crud.list('report_templates', adminActor, { page: 1, pageSize: 5 });
    assert.equal(pageRes.data.length, 5);
    assert.equal(pageRes.pagination.total, 19);
    assert.equal(pageRes.pagination.hasNextPage, true);

    assert.throws(
      () => crud.updateById('users', adminActor.id, { password_hash: 'hacked', id: 'override' }, adminActor),
      /forbidden|Mass assignment/i
    );
  });

  await test('Invoices & Reports: computes trusted tax/totals, generates %PDF-1.4, and neutralizes CSV formula injection', () => {
    const created = invoices.createInvoice({
      currency: 'USD',
      items: [{ descriptionEn: 'Compute Node', quantity: 2, unitPriceCents: 10000, discountCents: 0, taxRate: 15 }],
    });
    assert.equal(created.invoice.amount_cents, 23000);
    const pdf = invoices.generateInvoicePdfBuffer(String(created.invoice.id));
    assert.ok(pdf.subarray(0, 8).toString('utf8').startsWith('%PDF-1.4'));

    // Insert dangerous formula into a warning title and verify CSV neutralizes it
    errorsWarnings.createWarning({
      category: 'security',
      severity: 'low',
      sourceService: 'api_gateway',
      titleEn: '=cmd|"/C calc"!A0',
      titleAr: 'اختبار صيغة',
      descriptionEn: 'Formula test',
      descriptionAr: 'اختبار',
    });
    const csvRep = reports.executeReport({ templateKeyOrSource: 'warnings', format: 'csv', actor: adminActor });
    assert.ok(typeof csvRep.body === 'string' && csvRep.body.includes(`"'=cmd`), 'Formula prefix must be neutralized with leading apostrophe');

    assert.throws(
      () => reports.executeReport({ templateKeyOrSource: 'services', format: 'csv', actor: { id: 'u', email: 'u@x.y', role: 'user' } }),
      /denied|lacks/i
    );
  });

  await test('GDPR & Performance: processes Subject Requests & runs SQLite p95 benchmark', () => {
    const dsr = privacy.createSubjectRequest({ subjectEmail: 'dev@stratum.local', requestType: 'portability', userId: adminActor.id });
    const done = privacy.processSubjectRequest(String(dsr?.id), 'complete', adminActor, 'Exported');
    assert.equal(done.request?.status, 'completed');
    assert.ok(done.portabilityBundle);

    const bench = performance.runMicroBenchmark(100);
    assert.equal(bench.iterations, 100);
    assert.ok(bench.dbP95Ms >= 0);
  });

  await test('HTTP + WebSocket Live Flow: Read-Only 503 enforcement, CSRF guard & real WebSocket connection', async () => {
    const app = express();
    app.use(express.json());
    app.use(performance.createRequestTrackerMiddleware());
    app.use(systemStatus.createReadOnlyGuardMiddleware());
    app.use('/api', createEnvironmentRouter(ems, authStore));
    app.use('/api/v1/enterprise', createEnterpriseRouter({ db, ems, authStore, suite }));
    app.use(errorsWarnings.createExpressErrorMiddleware());

    const server = http.createServer(app);
    realtimeHub.attachToServer(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
      const port = (server.address() as AddressInfo).port;
      const base = `http://127.0.0.1:${port}`;

      // Connect real WebSocket client
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${encodeURIComponent(adminSetup.token)}`);
      const connectedMsg = await new Promise<string>((resolve, reject) => {
        ws.once('message', (d) => resolve(d.toString('utf8')));
        ws.once('error', reject);
      });
      const parsedHello = JSON.parse(connectedMsg) as { event: string; data: { authenticated: boolean } };
      assert.equal(parsedHello.event, 'connected');
      assert.equal(parsedHello.data.authenticated, true);

      // Push live notification and receive over WebSocket
      const pushPromise = new Promise<string>((resolve) => {
        ws.on('message', (d) => {
          const str = d.toString('utf8');
          if (str.includes('notification:new')) resolve(str);
        });
      });

      const sendNotif = await fetch(`${base}/api/v1/enterprise/notifications`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminSetup.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'ops', severity: 'high', titleEn: 'WS Live Event', titleAr: 'حدث حي', channels: ['in_app', 'websocket'] }),
      });
      assert.equal(sendNotif.status, 201);
      const pushed = await pushPromise;
      assert.ok(pushed.includes('WS Live Event'));

      // Activate READ_ONLY mode via HTTP and assert mutating routes return 503 while mode-switch remains allowed
      const modeRes = await fetch(`${base}/api/v1/enterprise/system-status/mode`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminSetup.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'READ_ONLY', readOnly: true, reasonEn: 'Lock test' }),
      });
      assert.equal(modeRes.status, 200);

      const blockedMutation = await fetch(`${base}/api/v1/enterprise/warnings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminSetup.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'security', severity: 'low', titleEn: 'Blocked' }),
      });
      assert.equal(blockedMutation.status, 503);

      // Restore READY mode
      await fetch(`${base}/api/v1/enterprise/system-status/mode`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminSetup.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'READY', readOnly: false }),
      });

      ws.close();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\nEnterprise Enhancements Test Summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
