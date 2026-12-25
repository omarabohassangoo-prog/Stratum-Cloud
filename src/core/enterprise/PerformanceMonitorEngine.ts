import type { NextFunction, Request, Response } from 'express';
import type { DatabaseEngine } from '../database/index.ts';
import type { RealtimeHub } from '../platform/RealtimeHub.ts';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export class PerformanceMonitorEngine {
  private readonly db: DatabaseEngine;
  private readonly realtimeHub?: RealtimeHub;
  private readonly latenciesMs: number[] = [];
  private totalRequests = 0;
  private errorResponses = 0;
  private readonly startedAt = Date.now();

  constructor(db: DatabaseEngine, realtimeHub?: RealtimeHub) {
    this.db = db;
    this.realtimeHub = realtimeHub;
  }

  public createRequestTrackerMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.path.startsWith('/api')) {
        next();
        return;
      }
      const start = performance.now();
      res.on('finish', () => {
        const dur = performance.now() - start;
        this.totalRequests += 1;
        if (res.statusCode >= 500) this.errorResponses += 1;
        this.latenciesMs.push(dur);
        if (this.latenciesMs.length > 500) {
          this.latenciesMs.shift();
        }
      });
      next();
    };
  }

  public getMetrics() {
    const sorted = [...this.latenciesMs].sort((a, b) => a - b);
    const dbPerf = this.db.getPerformance();
    const uptimeMin = Math.max(0.05, (Date.now() - this.startedAt) / 60_000);
    const wsStats = this.realtimeHub?.getStats() ?? { connectedClients: 0, authenticatedClients: 0 };

    return {
      api: {
        totalRequests: this.totalRequests,
        errorRatePercent: this.totalRequests > 0 ? Number(((this.errorResponses / this.totalRequests) * 100).toFixed(2)) : 0,
        throughputPerMin: Number((this.totalRequests / uptimeMin).toFixed(1)),
        p50LatencyMs: percentile(sorted, 50),
        p95LatencyMs: percentile(sorted, 95),
        p99LatencyMs: percentile(sorted, 99),
        samples: sorted.length,
      },
      database: dbPerf,
      websocket: wsStats,
      memoryMb: {
        rss: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        heapUsed: Math.round(process.memoryUsage().heapUsed / (1024 * 1024)),
      },
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
    };
  }

  public runMicroBenchmark(iterations = 200): {
    iterations: number;
    dbQueryTotalMs: number;
    dbP95Ms: number;
    dbThroughputOpsSec: number;
  } {
    const times: number[] = [];
    const totalStart = performance.now();
    for (let i = 0; i < iterations; i++) {
      const t0 = performance.now();
      this.db.connection.get<{ c: number }>('SELECT COUNT(*) AS c FROM services', [], 'benchmark');
      times.push(performance.now() - t0);
    }
    const totalMs = Number((performance.now() - totalStart).toFixed(2));
    times.sort((a, b) => a - b);
    return {
      iterations,
      dbQueryTotalMs: totalMs,
      dbP95Ms: percentile(times, 95),
      dbThroughputOpsSec: Math.round((iterations / Math.max(1, totalMs)) * 1000),
    };
  }
}
