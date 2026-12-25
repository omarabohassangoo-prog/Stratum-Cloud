import crypto from 'node:crypto';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';

function repoDeps(engine: DatabaseEngine) {
  return {
    conn: engine.connection,
    qb: engine.queryBuilder,
    tx: engine.tx,
    validator: engine.validator,
    perf: engine.perf,
    cacheTtlMs: engine.configuration.config.readCacheTtlMs,
  };
}

export class ServiceRepository extends DatabaseRepository<{
  id: string;
  category_number: number;
  slug: string;
  name: string;
  name_ar: string;
  category: string;
  category_ar: string;
  state: string;
  implementation_status: string;
  requires_database: number;
  version: string;
  description: string;
  description_ar: string;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'services',
      columns: [
        'id', 'category_number', 'slug', 'name', 'name_ar', 'category', 'category_ar',
        'state', 'implementation_status', 'requires_database', 'version',
        'description', 'description_ar', 'updated_at',
      ],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public syncServiceCatalog(services: Array<{
    id: string;
    categoryNumber: number;
    slug: string;
    name: string;
    nameAr: string;
    category: string;
    categoryAr: string;
    state: string;
    implementationStatus: string;
    requiresDatabase: boolean;
    version: string;
    description: string;
    descriptionAr: string;
    dependencies: string[];
    endpoints: Array<{ method: string; path: string; summary: string; summaryAr: string; authRequired: boolean; permission?: string }>;
  }>): void {
    const now = new Date().toISOString();
    this.tx.runInTransaction(() => {
      for (const s of services) {
        this.upsert('id', {
          id: s.id,
          category_number: s.categoryNumber,
          slug: s.slug,
          name: s.name,
          name_ar: s.nameAr,
          category: s.category,
          category_ar: s.categoryAr,
          state: s.state,
          implementation_status: s.implementationStatus,
          requires_database: s.requiresDatabase ? 1 : 0,
          version: s.version,
          description: s.description,
          description_ar: s.descriptionAr,
          updated_at: now,
        });

        for (const ep of s.endpoints) {
          this.conn.run(
            `INSERT OR IGNORE INTO service_api_endpoints (id, service_id, method, path, summary, summary_ar, auth_required, permission, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [`ep_${crypto.randomBytes(5).toString('hex')}`, s.id, ep.method, ep.path, ep.summary, ep.summaryAr, ep.authRequired ? 1 : 0, ep.permission ?? '', now],
            'service_api_endpoints',
            'SYNC_ENDPOINT'
          );
        }
      }

      for (const s of services) {
        for (const depId of s.dependencies) {
          this.conn.run(
            `INSERT OR IGNORE INTO service_dependencies (service_id, depends_on_service_id, required, created_at)
             VALUES (?, ?, 1, ?)`,
            [s.id, depId, now],
            'service_dependencies',
            'SYNC_DEP'
          );
        }
      }
    });
    this.invalidateCache();
  }

  public recordConfiguration(params: {
    serviceId: string;
    environment: string;
    maskedConfig: Record<string, string>;
    valid: boolean;
    missingRequiredCount: number;
    updatedBy: string;
  }): void {
    this.conn.run(
      `INSERT INTO service_configurations (id, service_id, environment, config_json, validation_valid, missing_required_count, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(service_id, environment) DO UPDATE SET
         config_json = excluded.config_json,
         validation_valid = excluded.validation_valid,
         missing_required_count = excluded.missing_required_count,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
      [
        `sc_${crypto.randomBytes(5).toString('hex')}`,
        params.serviceId,
        params.environment,
        JSON.stringify(params.maskedConfig),
        params.valid ? 1 : 0,
        params.missingRequiredCount,
        params.updatedBy,
        new Date().toISOString(),
      ],
      'service_configurations',
      'SAVE_SERVICE_CONFIG'
    );
  }

  public recordLifecycleTransition(params: {
    serviceId: string;
    fromState: string;
    toState: string;
    actorEmail: string;
    reason: string;
  }): void {
    const now = new Date().toISOString();
    this.tx.runInTransaction(() => {
      this.conn.run('UPDATE services SET state = ?, updated_at = ? WHERE id = ?', [params.toState, now, params.serviceId], 'services', 'UPDATE_STATE');
      this.conn.run(
        `INSERT INTO service_lifecycle_history (id, service_id, from_state, to_state, actor_email, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`slh_${crypto.randomBytes(5).toString('hex')}`, params.serviceId, params.fromState, params.toState, params.actorEmail, params.reason.slice(0, 240), now],
        'service_lifecycle_history',
        'LOG_LIFECYCLE'
      );
    });
    this.invalidateCache();
  }

  public recordServiceEvent(params: { serviceId: string; topic: string; correlationId?: string; payload: Record<string, unknown> }): void {
    this.conn.run(
      `INSERT INTO service_events (id, service_id, topic, correlation_id, payload_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'delivered', ?)`,
      [`sev_${crypto.randomBytes(5).toString('hex')}`, params.serviceId, params.topic, params.correlationId ?? '', JSON.stringify(params.payload), new Date().toISOString()],
      'service_events',
      'LOG_EVENT'
    );
  }
}

export class ServiceHealthRepository extends DatabaseRepository<{
  id: string;
  service_id: string;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'stopped';
  latency_ms: number;
  message: string;
  checked_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'service_health_checks',
      columns: ['id', 'service_id', 'status', 'latency_ms', 'message', 'checked_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public recordCheck(params: { serviceId: string; status: 'healthy' | 'degraded' | 'unhealthy' | 'stopped'; latencyMs: number; message: string }) {
    return this.create({
      id: `shc_${crypto.randomBytes(5).toString('hex')}`,
      service_id: params.serviceId,
      status: params.status,
      latency_ms: params.latencyMs,
      message: params.message.slice(0, 240),
      checked_at: new Date().toISOString(),
    });
  }
}
