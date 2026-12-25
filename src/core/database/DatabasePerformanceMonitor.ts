import type { DatabasePerformanceSnapshot } from './types.ts';

/**
 * Tracks SQLite execution timings, slow query detection, and cache efficiency.
 */
export class DatabasePerformanceMonitor {
  private totalQueries = 0;
  private totalErrors = 0;
  private totalDurationMs = 0;
  private maxLatencyMs = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private readonly slowThresholdMs = 50;
  private readonly recentSlowQueries: DatabasePerformanceSnapshot['recentSlowQueries'] = [];

  public recordQuery(operation: string, table: string, durationMs: number, errored = false): void {
    this.totalQueries += 1;
    this.totalDurationMs += durationMs;
    if (durationMs > this.maxLatencyMs) {
      this.maxLatencyMs = durationMs;
    }
    if (errored) {
      this.totalErrors += 1;
    }
    if (durationMs >= this.slowThresholdMs) {
      this.recentSlowQueries.unshift({
        operation,
        table,
        durationMs: Math.round(durationMs * 100) / 100,
        timestamp: new Date().toISOString(),
      });
      if (this.recentSlowQueries.length > 50) {
        this.recentSlowQueries.length = 50;
      }
    }
  }

  public recordCacheHit(): void {
    this.cacheHits += 1;
  }

  public recordCacheMiss(): void {
    this.cacheMisses += 1;
  }

  public getSnapshot(preparedStatementsCached: number): DatabasePerformanceSnapshot {
    const totalCache = this.cacheHits + this.cacheMisses;
    return {
      totalQueries: this.totalQueries,
      totalErrors: this.totalErrors,
      avgLatencyMs: this.totalQueries > 0 ? Math.round((this.totalDurationMs / this.totalQueries) * 100) / 100 : 0,
      maxLatencyMs: Math.round(this.maxLatencyMs * 100) / 100,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      cacheHitRatePercent: totalCache > 0 ? Math.round((this.cacheHits / totalCache) * 100) : 0,
      preparedStatementsCached,
      recentSlowQueries: [...this.recentSlowQueries],
    };
  }
}
