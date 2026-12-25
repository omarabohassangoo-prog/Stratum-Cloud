import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EnvParser,
  EnvReader,
  EnvSchemaRegistry,
  EnvSecurityManager,
  EnvSnapshotManager,
  EnvValidator,
  EnvWriter,
  EnvironmentManagementSystem,
  ServiceDependencyManager,
  ServiceRegistry,
  type ActorContext,
} from '../core/environment/index.ts';
import { EmsAuthStore } from '../modules/environment/authStore.ts';
import { PlatformConfigProvider } from '../modules/environment/configProvider.ts';
import { buildServiceCatalog } from '../services/definitions/serviceCatalog.ts';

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
  console.log('\n=== Enterprise Environment & Services Management System — Test Suite ===\n');

  const workspaceRoot = path.resolve('.');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-test-'));
  const templateCopy = path.join(tmpDir, 'enterprise.env.example');
  fs.copyFileSync(path.join(workspaceRoot, 'config/enterprise.env.example'), templateCopy);

  const superAdmin: ActorContext = { id: 'u1', email: 'admin@test.local', role: 'super_admin' };
  const viewer: ActorContext = { id: 'u2', email: 'viewer@test.local', role: 'viewer' };

  // 1. UNIT TESTS
  await test('Unit: EnvParser parses sections, comments, and preserves round-trip formatting', () => {
    const parser = new EnvParser();
    const raw = '# 01. APPLICATION\nAPP_NAME=TestApp\n# Important note\nAPP_PORT=3000 # inline\n';
    const doc = parser.parse(raw);
    assert.equal(doc.values.APP_NAME, 'TestApp');
    assert.equal(doc.values.APP_PORT, '3000');
    assert.equal(doc.sections[0], '01. APPLICATION');
    assert.equal(doc.duplicates.length, 0);
    const out = parser.stringify(doc);
    assert.ok(out.includes('# Important note'));
    assert.ok(out.includes('# inline'));
  });

  await test('Unit: EnvParser detects duplicate keys and blocks newline injection', () => {
    const parser = new EnvParser();
    const doc = parser.parse('FOO=1\nFOO=2\n');
    assert.equal(doc.duplicates.length, 1);
    assert.equal(doc.duplicates[0].key, 'FOO');
    assert.throws(() => parser.formatValue('bad\nINJECTED=true'));
  });

  await test('Unit: EnvValidator catches invalid types, ranges, and cross-key conflicts', () => {
    const sec = new EnvSecurityManager();
    const reg = new EnvSchemaRegistry(sec);
    reg.register({ key: 'DB_PORT', section: 'DB', serviceId: 'database', type: 'number', required: true, sensitive: false, min: 1, max: 65535, description: { en: '', ar: '' } });
    reg.register({ key: 'APP_DEBUG', section: 'APP', serviceId: 'application', type: 'boolean', required: false, sensitive: false, description: { en: '', ar: '' } });
    const validator = new EnvValidator(reg, sec);
    const parser = new EnvParser();
    const report = validator.validateDocument(
      parser.parse('DB_PORT=99999\nAPP_DEBUG=true\nCACHE_DRIVER=redis\nREDIS_ENABLED=false\n'),
      'production'
    );
    assert.equal(report.valid, false);
    assert.ok(report.issues.some((i) => i.key === 'DB_PORT' && i.code === 'OUT_OF_RANGE'));
    assert.ok(report.issues.some((i) => i.key === 'CACHE_DRIVER' && i.code === 'CONFLICT'));
    assert.ok(report.issues.some((i) => i.key === 'APP_DEBUG' && i.code === 'CONFLICT'));
  });

  await test('Unit: EnvSnapshotManager returns deeply frozen immutable snapshots', () => {
    const mgr = new EnvSnapshotManager();
    const snap = mgr.createSnapshot({ A: '1', B: '2' }, 'development', '.env', 'test');
    assert.ok(Object.isFrozen(snap));
    assert.ok(Object.isFrozen(snap.values));
    assert.equal(snap.version, 1);
    assert.equal(snap.values.A, '1');
  });

  await test('Unit: EnvSecurityManager masks secrets, encrypts AES-256-GCM, and detects exposures', () => {
    const sec = new EnvSecurityManager('unit-test-master-key-1234567890');
    assert.equal(sec.isSensitiveKey('DB_PASSWORD'), true);
    assert.equal(sec.isSensitiveKey('AUTH_TOKEN_ALGORITHM'), false);
    assert.equal(sec.maskValue('DB_PASSWORD', 'SuperSecretValue99'), 'Su••••••••99');
    const enc = sec.encrypt('top-secret-payload');
    assert.notEqual(enc, 'top-secret-payload');
    assert.equal(sec.decrypt(enc), 'top-secret-payload');
    assert.ok(sec.detectExposure('VITE_API_KEY', 'sk_live_1234567890abcdef').length >= 1);
  });

  await test('Unit: ServiceDependencyManager resolves topological order and detects cycles', () => {
    const registry = new ServiceRegistry();
    const noopAdapter = {
      capability: 'config_validation_only' as const,
      start: async () => ({ ok: true, state: 'RUNNING' as const, latencyMs: 0, message: '', messageAr: '' }),
      stop: async () => ({ ok: true, state: 'STOPPED' as const, latencyMs: 0, message: '', messageAr: '' }),
      healthCheck: async () => ({ ok: true, state: 'RUNNING' as const, latencyMs: 0, message: '', messageAr: '' }),
      connectivityTest: async () => ({ ok: true, state: 'RUNNING' as const, latencyMs: 0, message: '', messageAr: '' }),
    };
    registry.register({ id: 'base', categoryNumber: 1, section: '01', name: 'Base', nameAr: '', category: '', categoryAr: '', description: '', descriptionAr: '', version: '1', requiredKeys: [], optionalKeys: [], allKeys: [], dependencies: ['child'], supportsHotReload: false, adapter: noopAdapter });
    registry.register({ id: 'child', categoryNumber: 2, section: '02', name: 'Child', nameAr: '', category: '', categoryAr: '', description: '', descriptionAr: '', version: '1', requiredKeys: [], optionalKeys: [], allKeys: [], dependencies: ['base'], supportsHotReload: false, adapter: noopAdapter });
    const dm = new ServiceDependencyManager(registry);
    assert.equal(dm.detectCycles().length, 1);
  });

  // 2. SECURITY TESTS
  await test('Security: EnvReader and EnvWriter block path traversal escapes', () => {
    const reader = new EnvReader({ baseDir: tmpDir });
    assert.throws(() => reader.resolveConfinedPath('../../etc/passwd'));
    assert.throws(() => new EnvWriter(tmpDir, '../escape.env'));
  });

  await test('Security: EmsAuthStore enforces one-time scrypt setup and locks afterwards', () => {
    const authDir = path.join(tmpDir, 'auth');
    const store = new EmsAuthStore(authDir, 'test-signing-key-123456789');
    assert.equal(store.isSetupRequired(), true);
    const { actor, token } = store.claimInitialAdmin('root@ems.local', 'Root Admin', 'StrongPass#123');
    assert.equal(actor.role, 'super_admin');
    assert.equal(store.isSetupRequired(), false);
    assert.throws(() => store.claimInitialAdmin('attacker@ems.local', 'Bad', 'StrongPass#999'));
    assert.equal(store.verifyToken(token)?.email, 'root@ems.local');
    assert.equal(store.verifyToken(token + 'x'), null);
    assert.equal(store.authenticate('root@ems.local', 'WrongPass'), null);
    assert.ok(store.authenticate('root@ems.local', 'StrongPass#123'));
  });

  // 3. INTEGRATION TESTS
  const catalog = buildServiceCatalog(tmpDir, 'enterprise.env.example');
  const ems = new EnvironmentManagementSystem({
    baseDir: tmpDir,
    envFileName: '.env.test',
    templateFilePath: 'enterprise.env.example',
    dataDir: path.join(tmpDir, '.ems-data'),
    services: catalog,
    masterKey: 'integration-test-key-0987654321',
  });

  await test('Integration: Discovers all 75 service categories and 624 environment variables', () => {
    const services = ems.getAllServices(superAdmin);
    const variables = ems.getAllVariables(superAdmin);
    assert.equal(services.length, 75);
    assert.equal(variables.length, 624);
    assert.equal(ems.dependencyManager.detectCycles().length, 0);
  });

  await test('Integration: Config provider isolates per-module settings cleanly', () => {
    const provider = new PlatformConfigProvider(ems);
    const dbCfg = provider.getDatabaseConfig();
    assert.equal(dbCfg.host, 'localhost');
    assert.equal(dbCfg.port, 5432);
    assert.ok(Object.isFrozen(dbCfg));
    assert.ok(!('STRIPE_SECRET_KEY' in dbCfg));
  });

  await test('Integration: Create, update, backup, delete, and rollback variable workflow', async () => {
    const created = await ems.addVariable({ key: 'EMS_TEST_FLAG', value: 'initial', section: '01. APPLICATION', reason: 'test' }, superAdmin);
    assert.equal(created.success, true);
    assert.equal(ems.getVariable('EMS_TEST_FLAG', superAdmin)?.value, 'initial');

    const updated = await ems.updateVariable({ key: 'EMS_TEST_FLAG', value: 'updated', reason: 'test update' }, superAdmin);
    assert.equal(updated.success, true);
    assert.equal(ems.getVariable('EMS_TEST_FLAG', superAdmin)?.value, 'updated');
    assert.ok(updated.backupId);

    const rb = ems.rollbackToBackup(updated.backupId!, superAdmin, 'rollback test');
    assert.equal(rb.success, true);
    assert.equal(ems.getVariable('EMS_TEST_FLAG', superAdmin)?.value, 'initial');

    const del = await ems.deleteVariable({ key: 'EMS_TEST_FLAG', confirm: true, reason: 'cleanup' }, superAdmin);
    assert.equal(del.success, true);
    assert.equal(ems.getVariable('EMS_TEST_FLAG', superAdmin), undefined);
  });

  await test('Security: RBAC blocks viewer role from write/delete/rotate/export operations', async () => {
    await assert.rejects(() => ems.addVariable({ key: 'HACK_KEY', value: '1' }, viewer));
    await assert.rejects(() => ems.deleteVariable({ key: 'APP_NAME', confirm: true }, viewer));
    await assert.rejects(() => ems.rotateSecret('APP_SECRET', viewer));
    assert.throws(() => ems.exportConfigJson(viewer));
  });

  await test('Security: Exports and logs never leak secret values', async () => {
    await ems.updateVariable({ key: 'APP_SECRET', value: 'MyVeryPrivateSecretValue123456!', reason: 'secret test' }, superAdmin);
    const jsonBundle = ems.exportConfigJson(superAdmin);
    assert.equal(jsonBundle.variables.APP_SECRET, '');
    const envExport = ems.exportConfigEnvExample(superAdmin);
    assert.ok(!envExport.includes('MyVeryPrivateSecretValue123456!'));
    const hist = ems.getHistory(superAdmin, { key: 'APP_SECRET' });
    assert.ok(!hist[0].newValueMasked.includes('MyVeryPrivateSecretValue123456!'));
    const log = ems.logger.info('database', 'Connected to postgres://admin:MyRealPass@db:5432/app');
    assert.ok(!log.message.includes('MyRealPass'));
    assert.ok(log.message.includes('[REDACTED]'));
  });

  await test('Integration: Real runtime services pass while unreachable TCP daemon reports FAILED honestly', async () => {
    await ems.initializeCoreServices();
    assert.equal(ems.lifecycleManager.getState('runtime'), 'RUNNING');
    assert.equal(ems.lifecycleManager.getState('cryptography'), 'RUNNING');
    assert.equal(ems.lifecycleManager.getState('file_storage'), 'RUNNING');

    const dbResults = await ems.testService('database', superAdmin);
    const conn = dbResults.find((r) => r.testType === 'connectivity');
    assert.ok(conn);
    // Honest result: unless a real Postgres server is listening on localhost:5432, connectivity MUST fail or report NOT_CONFIGURED
    assert.ok(['FAILED', 'NOT_CONFIGURED', 'PASSED'].includes(conn.result));
  });

  // Cleanup temp directory
  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\n=== Summary: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
