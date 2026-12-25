import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { DatabaseEngine } from '../core/database/index.ts';
import { REQUIRED_PAGE_COMPONENTS } from '../core/page/PageSchema.ts';
import { EnvironmentManagementSystem, type ActorContext } from '../core/environment/index.ts';
import { ApiGateway, PlatformEventBus, ServiceHttpClient } from '../core/platform/index.ts';
import { EmsAuthStore } from '../modules/environment/authStore.ts';
import { createEnvironmentRouter } from '../modules/environment/routes/environmentRoutes.ts';
import { WebsiteStore } from '../modules/website/WebsiteStore.ts';
import { createWebsiteApiRouter } from '../modules/website/routes/websiteRoutes.ts';
import { createRepositories } from '../repositories/index.ts';
import { buildServiceApps } from './helpers.ts';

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
  console.log('\n=== Enterprise SQLite Database Engine & E2E Data Flow — Test Suite ===\n');

  const workspaceRoot = path.resolve('.');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-sqlite-test-'));
  const dataDir = path.join(tmpDir, '.ems-data');
  fs.mkdirSync(dataDir, { recursive: true });

  const envTemplate = path.join(tmpDir, 'enterprise.env.example');
  fs.copyFileSync(path.join(workspaceRoot, 'config/enterprise.env.example'), envTemplate);

  let engine = new DatabaseEngine({ dataDir, dbFileName: 'platform.db' });
  const boot = engine.initialize();
  let repos = createRepositories(engine);

  const actor: ActorContext = { id: 'usr_test_admin', email: 'admin@stratum.local', role: 'super_admin' };

  await test('Engine: initializes SQLite in WAL mode with foreign keys and >= 68 tables', () => {
    assert.ok(boot.schemaVersion >= 1);
    assert.equal(boot.integrityOk, true);
    const health = engine.getHealth(true);
    assert.equal(health.healthy, true);
    assert.equal(health.journalMode.toLowerCase(), 'wal');
    assert.equal(health.foreignKeysEnabled, true);
    assert.equal(health.integrityOk, true);
    assert.ok(health.tableCount >= 68, `Expected >= 68 tables, got ${health.tableCount}`);
  });

  await test('Seed: populates idempotent default tenant, org_stratum, 5 RBAC roles, and locales', () => {
    const defTenant = repos.tenants.findById('default');
    const defOrg = repos.organizations.findById('org_stratum');
    assert.ok(defTenant, 'Missing default tenant');
    assert.ok(defOrg, 'Missing default organization org_stratum');

    const roles = repos.roles.findAll({ limit: 20 }).items;
    assert.ok(roles.length >= 5, `Expected 5 seeded roles, got ${roles.length}`);

    const perms = repos.permissions.findAll({ limit: 50 }).items;
    assert.ok(perms.length >= 16, `Expected >= 16 permissions, got ${perms.length}`);
  });

  await test('Transactions: commits, rolls back failures, and isolates nested SAVEPOINTs', () => {
    const now = new Date().toISOString();
    repos.tenants.create({
      id: 'ten_tx_outer',
      slug: 'tx-outer',
      name: 'TX Outer',
      name_ar: 'خارجي',
      plan: 'standard',
      status: 'active',
      isolation_mode: 'row_scoped',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });

    assert.throws(() => {
      engine.runInTransaction(() => {
        repos.tenants.create({
          id: 'ten_tx_rolled_back',
          slug: 'tx-rollback',
          name: 'Rolled Back',
          name_ar: 'تراجع',
          plan: 'standard',
          status: 'active',
          isolation_mode: 'row_scoped',
          created_at: now,
          updated_at: now,
          deleted_at: null,
        });
        throw new Error('Intentional outer abort');
      });
    }, /Intentional outer abort/);

    assert.equal(repos.tenants.findById('ten_tx_rolled_back'), null);
    assert.ok(repos.tenants.findById('ten_tx_outer'));

    engine.runInTransaction(() => {
      try {
        engine.runInTransaction(() => {
          repos.tenants.create({
            id: 'ten_tx_inner_fail',
            slug: 'tx-inner-fail',
            name: 'Inner Fail',
            name_ar: 'فشل داخلي',
            plan: 'standard',
            status: 'active',
            isolation_mode: 'row_scoped',
            created_at: now,
            updated_at: now,
            deleted_at: null,
          });
          throw new Error('Inner savepoint fail');
        });
      } catch {
        // Swallowed inner savepoint rollback
      }
      repos.tenants.create({
        id: 'ten_tx_outer_survives',
        slug: 'tx-outer-survives',
        name: 'Outer Survives',
        name_ar: 'نجاح خارجي',
        plan: 'pro',
        status: 'active',
        isolation_mode: 'row_scoped',
        created_at: now,
        updated_at: now,
        deleted_at: null,
      });
    });

    assert.equal(repos.tenants.findById('ten_tx_inner_fail'), null);
    assert.ok(repos.tenants.findById('ten_tx_outer_survives'));
  });

  await test('Security & QueryBuilder: blocks SQL injection, invalid identifiers, sensitive tables, and plaintext secrets', () => {
    assert.throws(() => engine.inspectTable('users; DROP TABLE users;--'), /not available|Invalid/i);
    assert.throws(() => engine.inspectTable('auth_tokens'), /not available/i);
    assert.throws(() => engine.inspectTable('password_reset_tokens'), /not available/i);

    const sessionsPreview = engine.inspectTable('sessions', { limit: 10 });
    for (const row of sessionsPreview.items) {
      assert.equal('token_hash' in row, false);
    }

    const safeSearch = engine.inspectTable('tenants', { search: "' OR '1'='1", limit: 10 });
    assert.equal(safeSearch.items.length, 0);

    assert.throws(
      () => engine.validator.assertNoPlaintextSecrets({ apiKey: 'sk_live_1234567890abcdef1234' }, 'test'),
      /secret|plaintext|sensitive|forbidden/i
    );
    assert.throws(
      () => engine.validator.assertNoPlaintextSecrets({ password: 'my-raw-password' }, 'test'),
      /secret|plaintext|sensitive|forbidden/i
    );
  });

  let websiteStore = new WebsiteStore(dataDir, workspaceRoot, repos);

  await test('8-Component Page Gate: rejects publishing when a mandatory component is disabled in SQLite', () => {
    const page = websiteStore.upsertPage(
      {
        slug: 'gate-test-page',
        title: { en: 'Gate Test', ar: 'اختبار البوابة' },
        description: { en: 'Verify 8-component DB gate', ar: 'التحقق من البنية' },
        status: 'draft',
      },
      actor
    );

    const comps = websiteStore.getPageComponents(page.slug);
    assert.deepEqual(
      comps.map((c) => c.component_name),
      [...REQUIRED_PAGE_COMPONENTS]
    );

    // Disable 'Headr' while still draft
    websiteStore.updatePageComponent(page.slug, 'Headr', {}, {}, false, actor);

    assert.throws(
      () => websiteStore.updatePageWorkflow(page.slug, 'published', actor),
      /mandatory|8-component|Headr|disabled/i
    );

    // Re-enable Headr and publish cleanly
    websiteStore.updatePageComponent(page.slug, 'Headr', {}, {}, true, actor);
    const published = websiteStore.updatePageWorkflow(page.slug, 'published', actor);
    assert.equal(published.status, 'published');
  });

  await test('Backup & Online Restore: creates verified backup, detects mutation, restores cleanly with safety snapshot', async () => {
    const now = new Date().toISOString();
    repos.tenants.create({
      id: 'ten_canary',
      slug: 'canary-keep',
      name: 'Canary Keep',
      name_ar: 'كناري',
      plan: 'enterprise',
      status: 'active',
      isolation_mode: 'row_scoped',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });

    const backup = await engine.backupManager.createBackup({
      triggerType: 'manual',
      createdBy: actor.email,
      note: 'Canary checkpoint',
    });
    assert.equal(backup.integrityVerified, true);
    assert.equal(backup.checksumSha256.length, 64);

    const check = engine.backupManager.verifyBackupById(backup.id);
    assert.equal(check.valid, true);

    // Mutate live DB after backup
    repos.tenants.create({
      id: 'ten_post_backup',
      slug: 'post-backup',
      name: 'Post Backup',
      name_ar: 'بعد النسخ',
      plan: 'standard',
      status: 'active',
      isolation_mode: 'row_scoped',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    assert.ok(repos.tenants.findById('ten_post_backup'));

    const outcome = await engine.restoreManager.restoreBackup(backup.id, actor.email);
    assert.equal(outcome.restored, true);
    assert.equal(outcome.integrityOk, true);
    assert.ok(outcome.preRestoreBackupId);

    // Verify restored database contains canary and rolled back post-backup tenant
    assert.ok(repos.tenants.findById('ten_canary'));
    assert.equal(repos.tenants.findById('ten_post_backup'), null);
  });

  await test('Persistence across full DatabaseEngine close & restart', () => {
    const authBefore = new EmsAuthStore(dataDir, 'sqlite-restart-key-123456', repos);
    const adminSetup = authBefore.claimInitialAdmin('root@stratum.local', 'Root Admin', 'StrongPassword#2026');
    const activeSess = authBefore.authenticate('root@stratum.local', 'StrongPassword#2026');
    const revokedSess = authBefore.authenticate('root@stratum.local', 'StrongPassword#2026');
    assert.ok(adminSetup.token && activeSess && revokedSess);
    authBefore.revokeToken(revokedSess.token);

    websiteStore.upsertPage(
      {
        slug: 'persisted-solution',
        title: { en: 'Persisted Solution', ar: 'حل محفوظ' },
        status: 'published',
      },
      actor
    );
    websiteStore.recordConsent({ ip: '127.0.0.1', analytics: true, advertising: false });

    // Close and re-open everything from disk
    engine.close();
    engine = new DatabaseEngine({ dataDir, dbFileName: 'platform.db' });
    engine.initialize();
    repos = createRepositories(engine);

    const authAfter = new EmsAuthStore(dataDir, 'sqlite-restart-key-123456', repos);
    assert.equal(authAfter.isSetupRequired(), false);
    assert.ok(authAfter.verifyToken(activeSess.token), 'Valid token must persist across DB restart');
    assert.equal(authAfter.verifyToken(revokedSess.token), null, 'Revoked token must remain revoked after restart');

    websiteStore = new WebsiteStore(dataDir, workspaceRoot, repos);
    const restoredPage = websiteStore.getPageBySlug('persisted-solution', false);
    assert.ok(restoredPage, 'Published dynamic page must reload from SQLite after restart');
    assert.equal(restoredPage.title.en, 'Persisted Solution');
    assert.ok(repos.consent.findAll({ limit: 5 }).total >= 1);
  });

  await test('E2E HTTP Data Flow: Frontend API -> Gateway -> RBAC -> ServiceApp -> SQLite -> Public API', async () => {
    const authStore = new EmsAuthStore(dataDir, 'sqlite-restart-key-123456', repos);
    const viewerResult = authStore.createUser({
      email: 'viewer@stratum.local',
      name: 'Read Only Viewer',
      role: 'viewer',
      password: 'ViewerPassword#2026',
    });
    assert.ok(viewerResult.id);

    const adminLogin = authStore.authenticate('root@stratum.local', 'StrongPassword#2026')!;
    const viewerLogin = authStore.authenticate('viewer@stratum.local', 'ViewerPassword#2026')!;

    const { ems, serviceApps } = buildServiceApps({ tmpDir, envTemplate, authStore, repos, workspaceRoot });
    await ems.initializeCoreServices();

    const eventBus = new PlatformEventBus({ maxEvents: 100, security: ems.security });
    const httpClient = new ServiceHttpClient('e2e-internal-token-1234');
    const gateway = new ApiGateway({ apps: serviceApps, ems, authStore, eventBus, httpClient });

    const app = express();
    app.use(express.json());
    app.use('/api', createEnvironmentRouter(ems, authStore));
    app.use('/api/v1', createWebsiteApiRouter({ store: websiteStore, authStore, ems }));
    app.use('/api/v1', gateway.createRouter());

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const port = (server.address() as AddressInfo).port;
      const base = `http://127.0.0.1:${port}`;

      // 1. Unauthenticated access rejected
      const unauth = await fetch(`${base}/api/v1/database/engine-health`);
      assert.equal(unauth.status, 401);

      // 2. Viewer RBAC enforcement: read allowed, mutations denied
      const viewerHealth = await fetch(`${base}/api/v1/database/engine-health`, {
        headers: { Authorization: `Bearer ${viewerLogin.token}` },
      });
      assert.equal(viewerHealth.status, 200);

      const viewerBackup = await fetch(`${base}/api/v1/database/backups`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${viewerLogin.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Unauthorized' }),
      });
      assert.equal(viewerBackup.status, 403);

      const viewerTenant = await fetch(`${base}/api/v1/tenants/create`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${viewerLogin.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'nope', name: 'Nope' }),
      });
      assert.equal(viewerTenant.status, 403);

      // 3. Redacted SQLite table inspector hides sensitive user credentials
      const usersInspect = await fetch(`${base}/api/v1/database/tables/users`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      });
      assert.equal(usersInspect.status, 200);
      const usersJson = (await usersInspect.json()) as {
        items: Array<Record<string, unknown>>;
        redactedColumns: string[];
      };
      assert.ok(usersJson.items.length >= 2);
      assert.ok(usersJson.redactedColumns.includes('password_hash'));
      assert.equal('password_hash' in usersJson.items[0], false);
      assert.equal('salt' in usersJson.items[0], false);

      // 4. Create tenant via HTTP -> SQLite
      const createTenantRes = await fetch(`${base}/api/v1/tenants/create`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminLogin.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'e2e-cloud', name: 'E2E Cloud Ltd', nameAr: 'سحابة اختبار', plan: 'enterprise' }),
      });
      assert.equal(createTenantRes.status, 201);
      assert.ok(repos.tenants.findBySlug('e2e-cloud'));

      // 5. Create CMS page -> inspect 8 components -> read from public API -> delete -> 404
      const createPageRes = await fetch(`${base}/api/v1/website-management/pages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminLogin.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'e2e-landing',
          title: { en: 'E2E Landing', ar: 'صفحة اختبار' },
          status: 'published',
        }),
      });
      assert.equal(createPageRes.status, 201);

      const compsRes = await fetch(`${base}/api/v1/website-management/pages/e2e-landing/components`, {
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      });
      assert.equal(compsRes.status, 200);
      const compsData = (await compsRes.json()) as { components: Array<{ component_name: string }> };
      assert.deepEqual(
        compsData.components.map((c) => c.component_name),
        [...REQUIRED_PAGE_COMPONENTS]
      );

      const publicRes = await fetch(`${base}/api/v1/public/pages/e2e-landing?lang=en`);
      assert.equal(publicRes.status, 200);

      const deleteRes = await fetch(`${base}/api/v1/website-management/pages/e2e-landing`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminLogin.token}` },
      });
      assert.equal(deleteRes.status, 200);

      const afterDeleteRes = await fetch(`${base}/api/v1/public/pages/e2e-landing?lang=en`);
      assert.equal(afterDeleteRes.status, 404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  engine.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\nSQLite Database Test Summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
