import crypto from 'node:crypto';
import type { LogCategory, LogLevel, ServiceLogEntry } from './types.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

/**
 * Structured, secret-redacting log manager for all environment and service events.
 */
export class ServiceLogger {
  private entries: ServiceLogEntry[] = [];
  private readonly maxEntries: number;
  private readonly security: EnvSecurityManager;

  constructor(security: EnvSecurityManager = new EnvSecurityManager(), maxEntries = 1000) {
    this.security = security;
    this.maxEntries = maxEntries;
  }

  /**
   * Appends a redacted log entry to the circular buffer.
   */
  public log(
    level: LogLevel,
    category: LogCategory,
    serviceId: string,
    message: string,
    options?: { actor?: string; metadata?: Record<string, unknown> }
  ): ServiceLogEntry {
    const entry: ServiceLogEntry = {
      id: `log_${crypto.randomBytes(5).toString('hex')}`,
      timestamp: new Date().toISOString(),
      level,
      category,
      serviceId,
      message: this.security.redactInlineSecrets(message),
      actor: options?.actor,
      metadata: options?.metadata ? this.security.redactMetadata(options.metadata) : undefined,
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
    return entry;
  }

  public info(serviceId: string, message: string, category: LogCategory = 'system', metadata?: Record<string, unknown>, actor?: string): ServiceLogEntry {
    return this.log('info', category, serviceId, message, { actor, metadata });
  }

  public warn(serviceId: string, message: string, category: LogCategory = 'system', metadata?: Record<string, unknown>, actor?: string): ServiceLogEntry {
    return this.log('warn', category, serviceId, message, { actor, metadata });
  }

  public error(serviceId: string, message: string, category: LogCategory = 'system', metadata?: Record<string, unknown>, actor?: string): ServiceLogEntry {
    return this.log('error', category, serviceId, message, { actor, metadata });
  }

  public debug(serviceId: string, message: string, category: LogCategory = 'system', metadata?: Record<string, unknown>, actor?: string): ServiceLogEntry {
    return this.log('debug', category, serviceId, message, { actor, metadata });
  }

  /**
   * Queries stored log entries with optional filters.
   */
  public query(filter?: {
    serviceId?: string;
    level?: LogLevel;
    category?: LogCategory;
    search?: string;
    limit?: number;
  }): ServiceLogEntry[] {
    let result = [...this.entries].reverse();

    if (filter?.serviceId) {
      result = result.filter((e) => e.serviceId === filter.serviceId);
    }
    if (filter?.level) {
      result = result.filter((e) => e.level === filter.level);
    }
    if (filter?.category) {
      result = result.filter((e) => e.category === filter.category);
    }
    if (filter?.search && filter.search.trim().length > 0) {
      const q = filter.search.trim().toLowerCase();
      result = result.filter(
        (e) =>
          e.message.toLowerCase().includes(q) ||
          e.serviceId.toLowerCase().includes(q) ||
          (e.actor && e.actor.toLowerCase().includes(q))
      );
    }

    const limit = Math.max(1, Math.min(500, filter?.limit ?? 200));
    return result.slice(0, limit);
  }

  /**
   * Returns recent errors for diagnostic reporting.
   */
  public getRecentErrors(serviceId?: string, limit = 10): ServiceLogEntry[] {
    return this.query({ serviceId, level: 'error', limit });
  }
}
