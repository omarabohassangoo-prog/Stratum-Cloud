import { DatabaseBackupManager } from './DatabaseBackupManager.ts';
import { DatabaseConfiguration, type DatabaseConfigurationOptions } from './DatabaseConfiguration.ts';
import { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import { DatabaseErrorHandler } from './DatabaseErrorHandler.ts';
import { DatabaseHealthMonitor } from './DatabaseHealthMonitor.ts';
import { DatabaseInitializer } from './DatabaseInitializer.ts';
import { DatabaseIntegrityChecker } from './DatabaseIntegrityChecker.ts';
import { DatabaseLogger } from './DatabaseLogger.ts';
import { DatabaseMigrationManager } from './DatabaseMigrationManager.ts';
import { DatabasePerformanceMonitor } from './DatabasePerformanceMonitor.ts';
import { DatabaseQueryBuilder } from './DatabaseQueryBuilder.ts';
import { DatabaseRelationshipManager } from './DatabaseRelationshipManager.ts';
import { DatabaseRestoreManager } from './DatabaseRestoreManager.ts';
import { DatabaseSchemaRegistry } from './DatabaseSchemaRegistry.ts';
import { DatabaseSeedManager } from './DatabaseSeedManager.ts';
import { DatabaseTransactionManager } from './DatabaseTransactionManager.ts';
import { DatabaseValidator } from './DatabaseValidator.ts';
import { DatabaseVersionManager } from './DatabaseVersionManager.ts';
import { MIGRATION_001_INITIAL_ENTERPRISE_SCHEMA } from './migrations/001_initial_enterprise_schema.ts';
import { MIGRATION_002_ENTERPRISE_ENHANCEMENTS } from './migrations/002_enterprise_enhancements.ts';
import type { DatabaseHealthReport, DatabasePerformanceSnapshot, MigrationDefinition, PaginatedResult, QueryOptions } from './types.ts';

export interface DatabaseEngineOptions extends DatabaseConfigurationOptions {
  extraMigrations?: MigrationDefinition[];
}

/**
 * Centralized Enterprise SQLite Database Engine.
 * Coordinates connection lifecycle, WAL mode, versioned migrations, schema registry,
 * parameterized queries, transactions, backups/restoration, integrity checks, and telemetry.
 */
export class DatabaseEngine {
  public readonly configuration: DatabaseConfiguration;
  public readonly logger: DatabaseLogger;
  public readonly errorHandler: DatabaseErrorHandler;
  public readonly perf: DatabasePerformanceMonitor;
  public readonly validator: DatabaseValidator;
  public readonly connection: DatabaseConnectionManager;
  public readonly tx: DatabaseTransactionManager;
  public readonly queryBuilder: DatabaseQueryBuilder;
  public readonly relationships: DatabaseRelationshipManager;
  public readonly schemaRegistry: DatabaseSchemaRegistry;
  public readonly versionManager: DatabaseVersionManager;
  public readonly migrationManager: DatabaseMigrationManager;
  public readonly integrityChecker: DatabaseIntegrityChecker;
  public readonly healthMonitor: DatabaseHealthMonitor;
  public readonly backupManager: DatabaseBackupManager;
  public readonly restoreManager: DatabaseRestoreManager;
  public readonly seedManager: DatabaseSeedManager;
  public readonly initializer: DatabaseInitializer;
  private readonly cacheInvalidationHooks: Array<() => void> = [];

  constructor(options: DatabaseEngineOptions) {
    this.configuration = new DatabaseConfiguration(options);
    this.logger = new DatabaseLogger();
    this.errorHandler = new DatabaseErrorHandler(this.logger);
    this.perf = new DatabasePerformanceMonitor();
    this.validator = new DatabaseValidator();

    this.connection = new DatabaseConnectionManager({
      config: this.configuration.config,
      logger: this.logger,
      perf: this.perf,
      errorHandler: this.errorHandler,
    });
    this.tx = new DatabaseTransactionManager(this.connection);
    this.queryBuilder = new DatabaseQueryBuilder(this.connection, this.validator);
    this.relationships = new DatabaseRelationshipManager(this.connection, this.validator);
    this.schemaRegistry = new DatabaseSchemaRegistry(this.connection, this.relationships);
    this.versionManager = new DatabaseVersionManager(this.connection);

    const allMigrations = [
      MIGRATION_001_INITIAL_ENTERPRISE_SCHEMA,
      MIGRATION_002_ENTERPRISE_ENHANCEMENTS,
      ...(options.extraMigrations ?? []),
    ];
    this.migrationManager = new DatabaseMigrationManager({
      conn: this.connection,
      tx: this.tx,
      versionManager: this.versionManager,
      logger: this.logger,
      migrations: allMigrations,
    });

    this.integrityChecker = new DatabaseIntegrityChecker(this.connection, this.relationships);
    this.healthMonitor = new DatabaseHealthMonitor({
      config: this.configuration.config,
      conn: this.connection,
      versionManager: this.versionManager,
      integrityChecker: this.integrityChecker,
    });
    this.backupManager = new DatabaseBackupManager({
      config: this.configuration.config,
      conn: this.connection,
      versionManager: this.versionManager,
      logger: this.logger,
    });
    this.restoreManager = new DatabaseRestoreManager({
      config: this.configuration.config,
      conn: this.connection,
      backupManager: this.backupManager,
      integrityChecker: this.integrityChecker,
      logger: this.logger,
    });
    this.seedManager = new DatabaseSeedManager({
      conn: this.connection,
      tx: this.tx,
      logger: this.logger,
    });
    this.initializer = new DatabaseInitializer({
      conn: this.connection,
      migrations: this.migrationManager,
      seeder: this.seedManager,
      integrity: this.integrityChecker,
    });

    this.tx.setOnRollback(() => this.invalidateAllCaches());
    this.restoreManager.setOnRestore(() => this.invalidateAllCaches());
  }

  public initialize(): { schemaVersion: number; integrityOk: boolean } {
    return this.initializer.initialize();
  }

  public registerCacheHook(fn: () => void): void {
    this.cacheInvalidationHooks.push(fn);
  }

  public invalidateAllCaches(): void {
    for (const fn of this.cacheInvalidationHooks) {
      try {
        fn();
      } catch {
        // Ignore hook failures
      }
    }
  }

  public runInTransaction<T>(fn: () => T): T {
    return this.tx.runInTransaction(fn);
  }

  public getHealth(deepIntegrity = false): DatabaseHealthReport {
    return this.healthMonitor.checkHealth(deepIntegrity);
  }

  public getPerformance(): DatabasePerformanceSnapshot {
    return this.perf.getSnapshot(this.connection.getPreparedCount());
  }

  public checkpointWal(): void {
    this.connection.exec('PRAGMA wal_checkpoint(TRUNCATE);', 'WAL_CHECKPOINT', 'system');
  }

  /**
   * Safe read-only table inspector for admin UI: allows only publicInspectAllowed tables,
   * replaces sensitive columns with `[REDACTED]`, and enforces parameterized pagination/search.
   */
  public inspectTable(tableName: string, options: QueryOptions = {}): PaginatedResult<Record<string, unknown>> {
    const meta = this.schemaRegistry.getTableMeta(tableName);
    if (!meta || !meta.publicInspectAllowed) {
      throw new Error(`Table "${tableName}" is not available for inspection.`);
    }
    const safeCols = meta.columns.filter((c) => !meta.sensitiveColumns.includes(c));
    const searchCols = options.search
      ? safeCols.filter((c) => !c.endsWith('_json'))
      : undefined;
    const res = this.queryBuilder.selectPaginated<Record<string, unknown>>(
      meta.name,
      safeCols,
      { ...options, searchColumns: searchCols },
      meta.columns.includes('created_at')
        ? 'created_at'
        : meta.columns.includes('updated_at')
          ? 'updated_at'
          : meta.primaryKey
    );
    return res;
  }

  public close(): void {
    this.connection.close();
  }
}
