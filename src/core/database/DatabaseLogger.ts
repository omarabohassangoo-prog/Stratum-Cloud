export interface DatabaseLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  component: string;
  operation: string;
  table?: string;
  durationMs?: number;
  message: string;
}

/**
 * Bounded structured SQLite engine logger.
 * Never records SQL parameter payloads, user credentials, or filesystem paths.
 */
export class DatabaseLogger {
  private readonly entries: DatabaseLogEntry[] = [];
  private readonly maxEntries = 500;

  public log(entry: Omit<DatabaseLogEntry, 'timestamp'>): void {
    this.entries.unshift({
      ...entry,
      timestamp: new Date().toISOString(),
      message: entry.message.slice(0, 300),
    });
    if (this.entries.length > this.maxEntries) {
      this.entries.length = this.maxEntries;
    }
  }

  public info(component: string, operation: string, message: string, table?: string, durationMs?: number): void {
    this.log({ level: 'info', component, operation, message, table, durationMs });
  }

  public warn(component: string, operation: string, message: string, table?: string): void {
    this.log({ level: 'warn', component, operation, message, table });
  }

  public error(component: string, operation: string, message: string, table?: string): void {
    this.log({ level: 'error', component, operation, message, table });
  }

  public getRecent(limit = 50): DatabaseLogEntry[] {
    return this.entries.slice(0, Math.max(1, Math.min(200, limit)));
  }
}
