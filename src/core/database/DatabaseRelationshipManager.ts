import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseValidator } from './DatabaseValidator.ts';

export interface ForeignKeySpec {
  id: number;
  seq: number;
  table: string;
  from: string;
  to: string;
  on_update: string;
  on_delete: string;
}

export interface IndexSpec {
  seq: number;
  name: string;
  unique: number;
  origin: string;
}

/**
 * Inspects live SQLite foreign key constraints, indexes, and relational integrity.
 */
export class DatabaseRelationshipManager {
  private readonly conn: DatabaseConnectionManager;
  private readonly validator: DatabaseValidator;

  constructor(conn: DatabaseConnectionManager, validator: DatabaseValidator) {
    this.conn = conn;
    this.validator = validator;
  }

  public getForeignKeys(table: string): ForeignKeySpec[] {
    const safe = this.validator.assertSafeIdentifier(table, 'table');
    return this.conn.all<ForeignKeySpec>(`PRAGMA foreign_key_list("${safe}")`, [], safe);
  }

  public getIndexes(table: string): IndexSpec[] {
    const safe = this.validator.assertSafeIdentifier(table, 'table');
    return this.conn.all<IndexSpec>(`PRAGMA index_list("${safe}")`, [], safe);
  }

  public checkForeignKeyViolations(): Array<{ table: string; rowid: number; parent: string; fkid: number }> {
    return this.conn.all('PRAGMA foreign_key_check', [], 'integrity');
  }
}
