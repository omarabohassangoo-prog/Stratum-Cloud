import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BackupMetadata, EnvironmentProfile } from './types.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

interface StoredBackupRecord {
  metadata: BackupMetadata;
  encryptedContent: string;
}

/**
 * Manages encrypted, checksum-verified backups of the managed `.env` file with
 * strict path confinement and atomic writes.
 */
export class ConfigurationBackupManager {
  private readonly backupDir: string;
  private readonly security: EnvSecurityManager;
  private readonly indexPath: string;
  private records: StoredBackupRecord[] = [];

  constructor(dataDir: string, security: EnvSecurityManager) {
    this.backupDir = path.resolve(dataDir, 'backups');
    this.security = security;
    this.indexPath = path.join(this.backupDir, 'index.json');
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.loadIndex();
  }

  /**
   * Creates an encrypted backup snapshot of raw `.env` content.
   */
  public createBackup(params: {
    content: string;
    actor: string;
    reason: string;
    environment: EnvironmentProfile;
    variableCount: number;
  }): BackupMetadata {
    const id = `bkp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const metadata: BackupMetadata = {
      id,
      createdAt: new Date().toISOString(),
      actor: params.actor,
      reason: params.reason,
      environment: params.environment,
      variableCount: params.variableCount,
      sizeBytes: Buffer.byteLength(params.content, 'utf8'),
      checksum: this.security.computeChecksum(params.content),
      encrypted: true,
    };

    const encryptedContent = this.security.encrypt(params.content);
    this.records.push({ metadata, encryptedContent });
    if (this.records.length > 40) {
      this.records = this.records.slice(-40);
    }
    this.persistIndex();
    return metadata;
  }

  /**
   * Lists metadata for all stored backups (most recent first).
   */
  public listBackups(): BackupMetadata[] {
    return [...this.records].reverse().map((r) => ({ ...r.metadata }));
  }

  /**
   * Decrypts and verifies checksum integrity for a backup by ID before restoration.
   */
  public getBackupContent(backupId: string): { metadata: BackupMetadata; content: string } {
    const found = this.records.find((r) => r.metadata.id === backupId);
    if (!found) {
      throw new Error(`Backup "${backupId}" not found.`);
    }
    const content = this.security.decrypt(found.encryptedContent);
    const checksum = this.security.computeChecksum(content);
    if (checksum !== found.metadata.checksum) {
      throw new Error(`Backup "${backupId}" failed checksum integrity verification.`);
    }
    return { metadata: { ...found.metadata }, content };
  }

  /**
   * Deletes a backup entry safely.
   */
  public deleteBackup(backupId: string): boolean {
    const prevLen = this.records.length;
    this.records = this.records.filter((r) => r.metadata.id !== backupId);
    if (this.records.length !== prevLen) {
      this.persistIndex();
      return true;
    }
    return false;
  }

  private loadIndex(): void {
    try {
      if (fs.existsSync(this.indexPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
        if (Array.isArray(parsed)) {
          this.records = parsed;
        }
      }
    } catch {
      this.records = [];
    }
  }

  private persistIndex(): void {
    const temp = `${this.indexPath}.tmp.${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(temp, JSON.stringify(this.records, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temp, this.indexPath);
  }
}
