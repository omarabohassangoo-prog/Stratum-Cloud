import crypto from 'node:crypto';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';
import type { ErrorTemplateRecord, MaintenanceState } from '../modules/website/types.ts';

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

export class MaintenanceRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  state_json: string;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'maintenance_windows',
      columns: ['id', 'tenant_id', 'state_json', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public saveMaintenanceState(state: MaintenanceState, tenantId = 'default'): void {
    const now = new Date().toISOString();
    const windowId = `mw_${tenantId}`;
    this.tx.runInTransaction(() => {
      this.conn.run(
        `INSERT INTO maintenance_windows (id, tenant_id, state_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
        [windowId, tenantId, JSON.stringify(state), now],
        this.table,
        'SAVE_MAINTENANCE'
      );

      this.conn.run('DELETE FROM maintenance_affected_services WHERE window_id = ?', [windowId], 'maintenance_affected_services', 'CLEAR_AFFECTED');
      for (const [serviceId, info] of Object.entries(state.serviceMaintenance ?? {})) {
        this.conn.run(
          `INSERT INTO maintenance_affected_services (window_id, service_id, reason_ar, reason_en, active) VALUES (?, ?, ?, ?, ?)`,
          [windowId, serviceId, info.reason?.ar ?? '', info.reason?.en ?? '', info.active ? 1 : 0],
          'maintenance_affected_services',
          'SAVE_AFFECTED'
        );
      }

      for (const u of state.updates.slice(0, 50)) {
        this.conn.run(
          `INSERT OR IGNORE INTO maintenance_announcements (id, window_id, status, message_ar, message_en, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [u.id, windowId, u.status, u.message.ar, u.message.en, u.timestamp],
          'maintenance_announcements',
          'SAVE_ANNOUNCEMENT'
        );
      }

      for (const h of state.history.slice(0, 50)) {
        this.conn.run(
          `INSERT OR IGNORE INTO maintenance_history (id, variant, title_ar, title_en, started_at, ended_at, summary_ar, summary_en)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [h.id, h.variant, h.title.ar, h.title.en, h.startedAt, h.endedAt, h.summary.ar, h.summary.en],
          'maintenance_history',
          'SAVE_MAINT_HISTORY'
        );
      }
    });
    this.invalidateCache();
  }

  public loadMaintenanceState(tenantId = 'default'): MaintenanceState | null {
    const row = this.conn.get<{ state_json: string }>(
      'SELECT state_json FROM maintenance_windows WHERE tenant_id = ? LIMIT 1',
      [tenantId],
      this.table
    );
    return row ? (JSON.parse(row.state_json) as MaintenanceState) : null;
  }

  public syncErrorTemplates(templates: ErrorTemplateRecord[]): void {
    this.tx.runInTransaction(() => {
      for (const t of templates) {
        this.conn.run(
          `INSERT INTO error_page_configs (code, category, http_status, title_ar, title_en, message_ar, message_en, action_hint_ar, action_hint_en, retryable)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET
             title_ar = excluded.title_ar,
             title_en = excluded.title_en,
             message_ar = excluded.message_ar,
             message_en = excluded.message_en`,
          [
            t.code,
            t.category,
            t.httpStatus ?? 500,
            t.title.ar,
            t.title.en,
            t.description.ar,
            t.description.en,
            t.recovery.ar,
            t.recovery.en,
            t.primaryAction === 'retry' ? 1 : 0,
          ],
          'error_page_configs',
          'SYNC_ERROR_TEMPLATE'
        );
      }
    });
  }

  public recordErrorEvent(params: { code: string; path: string; correlationId?: string; safeSummary: string }): void {
    this.conn.run(
      `INSERT INTO error_events (id, code, path, correlation_id, safe_summary, occurred_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [`err_${crypto.randomBytes(5).toString('hex')}`, params.code, params.path.slice(0, 200), params.correlationId ?? '', params.safeSummary.slice(0, 200), new Date().toISOString()],
      'error_events',
      'LOG_ERROR_EVENT'
    );
  }
}
