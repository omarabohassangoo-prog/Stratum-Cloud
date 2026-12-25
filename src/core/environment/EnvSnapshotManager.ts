import crypto from 'node:crypto';
import type { EnvironmentProfile, EnvSnapshot } from './types.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

/**
 * Produces and tracks immutable, frozen configuration snapshots so runtime modules
 * never read mutable `process.env` directly or observe partially applied updates.
 */
export class EnvSnapshotManager {
  private readonly security: EnvSecurityManager;
  private snapshots: EnvSnapshot[] = [];
  private versionCounter = 0;

  constructor(security: EnvSecurityManager = new EnvSecurityManager()) {
    this.security = security;
  }

  /**
   * Builds and stores a deeply frozen snapshot from parsed environment values.
   */
  public createSnapshot(
    values: Record<string, string>,
    environment: EnvironmentProfile,
    sourceFile: string,
    reason = 'Initial load'
  ): EnvSnapshot {
    this.versionCounter += 1;
    const sortedEntries = Object.keys(values)
      .sort()
      .map((k) => [k, values[k]] as const);
    const frozenValues: Record<string, string> = {};
    for (const [k, v] of sortedEntries) {
      frozenValues[k] = v;
    }
    Object.freeze(frozenValues);

    const checksum = this.security.computeChecksum(JSON.stringify(sortedEntries));
    const snapshot: EnvSnapshot = Object.freeze({
      id: `snap_${crypto.randomBytes(6).toString('hex')}`,
      version: this.versionCounter,
      environment,
      createdAt: new Date().toISOString(),
      reason,
      sourceFile,
      checksum,
      values: frozenValues,
    });

    this.snapshots.push(snapshot);
    if (this.snapshots.length > 50) {
      this.snapshots = this.snapshots.slice(-50);
    }

    return snapshot;
  }

  /**
   * Returns the latest immutable configuration snapshot.
   */
  public getCurrent(): EnvSnapshot {
    if (this.snapshots.length === 0) {
      throw new Error('No configuration snapshot has been initialized yet.');
    }
    return this.snapshots[this.snapshots.length - 1];
  }

  /**
   * Returns snapshot history metadata (never exposing raw secret values).
   */
  public listMetadata(): Array<Omit<EnvSnapshot, 'values'> & { variableCount: number }> {
    return [...this.snapshots].reverse().map((s) => ({
      id: s.id,
      version: s.version,
      environment: s.environment,
      createdAt: s.createdAt,
      reason: s.reason,
      sourceFile: s.sourceFile,
      checksum: s.checksum,
      variableCount: Object.keys(s.values).length,
    }));
  }
}
