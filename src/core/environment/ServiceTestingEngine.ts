import crypto from 'node:crypto';
import type {
  ActorContext,
  ServiceDefinition,
  ServiceTestResult,
  TestResultStatus,
} from './types.ts';
import { EnvManager } from './EnvManager.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';
import { ServiceConfigurationManager } from './ServiceConfigurationManager.ts';
import { ServiceDependencyManager } from './ServiceDependencyManager.ts';
import { ServiceLifecycleManager } from './ServiceLifecycleManager.ts';
import { ServiceLogger } from './ServiceLogger.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';

/**
 * Dedicated ServiceTestingEngine that runs safe, non-destructive validation,
 * connectivity, dependency, functional, and health test suites without ever
 * leaking secrets or charging real external providers.
 */
export class ServiceTestingEngine {
  private readonly registry: ServiceRegistry;
  private readonly envManager: EnvManager;
  private readonly configManager: ServiceConfigurationManager;
  private readonly dependencyManager: ServiceDependencyManager;
  private readonly lifecycle: ServiceLifecycleManager;
  private readonly logger: ServiceLogger;
  private readonly security: EnvSecurityManager;

  private history: ServiceTestResult[] = [];
  private readonly latestByService = new Map<string, ServiceTestResult>();

  constructor(deps: {
    registry: ServiceRegistry;
    envManager: EnvManager;
    configManager: ServiceConfigurationManager;
    dependencyManager: ServiceDependencyManager;
    lifecycle: ServiceLifecycleManager;
    logger: ServiceLogger;
    security: EnvSecurityManager;
  }) {
    this.registry = deps.registry;
    this.envManager = deps.envManager;
    this.configManager = deps.configManager;
    this.dependencyManager = deps.dependencyManager;
    this.lifecycle = deps.lifecycle;
    this.logger = deps.logger;
    this.security = deps.security;
  }

  /**
   * Executes the comprehensive test suite for a single service.
   */
  public async testService(
    serviceId: string,
    actor: ActorContext,
    options?: { includeDependencies?: boolean }
  ): Promise<ServiceTestResult[]> {
    const def = this.registry.get(serviceId);
    if (!def) {
      throw new Error(`Service "${serviceId}" is not registered.`);
    }

    const results: ServiceTestResult[] = [];
    const snap = this.envManager.getCurrentSnapshot();
    const serviceConfig = this.configManager.getServiceConfig(serviceId, snap);
    const enabled = this.configManager.isServiceEnabled(def, snap);

    // 1. Required variables check
    results.push(this.runRequiredVarsTest(def, serviceConfig, enabled));

    // 2. Configuration type validation check
    results.push(this.runConfigValidationTest(def));

    // 3. Optional dependency check
    if (options?.includeDependencies !== false) {
      results.push(this.runDependencyTest(def));
    }

    // 4. Connectivity test (safe non-destructive)
    results.push(await this.runConnectivityTest(def, enabled, actor));

    // 5. Functional test if adapter provides one
    if (def.adapter.functionalTest) {
      results.push(await this.runFunctionalTest(def, enabled, actor));
    }

    // 6. Health test
    results.push(await this.runHealthTest(def, enabled, actor));

    // Record summary result per service
    const summary = this.pickRepresentativeResult(results);
    this.latestByService.set(serviceId, summary);

    // Update lifecycle state honestly based on connectivity/health result
    const healthRes = results[results.length - 1];
    if (!enabled) {
      this.lifecycle.setState(serviceId, 'DISABLED', null);
    } else if (healthRes.result === 'PASSED') {
      this.lifecycle.setState(serviceId, 'RUNNING', null);
    } else if (healthRes.result === 'WARNING') {
      this.lifecycle.setState(serviceId, 'DEGRADED', healthRes.errorDescription ?? null);
    } else if (healthRes.result === 'NOT_CONFIGURED') {
      this.lifecycle.setState(serviceId, 'REGISTERED', healthRes.errorDescription ?? null);
    } else if (healthRes.result === 'FAILED') {
      this.lifecycle.setState(serviceId, 'FAILED', healthRes.errorDescription ?? null);
    }

    this.logger.info(
      serviceId,
      `Test suite completed: ${summary.result} (${results.length} checks)`,
      'test',
      { result: summary.result, checks: results.length },
      actor.email
    );

    for (const r of results) {
      this.history.push(r);
    }
    if (this.history.length > 1500) {
      this.history = this.history.slice(-1500);
    }

    return results;
  }

  /**
   * Executes tests for multiple selected services sequentially to keep load controlled.
   */
  public async testServices(
    serviceIds: string[],
    actor: ActorContext
  ): Promise<Record<string, ServiceTestResult[]>> {
    const output: Record<string, ServiceTestResult[]> = {};
    for (const id of serviceIds) {
      if (this.registry.get(id)) {
        output[id] = await this.testService(id, actor, { includeDependencies: true });
      }
    }
    return output;
  }

  /**
   * Returns the latest representative test result for a service.
   */
  public getLatestResult(serviceId: string): ServiceTestResult | undefined {
    return this.latestByService.get(serviceId);
  }

  /**
   * Returns stored test history entries (most recent first).
   */
  public getHistory(serviceId?: string, limit = 200): ServiceTestResult[] {
    let list = [...this.history].reverse();
    if (serviceId) {
      list = list.filter((r) => r.serviceId === serviceId);
    }
    return list.slice(0, limit);
  }

  private runRequiredVarsTest(
    def: ServiceDefinition,
    serviceConfig: Readonly<Record<string, string>>,
    enabled: boolean
  ): ServiceTestResult {
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    const missing = def.requiredKeys.filter((k) => (serviceConfig[k] ?? '').trim() === '');

    if (!enabled) {
      return this.makeResult(def.id, 'Required Variables', 'required_vars', startedAt, start, 'SKIPPED', 'DISABLED', {
        details: { enabled: false, requiredCount: def.requiredKeys.length },
      });
    }

    if (missing.length > 0) {
      return this.makeResult(def.id, 'Required Variables', 'required_vars', startedAt, start, 'NOT_CONFIGURED', 'REGISTERED', {
        errorCode: 'MISSING_REQUIRED_VARS',
        errorDescription: `Missing required environment variables: ${missing.join(', ')}`,
        details: { missingCount: missing.length, missingKeys: missing.join(', ') },
        recommendations: [`Configure ${missing.join(', ')} in Service Configuration.`],
        recommendationsAr: [`قم بتهيئة المتغيرات المطلوبة: ${missing.join('، ')}`],
      });
    }

    return this.makeResult(def.id, 'Required Variables', 'required_vars', startedAt, start, 'PASSED', this.lifecycle.getState(def.id), {
      details: { requiredCount: def.requiredKeys.length, missingCount: 0 },
    });
  }

  private runConfigValidationTest(def: ServiceDefinition): ServiceTestResult {
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    const report = this.envManager.validate();
    const svcIssues = report.issues.filter((i) => def.allKeys.includes(i.key) || i.serviceId === def.id);
    const errors = svcIssues.filter((i) => i.severity === 'error');
    const warnings = svcIssues.filter((i) => i.severity === 'warning');

    if (errors.length > 0) {
      return this.makeResult(def.id, 'Schema Validation', 'configuration', startedAt, start, 'FAILED', 'FAILED', {
        errorCode: 'CONFIG_VALIDATION_ERROR',
        errorDescription: errors.map((e) => e.message).join(' | '),
        details: { errorCount: errors.length, warningCount: warnings.length },
        recommendations: errors.map((e) => e.recommendation ?? e.message),
        recommendationsAr: errors.map((e) => e.recommendationAr ?? e.messageAr),
      });
    }

    if (warnings.length > 0) {
      return this.makeResult(def.id, 'Schema Validation', 'configuration', startedAt, start, 'WARNING', this.lifecycle.getState(def.id), {
        errorCode: 'CONFIG_VALIDATION_WARNING',
        errorDescription: warnings.map((w) => w.message).join(' | '),
        details: { errorCount: 0, warningCount: warnings.length },
        recommendations: warnings.map((w) => w.recommendation ?? w.message),
        recommendationsAr: warnings.map((w) => w.recommendationAr ?? w.messageAr),
      });
    }

    return this.makeResult(def.id, 'Schema Validation', 'configuration', startedAt, start, 'PASSED', this.lifecycle.getState(def.id), {
      details: { validatedKeys: def.allKeys.length, errorCount: 0, warningCount: 0 },
    });
  }

  private runDependencyTest(def: ServiceDefinition): ServiceTestResult {
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    const deps = this.dependencyManager.getDependencies(def.id);
    if (deps.length === 0) {
      return this.makeResult(def.id, 'Dependencies Check', 'dependency', startedAt, start, 'PASSED', this.lifecycle.getState(def.id), {
        details: { dependencyCount: 0 },
      });
    }

    const failed = deps.filter((d) => this.lifecycle.getState(d) === 'FAILED');
    const disabled = deps.filter((d) => this.lifecycle.getState(d) === 'DISABLED');

    if (failed.length > 0) {
      return this.makeResult(def.id, 'Dependencies Check', 'dependency', startedAt, start, 'WARNING', 'DEGRADED', {
        errorCode: 'DEPENDENCY_DEGRADED',
        errorDescription: `Upstream dependencies not healthy: ${failed.join(', ')}`,
        details: { dependencies: deps.join(', '), failed: failed.join(', ') },
        recommendations: [`Test or start upstream services: ${failed.join(', ')}.`],
        recommendationsAr: [`تحقق من تشغيل الخدمات التابعة: ${failed.join('، ')}.`],
      });
    }

    if (disabled.length > 0) {
      return this.makeResult(def.id, 'Dependencies Check', 'dependency', startedAt, start, 'WARNING', this.lifecycle.getState(def.id), {
        errorCode: 'DEPENDENCY_DISABLED',
        errorDescription: `Upstream dependencies disabled: ${disabled.join(', ')}`,
        details: { dependencies: deps.join(', '), disabled: disabled.join(', ') },
      });
    }

    return this.makeResult(def.id, 'Dependencies Check', 'dependency', startedAt, start, 'PASSED', this.lifecycle.getState(def.id), {
      details: { dependencyCount: deps.length, dependencies: deps.join(', ') },
    });
  }

  private async runConnectivityTest(
    def: ServiceDefinition,
    enabled: boolean,
    actor: ActorContext
  ): Promise<ServiceTestResult> {
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    if (!enabled) {
      return this.makeResult(def.id, 'Connectivity Probe', 'connectivity', startedAt, start, 'SKIPPED', 'DISABLED', {
        details: { enabled: false, safeMode: true },
      });
    }

    const ctx = this.lifecycle.createAdapterContext(def, actor);
    try {
      const res = await def.adapter.connectivityTest(ctx);
      let status: TestResultStatus = res.ok ? 'PASSED' : 'FAILED';
      if (!res.ok && res.errorCode === 'NOT_CONFIGURED') status = 'NOT_CONFIGURED';
      if (!res.ok && res.errorCode === 'SANDBOX_MODE') status = 'WARNING';
      if (!res.ok && res.state === 'DEGRADED') status = 'WARNING';

      return this.makeResult(def.id, 'Connectivity Probe', 'connectivity', startedAt, start, status, res.state, {
        errorCode: res.ok ? undefined : res.errorCode,
        errorDescription: res.ok ? undefined : this.security.redactInlineSecrets(res.message),
        details: {
          capability: def.adapter.capability,
          latencyMs: res.latencyMs,
          ...(res.details ?? {}),
        },
        recommendations: res.recommendations ?? [],
        recommendationsAr: res.recommendationsAr ?? [],
      });
    } catch (error) {
      const msg = error instanceof Error ? this.security.redactInlineSecrets(error.message) : 'Connectivity probe failed.';
      return this.makeResult(def.id, 'Connectivity Probe', 'connectivity', startedAt, start, 'FAILED', 'FAILED', {
        errorCode: 'CONNECTIVITY_EXCEPTION',
        errorDescription: msg,
        details: { capability: def.adapter.capability },
      });
    }
  }

  private async runFunctionalTest(
    def: ServiceDefinition,
    enabled: boolean,
    actor: ActorContext
  ): Promise<ServiceTestResult> {
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    if (!enabled) {
      return this.makeResult(def.id, 'Functional Self-Test', 'functional', startedAt, start, 'SKIPPED', 'DISABLED', {
        details: { enabled: false },
      });
    }

    const ctx = this.lifecycle.createAdapterContext(def, actor);
    try {
      const res = await def.adapter.functionalTest!(ctx);
      const result: TestResultStatus = res.ok
        ? 'PASSED'
        : res.errorCode === 'NOT_CONFIGURED'
          ? 'NOT_CONFIGURED'
          : res.state === 'DEGRADED'
            ? 'WARNING'
            : 'FAILED';

      return this.makeResult(def.id, 'Functional Self-Test', 'functional', startedAt, start, result, res.state, {
        errorCode: res.ok ? undefined : res.errorCode,
        errorDescription: res.ok ? undefined : this.security.redactInlineSecrets(res.message),
        details: { latencyMs: res.latencyMs, ...(res.details ?? {}) },
        recommendations: res.recommendations ?? [],
        recommendationsAr: res.recommendationsAr ?? [],
      });
    } catch (error) {
      const msg = error instanceof Error ? this.security.redactInlineSecrets(error.message) : 'Functional test failed.';
      return this.makeResult(def.id, 'Functional Self-Test', 'functional', startedAt, start, 'FAILED', 'FAILED', {
        errorCode: 'FUNCTIONAL_EXCEPTION',
        errorDescription: msg,
      });
    }
  }

  private async runHealthTest(
    def: ServiceDefinition,
    enabled: boolean,
    actor: ActorContext
  ): Promise<ServiceTestResult> {
    const start = Date.now();
    const startedAt = new Date(start).toISOString();
    if (!enabled) {
      return this.makeResult(def.id, 'Health Check', 'health', startedAt, start, 'SKIPPED', 'DISABLED', {
        details: { enabled: false },
      });
    }

    const ctx = this.lifecycle.createAdapterContext(def, actor);
    const res = await def.adapter.healthCheck(ctx);
    const result: TestResultStatus = res.ok
      ? 'PASSED'
      : res.errorCode === 'NOT_CONFIGURED'
        ? 'NOT_CONFIGURED'
        : res.state === 'DEGRADED'
          ? 'WARNING'
          : 'FAILED';

    return this.makeResult(def.id, 'Health Check', 'health', startedAt, start, result, res.state, {
      errorCode: res.ok ? undefined : res.errorCode,
      errorDescription: res.ok ? undefined : this.security.redactInlineSecrets(res.message),
      details: { latencyMs: res.latencyMs, ...(res.details ?? {}) },
      recommendations: res.recommendations ?? [],
      recommendationsAr: res.recommendationsAr ?? [],
    });
  }

  private pickRepresentativeResult(results: ServiceTestResult[]): ServiceTestResult {
    const priority: TestResultStatus[] = ['FAILED', 'NOT_CONFIGURED', 'WARNING', 'PASSED', 'SKIPPED'];
    for (const p of priority) {
      const match = results.find((r) => r.result === p);
      if (match) return match;
    }
    return results[0];
  }

  private makeResult(
    serviceId: string,
    testName: string,
    testType: ServiceTestResult['testType'],
    startedAt: string,
    startMs: number,
    result: TestResultStatus,
    status: ServiceTestResult['status'],
    extra?: {
      errorCode?: string;
      errorDescription?: string;
      details?: Record<string, string | number | boolean | null>;
      recommendations?: string[];
      recommendationsAr?: string[];
    }
  ): ServiceTestResult {
    const endMs = Date.now();
    return {
      testId: `tst_${crypto.randomBytes(5).toString('hex')}`,
      serviceId,
      testName,
      testType,
      startedAt,
      endedAt: new Date(endMs).toISOString(),
      durationMs: Math.max(0, endMs - startMs),
      result,
      status,
      errorCode: extra?.errorCode,
      errorDescription: extra?.errorDescription,
      details: extra?.details ?? {},
      recommendations: extra?.recommendations ?? [],
      recommendationsAr: extra?.recommendationsAr ?? [],
    };
  }
}
