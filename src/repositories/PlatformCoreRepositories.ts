import crypto from 'node:crypto';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';

export interface TenantRow {
  id: string;
  slug: string;
  name: string;
  name_ar: string;
  plan: string;
  status: 'active' | 'suspended' | 'archived';
  isolation_mode: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface OrganizationRow {
  id: string;
  tenant_id: string;
  slug: string;
  name: string;
  name_ar: string;
  domain: string;
  status: 'active' | 'inactive' | 'archived';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface UserRow {
  id: string;
  tenant_id: string;
  organization_id: string | null;
  email: string;
  name: string;
  primary_role: string;
  password_salt: string;
  password_hash: string;
  email_verified: number;
  phone_verified: number;
  status: string;
  mfa_enabled: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface AuditLogRow {
  id: string;
  tenant_id: string;
  actor_id: string | null;
  actor_email: string;
  actor_role: string;
  area: string;
  action: string;
  target_type: string;
  target_id: string;
  summary: string;
  metadata_json: string;
  created_at: string;
}

function repoDeps(engine: DatabaseEngine) {
  return {
    conn: engine.connection,
    qb: engine.queryBuilder,
    tx: engine.tx,
    validator: engine.validator,
    perf: engine.perf,
    cacheTtlMs: engine.configuration.config.readCacheTtlMs,
  };
}

export class TenantRepository extends DatabaseRepository<TenantRow> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'tenants',
      columns: ['id', 'slug', 'name', 'name_ar', 'plan', 'status', 'isolation_mode', 'created_at', 'updated_at', 'deleted_at'],
      softDeletable: true,
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public findBySlug(slug: string): TenantRow | null {
    return this.conn.get<TenantRow>(
      `SELECT ${this.columns.join(', ')} FROM tenants WHERE slug = ? AND deleted_at IS NULL LIMIT 1`,
      [slug],
      this.table
    ) ?? null;
  }
}

export class OrganizationRepository extends DatabaseRepository<OrganizationRow> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'organizations',
      columns: ['id', 'tenant_id', 'slug', 'name', 'name_ar', 'domain', 'status', 'created_at', 'updated_at', 'deleted_at'],
      softDeletable: true,
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public listByTenant(tenantId: string): OrganizationRow[] {
    return this.conn.all<OrganizationRow>(
      `SELECT ${this.columns.join(', ')} FROM organizations WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
      [tenantId],
      this.table
    );
  }
}

export class UserRepository extends DatabaseRepository<UserRow> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'users',
      columns: [
        'id', 'tenant_id', 'organization_id', 'email', 'name', 'primary_role',
        'password_salt', 'password_hash', 'email_verified', 'phone_verified',
        'status', 'mfa_enabled', 'last_login_at', 'created_at', 'updated_at', 'deleted_at',
      ],
      softDeletable: true,
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public findByEmail(email: string): UserRow | null {
    const clean = email.trim().toLowerCase();
    return this.conn.get<UserRow>(
      `SELECT ${this.columns.join(', ')} FROM users WHERE email = ? AND deleted_at IS NULL LIMIT 1`,
      [clean],
      this.table
    ) ?? null;
  }

  public countUsers(tenantId?: string): number {
    const sql = tenantId
      ? 'SELECT COUNT(*) AS c FROM users WHERE tenant_id = ? AND deleted_at IS NULL'
      : 'SELECT COUNT(*) AS c FROM users WHERE deleted_at IS NULL';
    const row = this.conn.get<{ c: number }>(sql, tenantId ? [tenantId] : [], this.table);
    return Number(row?.c ?? 0);
  }

  public assignRole(userId: string, roleId: string, tenantId = 'default', assignedBy = 'system'): void {
    this.conn.run(
      `INSERT OR IGNORE INTO user_roles (id, user_id, role_id, tenant_id, assigned_by, assigned_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [`ur_${crypto.randomBytes(5).toString('hex')}`, userId, roleId, tenantId, assignedBy, new Date().toISOString()],
      'user_roles',
      'ASSIGN_ROLE'
    );
  }

  public listSafeUsers(tenantId?: string) {
    const sql = tenantId
      ? 'SELECT id, tenant_id, organization_id, email, name, primary_role, email_verified, status, mfa_enabled, last_login_at, created_at FROM users WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at DESC'
      : 'SELECT id, tenant_id, organization_id, email, name, primary_role, email_verified, status, mfa_enabled, last_login_at, created_at FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC';
    return this.conn.all<Omit<UserRow, 'password_salt' | 'password_hash' | 'deleted_at'>>(sql, tenantId ? [tenantId] : [], this.table);
  }
}

export class RoleRepository extends DatabaseRepository<{ id: string; name: string; name_ar: string; hierarchy_level: number; description: string; created_at: string }> {
  constructor(engine: DatabaseEngine) {
    super({ ...repoDeps(engine), table: 'roles', columns: ['id', 'name', 'name_ar', 'hierarchy_level', 'description', 'created_at'] });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public getPermissionsForRole(roleId: string): string[] {
    const rows = this.conn.all<{ code: string }>(
      'SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ?',
      [roleId],
      'role_permissions'
    );
    return rows.map((r) => r.code);
  }
}

export class PermissionRepository extends DatabaseRepository<{ id: string; code: string; domain: string; description: string; created_at: string }> {
  constructor(engine: DatabaseEngine) {
    super({ ...repoDeps(engine), table: 'permissions', columns: ['id', 'code', 'domain', 'description', 'created_at'] });
    engine.registerCacheHook(() => this.invalidateCache());
  }
}

export class SessionRepository extends DatabaseRepository<{
  id: string;
  user_id: string;
  tenant_id: string;
  token_hash: string;
  ip_hash: string;
  user_agent: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'sessions',
      columns: ['id', 'user_id', 'tenant_id', 'token_hash', 'ip_hash', 'user_agent', 'expires_at', 'revoked_at', 'created_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public recordSession(params: { userId: string; tenantId?: string; rawToken: string; ttlSeconds: number; ipHash?: string }): string {
    const id = `ses_${crypto.randomBytes(6).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(params.rawToken).digest('hex');
    const now = new Date();
    const exp = new Date(now.getTime() + params.ttlSeconds * 1000).toISOString();
    this.upsert('token_hash', {
      id,
      user_id: params.userId,
      tenant_id: params.tenantId ?? 'default',
      token_hash: tokenHash,
      ip_hash: params.ipHash ?? '',
      user_agent: '',
      expires_at: exp,
      revoked_at: null,
      created_at: now.toISOString(),
    });
    return id;
  }

  public isTokenRevoked(rawToken: string): boolean {
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const row = this.conn.get<{ revoked_at: string | null; expires_at: string }>(
      'SELECT revoked_at, expires_at FROM sessions WHERE token_hash = ? LIMIT 1',
      [tokenHash],
      this.table
    );
    if (!row) return false;
    if (row.revoked_at) return true;
    return Date.parse(row.expires_at) < Date.now();
  }

  public revokeByToken(rawToken: string): boolean {
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const res = this.conn.run(
      'UPDATE sessions SET revoked_at = ? WHERE token_hash = ?',
      [new Date().toISOString(), tokenHash],
      this.table,
      'REVOKE_SESSION'
    );
    this.invalidateCache();
    return res.changes > 0;
  }
}

export class ApiKeyRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  user_id: string | null;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes_json: string;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'api_keys',
      columns: ['id', 'tenant_id', 'user_id', 'name', 'key_prefix', 'key_hash', 'scopes_json', 'last_used_at', 'expires_at', 'revoked_at', 'created_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  /**
   * Generates a scoped API key, returning the raw key ONCE while storing only prefix + SHA-256 hash.
   */
  public issueKey(params: { tenantId?: string; userId?: string; name: string; scopes: string[] }) {
    const id = `key_${crypto.randomBytes(5).toString('hex')}`;
    const rawKey = `str_${crypto.randomBytes(24).toString('base64url')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = rawKey.slice(0, 12);
    this.create({
      id,
      tenant_id: params.tenantId ?? 'default',
      user_id: params.userId ?? null,
      name: params.name.slice(0, 80),
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes_json: JSON.stringify(params.scopes),
      created_at: new Date().toISOString(),
    });
    return { id, keyPrefix, rawKey };
  }
}

export class AuditLogRepository extends DatabaseRepository<AuditLogRow> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'audit_logs',
      columns: ['id', 'tenant_id', 'actor_id', 'actor_email', 'actor_role', 'area', 'action', 'target_type', 'target_id', 'summary', 'metadata_json', 'created_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public append(entry: {
    tenantId?: string;
    actorId?: string;
    actorEmail: string;
    actorRole: string;
    area: string;
    action: string;
    targetType?: string;
    targetId: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }): AuditLogRow {
    return this.create({
      id: `aud_${crypto.randomBytes(5).toString('hex')}`,
      tenant_id: entry.tenantId ?? 'default',
      actor_id: entry.actorId ?? null,
      actor_email: entry.actorEmail,
      actor_role: entry.actorRole,
      area: entry.area,
      action: entry.action,
      target_type: entry.targetType ?? 'record',
      target_id: entry.targetId,
      summary: entry.summary.slice(0, 300),
      metadata_json: JSON.stringify(entry.metadata ?? {}),
      created_at: new Date().toISOString(),
    });
  }
}
