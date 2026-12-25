import crypto from 'node:crypto';
import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { AppliedMigrationRecord, MigrationDefinition } from './types.ts';

/**
 * Manages the `_schema_migrations` version tracking table in SQLite.
 */
export class DatabaseVersionManager {
  private readonly conn: DatabaseConnectionManager;

  constructor(conn: DatabaseConnectionManager) {
    this.conn = conn;
  }

  public ensureMigrationsTable(): void {
    this.conn.exec(
      `CREATE TABLE IF NOT EXISTS _schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        checksum TEXT NOT NULL,
        applied_at TEXT NOT NULL,
        execution_ms REAL NOT NULL DEFAULT 0
      );`,
      'ENSURE_MIGRATIONS_TABLE',
      '_schema_migrations'
    );
  }

  public getAppliedMigrations(): AppliedMigrationRecord[] {
    this.ensureMigrationsTable();
    return this.conn.all<AppliedMigrationRecord>(
      'SELECT version, name, checksum, applied_at, execution_ms FROM _schema_migrations ORDER BY version ASC',
      [],
      '_schema_migrations'
    );
  }

  public getCurrentVersion(): number {
    this.ensureMigrationsTable();
    const row = this.conn.get<{ v: number | null }>('SELECT MAX(version) AS v FROM _schema_migrations', [], '_schema_migrations');
    return Number(row?.v ?? 0);
  }

  public computeChecksum(def: MigrationDefinition): string {
    return crypto.createHash('sha256').update(def.statements.join('\n')).digest('hex').slice(0, 16);
  }

  public recordApplied(def: MigrationDefinition, executionMs: number): void {
    this.conn.run(
      'INSERT INTO _schema_migrations (version, name, checksum, applied_at, execution_ms) VALUES (?, ?, ?, ?, ?)',
      [def.version, def.name, this.computeChecksum(def), new Date().toISOString(), executionMs],
      '_schema_migrations',
      'RECORD_MIGRATION'
    );
  }
}
