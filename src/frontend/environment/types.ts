export type Locale = 'en' | 'ar';
export type Theme = 'light' | 'dark';
export type PageId =
  | 'overview'
  | 'operations'
  | 'communications'
  | 'governance'
  | 'variables'
  | 'services'
  | 'configure'
  | 'testing'
  | 'lifecycle'
  | 'history'
  | 'logs'
  | 'security'
  | 'gateway'
  | 'apps'
  | 'deployment'
  | 'website'
  | 'database';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role:
    | 'super_admin'
    | 'admin'
    | 'manager'
    | 'operator'
    | 'developer'
    | 'auditor'
    | 'accountant'
    | 'support'
    | 'viewer'
    | 'user';
}

export interface AuthStatusResponse {
  setupRequired: boolean;
  envPasscodeConfigured: boolean;
  summary: {
    totalServices: number;
    totalVariables: number;
    environment: string;
  };
}

export type {
  BackupMetadata,
  ConfigHistoryEntry,
  EnvironmentProfile,
  EnvVariableRecord,
  LifecycleEvent,
  LogCategory,
  LogLevel,
  Permission,
  SecretAuditEntry,
  ServiceDiagnosticReport,
  ServiceLifecycleState,
  ServiceLogEntry,
  ServiceRuntimeStatus,
  ServiceTestResult,
  SystemOverviewMetrics,
  TestResultStatus,
  ValidationIssue,
  ValidationReport,
} from '../../core/environment/types.ts';

export type {
  CircuitBreakerSnapshot,
  DomainEvent,
  ImplementationStatus,
  OpenApiSpec,
  ServiceApiMetrics,
  ServiceAppSummary,
  ServiceEndpointDoc,
} from '../../core/platform/types.ts';
