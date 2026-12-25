import crypto from 'node:crypto';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';
import type {
  AdSenseSettings,
  AnalyticsEventRecord,
  AnalyticsSettings,
  RedirectRule,
  SeoAuditReport,
  SeoSettings,
} from '../modules/website/types.ts';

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

export class SEORepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  from_path: string;
  to_path: string;
  status_code: number;
  enabled: number;
  hits: number;
  created_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'redirect_rules',
      columns: ['id', 'tenant_id', 'from_path', 'to_path', 'status_code', 'enabled', 'hits', 'created_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public saveSeoConfig(seo: SeoSettings, tenantId = 'default'): void {
    this.conn.run(
      `INSERT INTO robots_configurations (id, tenant_id, robots_txt, settings_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET robots_txt = excluded.robots_txt, settings_json = excluded.settings_json, updated_at = excluded.updated_at`,
      [`rob_${tenantId}`, tenantId, seo.robotsTxt, JSON.stringify(seo), new Date().toISOString()],
      'robots_configurations',
      'SAVE_SEO'
    );
    this.invalidateCache();
  }

  public loadSeoConfig(tenantId = 'default'): SeoSettings | null {
    const row = this.conn.get<{ settings_json: string }>(
      'SELECT settings_json FROM robots_configurations WHERE tenant_id = ? LIMIT 1',
      [tenantId],
      'robots_configurations'
    );
    return row ? (JSON.parse(row.settings_json) as SeoSettings) : null;
  }

  public syncRedirects(rules: RedirectRule[], tenantId = 'default'): void {
    this.tx.runInTransaction(() => {
      for (const r of rules) {
        this.upsert('from_path', {
          id: r.id,
          tenant_id: tenantId,
          from_path: r.fromPath,
          to_path: r.toPath,
          status_code: r.statusCode,
          enabled: r.enabled ? 1 : 0,
          hits: r.hits,
          created_at: r.createdAt,
        });
      }
    });
  }

  public recordAuditResult(report: SeoAuditReport): void {
    this.conn.run(
      `INSERT INTO seo_audit_results (id, total_pages, indexable_pages, issues_count, report_json, audited_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [`aud_${crypto.randomBytes(5).toString('hex')}`, report.totalPages, report.indexablePages, report.issues.length, JSON.stringify(report), report.generatedAt],
      'seo_audit_results',
      'SAVE_AUDIT'
    );
  }
}

export class AnalyticsRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  event_type: string;
  path: string;
  referrer: string;
  language: string;
  device: string;
  browser: string;
  os: string;
  region: string;
  session_hash: string;
  campaign: string;
  label: string;
  dedup_key: string;
  timestamp: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'analytics_events',
      columns: ['id', 'tenant_id', 'event_type', 'path', 'referrer', 'language', 'device', 'browser', 'os', 'region', 'session_hash', 'campaign', 'label', 'dedup_key', 'timestamp'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public saveSettings(settings: AnalyticsSettings, tenantId = 'default'): void {
    this.conn.run(
      `INSERT INTO analytics_integrations (id, tenant_id, settings_json, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at`,
      [`ai_${tenantId}`, tenantId, JSON.stringify(settings), new Date().toISOString()],
      'analytics_integrations',
      'SAVE_ANALYTICS_SETTINGS'
    );
  }

  public loadSettings(tenantId = 'default'): AnalyticsSettings | null {
    const row = this.conn.get<{ settings_json: string }>(
      'SELECT settings_json FROM analytics_integrations WHERE tenant_id = ? LIMIT 1',
      [tenantId],
      'analytics_integrations'
    );
    return row ? (JSON.parse(row.settings_json) as AnalyticsSettings) : null;
  }

  public recordEventRelational(ev: AnalyticsEventRecord, tenantId = 'default'): void {
    const dayUtc = ev.timestamp.slice(0, 10);
    this.tx.runInTransaction(() => {
      this.conn.run(
        `INSERT INTO visitor_sessions (session_hash, tenant_id, first_seen_at, last_seen_at, language, device, browser, os, events_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(session_hash) DO UPDATE SET last_seen_at = excluded.last_seen_at, events_count = events_count + 1`,
        [ev.sessionHash, tenantId, ev.timestamp, ev.timestamp, ev.language, ev.device, ev.browser, ev.os],
        'visitor_sessions',
        'UPSERT_SESSION'
      );

      this.create({
        id: ev.id,
        tenant_id: tenantId,
        event_type: ev.type,
        path: ev.path,
        referrer: ev.referrer,
        language: ev.language,
        device: ev.device,
        browser: ev.browser,
        os: ev.os,
        region: ev.region,
        session_hash: ev.sessionHash,
        campaign: ev.campaign ?? '',
        label: ev.label ?? '',
        dedup_key: ev.dedupKey,
        timestamp: ev.timestamp,
      });

      if (ev.type === 'page_view') {
        this.conn.run(
          `INSERT INTO page_views (id, event_id, path, language, session_hash, viewed_at) VALUES (?, ?, ?, ?, ?, ?)`,
          [`pv_${crypto.randomBytes(5).toString('hex')}`, ev.id, ev.path, ev.language, ev.sessionHash, ev.timestamp],
          'page_views',
          'INSERT_PV'
        );

        const host = ev.referrer === 'direct' ? 'direct' : (() => { try { return new URL(ev.referrer).hostname; } catch { return ev.referrer.slice(0, 60); } })();
        this.conn.run(
          `INSERT INTO traffic_sources (id, referrer_host, visits_count, last_visit_at) VALUES (?, ?, 1, ?)
           ON CONFLICT(referrer_host) DO UPDATE SET visits_count = visits_count + 1, last_visit_at = excluded.last_visit_at`,
          [`ts_${crypto.randomBytes(4).toString('hex')}`, host, ev.timestamp],
          'traffic_sources',
          'UPSERT_SOURCE'
        );
      }

      if (ev.campaign) {
        this.conn.run(
          `INSERT INTO campaigns (id, code, source, events_count, first_seen_at, last_seen_at) VALUES (?, ?, ?, 1, ?, ?)
           ON CONFLICT(code) DO UPDATE SET events_count = events_count + 1, last_seen_at = excluded.last_seen_at`,
          [`cmp_${crypto.randomBytes(4).toString('hex')}`, ev.campaign, ev.referrer, ev.timestamp, ev.timestamp],
          'campaigns',
          'UPSERT_CAMPAIGN'
        );
      }

      if (['registration', 'login', 'subscription', 'purchase', 'form_submit'].includes(ev.type)) {
        this.conn.run(
          `INSERT INTO conversion_events (id, event_id, conversion_type, path, label, recorded_at) VALUES (?, ?, ?, ?, ?, ?)`,
          [`cnv_${crypto.randomBytes(5).toString('hex')}`, ev.id, ev.type, ev.path, ev.label ?? '', ev.timestamp],
          'conversion_events',
          'INSERT_CONVERSION'
        );
      }

      this.conn.run(
        `INSERT INTO daily_aggregates (id, day_utc, metric_key, metric_value) VALUES (?, ?, ?, 1)
         ON CONFLICT(day_utc, metric_key) DO UPDATE SET metric_value = metric_value + 1`,
        [`da_${crypto.randomBytes(4).toString('hex')}`, dayUtc, `event:${ev.type}`],
        'daily_aggregates',
        'INC_AGGREGATE'
      );
    });
  }

  public loadEvents(limit = 5000): AnalyticsEventRecord[] {
    const rows = this.conn.all<{
      id: string;
      event_type: AnalyticsEventRecord['type'];
      path: string;
      referrer: string;
      language: AnalyticsEventRecord['language'];
      device: AnalyticsEventRecord['device'];
      browser: string;
      os: string;
      region: string;
      session_hash: string;
      campaign: string;
      label: string;
      dedup_key: string;
      timestamp: string;
    }>(
      'SELECT id, event_type, path, referrer, language, device, browser, os, region, session_hash, campaign, label, dedup_key, timestamp FROM analytics_events ORDER BY timestamp ASC LIMIT ?',
      [limit],
      this.table
    );
    return rows.map((r) => ({
      id: r.id,
      type: r.event_type,
      path: r.path,
      referrer: r.referrer,
      language: r.language,
      device: r.device,
      browser: r.browser,
      os: r.os,
      region: r.region,
      sessionHash: r.session_hash,
      campaign: r.campaign || undefined,
      label: r.label || undefined,
      dedupKey: r.dedup_key,
      timestamp: r.timestamp,
    }));
  }

  public pruneOlderThan(cutoffIso: string): void {
    this.conn.run('DELETE FROM analytics_events WHERE timestamp < ?', [cutoffIso], this.table, 'PRUNE_EVENTS');
    this.invalidateCache();
  }
}

export class ConsentRepository extends DatabaseRepository<{
  id: string;
  session_hash: string;
  essential: number;
  analytics: number;
  advertising: number;
  recorded_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'consent_records',
      columns: ['id', 'session_hash', 'essential', 'analytics', 'advertising', 'recorded_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public recordConsent(params: { sessionHash: string; analytics: boolean; advertising: boolean }) {
    return this.create({
      id: `cns_${crypto.randomBytes(5).toString('hex')}`,
      session_hash: params.sessionHash,
      essential: 1,
      analytics: params.analytics ? 1 : 0,
      advertising: params.advertising ? 1 : 0,
      recorded_at: new Date().toISOString(),
    });
  }
}

export class AdSenseRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  publisher_id: string;
  ad_client: string;
  enabled: number;
  approval_status: string;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'adsense_accounts',
      columns: ['id', 'tenant_id', 'publisher_id', 'ad_client', 'enabled', 'approval_status', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public saveAdSenseConfig(ads: AdSenseSettings, tenantId = 'default'): void {
    const now = new Date().toISOString();
    const accountId = `ads_acc_${tenantId}`;
    this.tx.runInTransaction(() => {
      this.conn.run(
        `INSERT INTO adsense_accounts (id, tenant_id, publisher_id, ad_client, enabled, approval_status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET
           publisher_id = excluded.publisher_id,
           ad_client = excluded.ad_client,
           enabled = excluded.enabled,
           approval_status = excluded.approval_status,
           updated_at = excluded.updated_at`,
        [accountId, tenantId, ads.publisherId, ads.adClient, ads.enabled ? 1 : 0, ads.accountApprovalStatus, now],
        'adsense_accounts',
        'SAVE_ADSENSE_ACCOUNT'
      );

      this.conn.run(
        `INSERT INTO adsense_publisher_configs (id, account_id, config_json, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(account_id) DO UPDATE SET config_json = excluded.config_json, updated_at = excluded.updated_at`,
        [`apc_${tenantId}`, accountId, JSON.stringify(ads), now],
        'adsense_publisher_configs',
        'SAVE_ADSENSE_CFG'
      );

      this.conn.run(
        `INSERT INTO ads_txt_configs (id, tenant_id, content, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
        [`adstxt_${tenantId}`, tenantId, ads.adsTxtContent, now],
        'ads_txt_configs',
        'SAVE_ADSTXT'
      );

      this.conn.run(
        `INSERT INTO adsense_consent_configs (id, tenant_id, cmp_required, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET cmp_required = excluded.cmp_required, updated_at = excluded.updated_at`,
        [`adscmp_${tenantId}`, tenantId, ads.requireCmpConsent ? 1 : 0, now],
        'adsense_consent_configs',
        'SAVE_ADSENSE_CONSENT'
      );

      this.conn.run(
        `INSERT INTO ad_placement_rules (id, forbidden_page_types_json, require_cmp_consent, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET forbidden_page_types_json = excluded.forbidden_page_types_json, require_cmp_consent = excluded.require_cmp_consent, updated_at = excluded.updated_at`,
        [`apr_${tenantId}`, JSON.stringify(ads.forbiddenPageTypes), ads.requireCmpConsent ? 1 : 0, now],
        'ad_placement_rules',
        'SAVE_AD_RULES'
      );

      this.conn.run('DELETE FROM ad_placements WHERE account_id = ?', [accountId], 'ad_placements', 'CLEAR_PLACEMENTS');
      this.conn.run('DELETE FROM ad_units WHERE account_id = ?', [accountId], 'ad_units', 'CLEAR_UNITS');

      for (const u of ads.units) {
        this.conn.run(
          `INSERT INTO ad_units (id, account_id, name, slot_id, format, responsive, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [u.id, accountId, u.name, u.slotId, u.format, u.responsive ? 1 : 0, u.enabled ? 1 : 0],
          'ad_units',
          'SAVE_AD_UNIT'
        );
      }

      for (const p of ads.placements) {
        this.conn.run(
          `INSERT INTO ad_placements (id, account_id, page_type, position, ad_unit_id, devices_json, languages_json, enabled, requires_consent, max_ads_per_page)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [p.id, accountId, p.pageType, p.position, p.adUnitId, JSON.stringify(p.devices), JSON.stringify(p.languages), p.enabled ? 1 : 0, p.requiresConsent ? 1 : 0, p.maxAdsPerPage],
          'ad_placements',
          'SAVE_AD_PLACEMENT'
        );
      }
    });
    this.invalidateCache();
  }

  public loadAdSenseConfig(tenantId = 'default'): AdSenseSettings | null {
    const row = this.conn.get<{ config_json: string }>(
      'SELECT config_json FROM adsense_publisher_configs WHERE account_id = ? LIMIT 1',
      [`ads_acc_${tenantId}`],
      'adsense_publisher_configs'
    );
    return row ? (JSON.parse(row.config_json) as AdSenseSettings) : null;
  }
}
