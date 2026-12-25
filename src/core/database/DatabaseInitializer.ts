import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseIntegrityChecker } from './DatabaseIntegrityChecker.ts';
import type { DatabaseMigrationManager } from './DatabaseMigrationManager.ts';
import type { DatabaseSeedManager } from './DatabaseSeedManager.ts';

/**
 * Coordinates deterministic database startup: connect -> migrate -> seed -> integrity check.
 */
export class DatabaseInitializer {
  private readonly conn: DatabaseConnectionManager;
  private readonly migrations: DatabaseMigrationManager;
  private readonly seeder: DatabaseSeedManager;
  private readonly integrity: DatabaseIntegrityChecker;

  constructor(deps: {
    conn: DatabaseConnectionManager;
    migrations: DatabaseMigrationManager;
    seeder: DatabaseSeedManager;
    integrity: DatabaseIntegrityChecker;
  }) {
    this.conn = deps.conn;
    this.migrations = deps.migrations;
    this.seeder = deps.seeder;
    this.integrity = deps.integrity;
  }

  public initialize(): { schemaVersion: number; integrityOk: boolean } {
    this.conn.connect();
    const { currentVersion } = this.migrations.runPendingMigrations();
    this.seeder.seedCoreDefaults();
    const check = this.integrity.runFullCheck();
    return { schemaVersion: currentVersion, integrityOk: check.ok };
  }
}
