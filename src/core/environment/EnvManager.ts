import type {
  EnvironmentProfile,
  EnvSnapshot,
  EnvVariableRecord,
  ParsedEnvDocument,
  ValidationReport,
} from './types.ts';
import { EnvParser } from './EnvParser.ts';
import { EnvReader } from './EnvReader.ts';
import { EnvSchemaRegistry } from './EnvSchemaRegistry.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';
import { EnvSnapshotManager } from './EnvSnapshotManager.ts';
import { EnvValidator } from './EnvValidator.ts';
import { EnvWriter } from './EnvWriter.ts';

/**
 * Coordinates safe `.env` reading, parsing, schema inference, validation, atomic writes,
 * and immutable snapshot reloads without ever mutating `process.env`.
 */
export class EnvManager {
  public readonly parser: EnvParser;
  public readonly reader: EnvReader;
  public readonly writer: EnvWriter;
  public readonly schemaRegistry: EnvSchemaRegistry;
  public readonly security: EnvSecurityManager;
  public readonly validator: EnvValidator;
  public readonly snapshots: EnvSnapshotManager;

  private document: ParsedEnvDocument;
  private environment: EnvironmentProfile;
  private sourceFile = '.env';
  private lastReloadAt = new Date().toISOString();

  constructor(options: {
    baseDir: string;
    envFileName?: string;
    templateFilePath?: string;
    environment?: EnvironmentProfile;
    security?: EnvSecurityManager;
    schemaRegistry?: EnvSchemaRegistry;
  }) {
    this.parser = new EnvParser();
    this.security = options.security ?? new EnvSecurityManager(process.env.EMS_HISTORY_KEY);
    this.schemaRegistry = options.schemaRegistry ?? new EnvSchemaRegistry(this.security);
    this.reader = new EnvReader(
      {
        baseDir: options.baseDir,
        envFileName: options.envFileName,
        templateFilePath: options.templateFilePath,
      },
      this.parser
    );
    this.writer = new EnvWriter(options.baseDir, options.envFileName ?? '.env', this.parser);
    this.validator = new EnvValidator(this.schemaRegistry, this.security);
    this.snapshots = new EnvSnapshotManager(this.security);
    this.environment = options.environment ?? 'development';

    const loaded = this.reader.readPrimary();
    this.document = loaded.document;
    this.sourceFile = loaded.sourceFile;

    // Seed environment profile from document when valid
    const docEnv = this.document.values.APP_ENV;
    if (docEnv === 'development' || docEnv === 'testing' || docEnv === 'staging' || docEnv === 'production') {
      if (!options.environment) {
        this.environment = docEnv;
      }
    }

    this.ensureSchemasForDocument();
    this.snapshots.createSnapshot(this.document.values, this.environment, this.sourceFile, 'Initial load');
  }

  /**
   * Returns the active environment profile.
   */
  public getEnvironment(): EnvironmentProfile {
    return this.environment;
  }

  /**
   * Switches the active environment profile and builds a fresh merged snapshot.
   */
  public setEnvironmentProfile(profile: EnvironmentProfile): EnvSnapshot {
    this.environment = profile;
    const merged = this.reader.readMerged(profile);
    this.document = merged.document;
    this.sourceFile = merged.sourceFile;
    this.ensureSchemasForDocument();
    this.lastReloadAt = new Date().toISOString();
    return this.snapshots.createSnapshot(
      this.document.values,
      this.environment,
      this.sourceFile,
      `Switched profile to ${profile}`
    );
  }

  /**
   * Returns the current immutable configuration snapshot.
   */
  public getCurrentSnapshot(): EnvSnapshot {
    return this.snapshots.getCurrent();
  }

  /**
   * Returns the timestamp of the last successful snapshot reload.
   */
  public getLastReloadAt(): string {
    return this.lastReloadAt;
  }

  /**
   * Returns the raw parsed AST for internal backup/export operations only.
   */
  public getDocument(): ParsedEnvDocument {
    return this.document;
  }

  /**
   * Reloads the `.env` file from disk, validates it, and produces a new frozen snapshot.
   */
  public reload(reason = 'Manual reload'): { snapshot: EnvSnapshot; report: ValidationReport } {
    const merged = this.reader.readMerged(this.environment);
    this.document = merged.document;
    this.sourceFile = merged.sourceFile;
    this.ensureSchemasForDocument();
    const report = this.validator.validateDocument(this.document, this.environment);
    this.lastReloadAt = new Date().toISOString();
    const snapshot = this.snapshots.createSnapshot(
      this.document.values,
      this.environment,
      this.sourceFile,
      reason
    );
    return { snapshot, report };
  }

  /**
   * Retrieves a raw variable value internally (never return sensitive raw values directly to clients).
   */
  public getRawValue(key: string): string | undefined {
    return this.snapshots.getCurrent().values[key];
  }

  /**
   * Returns all variables formatted safely for administration API responses (secrets masked).
   */
  public getSafeVariables(keyToServiceId?: Map<string, string>): EnvVariableRecord[] {
    const snapshot = this.snapshots.getCurrent();
    const report = this.validator.validateDocument(this.document, this.environment);
    const issueByKey = new Map<string, { severity: 'error' | 'warning'; code: string; message: string }>();
    for (const issue of report.issues) {
      if (!issueByKey.has(issue.key)) {
        issueByKey.set(issue.key, issue);
      }
    }

    const lineByKey = new Map<string, { lineNumber: number; section: string }>();
    for (const line of this.document.lines) {
      if (line.kind === 'entry' && line.key) {
        lineByKey.set(line.key, { lineNumber: line.lineNumber, section: line.section ?? 'General' });
      }
    }

    return Object.keys(snapshot.values).map((key) => {
      const value = snapshot.values[key] ?? '';
      const lineInfo = lineByKey.get(key);
      const section = lineInfo?.section ?? 'General';
      const serviceId = keyToServiceId?.get(key) ?? this.sectionToServiceId(section);
      const schema = this.schemaRegistry.inferSchema(key, value, section, serviceId);
      const isSensitive = this.security.isSensitiveKey(key, schema.sensitive);
      const issue = issueByKey.get(key);

      let validationStatus: EnvVariableRecord['validationStatus'] = 'valid';
      if (issue) {
        if (issue.code === 'MISSING_REQUIRED') validationStatus = 'missing';
        else if (issue.severity === 'error') validationStatus = 'invalid';
        else validationStatus = 'warning';
      }

      return {
        key,
        value: isSensitive ? '' : value,
        maskedValue: isSensitive ? this.security.maskValue(key, value, true) : value,
        isSet: value !== undefined,
        isEmpty: value.trim().length === 0,
        isSensitive,
        type: schema.type,
        section: schema.section || section,
        serviceId: schema.serviceId || serviceId,
        required: schema.required,
        productionRequired: Boolean(schema.productionRequired),
        restartRequired: Boolean(schema.restartRequired),
        defaultValue: isSensitive ? undefined : schema.defaultValue,
        enumValues: schema.enumValues,
        min: schema.min,
        max: schema.max,
        validationStatus,
        validationMessage: issue?.message,
        description: schema.description,
        lineNumber: lineInfo?.lineNumber,
      };
    });
  }

  /**
   * Validates the active environment document.
   */
  public validate(): ValidationReport {
    return this.validator.validateDocument(this.document, this.environment);
  }

  /**
   * Atomically creates or updates a variable and produces a new immutable snapshot.
   */
  public setVariable(key: string, value: string, sectionHint?: string, reason = 'Updated variable'): EnvSnapshot {
    if (!this.parser.isValidKey(key)) {
      throw new Error(`Invalid environment variable key "${key}". Use UPPER_SNAKE_CASE.`);
    }

    const updatedDoc = this.writer.upsertKey(this.document, key, value, sectionHint);
    this.writer.writeDocument(updatedDoc);
    this.document = updatedDoc;
    this.sourceFile = '.env';
    this.ensureSchemasForDocument();
    this.lastReloadAt = new Date().toISOString();

    return this.snapshots.createSnapshot(this.document.values, this.environment, this.sourceFile, reason);
  }

  /**
   * Atomically removes a variable from `.env` and reloads the immutable snapshot.
   */
  public deleteVariable(key: string, reason = 'Deleted variable'): EnvSnapshot {
    const updatedDoc = this.writer.deleteKey(this.document, key);
    this.writer.writeDocument(updatedDoc);
    this.document = updatedDoc;
    this.sourceFile = '.env';
    this.lastReloadAt = new Date().toISOString();

    return this.snapshots.createSnapshot(this.document.values, this.environment, this.sourceFile, reason);
  }

  /**
   * Replaces the entire managed `.env` file atomically (used by rollback and import).
   */
  public restoreRawContent(content: string, reason = 'Restored from backup'): EnvSnapshot {
    const parsed = this.parser.parse(content);
    this.writer.writeAtomic(content);
    this.document = parsed;
    this.sourceFile = '.env';
    this.ensureSchemasForDocument();
    this.lastReloadAt = new Date().toISOString();

    return this.snapshots.createSnapshot(this.document.values, this.environment, this.sourceFile, reason);
  }

  private ensureSchemasForDocument(): void {
    for (const line of this.document.lines) {
      if (line.kind === 'entry' && line.key) {
        const section = line.section ?? '01. APPLICATION';
        this.schemaRegistry.inferSchema(
          line.key,
          line.value ?? '',
          section,
          this.sectionToServiceId(section)
        );
      }
    }
  }

  private sectionToServiceId(section: string): string {
    return section
      .replace(/^\d{2}\.\s*/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'application';
  }
}
