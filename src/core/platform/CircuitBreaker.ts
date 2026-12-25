import type { CircuitBreakerSnapshot, CircuitState } from './types.ts';

/**
 * Stateful per-service circuit breaker protecting service-to-service communication
 * against cascading failures.
 */
export class CircuitBreaker {
  public readonly serviceId: string;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;

  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private successCount = 0;
  private lastFailureAt: number | null = null;
  private lastOpenedAt: number | null = null;
  private lastSuccessAt: number | null = null;

  constructor(
    serviceId: string,
    options?: { failureThreshold?: number; resetTimeoutMs?: number }
  ) {
    this.serviceId = serviceId;
    this.failureThreshold = options?.failureThreshold ?? 5;
    this.resetTimeoutMs = options?.resetTimeoutMs ?? 30_000;
  }

  public getState(): CircuitState {
    if (this.state === 'OPEN' && this.lastOpenedAt !== null) {
      if (Date.now() - this.lastOpenedAt >= this.resetTimeoutMs) {
        this.state = 'HALF_OPEN';
      }
    }
    return this.state;
  }

  public canExecute(): boolean {
    return this.getState() !== 'OPEN';
  }

  public recordSuccess(): void {
    this.successCount += 1;
    this.lastSuccessAt = Date.now();
    this.failureCount = 0;
    this.state = 'CLOSED';
  }

  public recordFailure(): void {
    this.failureCount += 1;
    this.lastFailureAt = Date.now();
    if (this.state === 'HALF_OPEN' || this.failureCount >= this.failureThreshold) {
      this.state = 'OPEN';
      this.lastOpenedAt = Date.now();
    }
  }

  public reset(): void {
    this.state = 'CLOSED';
    this.failureCount = 0;
    this.lastOpenedAt = null;
  }

  public async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.canExecute()) {
      const err = new Error(`Circuit breaker for service "${this.serviceId}" is OPEN.`);
      (err as Error & { statusCode?: number; code?: string }).statusCode = 503;
      (err as Error & { statusCode?: number; code?: string }).code = 'CIRCUIT_OPEN';
      throw err;
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (err) {
      this.recordFailure();
      throw err;
    }
  }

  public getSnapshot(): CircuitBreakerSnapshot {
    return {
      serviceId: this.serviceId,
      state: this.getState(),
      failureCount: this.failureCount,
      successCount: this.successCount,
      failureThreshold: this.failureThreshold,
      resetTimeoutMs: this.resetTimeoutMs,
      lastFailureAt: this.lastFailureAt ? new Date(this.lastFailureAt).toISOString() : null,
      lastOpenedAt: this.lastOpenedAt ? new Date(this.lastOpenedAt).toISOString() : null,
      lastSuccessAt: this.lastSuccessAt ? new Date(this.lastSuccessAt).toISOString() : null,
    };
  }
}
