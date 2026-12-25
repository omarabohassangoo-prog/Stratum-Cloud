import type { ServiceDefinition } from './types.ts';

/**
 * Dynamic registry storing all discovered and custom-registered service definitions.
 */
export class ServiceRegistry {
  private readonly services = new Map<string, ServiceDefinition>();

  /**
   * Registers a new service definition. Throws if ID already exists unless `overwrite` is true.
   */
  public register(definition: ServiceDefinition, overwrite = false): void {
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(definition.id)) {
      throw new Error(`Invalid service ID "${definition.id}". Use lowercase snake_case.`);
    }
    if (this.services.has(definition.id) && !overwrite) {
      throw new Error(`Service "${definition.id}" is already registered.`);
    }
    this.services.set(definition.id, definition);
  }

  /**
   * Registers multiple service definitions in order.
   */
  public registerMany(definitions: ServiceDefinition[]): void {
    for (const def of definitions) {
      this.register(def, true);
    }
  }

  /**
   * Safely removes a service from the registry after verifying no other services depend on it.
   */
  public unregister(serviceId: string): void {
    const dependents = this.getDependents(serviceId);
    if (dependents.length > 0) {
      throw new Error(
        `Cannot unregister "${serviceId}": depended on by ${dependents.map((d) => d.id).join(', ')}.`
      );
    }
    if (!this.services.delete(serviceId)) {
      throw new Error(`Service "${serviceId}" is not registered.`);
    }
  }

  /**
   * Retrieves a service definition by ID.
   */
  public get(serviceId: string): ServiceDefinition | undefined {
    return this.services.get(serviceId);
  }

  /**
   * Returns all registered service definitions sorted by category number.
   */
  public getAll(): ServiceDefinition[] {
    return Array.from(this.services.values()).sort((a, b) => a.categoryNumber - b.categoryNumber);
  }

  /**
   * Returns all services that directly depend on `serviceId`.
   */
  public getDependents(serviceId: string): ServiceDefinition[] {
    return this.getAll().filter((s) => s.dependencies.includes(serviceId));
  }

  /**
   * Builds a map from environment variable key to its owning service ID.
   */
  public buildKeyOwnershipMap(): Map<string, string> {
    const map = new Map<string, string>();
    for (const svc of this.getAll()) {
      for (const key of svc.allKeys) {
        map.set(key, svc.id);
      }
    }
    return map;
  }
}
