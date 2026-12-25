import path from 'node:path';
import type {
  ActorContext,
  BackupMetadata,
  ConfigHistoryEntry,
  EnvironmentProfile,
  EnvVariableRecord,
  LifecycleEvent,
  LogCategory,
  LogLevel,
  OperationResult,
  SecretAuditEntry,
  ServiceDefinition,
  ServiceDiagnosticReport,
  ServiceHealthReport,
  ServiceLogEntry,
  ServiceRuntimeStatus,
  ServiceTestResult,
  SystemOverviewMetrics,
  ValidationReport,
} from './types.ts';
import { ConfigurationBackupManager } from './ConfigurationBackupManager.ts';
import { ConfigurationHistoryManager } from './ConfigurationHistoryManager.ts';
import { ConfigurationImportExportManager, type ExportBundle } from './ConfigurationImportExportManager.ts';
import { EnvManager } from './EnvManager.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';
import { ServiceAccessControl } from './ServiceAccessControl.ts';
import { ServiceConfigurationManager } from './ServiceConfigurationManager.ts';
import { ServiceDependencyManager } from './ServiceDependencyManager.ts';
import { ServiceDiagnosticsManager } from './ServiceDiagnosticsManager.ts';
import { ServiceHealthManager } from './ServiceHealthManager.ts';
import { ServiceLifecycleManager } from './ServiceLifecycleManager.ts';
import { ServiceLogger } from './ServiceLogger.ts';
import { ServiceManager } from './ServiceManager.ts';
import { ServiceRegistry } from './ServiceRegistry.ts';
import { ServiceTestingEngine } from './ServiceTestingEngine.ts';

export interface EnvironmentManagementSystemOptions {
  baseDir: string;
  envFileName?: string;
  templateFilePath?: string;
  dataDir?: string;
  environment?: EnvironmentProfile;
  masterKey?: string;
  services?: ServiceDefinition[];
}

/**
 * Centralized Enterprise Environment & Services Management System facade.
 * Orchestrates all 21 specialized managers with dependency injection, RBAC enforcement,
 * atomic updates, encrypted backups/history, secret masking, and honest runtime checks.
 */
export class EnvironmentManagementSystem {
  public readonly envManager: EnvManager;
  public readonly security: EnvSecurityManager;
  public readonly accessControl: ServiceAccessControl;
  public readonly logger: ServiceLogger;
  public readonly registry: ServiceRegistry;
  public readonly dependencyManager: ServiceDependencyManager;
  public readonly configManager: ServiceConfigurationManager;
  public readonly lifecycleManager: ServiceLifecycleManager;
  public readonly healthManager: ServiceHealthManager;
  public readonly testingEngine: ServiceTestingEngine;
  public readonly diagnosticsManager: ServiceDiagnosticsManager;
  public readonly serviceManager: ServiceManager;
  public readonly historyManager: ConfigurationHistoryManager;
  public readonly backupManager: ConfigurationBackupManager;
  public readonly importExportManager: ConfigurationImportExportManager;

  private readonly startedAtMs = Date.now();
  private readonly systemActor: ActorContext = {
    id: 'system',
    email: 'system@internal',
    role: 'super_admin',
    name: 'System Boot',
  };

  constructor(options: EnvironmentManagementSystemOptions) {
    const dataDir = options.dataDir ?? path.resolve(options.baseDir, '.ems-data');
    this.security = new EnvSecurityManager(options.masterKey ?? process.env.EMS_HISTORY_KEY);
    this.accessControl = new ServiceAccessControl();
    this.logger = new ServiceLogger(this.security);

    this.envManager = new EnvManager({
      baseDir: options.baseDir,
      envFileName: options.envFileName ?? '.env',
      templateFilePath: options.templateFilePath,
      environment: options.environment,
      security: this.security,
    });

    this.registry = new ServiceRegistry();
    if (options.services && options.services.length > 0) {
      this.registry.registerMany(options.services);
    }

    this.dependencyManager = new ServiceDependencyManager(this.registry);
    this.configManager = new ServiceConfigurationManager(this.envManager, this.registry);
    this.lifecycleManager = new ServiceLifecycleManager({
      registry: this.registry,
      dependencyManager: this.dependencyManager,
      configManager: this.configManager,
      envManager: this.envManager,
      logger: this.logger,
    });
    this.lifecycleManager.syncInitialStates();

    this.healthManager = new ServiceHealthManager(this.registry, this.lifecycleManager, this.logger);
    this.testingEngine = new ServiceTestingEngine({
      registry: this.registry,
      envManager: this.envManager,
      configManager: this.configManager,
      dependencyManager: this.dependencyManager,
      lifecycle: this.lifecycleManager,
      logger: this.logger,
      security: this.security,
    });
    this.diagnosticsManager = new ServiceDiagnosticsManager({
      registry: this.registry,
      envManager: this.envManager,
      configManager: this.configManager,
      dependencyManager: this.dependencyManager,
      lifecycle: this.lifecycleManager,
      logger: this.logger,
    });
    this.serviceManager = new ServiceManager({
      registry: this.registry,
      envManager: this.envManager,
      configManager: this.configManager,
      lifecycle: this.lifecycleManager,
      health: this.healthManager,
      tester: this.testingEngine,
    });

    this.historyManager = new ConfigurationHistoryManager(this.security);
    this.backupManager = new ConfigurationBackupManager(dataDir, this.security);
    this.importExportManager = new ConfigurationImportExportManager(this.envManager.parser, this.security);

    this.logger.info(
      'environment_configuration',
      `Initialized EnvironmentManagementSystem (${Object.keys(this.envManager.getCurrentSnapshot().values).length} variables, ${this.registry.getAll().length} services)`,
      'system'
    );
  }

  /**
   * Performs startup verification for built-in real runtime services (never faking external services).
   */
  public async initializeCoreServices(): Promise<void> {
    const coreIds = ['application', 'runtime', 'environment_configuration', 'http_server', 'api_gateway', 'cryptography', 'file_storage', 'logging', 'health_checks'];
    for (const id of coreIds) {
      if (this.registry.get(id)) {
        await this.lifecycleManager.openService(id, this.systemActor);
      }
    }
  }

  // 1. Retrieve all environment variables (masked for security)
  public getAllVariables(actor: ActorContext): EnvVariableRecord[] {
    this.accessControl.assertPermission(actor, 'env:read');
    return this.envManager.getSafeVariables(this.registry.buildKeyOwnershipMap());
  }

  // 2. Retrieve individual environment variable (masked for security)
  public getVariable(key: string, actor: ActorContext): EnvVariableRecord | undefined {
    this.accessControl.assertPermission(actor, 'env:read');
    return this.getAllVariables(actor).find((v) => v.key === key);
  }

  // 3. Retrieve all registered services
  public getAllServices(actor: ActorContext): ServiceRuntimeStatus[] {
    this.accessControl.assertPermission(actor, 'service:read');
    return this.serviceManager.getAllServices();
  }

  // 4. Retrieve a specific service and its masked configuration
  public getServiceDetail(serviceId: string, actor: ActorContext): {
    service: ServiceRuntimeStatus;
    variables: EnvVariableRecord[];
    dependencies: string[];
    dependents: string[];
    lifecycleEvents: LifecycleEvent[];
    recentTests: ServiceTestResult[];
  } | undefined {
    this.accessControl.assertPermission(actor, 'service:read');
    const service = this.serviceManager.getServiceStatus(serviceId);
    if (!service) return undefined;
    const def = this.registry.get(serviceId)!;
    const allVars = this.getAllVariables(actor);
    const variables = allVars.filter((v) => def.allKeys.includes(v.key));
    return {
      service,
      variables,
      dependencies: this.dependencyManager.getDependencies(serviceId),
      dependents: this.registry.getDependents(serviceId).map((d) => d.id),
      lifecycleEvents: this.lifecycleManager.getEvents(serviceId, 30),
      recentTests: this.testingEngine.getHistory(serviceId, 30),
    };
  }

  // 5. Add a new configuration variable (13-step workflow)
  public async addVariable(
    params: { key: string; value: string; section?: string; reason?: string },
    actor: ActorContext
  ): Promise<OperationResult<EnvVariableRecord>> {
    this.accessControl.assertPermission(actor, 'env:write');
    if (this.envManager.getCurrentSnapshot().values[params.key] !== undefined) {
      return { success: false, errorCode: 'DUPLICATE_KEY', error: `Variable "${params.key}" already exists.` };
    }
    return this.applyConfigChange(params.key, params.value, 'CREATE', actor, {
      section: params.section,
      reason: params.reason ?? 'Created variable',
    });
  }

  // 6. Update an existing configuration variable (13-step workflow)
  public async updateVariable(
    params: { key: string; value: string; reason?: string; restartService?: boolean },
    actor: ActorContext
  ): Promise<OperationResult<EnvVariableRecord>> {
    this.accessControl.assertPermission(actor, 'env:write');
    return this.applyConfigChange(params.key, params.value, 'UPDATE', actor, {
      reason: params.reason ?? 'Updated variable',
      restartService: params.restartService,
    });
  }

  // 7. Delete a configuration variable with safety and backup checks
  public async deleteVariable(
    params: { key: string; reason?: string; confirm?: boolean },
    actor: ActorContext
  ): Promise<OperationResult<{ deletedKey: string }>> {
    this.accessControl.assertPermission(actor, 'env:delete');
    if (!params.confirm) {
      return { success: false, errorCode: 'CONFIRMATION_REQUIRED', error: 'Deletion requires explicit confirmation.' };
    }

    const currentSnap = this.envManager.getCurrentSnapshot();
    const prevValue = currentSnap.values[params.key];
    if (prevValue === undefined) {
      return { success: false, errorCode: 'NOT_FOUND', error: `Variable "${params.key}" not found.` };
    }

    const isProdSecret =
      this.envManager.getEnvironment() === 'production' &&
      this.security.isSensitiveKey(params.key) &&
      (params.key.includes('APP_SECRET') || params.key.includes('TOKEN_SECRET') || params.key.includes('ENCRYPTION_KEY') || params.key.includes('DB_PASSWORD'));
    if (isProdSecret) {
      return {
        success: false,
        errorCode: 'PROTECTED_SECRET',
        error: `Refusing to delete required production secret "${params.key}".`,
      };
    }

    const backup = this.backupManager.createBackup({
      content: this.envManager.reader.readRawText(),
      actor: actor.email,
      reason: `Pre-delete backup for ${params.key}`,
      environment: this.envManager.getEnvironment(),
      variableCount: Object.keys(currentSnap.values).length,
    });

    const ownerServiceId = this.registry.buildKeyOwnershipMap().get(params.key) ?? 'application';
    const nextSnap = this.envManager.deleteVariable(params.key, params.reason ?? 'Deleted variable');
    const hist = this.historyManager.record({
      actor: actor.email,
      role: actor.role,
      action: 'DELETE',
      key: params.key,
      serviceId: ownerServiceId,
      isSensitive: this.security.isSensitiveKey(params.key),
      previousValue: prevValue,
      newValue: '',
      reason: params.reason ?? 'Deleted variable',
      backupId: backup.id,
      snapshotVersion: nextSnap.version,
    });

    this.logger.warn(ownerServiceId, `Deleted variable ${params.key}`, 'config', { backupId: backup.id }, actor.email);
    return {
      success: true,
      data: { deletedKey: params.key },
      auditId: hist.id,
      backupId: backup.id,
      snapshotVersion: nextSnap.version,
    };
  }

  // 8. Register a new service dynamically
  public registerService(def: ServiceDefinition, actor: ActorContext): void {
    this.accessControl.assertPermission(actor, 'service:register');
    this.registry.register(def, false);
    this.lifecycleManager.syncInitialStates();
    this.logger.info(def.id, `Registered service "${def.name}"`, 'lifecycle', undefined, actor.email);
  }

  // 9. Unregister a service safely
  public unregisterService(serviceId: string, actor: ActorContext): void {
    this.accessControl.assertPermission(actor, 'service:unregister');
    this.registry.unregister(serviceId);
    this.logger.warn(serviceId, `Unregistered service "${serviceId}"`, 'lifecycle', undefined, actor.email);
  }

  // 10-12. Open, Close, Restart services
  public async openService(serviceId: string, actor: ActorContext) {
    this.accessControl.assertPermission(actor, 'service:lifecycle');
    return this.serviceManager.open(serviceId, actor);
  }

  public async closeService(serviceId: string, actor: ActorContext) {
    this.accessControl.assertPermission(actor, 'service:lifecycle');
    return this.serviceManager.close(serviceId, actor);
  }

  public async restartService(serviceId: string, actor: ActorContext) {
    this.accessControl.assertPermission(actor, 'service:lifecycle');
    return this.serviceManager.restart(serviceId, actor);
  }

  // 13. Validate full or per-service configuration
  public validateConfiguration(actor: ActorContext): ValidationReport {
    this.accessControl.assertPermission(actor, 'env:read');
    return this.envManager.validate();
  }

  // 14-15. Test single or multiple services
  public async testService(serviceId: string, actor: ActorContext): Promise<ServiceTestResult[]> {
    this.accessControl.assertPermission(actor, 'service:test');
    return this.testingEngine.testService(serviceId, actor, { includeDependencies: true });
  }

  public async testServices(serviceIds: string[], actor: ActorContext): Promise<Record<string, ServiceTestResult[]>> {
    this.accessControl.assertPermission(actor, 'service:test');
    return this.testingEngine.testServices(serviceIds, actor);
  }

  public getTestHistory(actor: ActorContext, serviceId?: string, limit = 200): ServiceTestResult[] {
    this.accessControl.assertPermission(actor, 'service:read');
    return this.testingEngine.getHistory(serviceId, limit);
  }

  // 16. Feed isolated configuration to an internal module
  public getModuleConfig<T extends Record<string, string>>(serviceId: string): Readonly<T> {
    return this.configManager.getServiceConfig(serviceId) as Readonly<T>;
  }

  // 17-18. Health checks & overview dashboard metrics
  public async checkServiceHealth(serviceId: string, actor: ActorContext): Promise<ServiceHealthReport> {
    this.accessControl.assertPermission(actor, 'service:test');
    return this.healthManager.checkService(serviceId);
  }

  public getOverviewMetrics(actor: ActorContext): SystemOverviewMetrics {
    this.accessControl.assertPermission(actor, 'service:read');
    const vars = this.getAllVariables(actor);
    const services = this.serviceManager.getAllServices();

    const activeServices = services.filter((s) => s.state === 'RUNNING').length;
    const failedServices = services.filter((s) => s.state === 'FAILED').length;
    const degradedServices = services.filter((s) => s.state === 'DEGRADED').length;
    const disabledServices = services.filter((s) => s.state === 'DISABLED').length;
    const servicesRequiringConfig = services.filter((s) => s.enabled && s.missingRequiredKeys.length > 0).length;
    const report = this.envManager.validate();
    const warningSvcSet = new Set(
      report.issues.filter((i) => i.serviceId).map((i) => i.serviceId!)
    );
    const servicesWithWarnings = Math.max(degradedServices, warningSvcSet.size);
    const inactiveServices = services.length - activeServices;

    let overallHealth: SystemOverviewMetrics['overallHealth'] = 'HEALTHY';
    if (failedServices > 0 || report.errorCount > 0) overallHealth = 'CRITICAL';
    else if (degradedServices > 0 || report.warningCount > 0 || servicesRequiringConfig > 0) overallHealth = 'DEGRADED';

    const total = Math.max(1, services.length);
    const penalty = failedServices * 8 + degradedServices * 4 + servicesRequiringConfig * 2;
    const overallHealthScore = Math.max(0, Math.min(100, Math.round(100 - (penalty / total) * 100)));

    return {
      environment: this.envManager.getEnvironment(),
      totalVariables: vars.length,
      configuredVariables: vars.filter((v) => !v.isEmpty).length,
      sensitiveVariables: vars.filter((v) => v.isSensitive).length,
      totalServices: services.length,
      activeServices,
      inactiveServices,
      failedServices,
      degradedServices,
      disabledServices,
      servicesRequiringConfig,
      servicesWithWarnings,
      overallHealth,
      overallHealthScore,
      snapshotVersion: this.envManager.getCurrentSnapshot().version,
      lastReloadAt: this.envManager.getLastReloadAt(),
      uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
    };
  }

  // 19-20. Audit history & logs
  public getHistory(actor: ActorContext, filter?: { key?: string; serviceId?: string; limit?: number }): ConfigHistoryEntry[] {
    this.accessControl.assertPermission(actor, 'history:read');
    return this.historyManager.list(filter);
  }

  public getLogs(
    actor: ActorContext,
    filter?: { serviceId?: string; level?: LogLevel; category?: LogCategory; search?: string; limit?: number }
  ): ServiceLogEntry[] {
    this.accessControl.assertPermission(actor, 'logs:read');
    return this.logger.query(filter);
  }

  public getLifecycleEvents(actor: ActorContext, serviceId?: string): LifecycleEvent[] {
    this.accessControl.assertPermission(actor, 'service:read');
    return this.lifecycleManager.getEvents(serviceId, 200);
  }

  // 21-22. Export, Import, Backup, Rollback
  public exportConfigJson(actor: ActorContext): ExportBundle {
    this.accessControl.assertPermission(actor, 'env:export');
    return this.importExportManager.exportSafeJson(
      this.envManager.getCurrentSnapshot().values,
      this.envManager.getEnvironment()
    );
  }

  public exportConfigEnvExample(actor: ActorContext): string {
    this.accessControl.assertPermission(actor, 'env:export');
    return this.importExportManager.exportSafeEnvExample(this.envManager.getCurrentSnapshot().values);
  }

  public async importConfiguration(
    params: { content: string; format: 'json' | 'env'; reason?: string },
    actor: ActorContext
  ): Promise<OperationResult<{ importedCount: number; rejectedKeys: string[] }>> {
    this.accessControl.assertPermission(actor, 'env:import');
    const { variables, rejectedKeys } = this.importExportManager.parseImportPayload(params.content, params.format);
    const keys = Object.keys(variables);
    if (keys.length === 0) {
      return { success: false, errorCode: 'EMPTY_IMPORT', error: 'No valid environment variables found in import payload.' };
    }

    const backup = this.backupManager.createBackup({
      content: this.envManager.reader.readRawText(),
      actor: actor.email,
      reason: params.reason ?? `Pre-import backup (${keys.length} vars)`,
      environment: this.envManager.getEnvironment(),
      variableCount: Object.keys(this.envManager.getCurrentSnapshot().values).length,
    });

    for (const [key, value] of Object.entries(variables)) {
      this.envManager.setVariable(key, value, undefined, `Import: ${params.reason ?? 'bulk import'}`);
    }

    this.historyManager.record({
      actor: actor.email,
      role: actor.role,
      action: 'IMPORT',
      key: `${keys.length}_VARIABLES`,
      serviceId: 'environment_configuration',
      isSensitive: false,
      previousValue: 'snapshot_previous',
      newValue: `${keys.length} imported variables`,
      reason: params.reason ?? 'Bulk configuration import',
      backupId: backup.id,
      snapshotVersion: this.envManager.getCurrentSnapshot().version,
    });

    this.logger.info('environment_configuration', `Imported ${keys.length} variables`, 'config', { rejected: rejectedKeys.length }, actor.email);
    return {
      success: true,
      data: { importedCount: keys.length, rejectedKeys },
      backupId: backup.id,
      snapshotVersion: this.envManager.getCurrentSnapshot().version,
    };
  }

  public listBackups(actor: ActorContext): BackupMetadata[] {
    this.accessControl.assertPermission(actor, 'backup:manage');
    return this.backupManager.listBackups();
  }

  public createManualBackup(reason: string, actor: ActorContext): BackupMetadata {
    this.accessControl.assertPermission(actor, 'backup:manage');
    const snap = this.envManager.getCurrentSnapshot();
    const meta = this.backupManager.createBackup({
      content: this.envManager.reader.readRawText(),
      actor: actor.email,
      reason: reason || 'Manual administrator backup',
      environment: this.envManager.getEnvironment(),
      variableCount: Object.keys(snap.values).length,
    });
    this.logger.info('backup_restore', `Created encrypted backup ${meta.id}`, 'security', { sizeBytes: meta.sizeBytes }, actor.email);
    return meta;
  }

  public rollbackToBackup(backupId: string, actor: ActorContext, reason = 'Rollback to backup'): OperationResult<{ backupId: string }> {
    this.accessControl.assertPermission(actor, 'history:rollback');
    const { content } = this.backupManager.getBackupContent(backupId);
    const safetyBackup = this.backupManager.createBackup({
      content: this.envManager.reader.readRawText(),
      actor: actor.email,
      reason: `Pre-rollback safety backup (restoring ${backupId})`,
      environment: this.envManager.getEnvironment(),
      variableCount: Object.keys(this.envManager.getCurrentSnapshot().values).length,
    });

    const nextSnap = this.envManager.restoreRawContent(content, reason);
    this.historyManager.record({
      actor: actor.email,
      role: actor.role,
      action: 'ROLLBACK',
      key: backupId,
      serviceId: 'backup_restore',
      isSensitive: false,
      previousValue: `v${nextSnap.version - 1}`,
      newValue: backupId,
      reason,
      backupId: safetyBackup.id,
      snapshotVersion: nextSnap.version,
    });

    this.logger.warn('backup_restore', `Rolled back configuration to backup ${backupId}`, 'security', undefined, actor.email);
    return {
      success: true,
      data: { backupId },
      backupId: safetyBackup.id,
      snapshotVersion: nextSnap.version,
    };
  }

  // Secret management & rotation
  public getSecretInventory(actor: ActorContext): SecretAuditEntry[] {
    this.accessControl.assertPermission(actor, 'secret:read_metadata');
    const snap = this.envManager.getCurrentSnapshot();
    const expDays = Number(snap.values.API_KEYS_EXPIRATION_DAYS ?? 90) || 90;
    return this.security.buildSecretInventory(snap.values, this.registry.getAll(), expDays);
  }

  public async rotateSecret(key: string, actor: ActorContext): Promise<OperationResult<{ key: string; maskedValue: string }>> {
    this.accessControl.assertPermission(actor, 'secret:rotate');
    if (!this.security.isSensitiveKey(key)) {
      return { success: false, errorCode: 'NOT_A_SECRET', error: `"${key}" is not classified as a secret key.` };
    }
    const newSecret = this.security.generateStrongSecret(32);
    const result = await this.applyConfigChange(key, newSecret, 'ROTATE', actor, {
      reason: 'Administrator initiated secret rotation',
    });
    if (result.success) {
      this.security.recordRotation(key);
    }
    return {
      success: result.success,
      data: result.success ? { key, maskedValue: this.security.maskValue(key, newSecret, true) } : undefined,
      error: result.error,
      auditId: result.auditId,
      backupId: result.backupId,
      snapshotVersion: result.snapshotVersion,
    };
  }

  // 23-24. Diagnostics, dependencies, profile switching
  public async diagnoseService(serviceId: string, actor: ActorContext): Promise<ServiceDiagnosticReport> {
    this.accessControl.assertPermission(actor, 'diagnostics:read');
    return this.diagnosticsManager.diagnoseService(serviceId);
  }

  public getDependencyOverview(actor: ActorContext) {
    this.accessControl.assertPermission(actor, 'service:read');
    return {
      graph: this.dependencyManager.getDependencyGraph(),
      startupOrder: this.dependencyManager.getGlobalStartupOrder(),
      shutdownOrder: this.dependencyManager.getGlobalShutdownOrder(),
      cycles: this.dependencyManager.detectCycles(),
    };
  }

  public switchEnvironmentProfile(profile: EnvironmentProfile, actor: ActorContext) {
    this.accessControl.assertPermission(actor, 'env:write');
    const snap = this.envManager.setEnvironmentProfile(profile);
    this.logger.info('environment_configuration', `Switched active environment profile to "${profile}"`, 'config', undefined, actor.email);
    return { environment: profile, snapshotVersion: snap.version, validation: this.envManager.validate() };
  }

  /**
   * Executes the strict 13-step configuration change workflow with atomic write,
   * backup creation, validation, optional restart, and audit trail logging.
   */
  private async applyConfigChange(
    key: string,
    value: string,
    action: 'CREATE' | 'UPDATE' | 'ROTATE',
    actor: ActorContext,
    options: { section?: string; reason: string; restartService?: boolean }
  ): Promise<OperationResult<EnvVariableRecord>> {
    // 1-3. Validate variable key format
    if (!this.envManager.parser.isValidKey(key)) {
      return { success: false, errorCode: 'INVALID_KEY', error: `Invalid variable key "${key}". Use UPPER_SNAKE_CASE.` };
    }

    const currentSnap = this.envManager.getCurrentSnapshot();
    const prevValue = currentSnap.values[key] ?? '';
    const ownerServiceId = this.registry.buildKeyOwnershipMap().get(key) ?? 'application';

    // 4. Validate value type and safety
    const issue = this.envManager.validator.validateValue(key, value, { ...currentSnap.values, [key]: value }, this.envManager.getEnvironment());
    if (issue && issue.severity === 'error') {
      return { success: false, errorCode: issue.code, error: issue.message };
    }

    // 6. Create protected backup
    const backup = this.backupManager.createBackup({
      content: this.envManager.reader.readRawText(),
      actor: actor.email,
      reason: `Pre-${action.toLowerCase()} backup for ${key}`,
      environment: this.envManager.getEnvironment(),
      variableCount: Object.keys(currentSnap.values).length,
    });

    // 7-8. Write atomically and generate immutable snapshot
    const nextSnap = this.envManager.setVariable(key, value, options.section, options.reason);

    // 9. Validate complete snapshot
    const validation = this.envManager.validate();
    const warnings = validation.issues.filter((i) => i.key === key && i.severity === 'warning').map((w) => w.message);

    // 10-11. Optional controlled restart when requested and authorized
    const restartedServices: string[] = [];
    const ownerDef = this.registry.get(ownerServiceId);
    if (options.restartService && ownerDef && this.accessControl.can(actor, 'service:lifecycle')) {
      await this.lifecycleManager.restartService(ownerServiceId, actor);
      restartedServices.push(ownerServiceId);
    }

    // 12. Record encrypted audit event
    const hist = this.historyManager.record({
      actor: actor.email,
      role: actor.role,
      action,
      key,
      serviceId: ownerServiceId,
      isSensitive: this.security.isSensitiveKey(key),
      previousValue: prevValue,
      newValue: value,
      reason: options.reason,
      backupId: backup.id,
      snapshotVersion: nextSnap.version,
    });

    this.logger.info(ownerServiceId, `${action} variable ${key}`, 'config', { snapshotVersion: nextSnap.version }, actor.email);

    // 13. Return masked result
    const record = this.getVariable(key, actor);
    return {
      success: true,
      data: record,
      warnings,
      auditId: hist.id,
      backupId: backup.id,
      restartedServices,
      snapshotVersion: nextSnap.version,
    };
  }
}
