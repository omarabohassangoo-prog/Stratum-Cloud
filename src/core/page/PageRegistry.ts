import {
  REQUIRED_PAGE_COMPONENTS,
  validatePageDefinition,
  type GlobalPageType,
  type PageDefinition,
  type PageRole,
  type PageValidationResult,
} from './PageSchema.ts';

export interface ComplianceReport {
  generatedAt: string;
  requiredOrder: readonly string[];
  totalRegistered: number;
  compliantCount: number;
  violationCount: number;
  byType: Record<string, number>;
  violations: Array<{ pageId: string; path: string; errors: string[] }>;
}

const ROLE_LEVEL: Record<PageRole, number> = {
  public: 0,
  user: 1,
  viewer: 1,
  support: 2,
  accountant: 2,
  auditor: 2,
  developer: 3,
  operator: 3,
  manager: 4,
  admin: 5,
  super_admin: 6,
};

/**
 * Central Page Registry enforcing the Mandatory Global Page Structure Architecture.
 * Rejects any page definition that omits or reorders any of the 8 required components.
 */
export class PageRegistry {
  private readonly pages = new Map<string, PageDefinition>();
  private readonly pathIndex = new Map<string, string>();

  public register(definition: PageDefinition): PageDefinition {
    const validation = validatePageDefinition(definition);
    if (!validation.valid) {
      throw new Error(
        `PageRegistry rejected "${definition.id}": ${validation.errors.join(' ')}`
      );
    }
    this.pages.set(definition.id, definition);
    this.pathIndex.set(definition.path, definition.id);
    return definition;
  }

  public registerMany(definitions: PageDefinition[]): void {
    for (const def of definitions) {
      this.register(def);
    }
  }

  public get(id: string): PageDefinition | undefined {
    return this.pages.get(id);
  }

  public getByPath(path: string): PageDefinition | undefined {
    const clean = path === '/' ? '/' : path.replace(/\/+$/, '');
    const id = this.pathIndex.get(clean);
    return id ? this.pages.get(id) : undefined;
  }

  public getAll(): PageDefinition[] {
    return Array.from(this.pages.values());
  }

  public getByType(pageType: GlobalPageType): PageDefinition[] {
    return this.getAll().filter((p) => p.pageType === pageType);
  }

  public validateAll(): PageValidationResult[] {
    return this.getAll().map((p) => validatePageDefinition(p));
  }

  public canAccess(pageId: string, userRole: PageRole = 'public'): boolean {
    const def = this.pages.get(pageId);
    if (!def) return false;
    if (def.permissions.includes('public')) return true;
    const userLevel = ROLE_LEVEL[userRole] ?? 0;
    return def.permissions.some((required) => userLevel >= (ROLE_LEVEL[required] ?? 99));
  }

  public generateComplianceReport(): ComplianceReport {
    const all = this.getAll();
    const byType: Record<string, number> = {};
    const violations: ComplianceReport['violations'] = [];

    for (const def of all) {
      byType[def.pageType] = (byType[def.pageType] ?? 0) + 1;
      const check = validatePageDefinition(def);
      if (!check.valid) {
        violations.push({ pageId: def.id, path: def.path, errors: check.errors });
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      requiredOrder: REQUIRED_PAGE_COMPONENTS,
      totalRegistered: all.length,
      compliantCount: all.length - violations.length,
      violationCount: violations.length,
      byType,
      violations,
    };
  }
}
