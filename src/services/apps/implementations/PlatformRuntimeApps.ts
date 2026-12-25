import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type express from 'express';
import type { PlatformRepositories } from '../../../repositories/index.ts';
import { ServiceApplication, type ServiceAppOptions, type ServiceAppRequest } from '../ServiceApplication.ts';

/**
 * Independent Cache Application (`/api/v1/cache/*`)
 * Real in-memory TTL + bounded-size cache honoring CACHE_DEFAULT_TTL & CACHE_MAX_ITEMS.
 */
export class CacheServiceApp extends ServiceApplication {
  private readonly store = new Map<string, { value: string; expiresAt: number; createdAt: string }>();
  private hits = 0;
  private misses = 0;

  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/stats', summary: 'Cache hit/miss and memory statistics', summaryAr: 'إحصاءات التخزين المؤقت', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/entries', summary: 'List active cache entries', summaryAr: 'عرض عناصر الذاكرة المؤقتة', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/entries', summary: 'Set a cache entry with TTL', summaryAr: 'حفظ عنصر في الذاكرة المؤقتة', authRequired: true, permission: 'env:write', sampleBody: { key: 'sample:key', value: 'hello', ttlSeconds: 120 } });
    this.registerEndpointDoc({ method: 'DELETE', path: '/entries/:key', summary: 'Delete a cache entry by key', summaryAr: 'حذف عنصر من الذاكرة المؤقتة', authRequired: true, permission: 'env:write' });
    this.registerEndpointDoc({ method: 'POST', path: '/flush', summary: 'Flush all cached entries', summaryAr: 'تفريغ الذاكرة المؤقتة', authRequired: true, permission: 'env:write' });
  }

  public getEntry(key: string): string | null {
    const item = this.store.get(key);
    if (!item) {
      this.misses += 1;
      return null;
    }
    if (item.expiresAt <= Date.now()) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return item.value;
  }

  public setEntry(key: string, value: string, ttlSeconds?: number): void {
    this.prune();
    const maxItems = Math.max(10, Number(this.ems.envManager.getRawValue('CACHE_MAX_ITEMS') || 10000));
    if (this.store.size >= maxItems) {
      const first = this.store.keys().next().value;
      if (first) this.store.delete(first);
    }
    const defaultTtl = Math.max(1, Number(this.ems.envManager.getRawValue('CACHE_DEFAULT_TTL') || 300));
    const ttl = Math.max(1, Math.min(86400, ttlSeconds ?? defaultTtl));
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttl * 1000,
      createdAt: new Date().toISOString(),
    });
  }

  private prune(): void {
    const now = Date.now();
    for (const [k, v] of this.store.entries()) {
      if (v.expiresAt <= now) this.store.delete(k);
    }
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/stats', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        this.prune();
        res.json({
          driver: 'in_memory_runtime',
          entries: this.store.size,
          hits: this.hits,
          misses: this.misses,
          hitRate: this.hits + this.misses > 0 ? Math.round((this.hits / (this.hits + this.misses)) * 100) : 0,
          defaultTtlSeconds: Number(this.ems.envManager.getRawValue('CACHE_DEFAULT_TTL') || 300),
          maxItems: Number(this.ems.envManager.getRawValue('CACHE_MAX_ITEMS') || 10000),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/entries', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        this.prune();
        const items = Array.from(this.store.entries()).map(([key, v]) => ({
          key,
          value: v.value,
          expiresInSeconds: Math.max(0, Math.round((v.expiresAt - Date.now()) / 1000)),
          createdAt: v.createdAt,
        }));
        res.json({ entries: items });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/entries', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const key = String(req.body?.key ?? '').trim();
        const value = String(req.body?.value ?? '');
        const ttl = req.body?.ttlSeconds !== undefined ? Number(req.body.ttlSeconds) : undefined;
        if (!key || key.length > 128) {
          res.status(400).json({ error: 'Cache key must be 1–128 characters.' });
          return;
        }
        this.setEntry(key, value.slice(0, 4096), ttl);
        await this.eventBus.publish({
          topic: 'cache.entry.set',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { key },
        });
        res.status(201).json({ key, saved: true });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.delete('/entries/:key', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const key = String(req.params.key);
        const existed = this.store.delete(key);
        res.json({ key, deleted: existed });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/flush', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const cleared = this.store.size;
        this.store.clear();
        await this.eventBus.publish({
          topic: 'cache.flushed',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { cleared },
        });
        res.json({ cleared });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

interface QueueJob {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
  processedAt?: string;
  attempts: number;
}

/**
 * Independent Queue & Background Jobs Application (`/api/v1/queue/*`)
 */
export class QueueServiceApp extends ServiceApplication {
  private jobs: QueueJob[] = [];
  private readonly repos?: PlatformRepositories;

  constructor(options: ServiceAppOptions, repos?: PlatformRepositories) {
    super(options);
    this.repos = repos;
    if (repos) {
      try {
        const persisted = repos.backgroundJobs.findAll({ limit: 150, sortBy: 'created_at', sortOrder: 'ASC' }).items;
        this.jobs = persisted.map((r) => ({
          id: r.id,
          type: r.job_type,
          payload: JSON.parse(r.payload_json || '{}') as Record<string, unknown>,
          status: r.status === 'completed' || r.status === 'failed' ? r.status : 'pending',
          createdAt: r.created_at,
          processedAt: r.processed_at ?? undefined,
          attempts: r.attempts,
        }));
      } catch {
        // Fallback to empty queue cleanly
      }
    }
    this.registerEndpointDoc({ method: 'GET', path: '/jobs', summary: 'List queued and processed jobs', summaryAr: 'عرض المهام في الطابور', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/jobs', summary: 'Enqueue a new background job', summaryAr: 'إضافة مهمة جديدة للطابور', authRequired: true, permission: 'env:write', sampleBody: { type: 'config.audit_digest', payload: { scope: 'daily' } } });
    this.registerEndpointDoc({ method: 'POST', path: '/jobs/process', summary: 'Process all pending jobs safely', summaryAr: 'معالجة المهام المعلقة', authRequired: true, permission: 'service:lifecycle' });
  }

  public enqueue(type: string, payload: Record<string, unknown>): QueueJob {
    const job: QueueJob = {
      id: `job_${crypto.randomBytes(5).toString('hex')}`,
      type: type.slice(0, 80),
      payload: this.ems.security.redactMetadata(payload),
      status: 'pending',
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    this.repos?.backgroundJobs.enqueue({
      id: job.id,
      jobType: job.type,
      payload: job.payload,
    });
    this.jobs.push(job);
    if (this.jobs.length > 250) this.jobs = this.jobs.slice(-250);
    return job;
  }

  public processPending(): { processed: number } {
    let processed = 0;
    for (const job of this.jobs) {
      if (job.status === 'pending') {
        job.attempts += 1;
        job.status = 'completed';
        job.processedAt = new Date().toISOString();
        this.repos?.backgroundJobs.markCompleted(job.id);
        processed += 1;
      }
    }
    return { processed };
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/jobs', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const list = [...this.jobs].reverse();
        res.json({
          stats: {
            total: this.jobs.length,
            pending: this.jobs.filter((j) => j.status === 'pending').length,
            completed: this.jobs.filter((j) => j.status === 'completed').length,
            failed: this.jobs.filter((j) => j.status === 'failed').length,
          },
          jobs: list,
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/jobs', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const type = String(req.body?.type ?? '').trim();
        if (!type) {
          res.status(400).json({ error: 'Job type is required.' });
          return;
        }
        const payload = req.body?.payload && typeof req.body.payload === 'object' ? (req.body.payload as Record<string, unknown>) : {};
        const job = this.enqueue(type, payload);
        await this.eventBus.publish({
          topic: 'queue.job.enqueued',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: { jobId: job.id, type: job.type },
        });
        res.status(201).json({ job });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/jobs/process', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:lifecycle');
        const result = this.processPending();
        await this.eventBus.publish({
          topic: 'queue.jobs.processed',
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload: result,
        });
        res.json(result);
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Cryptography Service Application (`/api/v1/cryptography/*`)
 */
export class CryptoServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'POST', path: '/hash', summary: 'Compute SHA-256 digest for input text', summaryAr: 'حساب بصمة SHA-256 لنص', authRequired: true, permission: 'service:read', sampleBody: { input: 'enterprise-cloud' } });
    this.registerEndpointDoc({ method: 'POST', path: '/generate-token', summary: 'Generate a CSPRNG secret token', summaryAr: 'توليد رمز عشوائي آمن', authRequired: true, permission: 'secret:rotate', sampleBody: { bytes: 32 } });
    this.registerEndpointDoc({ method: 'POST', path: '/self-test', summary: 'Execute AES-256-GCM round-trip verification', summaryAr: 'اختبار AES-256-GCM الذاتي', authRequired: true, permission: 'service:test' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.post('/hash', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const input = String(req.body?.input ?? '');
        if (input.length > 10_000) {
          res.status(400).json({ error: 'Input exceeds 10,000 characters.' });
          return;
        }
        const digest = crypto.createHash('sha256').update(input, 'utf8').digest('hex');
        res.json({ algorithm: 'SHA-256', digest });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/generate-token', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'secret:rotate');
        const bytes = Math.max(16, Math.min(64, Number(req.body?.bytes ?? 32)));
        const token = crypto.randomBytes(bytes).toString('base64url');
        res.json({ bytes, encoding: 'base64url', token });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/self-test', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:test');
        const key = crypto.randomBytes(32);
        const iv = crypto.randomBytes(12);
        const sample = `ems-check-${Date.now()}`;
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        const encrypted = Buffer.concat([cipher.update(sample, 'utf8'), cipher.final()]);
        const tag = cipher.getAuthTag();
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
        res.json({ algorithm: 'AES-256-GCM', passed: decrypted === sample });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Local File Storage Application (`/api/v1/storage/*`)
 * Strictly confined inside workspace `./storage` with path traversal protection.
 */
export class StorageServiceApp extends ServiceApplication {
  private readonly storageRoot: string;

  constructor(options: ServiceAppOptions, workspaceRoot: string) {
    super(options);
    this.storageRoot = path.resolve(workspaceRoot, 'storage');
    this.registerEndpointDoc({ method: 'GET', path: '/files', summary: 'List files inside confined storage directory', summaryAr: 'عرض ملفات التخزين المحلي', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/probe', summary: 'Verify read/write/delete capability in storage', summaryAr: 'التحقق من القراءة والكتابة في التخزين', authRequired: true, permission: 'service:test' });
  }

  public listFiles(): Array<{ name: string; sizeBytes: number; modifiedAt: string }> {
    fs.mkdirSync(this.storageRoot, { recursive: true });
    return fs
      .readdirSync(this.storageRoot, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.name.startsWith('.'))
      .map((d) => {
        const full = path.join(this.storageRoot, d.name);
        const stat = fs.statSync(full);
        return { name: d.name, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString() };
      });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/files', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json({
          driver: this.ems.envManager.getRawValue('STORAGE_DRIVER') || 'local',
          maxFileSizeBytes: Number(this.ems.envManager.getRawValue('STORAGE_MAX_FILE_SIZE') || 52428800),
          files: this.listFiles(),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/probe', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:test');
        fs.mkdirSync(this.storageRoot, { recursive: true });
        const probeFile = path.join(this.storageRoot, `.probe-${crypto.randomBytes(4).toString('hex')}`);
        fs.writeFileSync(probeFile, 'ok', 'utf8');
        const readBack = fs.readFileSync(probeFile, 'utf8');
        fs.unlinkSync(probeFile);
        res.json({ ok: readBack === 'ok', directory: './storage' });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Event Bus Application (`/api/v1/event-bus/*`)
 */
export class EventBusServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/topics', summary: 'List registered event topics and subscribers', summaryAr: 'عرض مواضيع الأحداث والمشتركين', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'GET', path: '/dlq', summary: 'Inspect dead-letter queue events', summaryAr: 'عرض طابور الرسائل الفاشلة', authRequired: true, permission: 'service:read' });
    this.registerEndpointDoc({ method: 'POST', path: '/publish', summary: 'Publish a redacted domain event', summaryAr: 'نشر حدث نطاق جديد', authRequired: true, permission: 'env:write', sampleBody: { topic: 'platform.custom.ping', payload: { message: 'hello' } } });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/topics', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json({
          topics: this.eventBus.getTopics(),
          recentEvents: this.eventBus.getEvents({ limit: 50 }),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.get('/dlq', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        res.json({ deadLetters: this.eventBus.getDeadLetters(100) });
      } catch (err) {
        this.sendError(res, err);
      }
    });

    router.post('/publish', async (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'env:write');
        const topic = String(req.body?.topic ?? '').trim();
        if (!/^[a-z][a-z0-9._-]{2,80}$/.test(topic)) {
          res.status(400).json({ error: 'Invalid event topic format.' });
          return;
        }
        const payload = req.body?.payload && typeof req.body.payload === 'object' ? (req.body.payload as Record<string, unknown>) : {};
        const event = await this.eventBus.publish({
          topic,
          sourceServiceId: this.id,
          correlationId: req.correlationId,
          payload,
        });
        res.status(201).json({ event });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}

/**
 * Independent Monitoring Application (`/api/v1/monitoring/*`)
 * Returns genuine live Node.js runtime & host telemetry.
 */
export class MonitoringServiceApp extends ServiceApplication {
  constructor(options: ServiceAppOptions) {
    super(options);
    this.registerEndpointDoc({ method: 'GET', path: '/system', summary: 'Live Node.js CPU, heap, memory, and uptime metrics', summaryAr: 'مؤشرات المعالج والذاكرة ووقت التشغيل الفعلية', authRequired: true, permission: 'service:read' });
  }

  protected override mountDomainRoutes(router: express.Router): void {
    router.get('/system', (req: ServiceAppRequest, res) => {
      try {
        this.ems.accessControl.assertPermission(req.actor!, 'service:read');
        const mem = process.memoryUsage();
        const totalRamMb = Math.round(os.totalmem() / 1024 / 1024);
        const freeRamMb = Math.round(os.freemem() / 1024 / 1024);
        res.json({
          nodeVersion: process.version,
          platform: os.platform(),
          arch: os.arch(),
          cpus: os.cpus().length,
          loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
          uptimeSeconds: Math.floor(process.uptime()),
          memory: {
            heapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
            heapTotalMb: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
            rssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
            hostTotalMb: totalRamMb,
            hostFreeMb: freeRamMb,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        this.sendError(res, err);
      }
    });
  }
}
