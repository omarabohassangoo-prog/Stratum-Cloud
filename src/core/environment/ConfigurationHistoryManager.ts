import crypto from 'node:crypto';
import type { AccessRole, ConfigHistoryEntry } from './types.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

interface InternalHistoryRecord {
  entry: ConfigHistoryEntry;
  encryptedPrevious?: string;
  encryptedNew?: string;
}

/**
 * Tracks all configuration changes with masked diffs for display and
 * AES-256-GCM encrypted history entries for audit integrity.
 */
export class ConfigurationHistoryManager {
  private records: InternalHistoryRecord[] = [];
  private readonly security: EnvSecurityManager;
  private readonly maxEntries: number;

  constructor(security: EnvSecurityManager, maxEntries = 500) {
    this.security = security;
    this.maxEntries = maxEntries;
  }

  /**
   * Records a configuration mutation with automatic secret masking and encryption.
   */
  public record(params: {
    actor: string;
    role: AccessRole;
    action: ConfigHistoryEntry['action'];
    key: string;
    serviceId: string;
    isSensitive: boolean;
    previousValue: string;
    newValue: string;
    reason: string;
    backupId?: string;
    snapshotVersion?: number;
  }): ConfigHistoryEntry {
    const id = `hist_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const entry: ConfigHistoryEntry = {
      id,
      timestamp: new Date().toISOString(),
      actor: params.actor,
      role: params.role,
      action: params.action,
      key: params.key,
      serviceId: params.serviceId,
      isSensitive: params.isSensitive,
      previousValueMasked: this.security.maskValue(params.key, params.previousValue, params.isSensitive),
      newValueMasked: this.security.maskValue(params.key, params.newValue, params.isSensitive),
      reason: params.reason,
      backupId: params.backupId,
      rollbackAvailable: Boolean(params.backupId),
      snapshotVersion: params.snapshotVersion,
    };

    this.records.push({
      entry,
      encryptedPrevious: params.previousValue ? this.security.encrypt(params.previousValue) : undefined,
      encryptedNew: params.newValue ? this.security.encrypt(params.newValue) : undefined,
    });

    if (this.records.length > this.maxEntries) {
      this.records = this.records.slice(-this.maxEntries);
    }

    return entry;
  }

  /**
   * Returns masked history entries (never exposing decrypted secret values).
   */
  public list(filter?: { key?: string; serviceId?: string; limit?: number }): ConfigHistoryEntry[] {
    let list = [...this.records].reverse().map((r) => ({ ...r.entry }));
    if (filter?.key) {
      list = list.filter((e) => e.key.toLowerCase().includes(filter.key!.toLowerCase()));
    }
    if (filter?.serviceId) {
      list = list.filter((e) => e.serviceId === filter.serviceId);
    }
    return list.slice(0, filter?.limit ?? 200);
  }

  /**
   * Retrieves a single history entry by ID.
   */
  public get(id: string): ConfigHistoryEntry | undefined {
    const rec = this.records.find((r) => r.entry.id === id);
    return rec ? { ...rec.entry } : undefined;
  }
}
