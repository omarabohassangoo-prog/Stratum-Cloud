import type {
  AuthStatusResponse,
  AuthUser,
  BackupMetadata,
  ConfigHistoryEntry,
  EnvironmentProfile,
  EnvVariableRecord,
  LifecycleEvent,
  OpenApiSpec,
  Permission,
  SecretAuditEntry,
  ServiceAppSummary,
  ServiceDiagnosticReport,
  ServiceLogEntry,
  ServiceRuntimeStatus,
  ServiceTestResult,
  SystemOverviewMetrics,
  ValidationReport,
} from '../types.ts';

/**
 * Lightweight API client that attaches the in-memory Bearer token to every protected request.
 * Tokens are never persisted to localStorage or sessionStorage.
 */
export class EmsApiClient {
  private token: string | null = null;

  public setToken(token: string | null): void {
    this.token = token;
  }

  public getToken(): string | null {
    return this.token;
  }

  private async request<T>(url: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await fetch(url, { ...init, headers });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      const message =
        typeof data === 'object' && data && 'error' in data
          ? String((data as { error: unknown }).error)
          : `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data as T;
  }

  public getAuthStatus(): Promise<AuthStatusResponse> {
    return this.request('/api/auth/status');
  }

  public setupAdmin(payload: { email: string; name: string; password: string }) {
    return this.request<{ token: string; user: AuthUser; permissions: Permission[] }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public login(payload: { email: string; password: string }) {
    return this.request<{ token: string; user: AuthUser; permissions: Permission[] }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public getOverview() {
    return this.request<{
      overview: SystemOverviewMetrics;
      validation: ValidationReport;
      snapshots: Array<{ id: string; version: number; environment: string; createdAt: string; reason: string; checksum: string; variableCount: number }>;
    }>('/api/ems/overview');
  }

  public switchProfile(environment: EnvironmentProfile) {
    return this.request<{ environment: EnvironmentProfile; snapshotVersion: number; validation: ValidationReport }>('/api/ems/profile', {
      method: 'POST',
      body: JSON.stringify({ environment }),
    });
  }

  public reloadConfig() {
    return this.request<{ snapshotVersion: number; checksum: string; report: ValidationReport }>('/api/ems/reload', {
      method: 'POST',
    });
  }

  public getVariables() {
    return this.request<{ variables: EnvVariableRecord[]; validation: ValidationReport }>('/api/ems/variables');
  }

  public addVariable(payload: { key: string; value: string; section?: string; reason?: string }) {
    return this.request<{ success: boolean; error?: string; warnings?: string[] }>('/api/ems/variables', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public updateVariable(key: string, payload: { value: string; reason?: string; restartService?: boolean }) {
    return this.request<{ success: boolean; error?: string; warnings?: string[] }>(`/api/ems/variables/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  public deleteVariable(key: string, reason?: string) {
    return this.request<{ success: boolean; error?: string }>(`/api/ems/variables/${encodeURIComponent(key)}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirm: true, reason }),
    });
  }

  public getServices() {
    return this.request<{ services: ServiceRuntimeStatus[] }>('/api/ems/services');
  }

  public getServiceDetail(id: string) {
    return this.request<{
      service: ServiceRuntimeStatus;
      variables: EnvVariableRecord[];
      dependencies: string[];
      dependents: string[];
      lifecycleEvents: LifecycleEvent[];
      recentTests: ServiceTestResult[];
    }>(`/api/ems/services/${encodeURIComponent(id)}`);
  }

  public openService(id: string) {
    return this.request<{ success: boolean; state: string; message: string; messageAr: string }>(`/api/ems/services/${encodeURIComponent(id)}/open`, { method: 'POST' });
  }

  public closeService(id: string) {
    return this.request<{ success: boolean; state: string; message: string; messageAr: string }>(`/api/ems/services/${encodeURIComponent(id)}/close`, { method: 'POST' });
  }

  public restartService(id: string) {
    return this.request<{ success: boolean; state: string; message: string; messageAr: string }>(`/api/ems/services/${encodeURIComponent(id)}/restart`, { method: 'POST' });
  }

  public testService(id: string) {
    return this.request<{ serviceId: string; results: ServiceTestResult[] }>(`/api/ems/services/${encodeURIComponent(id)}/test`, { method: 'POST' });
  }

  public testBatch(serviceIds?: string[]) {
    return this.request<{ testedCount: number; results: Record<string, ServiceTestResult[]> }>('/api/ems/testing/batch', {
      method: 'POST',
      body: JSON.stringify({ serviceIds }),
    });
  }

  public getTestHistory(serviceId?: string) {
    const qs = serviceId ? `?serviceId=${encodeURIComponent(serviceId)}` : '';
    return this.request<{ history: ServiceTestResult[] }>(`/api/ems/testing/history${qs}`);
  }

  public getDiagnostics(id: string) {
    return this.request<{ diagnostics: ServiceDiagnosticReport }>(`/api/ems/services/${encodeURIComponent(id)}/diagnostics`);
  }

  public getDependencies() {
    return this.request<{
      graph: { nodes: Array<{ id: string; name: string; nameAr: string; categoryNumber: number; dependencies: string[] }>; edges: Array<{ from: string; to: string }> };
      startupOrder: string[];
      shutdownOrder: string[];
      cycles: string[][];
    }>('/api/ems/dependencies');
  }

  public getLifecycleEvents() {
    return this.request<{ events: LifecycleEvent[] }>('/api/ems/lifecycle/events');
  }

  public getHistory() {
    return this.request<{ history: ConfigHistoryEntry[] }>('/api/ems/history');
  }

  public getBackups() {
    return this.request<{ backups: BackupMetadata[] }>('/api/ems/backups');
  }

  public createBackup(reason: string) {
    return this.request<{ backup: BackupMetadata }>('/api/ems/backups', {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public rollbackBackup(id: string, reason: string) {
    return this.request<{ success: boolean; error?: string }>(`/api/ems/backups/${encodeURIComponent(id)}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public exportJson() {
    return this.request<Record<string, unknown>>('/api/ems/export?format=json');
  }

  public async exportEnv(): Promise<string> {
    const headers: Record<string, string> = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch('/api/ems/export?format=env', { headers });
    if (!res.ok) throw new Error('Export failed.');
    return res.text();
  }

  public importConfig(payload: { content: string; format: 'json' | 'env'; reason?: string }) {
    return this.request<{ success: boolean; data?: { importedCount: number; rejectedKeys: string[] }; error?: string }>('/api/ems/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public getLogs(params?: { level?: string; category?: string; search?: string; serviceId?: string }) {
    const sp = new URLSearchParams();
    if (params?.level) sp.set('level', params.level);
    if (params?.category) sp.set('category', params.category);
    if (params?.search) sp.set('search', params.search);
    if (params?.serviceId) sp.set('serviceId', params.serviceId);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.request<{ logs: ServiceLogEntry[] }>(`/api/ems/logs${qs}`);
  }

  public getSecrets() {
    return this.request<{ secrets: SecretAuditEntry[]; roleMatrix: Record<string, string[]> }>('/api/ems/secrets');
  }

  public rotateSecret(key: string) {
    return this.request<{ success: boolean; data?: { key: string; maskedValue: string }; error?: string }>(`/api/ems/secrets/${encodeURIComponent(key)}/rotate`, {
      method: 'POST',
    });
  }

  public getUsers() {
    return this.request<{ users: Array<{ id: string; email: string; name: string; role: string; createdAt: string }>; roleMatrix: Record<string, string[]> }>('/api/auth/users');
  }

  public createUser(payload: { email: string; name: string; role: string; password: string }) {
    return this.request<{ user: { id: string; email: string; name: string; role: string } }>('/api/auth/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public getPlatformServices() {
    return this.request<{
      counts: {
        total: number;
        integrated: number;
        implemented: number;
        tested: number;
        designed: number;
        blocked: number;
        productionReady: number;
      };
      services: ServiceAppSummary[];
    }>('/api/v1/platform/services');
  }

  public getDeploymentBlueprint(serviceId?: string) {
    const qs = serviceId ? `?serviceId=${encodeURIComponent(serviceId)}` : '';
    return this.request<{
      serviceId?: string;
      slug?: string;
      dockerfile?: string;
      compose: string;
      totalServices?: number;
      independentLogicServices?: number;
    }>(`/api/v1/platform/deployment${qs}`);
  }

  public getServiceOpenApi(slug: string) {
    return this.request<OpenApiSpec>(`/api/v1/${encodeURIComponent(slug)}/openapi.json`);
  }

  public async invokeApi(params: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    body?: string;
  }): Promise<{ status: number; correlationId: string; durationMs: number; data: unknown }> {
    const start = Date.now();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch(params.path, {
      method: params.method,
      headers,
      body: params.method !== 'GET' && params.body ? params.body : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return {
      status: res.status,
      correlationId: res.headers.get('x-correlation-id') || '',
      durationMs: Math.max(0, Date.now() - start),
      data,
    };
  }

  // ===== SQLite Database Engine, Migrations & Multi-Tenant APIs =====

  public getDbEngineHealth(deep = false) {
    return this.request<{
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
    }>(`/api/v1/database/engine-health${deep ? '?deep=true' : ''}`);
  }

  public getDbPerformance() {
    return this.request<{
      totalQueries: number;
      totalErrors: number;
      avgLatencyMs: number;
      maxLatencyMs: number;
      cacheHits: number;
      cacheMisses: number;
      cacheHitRatePercent: number;
      preparedStatementsCached: number;
      recentSlowQueries: Array<{ operation: string; table: string; durationMs: number; timestamp: string }>;
    }>('/api/v1/database/performance');
  }

  public getDbSchema() {
    return this.request<{
      driver: 'sqlite';
      schemaVersion: number;
      tableCount: number;
      tables: Array<{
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
      }>;
    }>('/api/v1/database/schema');
  }

  public inspectDbTable(table: string, params?: { page?: number; pageSize?: number; search?: string; sortOrder?: 'ASC' | 'DESC' }) {
    const sp = new URLSearchParams();
    if (params?.page) sp.set('page', String(params.page));
    if (params?.pageSize) sp.set('pageSize', String(params.pageSize));
    if (params?.search) sp.set('search', params.search);
    if (params?.sortOrder) sp.set('sortOrder', params.sortOrder);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.request<{
      table: string;
      primaryKey: string;
      columns: string[];
      redactedColumns: string[];
      page: number;
      pageSize: number;
      items: Array<Record<string, unknown>>;
      total: number;
      hasMore: boolean;
    }>(`/api/v1/database/tables/${encodeURIComponent(table)}${qs}`);
  }

  public listDbBackups() {
    return this.request<{
      backups: Array<{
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
      }>;
    }>('/api/v1/database/backups');
  }

  public createDbBackup(reason: string) {
    return this.request<{
      backup: {
        id: string;
        fileName: string;
        sizeBytes: number;
        checksumSha256: string;
        schemaVersion: number;
        integrityVerified: boolean;
        triggerType: string;
        createdBy: string;
        createdAt: string;
        note?: string;
      };
    }>('/api/v1/database/backups', {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  public verifyDbBackup(id: string) {
    return this.request<{ valid: boolean }>(`/api/v1/database/backups/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
    });
  }

  public restoreDbBackup(id: string) {
    return this.request<{
      restored: boolean;
      backupFile: string;
      preRestoreBackupId: string;
      integrityOk: boolean;
    }>(`/api/v1/database/backups/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
    });
  }

  public runDbIntegrityCheck() {
    return this.request<{
      ok: boolean;
      quickCheck: string[];
      foreignKeyViolations: number;
      checkedAt: string;
    }>('/api/v1/database/integrity-check', {
      method: 'POST',
    });
  }

  public checkpointDbWal() {
    return this.request<{ checkpointed: boolean; timestamp: string }>('/api/v1/database/checkpoint', {
      method: 'POST',
    });
  }

  public getDbRecoveryLogs() {
    return this.request<{
      logs: Array<{
        id: string;
        operation: string;
        backup_file: string;
        checksum: string;
        status: string;
        actor_email: string;
        details: string;
        created_at: string;
      }>;
    }>('/api/v1/database/recovery-logs');
  }

  public getDbMigrationStatus() {
    return this.request<{
      currentVersion: number;
      available: Array<{
        version: number;
        name: string;
        description: string;
        applied: boolean;
        appliedAt?: string;
      }>;
    }>('/api/v1/migrations/status');
  }

  public runDbMigrations() {
    return this.request<{
      appliedNow: Array<{ version: number; name: string }>;
      currentVersion: number;
    }>('/api/v1/migrations/run', { method: 'POST' });
  }

  public listTenants() {
    return this.request<{
      tenants: Array<{
        id: string;
        slug: string;
        name: string;
        name_ar: string;
        plan: string;
        status: string;
        isolation_mode: string;
        created_at: string;
        updated_at: string;
      }>;
      organizations: Array<{
        id: string;
        tenant_id: string;
        slug: string;
        name: string;
        name_ar: string;
        domain: string;
        status: string;
        created_at: string;
      }>;
    }>('/api/v1/tenants/list');
  }

  public createTenant(payload: { slug: string; name: string; nameAr?: string; plan?: string }) {
    return this.request<{
      tenant: {
        id: string;
        slug: string;
        name: string;
        name_ar: string;
        plan: string;
        status: string;
      };
    }>('/api/v1/tenants/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public updateTenant(id: string, payload: { name?: string; nameAr?: string; plan?: string; status?: 'active' | 'suspended' | 'archived' }) {
    return this.request<{ tenant: Record<string, unknown> }>(`/api/v1/tenants/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  }

  public deleteTenant(id: string) {
    return this.request<{ deleted: boolean; id: string }>(`/api/v1/tenants/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }
}

export const emsApi = new EmsApiClient();
