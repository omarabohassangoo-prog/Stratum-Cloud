import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseLogger } from './DatabaseLogger.ts';
import type { DatabaseVersionManager } from './DatabaseVersionManager.ts';
import type { DatabaseBackupRecord, DatabaseEngineConfig } from './types.ts';

/**
 * Manages real SQLite online backups using `node:sqlite`'s native `backup()`,
 * SHA-256 checksum manifest persistence, retention pruning, and integrity verification.
 */
export class DatabaseBackupManager {
  private readonly config: Readonly<DatabaseEngineConfig>;
  private readonly conn: DatabaseConnectionManager;
  private readonly versionManager: DatabaseVersionManager;
  private readonly logger: DatabaseLogger;
  private readonly manifestPath: string;

  constructor(deps: {
    config: Readonly<DatabaseEngineConfig>;
    conn: DatabaseConnectionManager;
    versionManager: DatabaseVersionManager;
    logger: DatabaseLogger;
  }) {
    this.config = deps.config;
    this.conn = deps.conn;
    this.versionManager = deps.versionManager;
    this.logger = deps.logger;
    this.manifestPath = path.resolve(this.config.backupDir, 'backups.json');
  }

  public async createBackup(params: {
    triggerType?: 'manual' | 'scheduled' | 'pre_restore';
    createdBy?: string;
    note?: string;
  } = {}): Promise<DatabaseBackupRecord> {
    const id = `bk_${crypto.randomBytes(5).toString('hex')}`;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `platform-${stamp}-${id}.db`;
    const destPath = path.resolve(this.config.backupDir, fileName);
    if (!destPath.startsWith(this.config.backupDir + path.sep)) {
      throw new Error('Backup destination escaped confined directory.');
    }

    const db = this.conn.getConnection();
    await backup(db, destPath);

    const integrityVerified = this.verifyBackupFile(destPath);
    const buf = fs.readFileSync(destPath);
    const checksumSha256 = crypto.createHash('sha256').update(buf).digest('hex');

    const record: DatabaseBackupRecord = {
      id,
      fileName,
      sizeBytes: buf.byteLength,
      checksumSha256,
      schemaVersion: this.versionManager.getCurrentVersion(),
      integrityVerified,
      triggerType: params.triggerType ?? 'manual',
      createdBy: params.createdBy ?? 'system',
      createdAt: new Date().toISOString(),
      note: params.note,
    };

    const records = this.listBackups();
    records.unshift(record);
    this.pruneOldBackups(records);
    this.saveManifest(records);

    this.conn.run(
      'INSERT INTO database_recovery_logs (id, operation, backup_file, checksum, status, actor_email, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        `rec_${crypto.randomBytes(4).toString('hex')}`,
        'backup',
        fileName,
        checksumSha256,
        integrityVerified ? 'success' : 'failed',
        record.createdBy,
        `Size ${record.sizeBytes}B (${record.triggerType})`,
        record.createdAt,
      ],
      'database_recovery_logs',
      'LOG_BACKUP'
    );

    this.logger.info('DatabaseBackupManager', 'createBackup', `Created verified SQLite backup ${fileName}`, 'database_recovery_logs');
    return record;
  }

  public verifyBackupFile(filePath: string): boolean {
    const resolved = path.resolve(filePath);
    if (!resolved.startsWith(this.config.backupDir + path.sep) || !fs.existsSync(resolved)) {
      return false;
    }
    const probe = new DatabaseSync(resolved, { readOnly: true });
    try {
      const check = probe.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check: string }>;
      return check.length === 1 && check[0].integrity_check === 'ok';
    } finally {
      probe.close();
    }
  }

  public verifyBackupById(backupId: string): { valid: boolean; record?: DatabaseBackupRecord } {
    const record = this.listBackups().find((b) => b.id === backupId);
    if (!record) return { valid: false };
    const fullPath = this.resolveBackupPath(record.fileName);
    if (!fs.existsSync(fullPath)) return { valid: false, record };

    const actualHash = crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
    const integrityOk = this.verifyBackupFile(fullPath);
    const valid = actualHash === record.checksumSha256 && integrityOk;

    this.conn.run(
      'INSERT INTO database_recovery_logs (id, operation, backup_file, checksum, status, actor_email, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        `rec_${crypto.randomBytes(4).toString('hex')}`,
        'verify',
        record.fileName,
        actualHash,
        valid ? 'success' : 'failed',
        'system',
        valid ? 'Checksum + PRAGMA integrity_check OK' : 'Verification mismatch',
        new Date().toISOString(),
      ],
      'database_recovery_logs',
      'LOG_VERIFY'
    );

    return { valid, record };
  }

  public resolveBackupPath(fileName: string): string {
    const clean = path.basename(fileName);
    const resolved = path.resolve(this.config.backupDir, clean);
    if (!resolved.startsWith(this.config.backupDir + path.sep)) {
      throw new Error('Backup path escaped confined directory.');
    }
    return resolved;
  }

  public listBackups(): DatabaseBackupRecord[] {
    try {
      if (fs.existsSync(this.manifestPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8'));
        if (Array.isArray(parsed)) return parsed as DatabaseBackupRecord[];
      }
    } catch {
      // Ignore corrupt manifest
    }
    return [];
  }

  private pruneOldBackups(records: DatabaseBackupRecord[]): void {
    const keep = this.config.backupRetentionCount;
    while (records.length > keep) {
      const removed = records.pop();
      if (removed) {
        try {
          const target = this.resolveBackupPath(removed.fileName);
          if (fs.existsSync(target)) fs.unlinkSync(target);
        } catch {
          // Ignore cleanup errors
        }
      }
    }
  }

  private saveManifest(records: DatabaseBackupRecord[]): void {
    const tmp = `${this.manifestPath}.tmp.${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(records, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.manifestPath);
  }
}
