import crypto from 'node:crypto';
import { CircuitBreaker } from './CircuitBreaker.ts';

/**
 * Generates and verifies internal service-to-service credentials and invokes
 * peer service APIs with correlation IDs, timeouts, retries, and circuit breakers.
 */
export class ServiceHttpClient {
  private readonly internalToken: string;
  private readonly breakers = new Map<string, CircuitBreaker>();

  constructor(internalToken?: string) {
    // Ephemeral CSPRNG secret when no explicit internal token is provided in env
    this.internalToken =
      internalToken && internalToken.trim().length >= 16
        ? internalToken.trim()
        : crypto.randomBytes(32).toString('base64url');
  }

  /**
   * Returns a timing-safe validator for internal service-to-service calls.
   */
  public verifyInternalToken(candidate: string | undefined): boolean {
    if (!candidate) return false;
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(this.internalToken, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  /**
   * Returns signed headers for an outbound internal call.
   */
  public buildInternalHeaders(callerServiceId: string, correlationId?: string, idempotencyKey?: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-service-id': callerServiceId,
      'x-internal-token': this.internalToken,
      'x-correlation-id': correlationId ?? `cor_${crypto.randomBytes(6).toString('hex')}`,
    };
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    return headers;
  }

  public getBreaker(targetServiceId: string): CircuitBreaker {
    let breaker = this.breakers.get(targetServiceId);
    if (!breaker) {
      breaker = new CircuitBreaker(targetServiceId);
      this.breakers.set(targetServiceId, breaker);
    }
    return breaker;
  }

  /**
   * Performs a resilient service-to-service HTTP request wrapped with timeout,
   * exponential backoff retries, correlation ID propagation, and a circuit breaker.
   */
  public async call<T>(params: {
    baseUrl: string;
    callerServiceId: string;
    targetServiceId: string;
    path: string;
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    correlationId?: string;
    idempotencyKey?: string;
    timeoutMs?: number;
    maxRetries?: number;
  }): Promise<{ status: number; data: T; correlationId: string; attempts: number }> {
    const breaker = this.getBreaker(params.targetServiceId);
    const correlationId = params.correlationId ?? `cor_${crypto.randomBytes(6).toString('hex')}`;
    const timeoutMs = params.timeoutMs ?? 5000;
    const maxRetries = params.maxRetries ?? 2;
    const method = params.method ?? 'GET';
    const url = `${params.baseUrl.replace(/\/$/, '')}${params.path.startsWith('/') ? params.path : `/${params.path}`}`;

    return breaker.execute(async () => {
      let lastError: Error | null = null;
      for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await fetch(url, {
            method,
            headers: this.buildInternalHeaders(params.callerServiceId, correlationId, params.idempotencyKey),
            body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
            signal: controller.signal,
          });
          clearTimeout(timer);
          const data = (await res.json().catch(() => ({}))) as T;
          if (res.status >= 500 && attempt <= maxRetries) {
            await this.sleep(100 * 2 ** (attempt - 1));
            continue;
          }
          if (res.status >= 500) {
            throw new Error(`Upstream ${params.targetServiceId} returned HTTP ${res.status}`);
          }
          return { status: res.status, data, correlationId, attempts: attempt };
        } catch (err) {
          clearTimeout(timer);
          lastError = err instanceof Error ? err : new Error(String(err));
          if (attempt <= maxRetries) {
            await this.sleep(100 * 2 ** (attempt - 1));
            continue;
          }
        }
      }
      throw lastError ?? new Error(`Failed calling ${params.targetServiceId}`);
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
