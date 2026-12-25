import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseLogger } from './DatabaseLogger.ts';
import type { DatabaseTransactionManager } from './DatabaseTransactionManager.ts';
import type { DatabaseVersionManager } from './DatabaseVersionManager.ts';
import type { AppliedMigrationRecord, MigrationDefinition } from './types.ts';

/**
 * Executes pending versioned SQL migrations atomically inside transactions.
 */
export class DatabaseMigrationManager {
  private readonly conn: DatabaseConnectionManager;
  private readonly tx: DatabaseTransactionManager;
  private readonly versionManager: DatabaseVersionManager;
  private readonly logger: DatabaseLogger;
  private readonly migrations: MigrationDefinition[];

  constructor(deps: {
    conn: DatabaseConnectionManager;
    tx: DatabaseTransactionManager;
    versionManager: DatabaseVersionManager;
    logger: DatabaseLogger;
    migrations: MigrationDefinition[];
  }) {
    this.conn = deps.conn;
    this.tx = deps.tx;
    this.versionManager = deps.versionManager;
    this.logger = deps.logger;
    this.migrations = [...deps.migrations].sort((a, b) => a.version - b.version);
  }

  public runPendingMigrations(): { appliedNow: AppliedMigrationRecord[]; currentVersion: number } {
    this.versionManager.ensureMigrationsTable();
    const applied = this.versionManager.getAppliedMigrations();
    const appliedSet = new Set(applied.map((m) => m.version));
    const appliedNow: AppliedMigrationRecord[] = [];

    for (const migration of this.migrations) {
      if (appliedSet.has(migration.version)) continue;

      const start = performance.now();
      this.tx.runInTransaction(() => {
        for (const stmt of migration.statements) {
          this.conn.exec(stmt, `MIGRATE_V${migration.version}`, migration.name);
        }
        const elapsed = Math.round((performance.now() - start) * 100) / 100;
        this.versionManager.recordApplied(migration, elapsed);
      });

      this.logger.info('DatabaseMigrationManager', 'migrate', `Applied migration v${migration.version}: ${migration.name}`);
      const latest = this.versionManager.getAppliedMigrations().find((m) => m.version === migration.version);
      if (latest) appliedNow.push(latest);
    }

    return {
      appliedNow,
      currentVersion: this.versionManager.getCurrentVersion(),
    };
  }

  public getStatus(): {
    currentVersion: number;
    available: Array<{ version: number; name: string; description: string; applied: boolean; appliedAt?: string }>;
  } {
    const appliedMap = new Map(this.versionManager.getAppliedMigrations().map((m) => [m.version, m]));
    return {
      currentVersion: this.versionManager.getCurrentVersion(),
      available: this.migrations.map((m) => ({
        version: m.version,
        name: m.name,
        description: m.description,
        applied: appliedMap.has(m.version),
        appliedAt: appliedMap.get(m.version)?.applied_at,
      })),
    };
  }
}
