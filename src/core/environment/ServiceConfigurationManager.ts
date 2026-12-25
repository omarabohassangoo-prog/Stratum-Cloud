import type { EnvSnapshot, ServiceDefinition } from './types.ts';
import { EnvManager } from './EnvManager.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';

/**
 * Extracts isolated, read-only configuration slices for individual services and modules
 * so no module ever reads unrelated environment variables.
 */
export class ServiceConfigurationManager {
  private readonly envManager: EnvManager;
  private readonly registry: ServiceRegistry;

  constructor(envManager: EnvManager, registry: ServiceRegistry) {
    this.envManager = envManager;
    this.registry = registry;
  }

  /**
   * Returns the frozen configuration subset belonging exclusively to `serviceId`.
   */
  public getServiceConfig(serviceId: string, snapshot?: EnvSnapshot): Readonly<Record<string, string>> {
    const def = this.registry.get(serviceId);
    if (!def) {
      throw new Error(`Service "${serviceId}" not found in registry.`);
    }
    const snap = snapshot ?? this.envManager.getCurrentSnapshot();
    const slice: Record<string, string> = {};
    for (const key of def.allKeys) {
      if (Object.prototype.hasOwnProperty.call(snap.values, key)) {
        slice[key] = snap.values[key];
      } else {
        slice[key] = '';
      }
    }
    return Object.freeze(slice);
  }

  /**
   * Evaluates configuration completeness percentage and missing required keys for a service.
   */
  public getCompleteness(def: ServiceDefinition, snapshot?: EnvSnapshot): {
    completeness: number;
    configuredCount: number;
    totalCount: number;
    missingRequired: string[];
  } {
    const snap = snapshot ?? this.envManager.getCurrentSnapshot();
    const totalCount = def.allKeys.length;
    const configuredCount = def.allKeys.filter((k) => (snap.values[k] ?? '').trim().length > 0).length;
    const missingRequired = def.requiredKeys.filter((k) => (snap.values[k] ?? '').trim().length === 0);

    const completeness = totalCount === 0 ? 100 : Math.round((configuredCount / totalCount) * 100);
    return {
      completeness,
      configuredCount,
      totalCount,
      missingRequired,
    };
  }

  /**
   * Determines whether a service's enabled flag is currently turned on.
   * Note: enabled=true does NOT imply RUNNING.
   */
  public isServiceEnabled(def: ServiceDefinition, snapshot?: EnvSnapshot): boolean {
    if (!def.enabledKey) return true;
    const snap = snapshot ?? this.envManager.getCurrentSnapshot();
    return snap.values[def.enabledKey] === 'true';
  }
}
