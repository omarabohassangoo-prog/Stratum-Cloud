import type { ActorContext, ServiceDefinition, ServiceRuntimeStatus } from './types.ts';
import { EnvManager } from './EnvManager.ts';
import { ServiceConfigurationManager } from './ServiceConfigurationManager.ts';
import { ServiceHealthManager } from './ServiceHealthManager.ts';
import { ServiceLifecycleManager } from './ServiceLifecycleManager.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';
import { ServiceTestingEngine } from './ServiceTestingEngine.ts';

/**
 * Provides unified read/control operations over registered services, combining
 * definition metadata, configuration completeness, lifecycle state, health, and test results.
 */
export class ServiceManager {
  private readonly registry: ServiceRegistry;
  private readonly envManager: EnvManager;
  private readonly configManager: ServiceConfigurationManager;
  private readonly lifecycle: ServiceLifecycleManager;
  private readonly health: ServiceHealthManager;
  private readonly tester: ServiceTestingEngine;

  constructor(deps: {
    registry: ServiceRegistry;
    envManager: EnvManager;
    configManager: ServiceConfigurationManager;
    lifecycle: ServiceLifecycleManager;
    health: ServiceHealthManager;
    tester: ServiceTestingEngine;
  }) {
    this.registry = deps.registry;
    this.envManager = deps.envManager;
    this.configManager = deps.configManager;
    this.lifecycle = deps.lifecycle;
    this.health = deps.health;
    this.tester = deps.tester;
  }

  /**
   * Builds a rich runtime view for a single service without exposing secrets.
   */
  public getServiceStatus(serviceId: string): ServiceRuntimeStatus | undefined {
    const def = this.registry.get(serviceId);
    if (!def) return undefined;
    return this.toRuntimeStatus(def);
  }

  /**
   * Returns runtime views for all registered services.
   */
  public getAllServices(): ServiceRuntimeStatus[] {
    return this.registry.getAll().map((def) => this.toRuntimeStatus(def));
  }

  public async open(serviceId: string, actor: ActorContext) {
    return this.lifecycle.openService(serviceId, actor);
  }

  public async close(serviceId: string, actor: ActorContext) {
    return this.lifecycle.closeService(serviceId, actor);
  }

  public async restart(serviceId: string, actor: ActorContext) {
    return this.lifecycle.restartService(serviceId, actor);
  }

  private toRuntimeStatus(def: ServiceDefinition): ServiceRuntimeStatus {
    const snap = this.envManager.getCurrentSnapshot();
    const enabled = this.configManager.isServiceEnabled(def, snap);
    const { completeness, configuredCount, totalCount, missingRequired } =
      this.configManager.getCompleteness(def, snap);
    const latestTest = this.tester.getLatestResult(def.id);
    const lastHealth = this.health.getLastReport(def.id);

    return {
      id: def.id,
      categoryNumber: def.categoryNumber,
      section: def.section,
      name: def.name,
      nameAr: def.nameAr,
      category: def.category,
      categoryAr: def.categoryAr,
      description: def.description,
      descriptionAr: def.descriptionAr,
      version: def.version,
      enabled,
      enabledKey: def.enabledKey,
      state: this.lifecycle.getState(def.id),
      lastOperationalStatus: this.lifecycle.getLastOperationalState(def.id),
      lastTestAt: latestTest?.endedAt ?? null,
      lastTestResult: latestTest?.result ?? null,
      lastHealthAt: lastHealth?.checkedAt ?? null,
      lastHealthSummary: lastHealth?.summary ?? null,
      lastHealthSummaryAr: lastHealth?.summaryAr ?? null,
      lastError: this.lifecycle.getLastError(def.id),
      configCompleteness: completeness,
      configuredKeysCount: configuredCount,
      totalKeysCount: totalCount,
      missingRequiredKeys: missingRequired,
      requiredKeys: def.requiredKeys,
      optionalKeys: def.optionalKeys,
      dependencies: def.dependencies,
      supportsHotReload: def.supportsHotReload,
      critical: Boolean(def.critical),
      adapterCapability: def.adapter.capability,
      adapterLimitation: def.adapter.limitationNote,
    };
  }
}
