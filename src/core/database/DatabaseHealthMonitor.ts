import fs from 'node:fs';
import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseIntegrityChecker } from './DatabaseIntegrityChecker.ts';
import type { DatabaseVersionManager } from './DatabaseVersionManager.ts';
import type { DatabaseEngineConfig, DatabaseHealthReport } from './types.ts';

/**
 * Produces real-time SQLite health, WAL journal size, table count, and integrity metrics.
 */
export class DatabaseHealthMonitor {
  private readonly config: Readonly<DatabaseEngineConfig>;
  private readonly conn: DatabaseConnectionManager;
  private readonly versionManager: DatabaseVersionManager;
  private readonly integrityChecker: DatabaseIntegrityChecker;

  constructor(deps: {
    config: Readonly<DatabaseEngineConfig>;
    conn: DatabaseConnectionManager;
    versionManager: DatabaseVersionManager;
    integrityChecker: DatabaseIntegrityChecker;
  }) {
    this.config = deps.config;
    this.conn = deps.conn;
    this.versionManager = deps.versionManager;
    this.integrityChecker = deps.integrityChecker;
  }

  public checkHealth(deepIntegrity = false): DatabaseHealthReport {
    const start = performance.now();
    const versionRow = this.conn.get<{ v: string }>('SELECT sqlite_version() AS v', [], 'health');
    const journalRow = this.conn.get<{ journal_mode: string }>('PRAGMA journal_mode', [], 'health');
    const fkRow = this.conn.get<{ foreign_keys: number }>('PRAGMA foreign_keys', [], 'health');
    const tables = this.conn.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      [],
      'health'
    );

    let fileSizeBytes = 0;
    let walSizeBytes = 0;
    try {
      if (fs.existsSync(this.config.dbPath)) {
        fileSizeBytes = fs.statSync(this.config.dbPath).size;
      }
      const walPath = `${this.config.dbPath}-wal`;
      if (fs.existsSync(walPath)) {
        walSizeBytes = fs.statSync(walPath).size;
      }
    } catch {
      // Ignore stat failures
    }

    let totalRowsEstimate = 0;
    for (const t of tables) {
      if (/^[a-z_][a-z0-9_]*$/.test(t.name)) {
        const cnt = this.conn.get<{ c: number }>(`SELECT COUNT(*) AS c FROM "${t.name}"`, [], t.name);
        totalRowsEstimate += Number(cnt?.c ?? 0);
      }
    }

    const integrityOk = deepIntegrity ? this.integrityChecker.runFullCheck().ok : true;
    return {
      healthy: Boolean(versionRow?.v) && integrityOk,
      engine: 'sqlite',
      sqliteVersion: versionRow?.v ?? 'unknown',
      journalMode: journalRow?.journal_mode ?? 'unknown',
      foreignKeysEnabled: Number(fkRow?.foreign_keys ?? 0) === 1,
      schemaVersion: this.versionManager.getCurrentVersion(),
      tableCount: tables.length,
      totalRowsEstimate,
      fileSizeBytes,
      walSizeBytes,
      integrityOk,
      latencyMs: Math.round((performance.now() - start) * 100) / 100,
      checkedAt: new Date().toISOString(),
    };
  }
}
