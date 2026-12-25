import type { ServiceDiagnosticReport } from './types.ts';
import { EnvManager } from './EnvManager.ts';
import { ServiceConfigurationManager } from './ServiceConfigurationManager.ts';
import { ServiceDependencyManager } from './ServiceDependencyManager.ts';
import { ServiceLifecycleManager } from './ServiceLifecycleManager.ts';
import { ServiceLogger } from './ServiceLogger.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';

/**
 * Generates detailed diagnostic reports for individual services and the full platform.
 */
export class ServiceDiagnosticsManager {
  private readonly registry: ServiceRegistry;
  private readonly envManager: EnvManager;
  private readonly configManager: ServiceConfigurationManager;
  private readonly dependencyManager: ServiceDependencyManager;
  private readonly lifecycle: ServiceLifecycleManager;
  private readonly logger: ServiceLogger;

  constructor(deps: {
    registry: ServiceRegistry;
    envManager: EnvManager;
    configManager: ServiceConfigurationManager;
    dependencyManager: ServiceDependencyManager;
    lifecycle: ServiceLifecycleManager;
    logger: ServiceLogger;
  }) {
    this.registry = deps.registry;
    this.envManager = deps.envManager;
    this.configManager = deps.configManager;
    this.dependencyManager = deps.dependencyManager;
    this.lifecycle = deps.lifecycle;
    this.logger = deps.logger;
  }

  /**
   * Produces a structured diagnostic report for one service without leaking secret values.
   */
  public async diagnoseService(serviceId: string): Promise<ServiceDiagnosticReport> {
    const def = this.registry.get(serviceId);
    if (!def) {
      throw new Error(`Service "${serviceId}" is not registered.`);
    }

    const snap = this.envManager.getCurrentSnapshot();
    const { completeness, missingRequired } = this.configManager.getCompleteness(def, snap);
    const validation = this.envManager.validate();
    const invalidKeys = validation.issues
      .filter((i) => i.severity === 'error' && (def.allKeys.includes(i.key) || i.serviceId === def.id))
      .map((i) => i.key);

    const deps = this.dependencyManager.getDependencies(serviceId).map((depId) => {
      const state = this.lifecycle.getState(depId);
      return { id: depId, state, healthy: state === 'RUNNING' };
    });

    const recommendations: string[] = [];
    const recommendationsAr: string[] = [];

    if (missingRequired.length > 0) {
      recommendations.push(`Populate required settings: ${missingRequired.join(', ')}.`);
      recommendationsAr.push(`أكمل الإعدادات المطلوبة: ${missingRequired.join('، ')}.`);
    }
    if (invalidKeys.length > 0) {
      recommendations.push(`Correct invalid values for: ${invalidKeys.join(', ')}.`);
      recommendationsAr.push(`صحح القيم غير الصالحة لكل من: ${invalidKeys.join('، ')}.`);
    }
    if (def.adapter.limitationNote) {
      recommendations.push(def.adapter.limitationNote.en);
      recommendationsAr.push(def.adapter.limitationNote.ar);
    }

    const state = this.lifecycle.getState(serviceId);
    if (state === 'CONFIGURED') {
      recommendations.push('Run a connectivity or health test to verify operational readiness.');
      recommendationsAr.push('شغّل اختبار الاتصال أو فحص الحالة للتحقق من الجاهزية الفعلية.');
    }

    const extra = def.adapter.diagnose ? await def.adapter.diagnose(this.lifecycle.createAdapterContext(def)) : {};

    return {
      serviceId: def.id,
      serviceName: def.name,
      serviceNameAr: def.nameAr,
      generatedAt: new Date().toISOString(),
      state,
      configCompleteness: completeness,
      missingRequired,
      invalidKeys,
      dependencies: deps,
      adapterCapability: def.adapter.capability,
      adapterLimitation: def.adapter.limitationNote?.en,
      adapterLimitationAr: def.adapter.limitationNote?.ar,
      recentErrors: this.logger.getRecentErrors(serviceId, 10),
      recommendations: [...recommendations, ...(extra.recommendations ?? [])],
      recommendationsAr: [...recommendationsAr, ...(extra.recommendationsAr ?? [])],
    };
  }
}
