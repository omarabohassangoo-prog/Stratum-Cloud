interface CachedResponse {
  statusCode: number;
  body: unknown;
  expiresAt: number;
}

/**
 * In-memory TTL idempotency store preventing duplicate mutations when clients
 * or peer services retry requests with the same `Idempotency-Key` header.
 */
export class IdempotencyStore {
  private readonly entries = new Map<string, CachedResponse>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(options?: { ttlMs?: number; maxEntries?: number }) {
    this.ttlMs = options?.ttlMs ?? 5 * 60_000;
    this.maxEntries = options?.maxEntries ?? 2000;
  }

  public get(key: string): CachedResponse | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry;
  }

  public set(key: string, statusCode: number, body: unknown): void {
    this.pruneExpired();
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }
    this.entries.set(key, {
      statusCode,
      body,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  public size(): number {
    this.pruneExpired();
    return this.entries.size;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= now) {
        this.entries.delete(key);
      }
    }
  }
}
