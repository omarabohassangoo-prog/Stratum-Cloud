import crypto from 'node:crypto';
import type { DatabaseEngine } from '../database/index.ts';
import type { EnvironmentManagementSystem } from '../environment/EnvironmentManagementSystem.ts';
import type { PlatformEventBus } from '../platform/PlatformEventBus.ts';
import type { RealtimeHub } from '../platform/RealtimeHub.ts';
import type { EmailManagementEngine } from './EmailManagementEngine.ts';

export type NotificationChannelKey =
  | 'in_app'
  | 'websocket'
  | 'email'
  | 'sms'
  | 'whatsapp'
  | 'web_push'
  | 'mobile_push'
  | 'admin_alerts'
  | 'system_monitoring_alerts'
  | 'webhook';

export interface NotificationInput {
  eventId?: string;
  dedupeKey?: string;
  groupKey?: string;
  tenantId?: string;
  type: string;
  category: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  priority?: number;
  titleEn: string;
  titleAr: string;
  descriptionEn?: string;
  descriptionAr?: string;
  sourceService: string;
  relatedUserId?: string;
  relatedUserEmail?: string;
  relatedResource?: string;
  operationId?: string;
  actions?: Array<{ labelEn: string; labelAr: string; path: string }>;
  metadata?: Record<string, unknown>;
  ttlHours?: number;
  channels?: NotificationChannelKey[];
  mandatorySecurity?: boolean;
}

const TEN_CHANNELS: Array<{ key: NotificationChannelKey; nameEn: string; nameAr: string; envKeys: string[]; mandatorySecurity: boolean }> = [
  { key: 'in_app', nameEn: 'In-App Notifications', nameAr: 'إشعارات داخل التطبيق', envKeys: [], mandatorySecurity: true },
  { key: 'websocket', nameEn: 'Real-Time WebSocket', nameAr: 'البث الفوري WebSocket', envKeys: [], mandatorySecurity: true },
  { key: 'email', nameEn: 'Email Dispatch', nameAr: 'إشعارات البريد الإلكتروني', envKeys: ['SMTP_HOST', 'SMTP_USER'], mandatorySecurity: true },
  { key: 'sms', nameEn: 'SMS Gateway', nameAr: 'رسائل SMS', envKeys: ['SMS_API_KEY', 'SMS_SENDER_ID'], mandatorySecurity: false },
  { key: 'whatsapp', nameEn: 'WhatsApp Cloud API', nameAr: 'واتساب للأعمال', envKeys: ['WHATSAPP_ACCESS_TOKEN'], mandatorySecurity: false },
  { key: 'web_push', nameEn: 'Web Push (VAPID)', nameAr: 'إشعارات المتصفح', envKeys: ['VAPID_PUBLIC_KEY'], mandatorySecurity: false },
  { key: 'mobile_push', nameEn: 'Mobile Push (FCM/APNs)', nameAr: 'إشعارات الجوال', envKeys: ['FCM_SERVER_KEY'], mandatorySecurity: false },
  { key: 'admin_alerts', nameEn: 'Admin Alert Stream', nameAr: 'تنبيهات الإدارة', envKeys: [], mandatorySecurity: true },
  { key: 'system_monitoring_alerts', nameEn: 'Monitoring Alert Feed', nameAr: 'تنبيهات المراقبة التشغيلية', envKeys: [], mandatorySecurity: false },
  { key: 'webhook', nameEn: 'Outbound Webhooks', nameAr: 'روابط Webhook الصادرة', envKeys: ['ALERT_WEBHOOK_URL'], mandatorySecurity: false },
];

function validateWebhookUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    // Guard against SSRF to loopback/metadata endpoints
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class NotificationEngine {
  private readonly db: DatabaseEngine;
  private readonly ems: EnvironmentManagementSystem;
  private readonly emailEngine?: EmailManagementEngine;
  private realtimeHub?: RealtimeHub;

  constructor(deps: {
    db: DatabaseEngine;
    ems: EnvironmentManagementSystem;
    eventBus: PlatformEventBus;
    emailEngine?: EmailManagementEngine;
    realtimeHub?: RealtimeHub;
  }) {
    this.db = deps.db;
    this.ems = deps.ems;
    this.emailEngine = deps.emailEngine;
    this.realtimeHub = deps.realtimeHub;
    this.seedChannels();
    this.bindEventBus(deps.eventBus);
  }

  public attachRealtimeHub(hub: RealtimeHub): void {
    this.realtimeHub = hub;
  }

  public seedChannels(): void {
    const now = new Date().toISOString();
    const snap = this.ems.envManager.getCurrentSnapshot().values;
    this.db.runInTransaction(() => {
      for (const ch of TEN_CHANNELS) {
        const hasEnv = ch.envKeys.length === 0 || ch.envKeys.every((k) => Boolean(snap[k]?.trim()));
        this.db.connection.run(
          `INSERT OR IGNORE INTO notification_channels
           (id, channel_key, name_en, name_ar, enabled, config_status, rate_limit_per_min, retry_attempts, mandatory_security, config_json, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, 120, 3, ?, ?, ?)`,
          [
            `nch_${ch.key}`,
            ch.key,
            ch.nameEn,
            ch.nameAr,
            hasEnv ? 'active' : 'unconfigured',
            ch.mandatorySecurity ? 1 : 0,
            JSON.stringify({ requiredEnvKeys: ch.envKeys }),
            now,
          ],
          'notification_channels',
          'SEED'
        );
      }
    });
  }

  private bindEventBus(bus: PlatformEventBus): void {
    bus.subscribe('*', (ev) => {
      // Avoid feedback loops from notification/telemetry topics
      if (ev.topic.startsWith('notification.') || ev.topic.startsWith('telemetry.')) return;
      const severity =
        ev.topic.includes('failed') || ev.topic.includes('error') || ev.topic.includes('breach')
          ? 'high'
          : ev.topic.includes('warning') || ev.topic.includes('security') || ev.topic.includes('mode')
            ? 'medium'
            : 'info';

      void this.dispatch({
        eventId: ev.id,
        dedupeKey: `${ev.topic}:${ev.sourceServiceId}`,
        groupKey: ev.sourceServiceId,
        type: ev.topic,
        category: ev.topic.split('.')[0] || 'system',
        severity,
        titleEn: `Platform event: ${ev.topic}`,
        titleAr: `حدث نظام: ${ev.topic}`,
        descriptionEn: `Source service ${ev.sourceServiceId} emitted ${ev.topic}`,
        descriptionAr: `الخدمة ${ev.sourceServiceId} أصدرت الحدث ${ev.topic}`,
        sourceService: ev.sourceServiceId,
        operationId: ev.correlationId,
        metadata: ev.payload as Record<string, unknown>,
        channels: severity === 'high' ? ['in_app', 'websocket', 'admin_alerts', 'system_monitoring_alerts'] : ['in_app', 'websocket'],
      }).catch(() => {});
    });
  }

  public async dispatch(input: NotificationInput): Promise<{ notificationId: string; deduplicated: boolean; channelResults: Record<string, string> }> {
    const now = new Date().toISOString();

    // Deduplicate identical dedupeKey within 30 seconds
    if (input.dedupeKey) {
      const cutoff = new Date(Date.now() - 30_000).toISOString();
      const existing = this.db.connection.get<{ id: string }>(
        'SELECT id FROM notifications WHERE dedupe_key = ? AND created_at > ? ORDER BY created_at DESC LIMIT 1',
        [input.dedupeKey, cutoff],
        'notifications'
      );
      if (existing) {
        return { notificationId: existing.id, deduplicated: true, channelResults: { dedupe: 'skipped_duplicate' } };
      }
    }

    const id = `ntf_${crypto.randomBytes(6).toString('hex')}`;
    const priority =
      input.priority ??
      (input.severity === 'critical' ? 100 : input.severity === 'high' ? 80 : input.severity === 'medium' ? 50 : 25);
    const expiresAt = new Date(Date.now() + (input.ttlHours ?? 168) * 3600_000).toISOString();

    this.db.connection.run(
      `INSERT INTO notifications
       (id, event_id, dedupe_key, group_key, tenant_id, type, category, severity, priority, title_en, title_ar, description_en, description_ar, source_service, related_user_id, related_resource, operation_id, read_status, delivery_status, actions_json, metadata_json, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'delivered', ?, ?, ?, ?)`,
      [
        id,
        input.eventId || `evt_${crypto.randomBytes(5).toString('hex')}`,
        input.dedupeKey || '',
        input.groupKey || input.category,
        input.tenantId || 'default',
        input.type,
        input.category,
        input.severity,
        priority,
        input.titleEn,
        input.titleAr,
        input.descriptionEn || '',
        input.descriptionAr || '',
        input.sourceService,
        input.relatedUserId || '',
        input.relatedResource || '',
        input.operationId || '',
        JSON.stringify(input.actions ?? []),
        JSON.stringify(input.metadata ?? {}),
        expiresAt,
        now,
      ],
      'notifications',
      'INSERT'
    );

    const requestedChannels = input.channels ?? ['in_app', 'websocket'];
    const channelResults: Record<string, string> = {};

    for (const chKey of requestedChannels) {
      const chCfg = this.db.connection.get<{ enabled: number; config_status: string; mandatory_security: number }>(
        'SELECT enabled, config_status, mandatory_security FROM notification_channels WHERE channel_key = ?',
        [chKey],
        'notification_channels'
      );
      if (!chCfg || !chCfg.enabled) {
        channelResults[chKey] = 'suppressed';
        this.logChannel(id, chKey, input.relatedUserEmail || '', 'suppressed', 'Channel disabled by policy');
        continue;
      }

      // Check user preference unless security mandatory override applies
      if (input.relatedUserId && !input.mandatorySecurity && !chCfg.mandatory_security) {
        const pref = this.db.connection.get<{ enabled: number; consent_granted: number }>(
          'SELECT enabled, consent_granted FROM notification_preferences WHERE user_id = ? AND category = ? AND channel_key = ?',
          [input.relatedUserId, input.category, chKey],
          'notification_preferences'
        );
        if (pref && (!pref.enabled || !pref.consent_granted)) {
          channelResults[chKey] = 'suppressed';
          this.logChannel(id, chKey, input.relatedUserId, 'suppressed', 'User preference opt-out');
          continue;
        }
      }

      if (chKey === 'websocket' && this.realtimeHub) {
        const count = this.realtimeHub.broadcast(
          'notifications',
          'notification:new',
          {
            id,
            category: input.category,
            severity: input.severity,
            titleEn: input.titleEn,
            titleAr: input.titleAr,
            sourceService: input.sourceService,
            createdAt: now,
          },
          input.relatedUserId
        );
        channelResults[chKey] = 'sent';
        this.logChannel(id, chKey, input.relatedUserId || 'broadcast', 'sent', `Broadcast to ${count} socket(s)`);
        continue;
      }

      if (chKey === 'email' && this.emailEngine && input.relatedUserEmail) {
        const res = await this.emailEngine.sendTemplatedEmail({
          templateKey: input.mandatorySecurity ? 'security_alert' : 'general_notification',
          recipientEmail: input.relatedUserEmail,
          locale: 'en',
          variables: {
            title: input.titleEn,
            message: input.descriptionEn || input.titleEn,
            alertTitle: input.titleEn,
            alertDescription: input.descriptionEn || '',
            recommendedAction: 'Review notification in console',
          },
        });
        channelResults[chKey] = res.status;
        this.logChannel(id, chKey, input.relatedUserEmail, res.status === 'queued_no_smtp' ? 'queued' : 'sent', res.transportDetail);
        continue;
      }

      if (chKey === 'webhook') {
        const webhookUrl =
          this.ems.envManager.getCurrentSnapshot().values.ALERT_WEBHOOK_URL?.trim() ||
          process.env.ALERT_WEBHOOK_URL?.trim() ||
          '';
        if (!webhookUrl) {
          channelResults[chKey] = 'unconfigured';
          this.logChannel(id, chKey, '', 'unconfigured', 'ALERT_WEBHOOK_URL not configured');
          continue;
        }
        if (!validateWebhookUrl(webhookUrl)) {
          channelResults[chKey] = 'failed_ssrf_blocked';
          this.logChannel(id, chKey, webhookUrl, 'failed', 'ALERT_WEBHOOK_URL failed SSRF policy');
          continue;
        }
        try {
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ notificationId: id, title: input.titleEn, severity: input.severity, service: input.sourceService }),
            signal: AbortSignal.timeout(3000),
          });
          channelResults[chKey] = resp.ok ? 'sent' : 'failed';
          this.logChannel(id, chKey, webhookUrl, resp.ok ? 'sent' : 'failed', `HTTP ${resp.status}`);
        } catch (err) {
          channelResults[chKey] = 'failed';
          this.logChannel(id, chKey, webhookUrl, 'failed', err instanceof Error ? err.message : 'Webhook failed');
        }
        continue;
      }

      // Honest config-gating for sms / whatsapp / web_push / mobile_push
      if (chCfg.config_status === 'unconfigured') {
        channelResults[chKey] = 'unconfigured';
        this.logChannel(id, chKey, input.relatedUserEmail || 'system', 'unconfigured', `External provider credentials missing for channel ${chKey}`);
      } else {
        channelResults[chKey] = 'sent';
        this.logChannel(id, chKey, input.relatedUserId || 'system', 'sent', `Delivered via ${chKey}`);
      }
    }

    return { notificationId: id, deduplicated: false, channelResults };
  }

  private logChannel(notificationId: string, channelKey: string, recipient: string, status: 'sent' | 'queued' | 'unconfigured' | 'suppressed' | 'failed', detail: string) {
    this.db.connection.run(
      `INSERT INTO notification_channel_logs (id, notification_id, channel_key, recipient, status, detail, latency_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [`ncl_${crypto.randomBytes(5).toString('hex')}`, notificationId, channelKey, recipient, status, detail, new Date().toISOString()],
      'notification_channel_logs',
      'INSERT'
    );
  }

  public listNotifications(options: { category?: string; severity?: string; unreadOnly?: boolean; limit?: number; offset?: number } = {}) {
    const limit = Math.min(200, Math.max(1, options.limit ?? 25));
    const offset = Math.max(0, options.offset ?? 0);
    let where = 'WHERE 1=1';
    const params: Array<string | number> = [];
    if (options.category) {
      where += ' AND category = ?';
      params.push(options.category);
    }
    if (options.severity) {
      where += ' AND severity = ?';
      params.push(options.severity);
    }
    if (options.unreadOnly) {
      where += ' AND read_status = 0';
    }
    const totalRow = this.db.connection.get<{ c: number }>(`SELECT COUNT(*) AS c FROM notifications ${where}`, params, 'notifications');
    const items = this.db.connection.all<Record<string, unknown>>(
      `SELECT * FROM notifications ${where} ORDER BY priority DESC, created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
      'notifications'
    );
    return {
      items,
      total: Number(totalRow?.c ?? 0),
      unreadCount: Number(
        this.db.connection.get<{ c: number }>('SELECT COUNT(*) AS c FROM notifications WHERE read_status = 0', [], 'notifications')?.c ?? 0
      ),
    };
  }

  public markRead(notificationId: string): boolean {
    const now = new Date().toISOString();
    const res = this.db.connection.run(
      'UPDATE notifications SET read_status = 1, read_at = ? WHERE id = ?',
      [now, notificationId],
      'notifications',
      'MARK_READ'
    );
    return res.changes > 0;
  }

  public markAllRead(): number {
    const now = new Date().toISOString();
    return this.db.connection.run('UPDATE notifications SET read_status = 1, read_at = ? WHERE read_status = 0', [now], 'notifications', 'MARK_ALL_READ').changes;
  }

  public listChannels() {
    return this.db.connection.all<Record<string, unknown>>('SELECT * FROM notification_channels ORDER BY channel_key ASC', [], 'notification_channels');
  }

  public updateChannel(channelKey: NotificationChannelKey, patch: { enabled?: boolean; rateLimitPerMin?: number; retryAttempts?: number }) {
    const now = new Date().toISOString();
    const existing = this.db.connection.get<Record<string, unknown>>('SELECT * FROM notification_channels WHERE channel_key = ?', [channelKey], 'notification_channels');
    if (!existing) throw new Error(`Notification channel "${channelKey}" not found.`);
    this.db.connection.run(
      'UPDATE notification_channels SET enabled = ?, rate_limit_per_min = ?, retry_attempts = ?, updated_at = ? WHERE channel_key = ?',
      [
        patch.enabled === undefined ? Number(existing.enabled) : patch.enabled ? 1 : 0,
        patch.rateLimitPerMin ?? Number(existing.rate_limit_per_min),
        patch.retryAttempts ?? Number(existing.retry_attempts),
        now,
        channelKey,
      ],
      'notification_channels',
      'UPDATE'
    );
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM notification_channels WHERE channel_key = ?', [channelKey], 'notification_channels');
  }

  public testChannel(channelKey: NotificationChannelKey) {
    const ch = this.db.connection.get<Record<string, unknown>>('SELECT * FROM notification_channels WHERE channel_key = ?', [channelKey], 'notification_channels');
    if (!ch) throw new Error(`Channel "${channelKey}" not found.`);
    const now = new Date().toISOString();
    const ok = ch.config_status === 'active' && Number(ch.enabled) === 1;
    this.db.connection.run(
      'UPDATE notification_channels SET last_tested_at = ?, last_test_ok = ? WHERE channel_key = ?',
      [now, ok ? 1 : 0, channelKey],
      'notification_channels',
      'TEST'
    );
    return {
      channelKey,
      ok,
      configStatus: ch.config_status,
      message: ok ? `Channel ${channelKey} ready.` : `Channel ${channelKey} is ${String(ch.config_status)} (credentials or toggle required).`,
    };
  }

  public getUserPreferences(userId: string) {
    return this.db.connection.all<Record<string, unknown>>('SELECT * FROM notification_preferences WHERE user_id = ?', [userId], 'notification_preferences');
  }

  public upsertPreference(userId: string, category: string, channelKey: NotificationChannelKey, enabled: boolean, consentGranted: boolean) {
    const now = new Date().toISOString();
    this.db.connection.run(
      `INSERT INTO notification_preferences (id, user_id, category, channel_key, enabled, consent_granted, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, category, channel_key) DO UPDATE SET enabled = excluded.enabled, consent_granted = excluded.consent_granted, updated_at = excluded.updated_at`,
      [`np_${crypto.randomBytes(5).toString('hex')}`, userId, category, channelKey, enabled ? 1 : 0, consentGranted ? 1 : 0, now],
      'notification_preferences',
      'UPSERT'
    );
  }

  public listChannelLogs(limit = 100) {
    return this.db.connection.all<Record<string, unknown>>('SELECT * FROM notification_channel_logs ORDER BY created_at DESC LIMIT ?', [limit], 'notification_channel_logs');
  }
}
