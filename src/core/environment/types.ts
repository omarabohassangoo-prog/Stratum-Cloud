/**
 * Core type definitions for the Enterprise Environment & Services Management System.
 * All public APIs, service adapters, and UI contracts share these strict types.
 */

export type EnvironmentProfile = 'development' | 'testing' | 'staging' | 'production';

export type EnvValueType = 'string' | 'number' | 'boolean' | 'list' | 'url' | 'secret' | 'enum' | 'path' | 'cron';

export type ServiceLifecycleState =
  | 'REGISTERED'
  | 'INITIALIZING'
  | 'CONFIGURED'
  | 'VALIDATING'
  | 'READY'
  | 'STARTING'
  | 'RUNNING'
  | 'HEALTHY'
  | 'STOPPING'
  | 'STOPPED'
  | 'DEGRADED'
  | 'UNAVAILABLE'
  | 'MAINTENANCE'
  | 'FAILED'
  | 'DISABLED';

export type OperationalMode =
  | 'READY'
  | 'DEVELOPMENT'
  | 'TESTING'
  | 'STAGING'
  | 'MAINTENANCE'
  | 'EMERGENCY_MAINTENANCE'
  | 'CLOSED'
  | 'OPEN'
  | 'HOLIDAY'
  | 'VACATION'
  | 'READ_ONLY'
  | 'DEGRADED'
  | 'RESTRICTED'
  | 'RECOVERY';

export type TestResultStatus = 'PASSED' | 'FAILED' | 'WARNING' | 'SKIPPED' | 'NOT_CONFIGURED';

export type AccessRole =
  | 'super_admin'
  | 'admin'
  | 'manager'
  | 'developer'
  | 'accountant'
  | 'support'
  | 'operator'
  | 'auditor'
  | 'viewer'
  | 'user';

export type Permission =
  | 'env:read'
  | 'env:write'
  | 'env:delete'
  | 'env:export'
  | 'env:import'
  | 'service:read'
  | 'service:configure'
  | 'service:lifecycle'
  | 'service:test'
  | 'service:register'
  | 'service:unregister'
  | 'service:maintenance'
  | 'secret:read_metadata'
  | 'secret:rotate'
  | 'history:read'
  | 'history:rollback'
  | 'logs:read'
  | 'diagnostics:read'
  | 'backup:manage'
  | 'email:manage'
  | 'notifications:read'
  | 'notifications:manage'
  | 'errors:read'
  | 'errors:manage'
  | 'warnings:read'
  | 'warnings:manage'
  | 'system:mode_manage'
  | 'rbac:manage'
  | 'billing:read'
  | 'billing:manage'
  | 'reports:read'
  | 'reports:export'
  | 'privacy:read'
  | 'privacy:manage';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogCategory = 'system' | 'lifecycle' | 'config' | 'test' | 'health' | 'security' | 'connection' | 'validation';

export interface EnvLineAst {
  kind: 'blank' | 'comment' | 'entry';
  raw: string;
  key?: string;
  value?: string;
  quote?: '"' | "'" | '';
  inlineComment?: string;
  section?: string;
  lineNumber: number;
}

export interface ParsedEnvDocument {
  lines: EnvLineAst[];
  values: Record<string, string>;
  sections: string[];
  duplicates: Array<{ key: string; lines: number[] }>;
  syntaxWarnings: Array<{ lineNumber: number; message: string; raw: string }>;
}

export interface EnvVariableSchema {
  key: string;
  section: string;
  serviceId: string;
  type: EnvValueType;
  required: boolean;
  sensitive: boolean;
  defaultValue?: string;
  enumValues?: string[];
  min?: number;
  max?: number;
  description: {
    en: string;
    ar: string;
  };
  productionRequired?: boolean;
  restartRequired?: boolean;
  expiresInDays?: number;
  validator?: (value: string, allValues: Readonly<Record<string, string>>) => string | null;
}

export interface EnvVariableRecord {
  key: string;
  value: string;
  maskedValue: string;
  isSet: boolean;
  isEmpty: boolean;
  isSensitive: boolean;
  type: EnvValueType;
  section: string;
  serviceId: string;
  required: boolean;
  productionRequired: boolean;
  restartRequired: boolean;
  defaultValue?: string;
  enumValues?: string[];
  min?: number;
  max?: number;
  validationStatus: 'valid' | 'invalid' | 'warning' | 'missing';
  validationMessage?: string;
  description: { en: string; ar: string };
  lineNumber?: number;
}

export interface ValidationIssue {
  key: string;
  serviceId?: string;
  severity: 'error' | 'warning';
  code:
    | 'MISSING_REQUIRED'
    | 'INVALID_TYPE'
    | 'INVALID_URL'
    | 'INVALID_NUMBER'
    | 'OUT_OF_RANGE'
    | 'INVALID_BOOLEAN'
    | 'INVALID_ENUM'
    | 'DUPLICATE_KEY'
    | 'CONFLICT'
    | 'WEAK_SECRET'
    | 'UNKNOWN_KEY'
    | 'SYNTAX_ERROR';
  message: string;
  messageAr: string;
  recommendation?: string;
  recommendationAr?: string;
}

export interface ValidationReport {
  valid: boolean;
  environment: EnvironmentProfile;
  checkedAt: string;
  totalVariables: number;
  errorCount: number;
  warningCount: number;
  issues: ValidationIssue[];
}

export interface EnvSnapshot {
  readonly id: string;
  readonly version: number;
  readonly environment: EnvironmentProfile;
  readonly createdAt: string;
  readonly reason: string;
  readonly sourceFile: string;
  readonly checksum: string;
  readonly values: Readonly<Record<string, string>>;
}

export interface ServiceTestResult {
  testId: string;
  serviceId: string;
  testName: string;
  testType: 'configuration' | 'required_vars' | 'optional_vars' | 'connectivity' | 'authentication' | 'permission' | 'functional' | 'health' | 'performance' | 'dependency';
  startedAt: string;
  endedAt: string;
  durationMs: number;
  result: TestResultStatus;
  status: ServiceLifecycleState;
  errorCode?: string;
  errorDescription?: string;
  details: Record<string, string | number | boolean | null>;
  recommendations: string[];
  recommendationsAr: string[];
}

export interface ServiceHealthReport {
  serviceId: string;
  healthy: boolean;
  state: ServiceLifecycleState;
  checkedAt: string;
  latencyMs: number;
  summary: string;
  summaryAr: string;
  metrics: Record<string, string | number | boolean>;
}

export interface ServiceDiagnosticReport {
  serviceId: string;
  serviceName: string;
  serviceNameAr: string;
  generatedAt: string;
  state: ServiceLifecycleState;
  configCompleteness: number;
  missingRequired: string[];
  invalidKeys: string[];
  dependencies: Array<{ id: string; state: ServiceLifecycleState; healthy: boolean }>;
  adapterCapability: 'real_runtime' | 'real_tcp_probe' | 'real_http_probe' | 'config_validation_only';
  adapterLimitation?: string;
  adapterLimitationAr?: string;
  recentErrors: ServiceLogEntry[];
  recommendations: string[];
  recommendationsAr: string[];
}

export interface ServiceAdapterContext {
  serviceId: string;
  config: Readonly<Record<string, string>>;
  snapshot: EnvSnapshot;
  environment: EnvironmentProfile;
  logger: {
    info: (message: string, meta?: Record<string, unknown>) => void;
    warn: (message: string, meta?: Record<string, unknown>) => void;
    error: (message: string, meta?: Record<string, unknown>) => void;
  };
}

export interface ServiceAdapterResult {
  ok: boolean;
  state: ServiceLifecycleState;
  latencyMs: number;
  message: string;
  messageAr: string;
  errorCode?: string;
  details?: Record<string, string | number | boolean | null>;
  recommendations?: string[];
  recommendationsAr?: string[];
}

export interface ServiceAdapter {
  capability: 'real_runtime' | 'real_tcp_probe' | 'real_http_probe' | 'config_validation_only';
  limitationNote?: { en: string; ar: string };
  start: (ctx: ServiceAdapterContext) => Promise<ServiceAdapterResult>;
  stop: (ctx: ServiceAdapterContext) => Promise<ServiceAdapterResult>;
  restart?: (ctx: ServiceAdapterContext) => Promise<ServiceAdapterResult>;
  healthCheck: (ctx: ServiceAdapterContext) => Promise<ServiceAdapterResult>;
  connectivityTest: (ctx: ServiceAdapterContext) => Promise<ServiceAdapterResult>;
  functionalTest?: (ctx: ServiceAdapterContext) => Promise<ServiceAdapterResult>;
  diagnose?: (ctx: ServiceAdapterContext) => Promise<Partial<ServiceDiagnosticReport>>;
}

export interface ServiceDefinition {
  id: string;
  categoryNumber: number;
  section: string;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  description: string;
  descriptionAr: string;
  version: string;
  enabledKey?: string;
  requiredKeys: string[];
  optionalKeys: string[];
  allKeys: string[];
  dependencies: string[];
  supportsHotReload: boolean;
  sandboxRequiredForTest?: boolean;
  critical?: boolean;
  adapter: ServiceAdapter;
}

export interface ServiceRuntimeStatus {
  id: string;
  categoryNumber: number;
  section: string;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  description: string;
  descriptionAr: string;
  version: string;
  enabled: boolean;
  enabledKey?: string;
  state: ServiceLifecycleState;
  lastOperationalStatus: ServiceLifecycleState;
  lastTestAt: string | null;
  lastTestResult: TestResultStatus | null;
  lastHealthAt: string | null;
  lastHealthSummary: string | null;
  lastHealthSummaryAr: string | null;
  lastError: string | null;
  configCompleteness: number;
  configuredKeysCount: number;
  totalKeysCount: number;
  missingRequiredKeys: string[];
  requiredKeys: string[];
  optionalKeys: string[];
  dependencies: string[];
  supportsHotReload: boolean;
  critical: boolean;
  adapterCapability: ServiceAdapter['capability'];
  adapterLimitation?: { en: string; ar: string };
}

export interface ServiceLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  serviceId: string;
  message: string;
  actor?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface LifecycleEvent {
  id: string;
  timestamp: string;
  serviceId: string;
  action: 'OPEN' | 'CLOSE' | 'RESTART' | 'REGISTER' | 'UNREGISTER' | 'RECONFIGURE' | 'HEALTH_CHECK';
  previousState: ServiceLifecycleState;
  nextState: ServiceLifecycleState;
  actor: string;
  success: boolean;
  durationMs: number;
  message: string;
}

export interface ConfigHistoryEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: AccessRole;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'IMPORT' | 'ROLLBACK' | 'ROTATE';
  key: string;
  serviceId: string;
  isSensitive: boolean;
  previousValueMasked: string;
  newValueMasked: string;
  reason: string;
  backupId?: string;
  rollbackAvailable: boolean;
  snapshotVersion?: number;
}

export interface BackupMetadata {
  id: string;
  createdAt: string;
  actor: string;
  reason: string;
  environment: EnvironmentProfile;
  variableCount: number;
  sizeBytes: number;
  checksum: string;
  encrypted: boolean;
}

export interface SecretAuditEntry {
  key: string;
  serviceId: string;
  serviceName: string;
  serviceNameAr: string;
  isSet: boolean;
  maskedValue: string;
  strength: 'missing' | 'weak' | 'moderate' | 'strong';
  lastRotatedAt: string | null;
  expiresInDays: number;
  expirationStatus: 'unset' | 'ok' | 'expiring_soon' | 'expired';
  requiredInProduction: boolean;
  exposureFindings: string[];
}

export interface ActorContext {
  id: string;
  email: string;
  role: AccessRole;
  name?: string;
}

export interface OperationResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  errorCode?: string;
  warnings?: string[];
  auditId?: string;
  backupId?: string;
  restartedServices?: string[];
  snapshotVersion?: number;
}

export interface SystemOverviewMetrics {
  environment: EnvironmentProfile;
  totalVariables: number;
  configuredVariables: number;
  sensitiveVariables: number;
  totalServices: number;
  activeServices: number;
  inactiveServices: number;
  failedServices: number;
  degradedServices: number;
  disabledServices: number;
  servicesRequiringConfig: number;
  servicesWithWarnings: number;
  overallHealth: 'HEALTHY' | 'DEGRADED' | 'CRITICAL';
  overallHealthScore: number;
  snapshotVersion: number;
  lastReloadAt: string;
  uptimeSeconds: number;
}
