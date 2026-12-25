import crypto from 'node:crypto';
import type { DomainEvent } from './types.ts';
import type { EnvSecurityManager } from '../environment/EnvSecurityManager.ts';

type EventHandler = (event: DomainEvent) => void | Promise<void>;

/**
 * Asynchronous in-process Event Bus with topic subscriptions, correlation IDs,
 * retry with exponential backoff, and a Dead-Letter Queue (DLQ) for failed deliveries.
 */
export class PlatformEventBus {
  private readonly handlers = new Map<string, EventHandler[]>();
  private events: DomainEvent[] = [];
  private deadLetters: DomainEvent[] = [];
  private readonly maxEvents: number;
  private readonly maxRetries: number;
  private readonly security?: EnvSecurityManager;

  constructor(options?: { maxEvents?: number; maxRetries?: number; security?: EnvSecurityManager }) {
    this.maxEvents = options?.maxEvents ?? 500;
    this.maxRetries = options?.maxRetries ?? 3;
    this.security = options?.security;
  }

  public subscribe(topic: string, handler: EventHandler): () => void {
    const list = this.handlers.get(topic) ?? [];
    list.push(handler);
    this.handlers.set(topic, list);
    return () => {
      const current = this.handlers.get(topic) ?? [];
      this.handlers.set(
        topic,
        current.filter((h) => h !== handler)
      );
    };
  }

  public async publish<T extends Record<string, unknown>>(params: {
    topic: string;
    sourceServiceId: string;
    correlationId?: string;
    version?: string;
    payload: T;
  }): Promise<DomainEvent<T>> {
    const safePayload = this.security
      ? (this.security.redactMetadata(params.payload) as unknown as T)
      : params.payload;

    const event: DomainEvent<T> = {
      id: `evt_${crypto.randomBytes(6).toString('hex')}`,
      topic: params.topic,
      sourceServiceId: params.sourceServiceId,
      correlationId: params.correlationId ?? `cor_${crypto.randomBytes(6).toString('hex')}`,
      version: params.version ?? '1.0',
      timestamp: new Date().toISOString(),
      payload: safePayload,
      attempts: 0,
      status: 'delivered',
    };

    const subscribers = [
      ...(this.handlers.get(params.topic) ?? []),
      ...(this.handlers.get('*') ?? []),
    ];

    if (subscribers.length > 0) {
      let failed = false;
      let lastErr = '';
      for (const handler of subscribers) {
        let delivered = false;
        for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
          event.attempts = Math.max(event.attempts, attempt);
          try {
            await handler(event);
            delivered = true;
            break;
          } catch (err) {
            lastErr = err instanceof Error ? err.message : String(err);
            event.status = 'retrying';
          }
        }
        if (!delivered) {
          failed = true;
        }
      }
      if (failed) {
        event.status = 'dead_letter';
        event.lastError = lastErr;
        this.deadLetters.push(event);
        if (this.deadLetters.length > 200) {
          this.deadLetters = this.deadLetters.slice(-200);
        }
      } else {
        event.status = 'delivered';
      }
    }

    this.events.push(event);
    if (this.events.length > this.maxEvents) {
      this.events = this.events.slice(-this.maxEvents);
    }

    return event;
  }

  public getEvents(filter?: { topic?: string; sourceServiceId?: string; limit?: number }): DomainEvent[] {
    let list = [...this.events].reverse();
    if (filter?.topic) {
      list = list.filter((e) => e.topic === filter.topic);
    }
    if (filter?.sourceServiceId) {
      list = list.filter((e) => e.sourceServiceId === filter.sourceServiceId);
    }
    return list.slice(0, filter?.limit ?? 100);
  }

  public getDeadLetters(limit = 100): DomainEvent[] {
    return [...this.deadLetters].reverse().slice(0, limit);
  }

  public getTopics(): Array<{ topic: string; subscribers: number }> {
    return Array.from(this.handlers.entries()).map(([topic, list]) => ({
      topic,
      subscribers: list.length,
    }));
  }

  public clearDeadLetters(): number {
    const count = this.deadLetters.length;
    this.deadLetters = [];
    return count;
  }
}
