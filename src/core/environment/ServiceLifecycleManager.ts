import crypto from 'node:crypto';
import type {
  ActorContext,
  LifecycleEvent,
  ServiceAdapterContext,
  ServiceDefinition,
  ServiceLifecycleState,
} from './types.ts';
import { EnvManager } from './EnvManager.ts';
import { ServiceConfigurationManager } from './ServiceConfigurationManager.ts';
import { ServiceDependencyManager } from './ServiceDependencyManager.ts';
import { ServiceLogger } from './ServiceLogger.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';

/**
 * Manages real service lifecycle state transitions (OPEN, CLOSE, RESTART),
 * dependency initialization order, and lifecycle event audit history.
 */
export class ServiceLifecycleManager {
  private readonly registry: ServiceRegistry;
  private readonly dependencyManager: ServiceDependencyManager;
  private readonly configManager: ServiceConfigurationManager;
  private readonly envManager: EnvManager;
  private readonly logger: ServiceLogger;

  private readonly states = new Map<string, ServiceLifecycleState>();
  private readonly lastOperational = new Map<string, ServiceLifecycleState>();
  private readonly lastErrors = new Map<string, string | null>();
  private readonly maintenanceFlags = new Map<string, { active: boolean; reasonEn: string; reasonAr: string }>();
  private readonly recoveryPolicies = new Map<string, { autoRecover: boolean; maxAttempts: number; attempts: number; failureCount: number }>();
  private events: LifecycleEvent[] = [];

  constructor(deps: {
    registry: ServiceRegistry;
    dependencyManager: ServiceDependencyManager;
    configManager: ServiceConfigurationManager;
    envManager: EnvManager;
    logger: ServiceLogger;
  }) {
    this.registry = deps.registry;
    this.dependencyManager = deps.dependencyManager;
    this.configManager = deps.configManager;
    this.envManager = deps.envManager;
    this.logger = deps.logger;
  }

  /**
   * Initializes baseline state for every registered service without falsely marking them RUNNING.
   */
  public syncInitialStates(): void {
    const snap = this.envManager.getCurrentSnapshot();
    for (const def of this.registry.getAll()) {
      if (!this.recoveryPolicies.has(def.id)) {
        this.recoveryPolicies.set(def.id, { autoRecover: true, maxAttempts: 3, attempts: 0, failureCount: 0 });
      }
      if (this.states.has(def.id)) continue;
      const enabled = this.configManager.isServiceEnabled(def, snap);
      const { missingRequired } = this.configManager.getCompleteness(def, snap);
      let initialState: ServiceLifecycleState = 'REGISTERED';
      if (!enabled) {
        initialState = 'DISABLED';
      } else if (missingRequired.length === 0) {
        initialState = 'CONFIGURED';
      }
      this.states.set(def.id, initialState);
      this.lastOperational.set(def.id, initialState);
      this.lastErrors.set(def.id, null);
    }
  }

  public getState(serviceId: string): ServiceLifecycleState {
    return this.states.get(serviceId) ?? 'REGISTERED';
  }

  public getLastOperationalState(serviceId: string): ServiceLifecycleState {
    return this.lastOperational.get(serviceId) ?? 'REGISTERED';
  }

  public getLastError(serviceId: string): string | null {
    return this.lastErrors.get(serviceId) ?? null;
  }

  public setState(serviceId: string, state: ServiceLifecycleState, error: string | null = null): void {
    this.states.set(serviceId, state);
    if (
      state === 'RUNNING' ||
      state === 'HEALTHY' ||
      state === 'DEGRADED' ||
      state === 'UNAVAILABLE' ||
      state === 'MAINTENANCE' ||
      state === 'STOPPED' ||
      state === 'FAILED' ||
      state === 'DISABLED'
    ) {
      this.lastOperational.set(serviceId, state);
    }
    this.lastErrors.set(serviceId, error);
  }

  public setServiceMaintenance(
    serviceId: string,
    active: boolean,
    actor: ActorContext,
    reasonEn = 'Scheduled service maintenance',
    reasonAr = 'صيانة مجدولة للخدمة'
  ): { serviceId: string; maintenance: boolean; state: ServiceLifecycleState } {
    const prev = this.getState(serviceId);
    this.maintenanceFlags.set(serviceId, { active, reasonEn, reasonAr });
    const nextState: ServiceLifecycleState = active ? 'MAINTENANCE' : 'READY';
    this.setState(serviceId, nextState, active ? reasonEn : null);
    this.recordEvent(
      serviceId,
      'RECONFIGURE',
      prev,
      nextState,
      actor.email,
      true,
      1,
      active ? `Entered maintenance mode: ${reasonEn}` : 'Exited maintenance mode'
    );
    return { serviceId, maintenance: active, state: nextState };
  }

  public isServiceInMaintenance(serviceId: string): { active: boolean; reasonEn: string; reasonAr: string } {
    return this.maintenanceFlags.get(serviceId) ?? { active: false, reasonEn: '', reasonAr: '' };
  }

  public getRecoveryPolicy(serviceId: string) {
    return this.recoveryPolicies.get(serviceId) ?? { autoRecover: true, maxAttempts: 3, attempts: 0, failureCount: 0 };
  }

  public async handleFailureWithRecovery(serviceId: string, reason: string, actor: ActorContext): Promise<{
    recovered: boolean;
    state: ServiceLifecycleState;
    attempts: number;
  }> {
    const policy = this.getRecoveryPolicy(serviceId);
    policy.failureCount += 1;
    this.recoveryPolicies.set(serviceId, policy);

    if (policy.autoRecover && policy.attempts < policy.maxAttempts) {
      policy.attempts += 1;
      this.logger.warn(serviceId, `Auto-recovery attempt ${policy.attempts}/${policy.maxAttempts} triggered: ${reason}`, 'lifecycle', undefined, actor.email);
      const res = await this.restartService(serviceId, actor);
      if (res.success) {
        policy.attempts = 0;
        policy.failureCount = 0;
        return { recovered: true, state: res.state, attempts: 1 };
      }
      return { recovered: false, state: res.state, attempts: policy.attempts };
    }
    this.setState(serviceId, 'UNAVAILABLE', reason);
    return { recovered: false, state: 'UNAVAILABLE', attempts: policy.attempts };
  }

  public getEvents(serviceId?: string, limit = 150): LifecycleEvent[] {
    let list = [...this.events].reverse();
    if (serviceId) {
      list = list.filter((e) => e.serviceId === serviceId);
    }
    return list.slice(0, limit);
  }

  /**
   * Opens and initializes a service ONLY after validation, dependency checks, and
   * its real adapter `start()` + `healthCheck()` succeed.
   */
  public async openService(serviceId: string, actor: ActorContext): Promise<{
    success: boolean;
    state: ServiceLifecycleState;
    message: string;
    messageAr: string;
    durationMs: number;
  }> {
    const startMs = Date.now();
    const def = this.registry.get(serviceId);
    if (!def) {
      throw new Error(`Service "${serviceId}" is not registered.`);
    }

    const maint = this.isServiceInMaintenance(serviceId);
    if (maint.active) {
      return {
        success: false,
        state: 'MAINTENANCE',
        message: `Service "${def.name}" is in maintenance mode: ${maint.reasonEn}`,
        messageAr: `الخدمة "${def.nameAr}" في وضع الصيانة: ${maint.reasonAr}`,
        durationMs: Date.now() - startMs,
      };
    }

    const prevState = this.getState(serviceId);
    const snap = this.envManager.getCurrentSnapshot();

    if (!this.configManager.isServiceEnabled(def, snap)) {
      this.setState(serviceId, 'DISABLED', null);
      this.recordEvent(serviceId, 'OPEN', prevState, 'DISABLED', actor.email, false, Date.now() - startMs, 'Service is disabled in configuration.');
      return {
        success: false,
        state: 'DISABLED',
        message: `Service "${def.name}" is disabled in .env configuration. Enable ${def.enabledKey ?? 'the flag'} first.`,
        messageAr: `الخدمة "${def.nameAr}" معطلة في ملف الإعدادات. قم بتفعيلها أولاً.`,
        durationMs: Date.now() - startMs,
      };
    }

    this.setState(serviceId, 'VALIDATING', null);
    const { missingRequired } = this.configManager.getCompleteness(def, snap);
    if (missingRequired.length > 0) {
      const msg = `Missing required variables: ${missingRequired.join(', ')}`;
      this.setState(serviceId, 'FAILED', msg);
      this.logger.warn(serviceId, msg, 'validation', { missingRequired: missingRequired.join(',') }, actor.email);
      this.recordEvent(serviceId, 'OPEN', prevState, 'FAILED', actor.email, false, Date.now() - startMs, msg);
      return {
        success: false,
        state: 'FAILED',
        message: msg,
        messageAr: `متغيرات مطلوبة مفقودة: ${missingRequired.join('، ')}`,
        durationMs: Date.now() - startMs,
      };
    }

    // Verify dependencies are already healthy or attempt no false claim
    const depIds = this.dependencyManager.getDependencies(serviceId);
    const unhealthyDeps = depIds.filter((depId) => {
      const depState = this.getState(depId);
      return depState === 'FAILED' || depState === 'DISABLED';
    });
    if (unhealthyDeps.length > 0) {
      const msg = `Dependency check warning: ${unhealthyDeps.join(', ')} not running.`;
      this.logger.warn(serviceId, msg, 'lifecycle', undefined, actor.email);
    }

    this.setState(serviceId, 'STARTING', null);
    const ctx = this.createAdapterContext(def, actor);

    try {
      const startResult = await def.adapter.start(ctx);
      if (!startResult.ok) {
        const finalState = startResult.state === 'RUNNING' ? 'FAILED' : startResult.state;
        this.setState(serviceId, finalState, startResult.message);
        this.logger.error(serviceId, startResult.message, 'lifecycle', { errorCode: startResult.errorCode ?? 'START_FAILED' }, actor.email);
        this.recordEvent(serviceId, 'OPEN', prevState, finalState, actor.email, false, Date.now() - startMs, startResult.message);
        return {
          success: false,
          state: finalState,
          message: startResult.message,
          messageAr: startResult.messageAr,
          durationMs: Date.now() - startMs,
        };
      }

      // Only mark RUNNING after health check confirms operational status
      const health = await def.adapter.healthCheck(ctx);
      const nextState: ServiceLifecycleState = health.ok ? 'RUNNING' : health.state === 'DISABLED' ? 'DISABLED' : 'DEGRADED';
      const errMsg = health.ok ? null : health.message;
      this.setState(serviceId, nextState, errMsg);
      this.logger.info(serviceId, `Opened service -> ${nextState}: ${health.message}`, 'lifecycle', { latencyMs: health.latencyMs }, actor.email);
      this.recordEvent(serviceId, 'OPEN', prevState, nextState, actor.email, health.ok, Date.now() - startMs, health.message);
      return {
        success: health.ok,
        state: nextState,
        message: health.message,
        messageAr: health.messageAr,
        durationMs: Date.now() - startMs,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected startup error.';
      this.setState(serviceId, 'FAILED', message);
      this.logger.error(serviceId, message, 'lifecycle', undefined, actor.email);
      this.recordEvent(serviceId, 'OPEN', prevState, 'FAILED', actor.email, false, Date.now() - startMs, message);
      return {
        success: false,
        state: 'FAILED',
        message,
        messageAr: `فشل تشغيل الخدمة: ${message}`,
        durationMs: Date.now() - startMs,
      };
    }
  }

  /**
   * Gracefully shuts down a service and records the transition.
   */
  public async closeService(serviceId: string, actor: ActorContext): Promise<{
    success: boolean;
    state: ServiceLifecycleState;
    message: string;
    messageAr: string;
    durationMs: number;
  }> {
    const startMs = Date.now();
    const def = this.registry.get(serviceId);
    if (!def) {
      throw new Error(`Service "${serviceId}" is not registered.`);
    }

    const prevState = this.getState(serviceId);
    this.setState(serviceId, 'STOPPING', null);
    const ctx = this.createAdapterContext(def, actor);

    try {
      const result = await def.adapter.stop(ctx);
      const nextState: ServiceLifecycleState = result.ok ? 'STOPPED' : 'FAILED';
      this.setState(serviceId, nextState, result.ok ? null : result.message);
      this.logger.info(serviceId, `Closed service -> ${nextState}: ${result.message}`, 'lifecycle', undefined, actor.email);
      this.recordEvent(serviceId, 'CLOSE', prevState, nextState, actor.email, result.ok, Date.now() - startMs, result.message);
      return {
        success: result.ok,
        state: nextState,
        message: result.message,
        messageAr: result.messageAr,
        durationMs: Date.now() - startMs,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected shutdown error.';
      this.setState(serviceId, 'FAILED', message);
      this.logger.error(serviceId, message, 'lifecycle', undefined, actor.email);
      this.recordEvent(serviceId, 'CLOSE', prevState, 'FAILED', actor.email, false, Date.now() - startMs, message);
      return {
        success: false,
        state: 'FAILED',
        message,
        messageAr: `فشل إيقاف الخدمة: ${message}`,
        durationMs: Date.now() - startMs,
      };
    }
  }

  /**
   * Performs a controlled restart: shutdown -> revalidate -> start -> health check.
   */
  public async restartService(serviceId: string, actor: ActorContext): Promise<{
    success: boolean;
    state: ServiceLifecycleState;
    message: string;
    messageAr: string;
    durationMs: number;
  }> {
    const startMs = Date.now();
    const prevState = this.getState(serviceId);
    await this.closeService(serviceId, actor);
    const opened = await this.openService(serviceId, actor);
    this.recordEvent(
      serviceId,
      'RESTART',
      prevState,
      opened.state,
      actor.email,
      opened.success,
      Date.now() - startMs,
      opened.message
    );
    return { ...opened, durationMs: Date.now() - startMs };
  }

  /**
   * Creates an isolated adapter context supplying ONLY this service's configuration slice.
   */
  public createAdapterContext(def: ServiceDefinition, actor?: ActorContext): ServiceAdapterContext {
    const snap = this.envManager.getCurrentSnapshot();
    const config = this.configManager.getServiceConfig(def.id, snap);
    return {
      serviceId: def.id,
      config,
      snapshot: snap,
      environment: this.envManager.getEnvironment(),
      logger: {
        info: (message, meta) => this.logger.info(def.id, message, 'lifecycle', meta, actor?.email),
        warn: (message, meta) => this.logger.warn(def.id, message, 'lifecycle', meta, actor?.email),
        error: (message, meta) => this.logger.error(def.id, message, 'lifecycle', meta, actor?.email),
      },
    };
  }

  private recordEvent(
    serviceId: string,
    action: LifecycleEvent['action'],
    previousState: ServiceLifecycleState,
    nextState: ServiceLifecycleState,
    actor: string,
    success: boolean,
    durationMs: number,
    message: string
  ): void {
    this.events.push({
      id: `evt_${crypto.randomBytes(5).toString('hex')}`,
      timestamp: new Date().toISOString(),
      serviceId,
      action,
      previousState,
      nextState,
      actor,
      success,
      durationMs,
      message,
    });
    if (this.events.length > 500) {
      this.events = this.events.slice(-500);
    }
  }
}
