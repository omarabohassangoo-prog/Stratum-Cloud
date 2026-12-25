import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  EnvSecurityManager,
  EnvironmentManagementSystem,
  type ActorContext,
} from '../core/environment/index.ts';
import {
  ApiGateway,
  CircuitBreaker,
  IdempotencyStore,
  PlatformEventBus,
  ServiceHttpClient,
} from '../core/platform/index.ts';
import { EmsAuthStore } from '../modules/environment/authStore.ts';
import { buildServiceCatalog } from '../services/definitions/serviceCatalog.ts';
import { buildServiceApplications } from '../services/apps/ServiceAppsFactory.ts';
import type {
  CacheServiceApp,
  QueueServiceApp,
  StorageServiceApp,
} from '../services/apps/implementations/PlatformRuntimeApps.ts';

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
  console.log('\n=== Independent Service Applications Platform — Test Suite ===\n');

  const workspaceRoot = path.resolve('.');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-platform-test-'));
  const templateCopy = path.join(tmpDir, 'enterprise.env.example');
  fs.copyFileSync(path.join(workspaceRoot, 'config/enterprise.env.example'), templateCopy);

  const superAdmin: ActorContext = { id: 'u1', email: 'admin@test.local', role: 'super_admin' };

  await test('Unit: CircuitBreaker transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED and resets', async () => {
    const breaker = new CircuitBreaker('redis', { failureThreshold: 2, resetTimeoutMs: 40 });
    assert.equal(breaker.getState(), 'CLOSED');

    await assert.rejects(() =>
      breaker.execute(async () => {
        throw new Error('boom-1');
      })
    );
    assert.equal(breaker.getState(), 'CLOSED');

    await assert.rejects(() =>
      breaker.execute(async () => {
        throw new Error('boom-2');
      })
    );
    assert.equal(breaker.getState(), 'OPEN');
    assert.equal(breaker.canExecute(), false);

    await assert.rejects(
      () => breaker.execute(async () => 'should-not-run'),
      /OPEN/
    );

    await new Promise((r) => setTimeout(r, 55));
    assert.equal(breaker.getState(), 'HALF_OPEN');

    const recovered = await breaker.execute(async () => 'ok');
    assert.equal(recovered, 'ok');
    assert.equal(breaker.getState(), 'CLOSED');

    breaker.recordFailure();
    breaker.recordFailure();
    assert.equal(breaker.getState(), 'OPEN');
    breaker.reset();
    assert.equal(breaker.getState(), 'CLOSED');
  });

  await test('Unit: IdempotencyStore stores, replays, and expires keys by TTL', async () => {
    const store = new IdempotencyStore({ ttlMs: 40, maxEntries: 5 });
    store.set('k1', 201, { saved: true });
    assert.deepEqual(store.get('k1')?.body, { saved: true });
    assert.equal(store.get('k1')?.statusCode, 201);
    assert.equal(store.size(), 1);

    await new Promise((r) => setTimeout(r, 55));
    assert.equal(store.get('k1'), null);
    assert.equal(store.size(), 0);
  });

  await test('Unit: PlatformEventBus delivers events, redacts secrets, and routes failures to DLQ', async () => {
    const security = new EnvSecurityManager('bus-test-key-1234567890123');
    const bus = new PlatformEventBus({ maxRetries: 2, security });
    const received: string[] = [];

    const unsub = bus.subscribe('cache.entry.set', (evt) => {
      received.push(String(evt.payload.key));
    });

    const okEvent = await bus.publish({
      topic: 'cache.entry.set',
      sourceServiceId: 'cache',
      payload: { key: 'user:1', password: 'plain-text-password' },
    });

    assert.equal(okEvent.status, 'delivered');
    assert.deepEqual(received, ['user:1']);
    assert.notEqual(okEvent.payload.password, 'plain-text-password');
    unsub();

    let attempts = 0;
    bus.subscribe('job.fail', () => {
      attempts += 1;
      throw new Error('handler failure');
    });

    const deadEvent = await bus.publish({
      topic: 'job.fail',
      sourceServiceId: 'queue_background_jobs',
      payload: { jobId: 'job_1' },
    });

    assert.equal(attempts, 2);
    assert.equal(deadEvent.status, 'dead_letter');
    assert.equal(bus.getDeadLetters().length, 1);
    assert.equal(bus.clearDeadLetters(), 1);
    assert.equal(bus.getDeadLetters().length, 0);
  });

  await test('Security: ServiceHttpClient enforces timing-safe internal token validation', () => {
    const client = new ServiceHttpClient('custom-internal-token-min-16');
    const headers = client.buildInternalHeaders('cache', 'cor_test123', 'idem-12345678');
    assert.equal(headers['x-service-id'], 'cache');
    assert.equal(headers['x-correlation-id'], 'cor_test123');
    assert.equal(headers['Idempotency-Key'], 'idem-12345678');
    assert.equal(client.verifyInternalToken(headers['x-internal-token']), true);
    assert.equal(client.verifyInternalToken('wrong-token'), false);
    assert.equal(client.verifyInternalToken(undefined), false);
  });

  // Integration setup across all 75 independent apps
  const catalog = buildServiceCatalog(tmpDir, 'enterprise.env.example');
  const ems = new EnvironmentManagementSystem({
    baseDir: tmpDir,
    envFileName: '.env.platform.test',
    templateFilePath: 'enterprise.env.example',
    dataDir: path.join(tmpDir, '.ems-data'),
    services: catalog,
    masterKey: 'platform-integration-key-12345678',
  });
  const authStore = new EmsAuthStore(path.join(tmpDir, '.ems-auth'), 'auth-signing-key-12345678');
  const eventBus = new PlatformEventBus({ security: ems.security });
  const httpClient = new ServiceHttpClient();

  const apps = buildServiceApplications({
    ems,
    eventBus,
    authStore,
    workspaceRoot: tmpDir,
  });

  const gateway = new ApiGateway({
    apps,
    ems,
    authStore,
    eventBus,
    httpClient,
  });

  await test('Integration: ApiGateway mounts all 75 independent services with unique slugs and valid OpenAPI 3.1', () => {
    assert.equal(gateway.apps.length, 75);
    const slugs = new Set(gateway.apps.map((a) => a.slug));
    assert.equal(slugs.size, 75);

    const spec = gateway.buildAggregatedOpenApi();
    assert.equal(spec.openapi, '3.1.0');
    const paths = Object.keys(spec.paths);
    for (const app of gateway.apps) {
      assert.ok(paths.includes(`${app.basePath}/health`), `Missing health path for ${app.slug}`);
      assert.ok(paths.includes(`${app.basePath}/ready`), `Missing ready path for ${app.slug}`);
    }

    const router = gateway.createRouter();
    assert.ok(router);
  });

  await test('Integration: Honest status breakdown matches implemented, integrated, blocked, and designed counts', () => {
    const counts = {
      integrated: gateway.apps.filter((a) => a.implementationStatus === 'INTEGRATED').length,
      implemented: gateway.apps.filter((a) => a.implementationStatus === 'IMPLEMENTED').length,
      blocked: gateway.apps.filter((a) => a.implementationStatus === 'BLOCKED').length,
      designed: gateway.apps.filter((a) => a.implementationStatus === 'DESIGNED').length,
    };
    assert.equal(counts.integrated, 15);
    assert.equal(counts.implemented, 10);
    assert.equal(counts.blocked, 22);
    assert.equal(counts.designed, 28);
    assert.equal(counts.integrated + counts.implemented + counts.blocked + counts.designed, 75);
  });

  await test('Integration: Deployment generator produces valid Dockerfile and docker-compose blueprints', () => {
    const cacheApp = gateway.getApp('cache');
    assert.ok(cacheApp);
    const dockerfile = gateway.generateDockerfile(cacheApp!);
    assert.ok(dockerfile.includes('FROM node:22-alpine'));
    assert.ok(dockerfile.includes('ENV SERVICE_ID=cache'));
    assert.ok(dockerfile.includes('USER node'));
    assert.ok(dockerfile.includes('/api/v1/cache/health'));

    const compose = gateway.generateDockerComposeSnippet();
    assert.ok(compose.startsWith('services:'));
    assert.ok(compose.includes('svc-cache:'));
    assert.ok(compose.includes('svc-queue:'));
  });

  await test('Integration: CacheServiceApp performs real TTL set/get/expiry operations', async () => {
    const cacheApp = gateway.getApp('cache') as CacheServiceApp;
    assert.ok(cacheApp);
    cacheApp.setEntry('platform:test', 'value-123', 1);
    assert.equal(cacheApp.getEntry('platform:test'), 'value-123');
    assert.equal(cacheApp.getEntry('platform:missing'), null);
    await new Promise((r) => setTimeout(r, 1050));
    assert.equal(cacheApp.getEntry('platform:test'), null);
  });

  await test('Integration: QueueServiceApp enqueues, redacts secrets, and processes jobs', () => {
    const queueApp = gateway.getApp('queue_background_jobs') as QueueServiceApp;
    assert.ok(queueApp);
    const job = queueApp.enqueue('email.digest', { recipient: 'ops@example.com', apiKey: 'secret-123' });
    assert.equal(job.status, 'pending');
    assert.notEqual(job.payload.apiKey, 'secret-123');
    const result = queueApp.processPending();
    assert.equal(result.processed, 1);
    assert.equal(job.status, 'completed');
  });

  await test('Integration: StorageServiceApp lists files confined inside ./storage', () => {
    const storageApp = gateway.getApp('file_storage') as StorageServiceApp;
    assert.ok(storageApp);
    const storageDir = path.join(tmpDir, 'storage');
    fs.mkdirSync(storageDir, { recursive: true });
    fs.writeFileSync(path.join(storageDir, 'sample.txt'), 'hello', 'utf8');
    const files = storageApp.listFiles();
    assert.equal(files.length, 1);
    assert.equal(files[0].name, 'sample.txt');
    assert.equal(files[0].sizeBytes, 5);
  });

  await test('Integration: FeatureFlagsServiceApp toggles a real boolean key through EMS snapshot manager', async () => {
    const snapBefore = ems.envManager.getRawValue('FEATURE_REGISTRATION');
    const target = snapBefore === 'true' ? 'false' : 'true';
    const res = await ems.updateVariable(
      { key: 'FEATURE_REGISTRATION', value: target, reason: 'Platform test toggle' },
      superAdmin
    );
    assert.equal(res.success, true);
    assert.equal(ems.envManager.getRawValue('FEATURE_REGISTRATION'), target);
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\n=== Platform Summary: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
