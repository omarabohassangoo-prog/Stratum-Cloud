import type { AccessRole, ActorContext, Permission } from './types.ts';

export type RbacAction =
  | 'create'
  | 'read'
  | 'update'
  | 'delete'
  | 'list'
  | 'search'
  | 'export'
  | 'import'
  | 'approve'
  | 'reject'
  | 'publish'
  | 'archive'
  | 'manage'
  | 'configure'
  | 'execute';

export interface RbacPolicyRule {
  id: string;
  roleId: AccessRole;
  resource: string;
  action: RbacAction | '*';
  effect: 'allow' | 'deny';
  conditions?: {
    sameTenant?: boolean;
    ownerOnly?: boolean;
    allowedStatuses?: string[];
    department?: string;
  };
  allowedFields?: string[];
  deniedFields?: string[];
}

const ALL_PERMISSIONS: Permission[] = [
  'env:read',
  'env:write',
  'env:delete',
  'env:export',
  'env:import',
  'service:read',
  'service:configure',
  'service:lifecycle',
  'service:test',
  'service:register',
  'service:unregister',
  'service:maintenance',
  'secret:read_metadata',
  'secret:rotate',
  'history:read',
  'history:rollback',
  'logs:read',
  'diagnostics:read',
  'backup:manage',
  'email:manage',
  'notifications:read',
  'notifications:manage',
  'errors:read',
  'errors:manage',
  'warnings:read',
  'warnings:manage',
  'system:mode_manage',
  'rbac:manage',
  'billing:read',
  'billing:manage',
  'reports:read',
  'reports:export',
  'privacy:read',
  'privacy:manage',
];

const ROLE_INHERITANCE: Record<AccessRole, AccessRole[]> = {
  user: [],
  viewer: ['user'],
  auditor: ['viewer'],
  support: ['viewer'],
  accountant: ['viewer'],
  operator: ['viewer'],
  developer: ['operator'],
  manager: ['operator', 'auditor', 'accountant'],
  admin: ['manager', 'developer', 'support'],
  super_admin: ['admin'],
};

const DIRECT_ROLE_PERMISSIONS: Record<AccessRole, Permission[]> = {
  user: ['notifications:read', 'billing:read', 'privacy:read'],
  viewer: ['env:read', 'service:read', 'diagnostics:read'],
  auditor: ['secret:read_metadata', 'history:read', 'logs:read', 'errors:read', 'warnings:read', 'reports:read', 'reports:export', 'privacy:read'],
  support: ['errors:read', 'warnings:read', 'privacy:read'],
  accountant: ['billing:read', 'billing:manage', 'reports:read', 'reports:export'],
  operator: ['service:lifecycle', 'service:test', 'service:maintenance', 'logs:read', 'warnings:read', 'errors:read'],
  developer: ['service:configure', 'reports:read', 'history:read'],
  manager: ['notifications:manage', 'warnings:manage', 'privacy:manage'],
  admin: ['env:write', 'env:export', 'service:register', 'secret:rotate', 'history:rollback', 'backup:manage', 'email:manage', 'errors:manage', 'system:mode_manage', 'rbac:manage'],
  super_admin: ALL_PERMISSIONS,
};

/**
 * Enforces strict Role-Based Access Control (RBAC) with role inheritance,
 * conditional attribute rules, field-level filtering, and cache invalidation.
 */
export class ServiceAccessControl {
  private readonly roleCache = new Map<AccessRole, Permission[]>();
  private customPolicies: RbacPolicyRule[] = [];
  private readonly onUnauthorizedHooks: Array<(detail: { actor: ActorContext; permission: string; reason: string }) => void> = [];

  public onUnauthorized(cb: (detail: { actor: ActorContext; permission: string; reason: string }) => void): void {
    this.onUnauthorizedHooks.push(cb);
  }

  public setCustomPolicies(policies: RbacPolicyRule[]): void {
    this.customPolicies = policies;
    this.invalidateCache();
  }

  public invalidateCache(): void {
    this.roleCache.clear();
  }

  private resolvePermissionsRecursive(role: AccessRole, visited = new Set<AccessRole>()): Set<Permission> {
    if (visited.has(role)) return new Set();
    visited.add(role);
    const out = new Set<Permission>(DIRECT_ROLE_PERMISSIONS[role] ?? []);
    for (const parent of ROLE_INHERITANCE[role] ?? []) {
      for (const perm of this.resolvePermissionsRecursive(parent, visited)) {
        out.add(perm);
      }
    }
    return out;
  }

  /**
   * Returns all permissions granted to a given role (including inherited permissions).
   */
  public getPermissionsForRole(role: AccessRole): Permission[] {
    const cached = this.roleCache.get(role);
    if (cached) return [...cached];
    const resolved = Array.from(this.resolvePermissionsRecursive(role));
    this.roleCache.set(role, resolved);
    return [...resolved];
  }

  /**
   * Checks whether the actor has the specified permission.
   */
  public can(actor: ActorContext, permission: Permission): boolean {
    const perms = this.getPermissionsForRole(actor.role);
    return perms.includes(permission);
  }

  /**
   * Evaluates fine-grained conditional RBAC policy rules against a target resource record.
   */
  public evaluatePolicy(params: {
    actor: ActorContext;
    resource: string;
    action: RbacAction;
    record?: { tenant_id?: string; owner_id?: string; user_id?: string; status?: string; department?: string };
  }): { allowed: boolean; reason: string; deniedFields: string[] } {
    if (params.actor.role === 'super_admin') {
      return { allowed: true, reason: 'super_admin bypass', deniedFields: [] };
    }

    const matching = this.customPolicies.filter(
      (p) =>
        p.roleId === params.actor.role &&
        (p.resource === params.resource || p.resource === '*') &&
        (p.action === params.action || p.action === '*')
    );

    const denyRule = matching.find((p) => p.effect === 'deny');
    if (denyRule) {
      return { allowed: false, reason: `Explicit deny policy (${denyRule.id})`, deniedFields: denyRule.deniedFields ?? [] };
    }

    const allowRule = matching.find((p) => p.effect === 'allow');
    if (allowRule?.conditions && params.record) {
      if (allowRule.conditions.ownerOnly && params.record.user_id && params.record.user_id !== params.actor.id) {
        return { allowed: false, reason: 'Ownership condition failed', deniedFields: [] };
      }
      if (allowRule.conditions.allowedStatuses && params.record.status && !allowRule.conditions.allowedStatuses.includes(params.record.status)) {
        return { allowed: false, reason: `Status "${params.record.status}" not permitted`, deniedFields: [] };
      }
    }

    return {
      allowed: true,
      reason: allowRule ? `Allowed by policy (${allowRule.id})` : 'Allowed by role baseline',
      deniedFields: allowRule?.deniedFields ?? [],
    };
  }

  public filterFields<T extends Record<string, unknown>>(record: T, deniedFields: string[]): Partial<T> {
    if (!deniedFields || deniedFields.length === 0) return record;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      if (!deniedFields.includes(k)) {
        out[k] = v;
      }
    }
    return out as Partial<T>;
  }

  /**
   * Throws a structured authorization error when the actor lacks permission.
   */
  public assertPermission(actor: ActorContext, permission: Permission): void {
    if (!this.can(actor, permission)) {
      const reason = `Access denied: role "${actor.role}" lacks required permission "${permission}".`;
      for (const hook of this.onUnauthorizedHooks) {
        try {
          hook({ actor, permission, reason });
        } catch {
          // Never fail error throwing from hook
        }
      }
      const err = new Error(reason);
      (err as Error & { statusCode?: number; code?: string }).statusCode = 403;
      (err as Error & { statusCode?: number; code?: string }).code = 'FORBIDDEN';
      throw err;
    }
  }

  /**
   * Returns the complete RBAC matrix for all roles.
   */
  public getRoleMatrix(): Record<AccessRole, Permission[]> {
    return {
      super_admin: this.getPermissionsForRole('super_admin'),
      admin: this.getPermissionsForRole('admin'),
      manager: this.getPermissionsForRole('manager'),
      developer: this.getPermissionsForRole('developer'),
      accountant: this.getPermissionsForRole('accountant'),
      support: this.getPermissionsForRole('support'),
      operator: this.getPermissionsForRole('operator'),
      auditor: this.getPermissionsForRole('auditor'),
      viewer: this.getPermissionsForRole('viewer'),
      user: this.getPermissionsForRole('user'),
    };
  }

  public getRoleInheritance(): Record<AccessRole, AccessRole[]> {
    return ROLE_INHERITANCE;
  }
}

