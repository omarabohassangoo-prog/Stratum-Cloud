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

export class FeatureFlagRepository extends DatabaseRepository<{
  key: string;
  label: string;
  enabled: number;
  description: string;
  updated_by: string;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'feature_flags',
      primaryKey: 'key',
      columns: ['key', 'label', 'enabled', 'description', 'updated_by', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public syncFlag(key: string, enabled: boolean, updatedBy = 'system'): void {
    const label = key.replace(/^FEATURE_/, '').replace(/_/g, ' ');
    this.upsert('key', {
      key,
      label,
      enabled: enabled ? 1 : 0,
      description: `Platform feature flag ${key}`,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    });
  }
}

export class BackgroundJobRepository extends DatabaseRepository<{
  id: string;
  queue_name: string;
  job_type: string;
  payload_json: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  attempts: number;
  last_error: string;
  created_at: string;
  processed_at: string | null;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'background_jobs',
      columns: ['id', 'queue_name', 'job_type', 'payload_json', 'status', 'attempts', 'last_error', 'created_at', 'processed_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public enqueue(params: { id?: string; queueName?: string; jobType: string; payload: Record<string, unknown> }) {
    return this.create({
      id: params.id ?? `job_${crypto.randomBytes(5).toString('hex')}`,
      queue_name: params.queueName ?? 'default',
      job_type: params.jobType,
      payload_json: JSON.stringify(params.payload),
      status: 'pending',
      attempts: 0,
      last_error: '',
      created_at: new Date().toISOString(),
      processed_at: null,
    });
  }

  public markCompleted(id: string): void {
    this.update(id, {
      status: 'completed',
      attempts: 1,
      processed_at: new Date().toISOString(),
    });
  }
}

export class BillingRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  plan_code: string;
  status: string;
  currency: string;
  monthly_amount_cents: number;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'subscription_billing',
      columns: ['id', 'tenant_id', 'plan_code', 'status', 'currency', 'monthly_amount_cents', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public ensureTenantSubscription(tenantId: string, planCode = 'enterprise') {
    const existing = this.conn.get<{ id: string }>(
      'SELECT id FROM subscription_billing WHERE tenant_id = ? LIMIT 1',
      [tenantId],
      this.table
    );
    if (existing) return this.findById(existing.id);
    return this.create({
      id: `sub_${crypto.randomBytes(5).toString('hex')}`,
      tenant_id: tenantId,
      plan_code: planCode,
      status: 'active',
      currency: 'USD',
      monthly_amount_cents: planCode === 'enterprise' ? 49900 : 0,
      updated_at: new Date().toISOString(),
    });
  }

  public listInvoicesForTenant(tenantId: string) {
    return this.conn.all<{
      id: string;
      tenant_id: string;
      subscription_id: string | null;
      invoice_number: string;
      status: string;
      amount_cents: number;
      currency: string;
      issued_at: string;
    }>(
      'SELECT id, tenant_id, subscription_id, invoice_number, status, amount_cents, currency, issued_at FROM invoices WHERE tenant_id = ? ORDER BY issued_at DESC',
      [tenantId],
      'invoices'
    );
  }
}

export class ContactSubmissionRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  name: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  status: string;
  created_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'contact_submissions',
      columns: ['id', 'tenant_id', 'name', 'email', 'company', 'topic', 'message', 'status', 'created_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }
}
