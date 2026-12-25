import { ServiceRegistry } from './ServiceRegistry.ts';

/**
 * Resolves service dependency trees, detects circular dependencies,
 * and computes deterministic startup and shutdown orderings.
 */
export class ServiceDependencyManager {
  private readonly registry: ServiceRegistry;

  constructor(registry: ServiceRegistry) {
    this.registry = registry;
  }

  /**
   * Returns direct dependencies for a service.
   */
  public getDependencies(serviceId: string): string[] {
    const svc = this.registry.get(serviceId);
    return svc ? [...svc.dependencies] : [];
  }

  /**
   * Returns all transitive dependencies in initialization order (dependencies first).
   */
  public getStartupOrderForService(serviceId: string): string[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const order: string[] = [];

    const visit = (id: string) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) {
        throw new Error(`Circular service dependency detected involving "${id}".`);
      }
      const svc = this.registry.get(id);
      if (!svc) return;

      visiting.add(id);
      for (const dep of svc.dependencies) {
        visit(dep);
      }
      visiting.delete(id);
      visited.add(id);
      order.push(id);
    };

    visit(serviceId);
    return order;
  }

  /**
   * Returns global startup order for all registered services (topological sort).
   */
  public getGlobalStartupOrder(): string[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const order: string[] = [];

    const visit = (id: string) => {
      if (visited.has(id)) return;
      if (visiting.has(id)) {
        throw new Error(`Circular service dependency detected involving "${id}".`);
      }
      const svc = this.registry.get(id);
      if (!svc) return;
      visiting.add(id);
      for (const dep of svc.dependencies) {
        visit(dep);
      }
      visiting.delete(id);
      visited.add(id);
      order.push(id);
    };

    for (const svc of this.registry.getAll()) {
      visit(svc.id);
    }
    return order;
  }

  /**
   * Returns global shutdown order (exact reverse of startup order).
   */
  public getGlobalShutdownOrder(): string[] {
    return [...this.getGlobalStartupOrder()].reverse();
  }

  /**
   * Detects any circular dependency chains across the registry.
   */
  public detectCycles(): string[][] {
    const cycles: string[][] = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const stack: string[] = [];

    const dfs = (id: string) => {
      if (visited.has(id)) return;
      visiting.add(id);
      stack.push(id);
      const svc = this.registry.get(id);
      if (svc) {
        for (const dep of svc.dependencies) {
          if (visiting.has(dep)) {
            const idx = stack.indexOf(dep);
            cycles.push([...stack.slice(idx), dep]);
          } else if (!visited.has(dep)) {
            dfs(dep);
          }
        }
      }
      stack.pop();
      visiting.delete(id);
      visited.add(id);
    };

    for (const svc of this.registry.getAll()) {
      dfs(svc.id);
    }
    return cycles;
  }

  /**
   * Returns a graph structure (nodes + edges) for frontend dependency visualization.
   */
  public getDependencyGraph(): {
    nodes: Array<{ id: string; name: string; nameAr: string; categoryNumber: number; dependencies: string[] }>;
    edges: Array<{ from: string; to: string }>;
  } {
    const all = this.registry.getAll();
    const nodes = all.map((s) => ({
      id: s.id,
      name: s.name,
      nameAr: s.nameAr,
      categoryNumber: s.categoryNumber,
      dependencies: s.dependencies,
    }));
    const edges: Array<{ from: string; to: string }> = [];
    for (const svc of all) {
      for (const dep of svc.dependencies) {
        if (this.registry.get(dep)) {
          edges.push({ from: svc.id, to: dep });
        }
      }
    }
    return { nodes, edges };
  }
}
