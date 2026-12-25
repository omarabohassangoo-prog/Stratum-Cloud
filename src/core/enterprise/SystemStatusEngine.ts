import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DatabaseEngine } from '../database/index.ts';
import type { AccessRole, OperationalMode } from '../environment/types.ts';
import type { RealtimeHub } from '../platform/RealtimeHub.ts';
import type { NotificationEngine } from './NotificationEngine.ts';

export const ALL_OPERATIONAL_MODES: OperationalMode[] = [
  'READY',
  'DEVELOPMENT',
  'TESTING',
  'STAGING',
  'MAINTENANCE',
  'EMERGENCY_MAINTENANCE',
  'CLOSED',
  'OPEN',
  'HOLIDAY',
  'VACATION',
  'READ_ONLY',
  'DEGRADED',
  'RESTRICTED',
  'RECOVERY',
];

export interface SystemStatusRecord {
  currentMode: OperationalMode;
  environmentBadge: string;
  readOnly: boolean;
  allowedRoles: AccessRole[];
  customBannerEn: string;
  customBannerAr: string;
  reasonEn: string;
  reasonAr: string;
  timezone: string;
  startsAt: string | null;
  endsAt: string | null;
  updatedBy: string;
  updatedAt: string;
}

export class SystemStatusEngine {
  private readonly db: DatabaseEngine;
  private notifications?: NotificationEngine;
  private realtimeHub?: RealtimeHub;

  constructor(db: DatabaseEngine, notifications?: NotificationEngine, realtimeHub?: RealtimeHub) {
    this.db = db;
    this.notifications = notifications;
    this.realtimeHub = realtimeHub;
  }

  public attach(notifications: NotificationEngine, realtimeHub?: RealtimeHub): void {
    this.notifications = notifications;
    this.realtimeHub = realtimeHub;
  }

  public getStatus(): SystemStatusRecord {
    this.applyActiveScheduleIfDue();
    const row = this.db.connection.get<Record<string, unknown>>(
      "SELECT * FROM system_status_state WHERE id = 'global'",
      [],
      'system_status_state'
    );
    if (!row) {
      return {
        currentMode: 'READY',
        environmentBadge: 'development',
        readOnly: false,
        allowedRoles: ['super_admin', 'admin', 'manager', 'developer', 'accountant', 'support', 'operator', 'auditor', 'viewer', 'user'],
        customBannerEn: '',
        customBannerAr: '',
        reasonEn: 'All core systems ready',
        reasonAr: 'جميع الأنظمة جاهزة',
        timezone: 'UTC',
        startsAt: null,
        endsAt: null,
        updatedBy: 'system',
        updatedAt: new Date().toISOString(),
      };
    }

    let allowedRoles: AccessRole[] = ['super_admin', 'admin'];
    try {
      allowedRoles = JSON.parse(String(row.allowed_roles_json || '[]')) as AccessRole[];
    } catch {
      allowedRoles = ['super_admin', 'admin'];
    }
    const mode = String(row.current_mode || 'READY') as OperationalMode;
    return {
      currentMode: ALL_OPERATIONAL_MODES.includes(mode) ? mode : 'READY',
      environmentBadge: String(row.environment_badge || 'development'),
      readOnly: Boolean(row.read_only) || mode === 'READ_ONLY',
      allowedRoles,
      customBannerEn: String(row.custom_banner_en || ''),
      customBannerAr: String(row.custom_banner_ar || ''),
      reasonEn: String(row.reason_en || ''),
      reasonAr: String(row.reason_ar || ''),
      timezone: String(row.timezone || 'UTC'),
      startsAt: row.starts_at ? String(row.starts_at) : null,
      endsAt: row.ends_at ? String(row.ends_at) : null,
      updatedBy: String(row.updated_by || 'system'),
      updatedAt: String(row.updated_at || new Date().toISOString()),
    };
  }

  public setMode(params: {
    mode: OperationalMode;
    readOnly?: boolean;
    allowedRoles?: AccessRole[];
    customBannerEn?: string;
    customBannerAr?: string;
    reasonEn?: string;
    reasonAr?: string;
    timezone?: string;
    startsAt?: string | null;
    endsAt?: string | null;
    actorEmail: string;
  }): SystemStatusRecord {
    if (!ALL_OPERATIONAL_MODES.includes(params.mode)) {
      throw new Error(`Unsupported operational mode: ${params.mode}`);
    }
    const current = this.getStatus();
    const now = new Date().toISOString();
    const isReadOnly = params.readOnly ?? params.mode === 'READ_ONLY';
    const allowedRoles = params.allowedRoles ?? (params.mode === 'EMERGENCY_MAINTENANCE' || params.mode === 'CLOSED' ? ['super_admin'] : current.allowedRoles);

    this.db.runInTransaction(() => {
      this.db.connection.run(
        `UPDATE system_status_state SET
          current_mode = ?, read_only = ?, allowed_roles_json = ?,
          custom_banner_en = ?, custom_banner_ar = ?,
          reason_en = ?, reason_ar = ?, timezone = ?,
          starts_at = ?, ends_at = ?, updated_by = ?, updated_at = ?
         WHERE id = 'global'`,
        [
          params.mode,
          isReadOnly ? 1 : 0,
          JSON.stringify(allowedRoles),
          params.customBannerEn ?? current.customBannerEn,
          params.customBannerAr ?? current.customBannerAr,
          params.reasonEn ?? `Mode switched to ${params.mode}`,
          params.reasonAr ?? `تم التحويل إلى وضع ${params.mode}`,
          params.timezone ?? current.timezone,
          params.startsAt ?? null,
          params.endsAt ?? null,
          params.actorEmail,
          now,
        ],
        'system_status_state',
        'UPDATE'
      );

      this.db.connection.run(
        `INSERT INTO system_status_history (id, previous_mode, new_mode, read_only, actor_email, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [`ssh_${crypto.randomBytes(5).toString('hex')}`, current.currentMode, params.mode, isReadOnly ? 1 : 0, params.actorEmail, params.reasonEn ?? '', now],
        'system_status_history',
        'INSERT'
      );
    });

    const updated = this.getStatus();
    if (this.realtimeHub) {
      this.realtimeHub.broadcast('status', 'system:mode_changed', updated as unknown as Record<string, unknown>);
    }
    if (this.notifications) {
      void this.notifications
        .dispatch({
          type: 'system.mode.changed',
          category: 'system',
          severity: params.mode === 'EMERGENCY_MAINTENANCE' || params.mode === 'CLOSED' ? 'critical' : 'medium',
          titleEn: `Operational mode changed to ${params.mode}`,
          titleAr: `تغيير وضع تشغيل المنصة إلى ${params.mode}`,
          descriptionEn: updated.reasonEn,
          descriptionAr: updated.reasonAr,
          sourceService: 'maintenance_diagnostics',
          channels: ['in_app', 'websocket', 'admin_alerts'],
        })
        .catch(() => {});
    }

    return updated;
  }

  public addSchedule(params: {
    titleEn: string;
    titleAr: string;
    mode: OperationalMode;
    timezone?: string;
    startsAt: string;
    endsAt: string;
    allowedRoles?: AccessRole[];
    actorEmail: string;
  }) {
    if (!ALL_OPERATIONAL_MODES.includes(params.mode)) {
      throw new Error(`Invalid operational mode "${params.mode}"`);
    }
    const id = `sss_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    this.db.connection.run(
      `INSERT INTO system_status_schedules (id, title_en, title_ar, mode, timezone, starts_at, ends_at, allowed_roles_json, active, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, params.titleEn, params.titleAr, params.mode, params.timezone || 'UTC', params.startsAt, params.endsAt, JSON.stringify(params.allowedRoles ?? ['super_admin', 'admin']), params.actorEmail, now],
      'system_status_schedules',
      'INSERT'
    );
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM system_status_schedules WHERE id = ?', [id], 'system_status_schedules');
  }

  public listSchedules() {
    return this.db.connection.all<Record<string, unknown>>('SELECT * FROM system_status_schedules ORDER BY starts_at DESC', [], 'system_status_schedules');
  }

  public listHistory(limit = 50) {
    return this.db.connection.all<Record<string, unknown>>('SELECT * FROM system_status_history ORDER BY created_at DESC LIMIT ?', [limit], 'system_status_history');
  }

  private applyActiveScheduleIfDue(): void {
    const now = new Date().toISOString();
    const activeSched = this.db.connection.get<Record<string, unknown>>(
      'SELECT * FROM system_status_schedules WHERE active = 1 AND starts_at <= ? AND ends_at >= ? ORDER BY created_at DESC LIMIT 1',
      [now, now],
      'system_status_schedules'
    );
    if (!activeSched) return;
    const row = this.db.connection.get<{ current_mode: string }>("SELECT current_mode FROM system_status_state WHERE id = 'global'", [], 'system_status_state');
    if (row && row.current_mode !== activeSched.mode) {
      this.db.connection.run(
        "UPDATE system_status_state SET current_mode = ?, custom_banner_en = ?, custom_banner_ar = ?, updated_by = 'scheduler', updated_at = ? WHERE id = 'global'",
        [String(activeSched.mode), String(activeSched.title_en), String(activeSched.title_ar), now],
        'system_status_state',
        'SCHEDULER_APPLY'
      );
    }
  }

  /**
   * Enforces READ_ONLY operational mode against state-mutating HTTP requests,
   * preserving super_admin recovery and status/auth endpoints.
   */
  public createReadOnlyGuardMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
        next();
        return;
      }
      if (
        req.path.startsWith('/auth/') ||
        req.path.startsWith('/api/auth/') ||
        req.path.includes('/system-status')
      ) {
        next();
        return;
      }
      const status = this.getStatus();
      if (status.readOnly || status.currentMode === 'READ_ONLY') {
        res.status(503).json({
          error: 'Platform is currently in READ_ONLY operational mode. Modifications are temporarily suspended.',
          errorCode: 'ERR-SYSTEM-READONLY',
          mode: status.currentMode,
        });
        return;
      }
      next();
    };
  }
}
