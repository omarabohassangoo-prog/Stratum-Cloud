import crypto from 'node:crypto';
import fs from 'node:fs';
import { backup, DatabaseSync } from 'node:sqlite';
import type { DatabaseBackupManager } from './DatabaseBackupManager.ts';
import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseIntegrityChecker } from './DatabaseIntegrityChecker.ts';
import type { DatabaseLogger } from './DatabaseLogger.ts';
import type { DatabaseEngineConfig } from './types.ts';

/**
 * Safely verifies and restores a SQLite backup archive into the live platform DB.
 */
export class DatabaseRestoreManager {
  private readonly config: Readonly<DatabaseEngineConfig>;
  private readonly conn: DatabaseConnectionManager;
  private readonly backupManager: DatabaseBackupManager;
  private readonly integrityChecker: DatabaseIntegrityChecker;
  private readonly logger: DatabaseLogger;
  private onRestore?: () => void;

  constructor(deps: {
    config: Readonly<DatabaseEngineConfig>;
    conn: DatabaseConnectionManager;
    backupManager: DatabaseBackupManager;
    integrityChecker: DatabaseIntegrityChecker;
    logger: DatabaseLogger;
  }) {
    this.config = deps.config;
    this.conn = deps.conn;
    this.backupManager = deps.backupManager;
    this.integrityChecker = deps.integrityChecker;
    this.logger = deps.logger;
  }

  public setOnRestore(cb: () => void): void {
    this.onRestore = cb;
  }

  public async restoreBackup(backupId: string, actorEmail = 'system'): Promise<{
    restored: boolean;
    backupFile: string;
    preRestoreBackupId: string;
    integrityOk: boolean;
  }> {
    const check = this.backupManager.verifyBackupById(backupId);
    if (!check.valid || !check.record) {
      throw new Error(`Backup "${backupId}" failed verification or was not found.`);
    }

    // Always capture a pre-restore safety backup before replacing the live DB
    const safety = await this.backupManager.createBackup({
      triggerType: 'pre_restore',
      createdBy: actorEmail,
      note: `Pre-restore snapshot prior to restoring ${check.record.fileName}`,
    });

    const sourcePath = this.backupManager.resolveBackupPath(check.record.fileName);
    this.conn.close();

    // Remove stale WAL/SHM files before overwriting live database using SQLite online backup from source
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${this.config.dbPath}${suffix}`;
      if (fs.existsSync(sidecar)) fs.unlinkSync(sidecar);
    }

    const sourceDb = new DatabaseSync(sourcePath, { readOnly: true });
    try {
      await backup(sourceDb, this.config.dbPath);
    } finally {
      sourceDb.close();
    }

    this.conn.reconnect();
    const integrity = this.integrityChecker.runFullCheck();

    this.conn.run(
      'INSERT INTO database_recovery_logs (id, operation, backup_file, checksum, status, actor_email, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        `rec_${crypto.randomBytes(4).toString('hex')}`,
        'restore',
        check.record.fileName,
        check.record.checksumSha256,
        integrity.ok ? 'success' : 'failed',
        actorEmail,
        `Safety snapshot ${safety.id}; integrity=${integrity.ok}`,
        new Date().toISOString(),
      ],
      'database_recovery_logs',
      'LOG_RESTORE'
    );

    this.onRestore?.();
    this.logger.warn('DatabaseRestoreManager', 'restoreBackup', `Restored database from ${check.record.fileName}`, 'database_recovery_logs');
    return {
      restored: integrity.ok,
      backupFile: check.record.fileName,
      preRestoreBackupId: safety.id,
      integrityOk: integrity.ok,
    };
  }
}
