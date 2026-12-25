import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';

/**
 * Provides atomic SQLite transactions with nested savepoint support so
 * multi-step business logic and cross-table mutations commit or roll back cleanly.
 */
export class DatabaseTransactionManager {
  private readonly conn: DatabaseConnectionManager;
  private depth = 0;
  private onRollback?: () => void;

  constructor(conn: DatabaseConnectionManager) {
    this.conn = conn;
  }

  public setOnRollback(cb: () => void): void {
    this.onRollback = cb;
  }

  public isInTransaction(): boolean {
    return this.depth > 0;
  }

  public runInTransaction<T>(fn: () => T): T {
    const isOutermost = this.depth === 0;
    const spName = `sp_depth_${this.depth + 1}`;
    this.depth += 1;

    try {
      if (isOutermost) {
        this.conn.exec('BEGIN IMMEDIATE;', 'TX_BEGIN', 'transaction');
      } else {
        this.conn.exec(`SAVEPOINT ${spName};`, 'TX_SAVEPOINT', 'transaction');
      }

      const result = fn();

      if (isOutermost) {
        this.conn.exec('COMMIT;', 'TX_COMMIT', 'transaction');
      } else {
        this.conn.exec(`RELEASE SAVEPOINT ${spName};`, 'TX_RELEASE', 'transaction');
      }
      return result;
    } catch (err) {
      try {
        if (isOutermost) {
          this.conn.exec('ROLLBACK;', 'TX_ROLLBACK', 'transaction');
        } else {
          this.conn.exec(`ROLLBACK TO SAVEPOINT ${spName};`, 'TX_ROLLBACK_SP', 'transaction');
          this.conn.exec(`RELEASE SAVEPOINT ${spName};`, 'TX_RELEASE', 'transaction');
        }
      } catch {
        // Ignore nested rollback cleanup errors
      }
      this.onRollback?.();
      throw err;
    } finally {
      this.depth = Math.max(0, this.depth - 1);
    }
  }
}
