import type { EnvironmentProfile } from './types.ts';
import { EnvParser } from './EnvParser.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

export interface ExportBundle {
  format: 'ems-config-bundle-v1';
  exportedAt: string;
  environment: EnvironmentProfile;
  includeSecrets: false;
  variableCount: number;
  checksum: string;
  variables: Record<string, string>;
}

/**
 * Safely exports non-secret configuration bundles and validates imported JSON or `.env` payloads.
 */
export class ConfigurationImportExportManager {
  private readonly parser: EnvParser;
  private readonly security: EnvSecurityManager;

  constructor(parser: EnvParser = new EnvParser(), security: EnvSecurityManager = new EnvSecurityManager()) {
    this.parser = parser;
    this.security = security;
  }

  /**
   * Exports configuration safely with all sensitive keys redacted by default.
   */
  public exportSafeJson(
    values: Readonly<Record<string, string>>,
    environment: EnvironmentProfile
  ): ExportBundle {
    const safeVars: Record<string, string> = {};
    for (const key of Object.keys(values).sort()) {
      if (this.security.isSensitiveKey(key)) {
        safeVars[key] = '';
      } else {
        safeVars[key] = values[key];
      }
    }

    const checksum = this.security.computeChecksum(JSON.stringify(safeVars));
    return {
      format: 'ems-config-bundle-v1',
      exportedAt: new Date().toISOString(),
      environment,
      includeSecrets: false,
      variableCount: Object.keys(safeVars).length,
      checksum,
      variables: safeVars,
    };
  }

  /**
   * Exports a redacted `.env.example` text representation suitable for sharing or version control.
   */
  public exportSafeEnvExample(values: Readonly<Record<string, string>>): string {
    const lines: string[] = [
      '# Exported Enterprise Environment Configuration (Secrets Redacted)',
      `# Exported at: ${new Date().toISOString()}`,
      '',
    ];
    for (const key of Object.keys(values).sort()) {
      const val = this.security.isSensitiveKey(key) ? '' : values[key];
      lines.push(`${key}=${this.parser.formatValue(val)}`);
    }
    return lines.join('\n') + '\n';
  }

  /**
   * Parses and validates an imported payload (either JSON bundle or `.env` text).
   * Rejects invalid keys and control characters.
   */
  public parseImportPayload(raw: string, format: 'json' | 'env'): {
    variables: Record<string, string>;
    rejectedKeys: string[];
  } {
    const variables: Record<string, string> = {};
    const rejectedKeys: string[] = [];

    if (format === 'json') {
      const parsed = JSON.parse(raw) as unknown;
      const source =
        parsed && typeof parsed === 'object' && 'variables' in parsed && typeof (parsed as { variables: unknown }).variables === 'object'
          ? ((parsed as { variables: Record<string, unknown> }).variables)
          : (parsed as Record<string, unknown>);

      if (!source || typeof source !== 'object' || Array.isArray(source)) {
        throw new Error('Invalid JSON import structure. Expected an object or EMS bundle.');
      }

      for (const [key, val] of Object.entries(source)) {
        if (!this.parser.isValidKey(key) || typeof val !== 'string') {
          rejectedKeys.push(key);
          continue;
        }
        if (val.includes('\n') || val.includes('\r') || val.includes('\0')) {
          rejectedKeys.push(key);
          continue;
        }
        variables[key] = val;
      }
      return { variables, rejectedKeys };
    }

    const doc = this.parser.parse(raw);
    for (const [key, val] of Object.entries(doc.values)) {
      if (!this.parser.isValidKey(key)) {
        rejectedKeys.push(key);
        continue;
      }
      variables[key] = val;
    }
    return { variables, rejectedKeys };
  }
}
