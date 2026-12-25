import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabasePerformanceMonitor } from './DatabasePerformanceMonitor.ts';
import type { DatabaseQueryBuilder } from './DatabaseQueryBuilder.ts';
import type { DatabaseTransactionManager } from './DatabaseTransactionManager.ts';
import type { DatabaseValidator } from './DatabaseValidator.ts';
import type { PaginatedResult, QueryOptions, SqlPrimitive } from './types.ts';

export interface Repository<T> {
  create(data: Record<string, unknown>): T;
  findById(id: string): T | null;
  findAll(options?: QueryOptions): PaginatedResult<T>;
  update(id: string, patch: Record<string, unknown>): T | null;
  delete(id: string, hard?: boolean): boolean;
}

/**
 * Generic repository base class providing parameterized SQLite CRUD,
 * TTL-bounded read caching with automatic invalidation on write, and transactions.
 */
export class DatabaseRepository<T = Record<string, unknown>> implements Repository<T> {
  protected readonly table: string;
  protected readonly primaryKey: string;
  protected readonly columns: string[];
  protected readonly softDeletable: boolean;
  protected readonly conn: DatabaseConnectionManager;
  protected readonly qb: DatabaseQueryBuilder;
  protected readonly tx: DatabaseTransactionManager;
  protected readonly validator: DatabaseValidator;
  protected readonly perf: DatabasePerformanceMonitor;
  private readonly cache = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly cacheTtlMs: number;

  constructor(deps: {
    table: string;
    primaryKey?: string;
    columns: string[];
    softDeletable?: boolean;
    conn: DatabaseConnectionManager;
    qb: DatabaseQueryBuilder;
    tx: DatabaseTransactionManager;
    validator: DatabaseValidator;
    perf: DatabasePerformanceMonitor;
    cacheTtlMs?: number;
  }) {
    this.table = deps.validator.assertSafeIdentifier(deps.table, 'table');
    this.primaryKey = deps.validator.assertSafeIdentifier(deps.primaryKey ?? 'id', 'column');
    this.columns = deps.columns.map((c) => deps.validator.assertSafeIdentifier(c, 'column'));
    this.softDeletable = Boolean(deps.softDeletable);
    this.conn = deps.conn;
    this.qb = deps.qb;
    this.tx = deps.tx;
    this.validator = deps.validator;
    this.perf = deps.perf;
    this.cacheTtlMs = Math.max(0, deps.cacheTtlMs ?? 5000);
  }

  public invalidateCache(): void {
    this.cache.clear();
  }

  protected getCached<V>(key: string): V | undefined {
    if (this.cacheTtlMs <= 0 || this.tx.isInTransaction()) return undefined;
    const hit = this.cache.get(key);
    if (!hit) {
      this.perf.recordCacheMiss();
      return undefined;
    }
    if (hit.expiresAt <= Date.now()) {
      this.cache.delete(key);
      this.perf.recordCacheMiss();
      return undefined;
    }
    this.perf.recordCacheHit();
    return hit.value as V;
  }

  protected setCached(key: string, value: unknown): void {
    if (this.cacheTtlMs <= 0 || this.tx.isInTransaction()) return;
    if (this.cache.size >= 300) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.cacheTtlMs });
  }

  public create(data: Record<string, unknown>): T {
    this.validator.assertNoPlaintextSecrets(data, this.table);
    this.qb.insertRow(this.table, data, this.columns);
    this.invalidateCache();
    const idVal = this.validator.coerceParam(data[this.primaryKey]);
    return this.findById(String(idVal)) as T;
  }

  public upsert(conflictCol: string, data: Record<string, unknown>): T {
    this.validator.assertNoPlaintextSecrets(data, this.table);
    this.qb.upsertRow(this.table, conflictCol, data, this.columns);
    this.invalidateCache();
    const idVal = this.validator.coerceParam(data[this.primaryKey]);
    return this.findById(String(idVal)) as T;
  }

  public findById(id: string): T | null {
    const cacheKey = `byId:${id}`;
    const cached = this.getCached<T | null>(cacheKey);
    if (cached !== undefined) return cached;

    const deletedClause = this.softDeletable ? ' AND deleted_at IS NULL' : '';
    const row = this.conn.get<T>(
      `SELECT ${this.columns.join(', ')} FROM ${this.table} WHERE ${this.primaryKey} = ?${deletedClause} LIMIT 1`,
      [id],
      this.table
    );
    const out = row ?? null;
    this.setCached(cacheKey, out);
    return out;
  }

  public findAll(options: QueryOptions = {}): PaginatedResult<T> {
    const cacheKey = `list:${JSON.stringify(options)}`;
    const cached = this.getCached<PaginatedResult<T>>(cacheKey);
    if (cached) return cached;

    const result = this.qb.selectPaginated<T>(this.table, this.columns, options);
    this.setCached(cacheKey, result);
    return result;
  }

  public update(id: string, patch: Record<string, unknown>): T | null {
    this.validator.assertNoPlaintextSecrets(patch, this.table);
    const payload = this.columns.includes('updated_at') && patch.updated_at === undefined
      ? { ...patch, updated_at: new Date().toISOString() }
      : patch;
    const changed = this.qb.updateById(this.table, this.primaryKey, id as SqlPrimitive, payload, this.columns);
    this.invalidateCache();
    return changed > 0 ? this.findById(id) : this.findById(id);
  }

  public delete(id: string, hard = false): boolean {
    let changes = 0;
    if (this.softDeletable && !hard) {
      changes = this.qb.updateById(
        this.table,
        this.primaryKey,
        id,
        { deleted_at: new Date().toISOString() },
        this.columns
      );
    } else {
      changes = this.qb.deleteById(this.table, this.primaryKey, id);
    }
    this.invalidateCache();
    return changes > 0;
  }
}
