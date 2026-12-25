import { DatabaseEngineError } from './types.ts';
import type { DatabaseLogger } from './DatabaseLogger.ts';

/**
 * Converts internal SQLite errors into safe domain errors without leaking
 * filesystem paths, schema internals, or parameter values to public callers.
 */
export class DatabaseErrorHandler {
  private readonly logger: DatabaseLogger;

  constructor(logger: DatabaseLogger) {
    this.logger = logger;
  }

  public handle(err: unknown, operation: string, table?: string): never {
    if (err instanceof DatabaseEngineError) {
      throw err;
    }
    const raw = err instanceof Error ? err.message : String(err);
    const sanitized = raw.replace(/\/[^\s]+/g, '[path]').slice(0, 180);
    this.logger.error('DatabaseEngine', operation, sanitized, table);

    if (/UNIQUE constraint failed/i.test(raw)) {
      throw new DatabaseEngineError('A record with these unique details already exists.', 'UNIQUE_CONSTRAINT', 409);
    }
    if (/FOREIGN KEY constraint failed/i.test(raw)) {
      throw new DatabaseEngineError('Referenced parent record does not exist or is protected by referential integrity.', 'FOREIGN_KEY_VIOLATION', 422);
    }
    if (/CHECK constraint failed|NOT NULL constraint failed/i.test(raw)) {
      throw new DatabaseEngineError('Required database field or constraint validation failed.', 'CONSTRAINT_VIOLATION', 422);
    }
    if (/SQLITE_BUSY|database is locked/i.test(raw)) {
      throw new DatabaseEngineError('Database is temporarily busy; please retry shortly.', 'DATABASE_BUSY', 503);
    }
    throw new DatabaseEngineError('Database operation failed safely.', 'DATABASE_ERROR', 500);
  }
}
