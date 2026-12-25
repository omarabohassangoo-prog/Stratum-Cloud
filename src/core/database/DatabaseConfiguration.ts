import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseEngineConfig } from './types.ts';

export interface DatabaseConfigurationOptions {
  dataDir: string;
  dbFileName?: string;
  walMode?: boolean;
  foreignKeys?: boolean;
  busyTimeoutMs?: number;
  readCacheTtlMs?: number;
  backupRetentionCount?: number;
  environment?: string;
}

/**
 * Resolves and confines SQLite storage paths and pragma defaults.
 * Prevents path traversal outside the designated application data directory.
 */
export class DatabaseConfiguration {
  public readonly config: Readonly<DatabaseEngineConfig>;

  constructor(options: DatabaseConfigurationOptions) {
    const dataDir = path.resolve(options.dataDir);
    fs.mkdirSync(dataDir, { recursive: true });

    const safeFileName = path.basename(options.dbFileName ?? 'platform.db').replace(/[^a-zA-Z0-9._-]/g, '_');
    const dbPath = path.resolve(dataDir, safeFileName);
    if (!dbPath.startsWith(dataDir + path.sep)) {
      throw new Error('Database path escaped confined data directory.');
    }

    const backupDir = path.resolve(dataDir, 'db-backups');
    fs.mkdirSync(backupDir, { recursive: true });

    this.config = Object.freeze({
      dataDir,
      dbFileName: safeFileName,
      dbPath,
      backupDir,
      walMode: options.walMode ?? true,
      foreignKeys: options.foreignKeys ?? true,
      busyTimeoutMs: Math.max(1000, options.busyTimeoutMs ?? 5000),
      synchronous: 'NORMAL',
      cacheSizeKb: 16384,
      readCacheTtlMs: Math.max(0, options.readCacheTtlMs ?? 5000),
      readCacheMaxEntries: 1000,
      backupRetentionCount: Math.max(3, options.backupRetentionCount ?? 20),
      environment: options.environment ?? process.env.NODE_ENV ?? 'development',
    });
  }
}
