export type SqlPrimitive = null | number | string | bigint | Uint8Array;

export interface DatabaseEngineConfig {
  dataDir: string;
  dbFileName: string;
  dbPath: string;
  backupDir: string;
  walMode: boolean;
  foreignKeys: boolean;
  busyTimeoutMs: number;
  synchronous: 'OFF' | 'NORMAL' | 'FULL' | 'EXTRA';
  cacheSizeKb: number;
  readCacheTtlMs: number;
  readCacheMaxEntries: number;
  backupRetentionCount: number;
  environment: string;
}

export interface QueryOptions {
  limit?: number;
  offset?: number;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  filters?: Record<string, SqlPrimitive>;
  search?: string;
  searchColumns?: string[];
  tenantId?: string;
  includeDeleted?: boolean;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface MigrationDefinition {
  version: number;
  name: string;
  description: string;
  statements: string[];
}

export interface AppliedMigrationRecord {
  version: number;
  name: string;
  checksum: string;
  applied_at: string;
  execution_ms: number;
}

export interface TableSchemaMeta {
  name: string;
  domain: string;
  ownerService: string;
  description: string;
  primaryKey: string;
  columns: string[];
  foreignKeys: Array<{ column: string; referencesTable: string; referencesColumn: string }>;
  indexes: string[];
  tenantScoped: boolean;
  softDeletable: boolean;
  publicInspectAllowed: boolean;
  sensitiveColumns: string[];
}

export interface DatabaseBackupRecord {
  id: string;
  fileName: string;
  sizeBytes: number;
  checksumSha256: string;
  schemaVersion: number;
  integrityVerified: boolean;
  triggerType: 'manual' | 'scheduled' | 'pre_restore';
  createdBy: string;
  createdAt: string;
  note?: string;
}

export interface DatabaseHealthReport {
  healthy: boolean;
  engine: 'sqlite';
  sqliteVersion: string;
  journalMode: string;
  foreignKeysEnabled: boolean;
  schemaVersion: number;
  tableCount: number;
  totalRowsEstimate: number;
  fileSizeBytes: number;
  walSizeBytes: number;
  integrityOk: boolean;
  latencyMs: number;
  checkedAt: string;
}

export interface DatabasePerformanceSnapshot {
  totalQueries: number;
  totalErrors: number;
  avgLatencyMs: number;
  maxLatencyMs: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRatePercent: number;
  preparedStatementsCached: number;
  recentSlowQueries: Array<{ operation: string; table: string; durationMs: number; timestamp: string }>;
}

export class DatabaseEngineError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code = 'DATABASE_ERROR', statusCode = 500) {
    super(message);
    this.name = 'DatabaseEngineError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
