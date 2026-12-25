import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseValidator } from './DatabaseValidator.ts';
import type { PaginatedResult, QueryOptions, SqlPrimitive } from './types.ts';

/**
 * Parameterized, allowlist-validated SQL query builder supporting
 * pagination, sorting, filtering, search, upsert, and soft/hard delete.
 */
export class DatabaseQueryBuilder {
  private readonly conn: DatabaseConnectionManager;
  private readonly validator: DatabaseValidator;

  constructor(conn: DatabaseConnectionManager, validator: DatabaseValidator) {
    this.conn = conn;
    this.validator = validator;
  }

  public selectPaginated<T = Record<string, unknown>>(
    table: string,
    allowedColumns: string[],
    options: QueryOptions = {},
    defaultSort = 'created_at'
  ): PaginatedResult<T> {
    const safeTable = this.validator.assertSafeIdentifier(table, 'table');
    const colSet = new Set(allowedColumns.map((c) => this.validator.assertSafeIdentifier(c, 'column')));
    const whereClauses: string[] = [];
    const params: SqlPrimitive[] = [];

    if (colSet.has('deleted_at') && !options.includeDeleted) {
      whereClauses.push('deleted_at IS NULL');
    }

    if (options.tenantId !== undefined && colSet.has('tenant_id')) {
      whereClauses.push('tenant_id = ?');
      params.push(options.tenantId);
    }

    if (options.filters) {
      for (const [col, val] of Object.entries(options.filters)) {
        if (val === undefined) continue;
        const safeCol = this.validator.assertSafeIdentifier(col, 'column');
        if (!colSet.has(safeCol)) continue;
        if (val === null) {
          whereClauses.push(`${safeCol} IS NULL`);
        } else {
          whereClauses.push(`${safeCol} = ?`);
          params.push(this.validator.coerceParam(val));
        }
      }
    }

    if (options.search && options.search.trim().length > 0 && options.searchColumns && options.searchColumns.length > 0) {
      const term = `%${options.search.trim().slice(0, 120)}%`;
      const likeParts: string[] = [];
      for (const col of options.searchColumns) {
        const safeCol = this.validator.assertSafeIdentifier(col, 'column');
        if (colSet.has(safeCol)) {
          likeParts.push(`${safeCol} LIKE ?`);
          params.push(term);
        }
      }
      if (likeParts.length > 0) {
        whereClauses.push(`(${likeParts.join(' OR ')})`);
      }
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const countRow = this.conn.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${safeTable} ${whereSql}`, params, safeTable);
    const total = Number(countRow?.cnt ?? 0);

    const sortCol =
      options.sortBy && colSet.has(options.sortBy)
        ? this.validator.assertSafeIdentifier(options.sortBy, 'column')
        : colSet.has(defaultSort)
          ? defaultSort
          : allowedColumns[0];
    const sortDir = options.sortOrder === 'ASC' ? 'ASC' : 'DESC';
    const limit = Math.max(1, Math.min(500, Number(options.limit ?? 50)));
    const offset = Math.max(0, Number(options.offset ?? 0));

    const items = this.conn.all<T>(
      `SELECT ${allowedColumns.join(', ')} FROM ${safeTable} ${whereSql} ORDER BY ${sortCol} ${sortDir} LIMIT ? OFFSET ?`,
      [...params, limit, offset],
      safeTable
    );

    return {
      items,
      total,
      limit,
      offset,
      hasMore: offset + items.length < total,
    };
  }

  public insertRow(table: string, row: Record<string, unknown>, allowedColumns?: string[]): void {
    const safeTable = this.validator.assertSafeIdentifier(table, 'table');
    const colSet = allowedColumns ? new Set(allowedColumns) : null;
    const cols: string[] = [];
    const params: SqlPrimitive[] = [];
    for (const [k, v] of Object.entries(row)) {
      if (v === undefined) continue;
      const safeCol = this.validator.assertSafeIdentifier(k, 'column');
      if (colSet && !colSet.has(safeCol)) continue;
      cols.push(safeCol);
      params.push(this.validator.coerceParam(v));
    }
    const placeholders = cols.map(() => '?').join(', ');
    this.conn.run(
      `INSERT INTO ${safeTable} (${cols.join(', ')}) VALUES (${placeholders})`,
      params,
      safeTable,
      'INSERT'
    );
  }

  public upsertRow(table: string, conflictCol: string, row: Record<string, unknown>, allowedColumns?: string[]): void {
    const safeTable = this.validator.assertSafeIdentifier(table, 'table');
    const safeConflict = this.validator.assertSafeIdentifier(conflictCol, 'column');
    const colSet = allowedColumns ? new Set(allowedColumns) : null;
    const cols: string[] = [];
    const params: SqlPrimitive[] = [];
    for (const [k, v] of Object.entries(row)) {
      if (v === undefined) continue;
      const safeCol = this.validator.assertSafeIdentifier(k, 'column');
      if (colSet && !colSet.has(safeCol)) continue;
      cols.push(safeCol);
      params.push(this.validator.coerceParam(v));
    }
    const placeholders = cols.map(() => '?').join(', ');
    const updates = cols.filter((c) => c !== safeConflict).map((c) => `${c} = excluded.${c}`).join(', ');
    const conflictClause = updates.length > 0 ? `DO UPDATE SET ${updates}` : 'DO NOTHING';
    this.conn.run(
      `INSERT INTO ${safeTable} (${cols.join(', ')}) VALUES (${placeholders}) ON CONFLICT(${safeConflict}) ${conflictClause}`,
      params,
      safeTable,
      'UPSERT'
    );
  }

  public updateById(table: string, idCol: string, idValue: SqlPrimitive, patch: Record<string, unknown>, allowedColumns?: string[]): number {
    const safeTable = this.validator.assertSafeIdentifier(table, 'table');
    const safeIdCol = this.validator.assertSafeIdentifier(idCol, 'column');
    const colSet = allowedColumns ? new Set(allowedColumns) : null;
    const setParts: string[] = [];
    const params: SqlPrimitive[] = [];
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || k === safeIdCol) continue;
      const safeCol = this.validator.assertSafeIdentifier(k, 'column');
      if (colSet && !colSet.has(safeCol)) continue;
      setParts.push(`${safeCol} = ?`);
      params.push(this.validator.coerceParam(v));
    }
    if (setParts.length === 0) return 0;
    params.push(idValue);
    const res = this.conn.run(
      `UPDATE ${safeTable} SET ${setParts.join(', ')} WHERE ${safeIdCol} = ?`,
      params,
      safeTable,
      'UPDATE'
    );
    return res.changes;
  }

  public deleteById(table: string, idCol: string, idValue: SqlPrimitive): number {
    const safeTable = this.validator.assertSafeIdentifier(table, 'table');
    const safeIdCol = this.validator.assertSafeIdentifier(idCol, 'column');
    return this.conn.run(`DELETE FROM ${safeTable} WHERE ${safeIdCol} = ?`, [idValue], safeTable, 'DELETE').changes;
  }
}
