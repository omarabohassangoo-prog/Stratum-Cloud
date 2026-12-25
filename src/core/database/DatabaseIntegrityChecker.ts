import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseRelationshipManager } from './DatabaseRelationshipManager.ts';

export interface IntegrityCheckReport {
  ok: boolean;
  quickCheck: string[];
  foreignKeyViolations: number;
  checkedAt: string;
}

/**
 * Executes SQLite `PRAGMA integrity_check` and `PRAGMA foreign_key_check`.
 */
export class DatabaseIntegrityChecker {
  private readonly conn: DatabaseConnectionManager;
  private readonly relationships: DatabaseRelationshipManager;

  constructor(conn: DatabaseConnectionManager, relationships: DatabaseRelationshipManager) {
    this.conn = conn;
    this.relationships = relationships;
  }

  public runFullCheck(): IntegrityCheckReport {
    const rows = this.conn.all<{ integrity_check: string }>('PRAGMA integrity_check', [], 'integrity');
    const results = rows.map((r) => r.integrity_check);
    const fkViolations = this.relationships.checkForeignKeyViolations();
    return {
      ok: results.length === 1 && results[0] === 'ok' && fkViolations.length === 0,
      quickCheck: results,
      foreignKeyViolations: fkViolations.length,
      checkedAt: new Date().toISOString(),
    };
  }
}
