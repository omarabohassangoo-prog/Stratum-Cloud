import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { DatabaseEngineConfig, SqlPrimitive } from './types.ts';
import type { DatabaseLogger } from './DatabaseLogger.ts';
import type { DatabasePerformanceMonitor } from './DatabasePerformanceMonitor.ts';
import type { DatabaseErrorHandler } from './DatabaseErrorHandler.ts';

/**
 * Manages the SQLite DatabaseSync connection lifecycle, WAL mode, foreign keys,
 * prepared statement LRU cache, and parameterized query execution.
 */
export class DatabaseConnectionManager {
  private readonly config: Readonly<DatabaseEngineConfig>;
  private readonly logger: DatabaseLogger;
  private readonly perf: DatabasePerformanceMonitor;
  private readonly errorHandler: DatabaseErrorHandler;
  private db: DatabaseSync | null = null;
  private readonly stmtCache = new Map<string, StatementSync>();

  constructor(deps: {
    config: Readonly<DatabaseEngineConfig>;
    logger: DatabaseLogger;
    perf: DatabasePerformanceMonitor;
    errorHandler: DatabaseErrorHandler;
  }) {
    this.config = deps.config;
    this.logger = deps.logger;
    this.perf = deps.perf;
    this.errorHandler = deps.errorHandler;
  }

  public connect(): DatabaseSync {
    if (this.db) return this.db;
    const db = new DatabaseSync(this.config.dbPath, { timeout: this.config.busyTimeoutMs });
    if (this.config.walMode) {
      db.exec('PRAGMA journal_mode = WAL;');
    }
    db.exec(`PRAGMA synchronous = ${this.config.synchronous};`);
    db.exec(`PRAGMA foreign_keys = ${this.config.foreignKeys ? 'ON' : 'OFF'};`);
    db.exec(`PRAGMA busy_timeout = ${this.config.busyTimeoutMs};`);
    db.exec(`PRAGMA cache_size = -${this.config.cacheSizeKb};`);
    db.exec('PRAGMA temp_store = MEMORY;');

    this.db = db;
    this.logger.info('DatabaseConnectionManager', 'connect', 'SQLite connection initialized (WAL + FK)');
    return db;
  }

  public getConnection(): DatabaseSync {
    return this.db ?? this.connect();
  }

  public getPreparedCount(): number {
    return this.stmtCache.size;
  }

  public close(): void {
    this.stmtCache.clear();
    if (this.db) {
      this.db.close();
      this.db = null;
      this.logger.info('DatabaseConnectionManager', 'close', 'SQLite connection closed cleanly');
    }
  }

  public reconnect(): DatabaseSync {
    this.close();
    return this.connect();
  }

  private getStatement(sql: string): StatementSync {
    const db = this.getConnection();
    let stmt = this.stmtCache.get(sql);
    if (!stmt) {
      if (this.stmtCache.size >= 400) {
        const oldest = this.stmtCache.keys().next().value;
        if (oldest) this.stmtCache.delete(oldest);
      }
      stmt = db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return stmt;
  }

  public exec(sql: string, operation = 'exec', table = 'system'): void {
    const start = performance.now();
    try {
      this.getConnection().exec(sql);
      this.perf.recordQuery(operation, table, performance.now() - start, false);
    } catch (err) {
      this.perf.recordQuery(operation, table, performance.now() - start, true);
      this.errorHandler.handle(err, operation, table);
    }
  }

  public all<T = Record<string, unknown>>(sql: string, params: SqlPrimitive[] = [], table = 'query'): T[] {
    const start = performance.now();
    try {
      const stmt = this.getStatement(sql);
      const rows = stmt.all(...params) as T[];
      this.perf.recordQuery('SELECT_ALL', table, performance.now() - start, false);
      return rows;
    } catch (err) {
      this.perf.recordQuery('SELECT_ALL', table, performance.now() - start, true);
      this.errorHandler.handle(err, 'SELECT_ALL', table);
    }
  }

  public get<T = Record<string, unknown>>(sql: string, params: SqlPrimitive[] = [], table = 'query'): T | undefined {
    const start = performance.now();
    try {
      const stmt = this.getStatement(sql);
      const row = stmt.get(...params) as T | undefined;
      this.perf.recordQuery('SELECT_ONE', table, performance.now() - start, false);
      return row;
    } catch (err) {
      this.perf.recordQuery('SELECT_ONE', table, performance.now() - start, true);
      this.errorHandler.handle(err, 'SELECT_ONE', table);
    }
  }

  public run(sql: string, params: SqlPrimitive[] = [], table = 'mutation', operation = 'RUN'): { changes: number; lastInsertRowid: number | bigint } {
    const start = performance.now();
    try {
      const stmt = this.getStatement(sql);
      const res = stmt.run(...params);
      this.perf.recordQuery(operation, table, performance.now() - start, false);
      return {
        changes: Number(res.changes ?? 0),
        lastInsertRowid: res.lastInsertRowid ?? 0,
      };
    } catch (err) {
      this.perf.recordQuery(operation, table, performance.now() - start, true);
      this.errorHandler.handle(err, operation, table);
    }
  }
}
