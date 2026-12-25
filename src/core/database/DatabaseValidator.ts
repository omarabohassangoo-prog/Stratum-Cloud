import { REQUIRED_PAGE_COMPONENTS } from '../page/PageSchema.ts';
import { DatabaseEngineError, type SqlPrimitive } from './types.ts';

const SAFE_IDENTIFIER = /^[a-z_][a-z0-9_]{0,63}$/;
const PLAINTEXT_SECRET_KEY = /^(password|raw_password|rawPassword|secret|raw_secret|rawSecret|api_key|apiKey|raw_api_key|rawApiKey|private_key|privateKey)$/i;

/**
 * Validates SQL identifiers, parameter types, plaintext secret guards,
 * and mandatory 8-component page structure prior to persistence/publishing.
 */
export class DatabaseValidator {
  public assertSafeIdentifier(identifier: string, kind: 'table' | 'column' = 'column'): string {
    const clean = identifier.trim();
    if (!SAFE_IDENTIFIER.test(clean)) {
      throw new DatabaseEngineError(`Invalid SQL ${kind} identifier rejected.`, 'INVALID_IDENTIFIER', 400);
    }
    return clean;
  }

  public coerceParam(val: unknown): SqlPrimitive {
    if (val === undefined || val === null) return null;
    if (typeof val === 'boolean') return val ? 1 : 0;
    if (typeof val === 'number' || typeof val === 'string' || typeof val === 'bigint') return val;
    if (val instanceof Uint8Array) return val;
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }

  /**
   * Prevents accidentally writing plaintext passwords or raw API keys into generic payload records.
   */
  public assertNoPlaintextSecrets(record: Record<string, unknown>, context: string): void {
    for (const [k, v] of Object.entries(record)) {
      if (PLAINTEXT_SECRET_KEY.test(k) && typeof v === 'string' && v.trim().length > 0) {
        throw new DatabaseEngineError(
          `Plaintext credential rejected for "${k}" in ${context}. Hash or encrypt before storage.`,
          'PLAINTEXT_SECRET_FORBIDDEN',
          400
        );
      }
    }
  }

  /**
   * Enforces the mandatory 8-component global structure before publishing any page.
   */
  public assertMandatoryPageComponents(componentNames: string[]): void {
    const found = new Set(componentNames);
    const missing = REQUIRED_PAGE_COMPONENTS.filter((req) => !found.has(req));
    if (missing.length > 0) {
      throw new DatabaseEngineError(
        `Cannot publish page without all 8 mandatory components. Missing: ${missing.join(', ')}.`,
        'PAGE_STRUCTURE_INCOMPLETE',
        422
      );
    }
  }
}
