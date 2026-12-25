import type { ServiceHealthReport } from './types.ts';
import { ServiceLifecycleManager } from './ServiceLifecycleManager.ts';
import { ServiceLogger } from './ServiceLogger.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';

/**
 * Tracks real health-check executions and timestamps across all registered services.
 */
export class ServiceHealthManager {
  private readonly registry: ServiceRegistry;
  private readonly lifecycle: ServiceLifecycleManager;
  private readonly logger: ServiceLogger;
  private readonly lastReports = new Map<string, ServiceHealthReport>();

  constructor(registry: ServiceRegistry, lifecycle: ServiceLifecycleManager, logger: ServiceLogger) {
    this.registry = registry;
    this.lifecycle = lifecycle;
    this.logger = logger;
  }

  /**
   * Executes a real health probe for a single service and updates its tracked status.
   */
  public async checkService(serviceId: string): Promise<ServiceHealthReport> {
    const def = this.registry.get(serviceId);
    if (!def) {
      throw new Error(`Service "${serviceId}" is not registered.`);
    }

    const ctx = this.lifecycle.createAdapterContext(def);
    const start = Date.now();
    try {
      const result = await def.adapter.healthCheck(ctx);
      const report: ServiceHealthReport = {
        serviceId,
        healthy: result.ok,
        state: result.state,
        checkedAt: new Date().toISOString(),
        latencyMs: result.latencyMs || Date.now() - start,
        summary: result.message,
        summaryAr: result.messageAr,
        metrics: {
          latencyMs: result.latencyMs || Date.now() - start,
          adapterCapability: def.adapter.capability,
        },
      };
      this.lastReports.set(serviceId, report);
      this.logger.log(
        result.ok ? 'info' : result.state === 'DISABLED' ? 'debug' : 'warn',
        'health',
        serviceId,
        result.message,
        { metadata: { latencyMs: report.latencyMs, state: result.state } }
      );
      return report;
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Health check threw unexpected error.';
      const report: ServiceHealthReport = {
        serviceId,
        healthy: false,
        state: 'FAILED',
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - start,
        summary: msg,
        summaryAr: `فشل فحص الحالة: ${msg}`,
        metrics: { latencyMs: Date.now() - start },
      };
      this.lastReports.set(serviceId, report);
      this.logger.error(serviceId, msg, 'health');
      return report;
    }
  }

  public getLastReport(serviceId: string): ServiceHealthReport | undefined {
    return this.lastReports.get(serviceId);
  }

  public getAllLastReports(): ServiceHealthReport[] {
    return Array.from(this.lastReports.values());
  }
}
