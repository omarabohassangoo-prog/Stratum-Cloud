import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DatabaseEngine } from '../database/index.ts';
import type { ActorContext } from '../environment/types.ts';
import type { NotificationEngine } from './NotificationEngine.ts';

export type ErrorCategoryCode =
  | 'AUTH'
  | 'DB'
  | 'API'
  | 'SERVICE'
  | 'VALIDATION'
  | 'PERMISSION'
  | 'STORAGE'
  | 'NETWORK'
  | 'PAYMENT'
  | 'SYSTEM';

export type WarningCategory =
  | 'informational'
  | 'configuration'
  | 'performance'
  | 'security'
  | 'storage'
  | 'database'
  | 'dependency'
  | 'expiration'
  | 'capacity'
  | 'background_job'
  | 'maintenance'
  | 'gdpr_compliance';

export interface CaptureErrorInput {
  category: ErrorCategoryCode;
  errorCode?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  safeMessageEn: string;
  safeMessageAr: string;
  technicalDetail?: string;
  stack?: string;
  serviceName?: string;
  moduleName?: string;
  endpoint?: string;
  httpStatus?: number;
  requestId?: string;
  correlationId?: string;
  traceId?: string;
  userId?: string;
  tenantId?: string;
  environment?: string;
}

export interface CreateWarningInput {
  warningCode?: string;
  category: WarningCategory;
  severity: 'low' | 'medium' | 'high' | 'critical';
  sourceService: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  affectedResource?: string;
  recommendedActionEn?: string;
  recommendedActionAr?: string;
  tenantId?: string;
}

function scrubSecrets(text: string): string {
  return text
    .replace(/(password|secret|token|api[_-]?key|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]');
}

function parseTopStackFrame(stack?: string): { filePath: string; fnName: string; line: number; col: number } {
  if (!stack) return { filePath: '', fnName: '', line: 0, col: 0 };
  const lines = stack.split('\n').slice(1);
  for (const raw of lines) {
    const m = raw.match(/at\s+(?:([^\s(]+)\s+\()?([^():]+):(\d+):(\d+)\)?/);
    if (m) {
      return {
        fnName: m[1] || 'anonymous',
        filePath: m[2] || '',
        line: Number(m[3] || 0),
        col: Number(m[4] || 0),
      };
    }
  }
  return { filePath: '', fnName: '', line: 0, col: 0 };
}

export class ErrorWarningEngine {
  private readonly db: DatabaseEngine;
  private notifications?: NotificationEngine;

  constructor(db: DatabaseEngine, notifications?: NotificationEngine) {
    this.db = db;
    this.notifications = notifications;
  }

  public attachNotifications(notifications: NotificationEngine): void {
    this.notifications = notifications;
  }

  public captureError(input: CaptureErrorInput): {
    errorId: string;
    errorCode: string;
    correlationId: string;
    safeResponse: {
      error: string;
      errorCode: string;
      errorId: string;
      correlationId: string;
      safeMessageEn: string;
      safeMessageAr: string;
      httpStatus: number;
    };
  } {
    const now = new Date().toISOString();
    const errorCode = input.errorCode || `ERR-${input.category}-0001`;
    const correlationId = input.correlationId || `cor_${crypto.randomBytes(6).toString('hex')}`;
    const dedupeHash = crypto
      .createHash('sha256')
      .update(`${errorCode}:${input.serviceName || 'platform'}:${input.endpoint || ''}:${input.title}`)
      .digest('hex')
      .slice(0, 24);

    const existing = this.db.connection.get<{ id: string; occurrence_count: number }>(
      "SELECT id, occurrence_count FROM platform_errors WHERE dedupe_hash = ? AND status != 'resolved' LIMIT 1",
      [dedupeHash],
      'platform_errors'
    );

    let errorId: string;
    if (existing) {
      errorId = existing.id;
      this.db.connection.run(
        'UPDATE platform_errors SET occurrence_count = ?, last_seen_at = ?, correlation_id = ? WHERE id = ?',
        [Number(existing.occurrence_count) + 1, now, correlationId, errorId],
        'platform_errors',
        'DEDUPE_INCREMENT'
      );
    } else {
      errorId = `err_${crypto.randomBytes(6).toString('hex')}`;
      const frame = parseTopStackFrame(input.stack);
      const safeTech = scrubSecrets((input.technicalDetail || '').slice(0, 1200));
      const safeStack = scrubSecrets((input.stack || '').slice(0, 2500));

      this.db.connection.run(
        `INSERT INTO platform_errors
         (id, error_code, category, severity, title, safe_message_en, safe_message_ar, technical_detail, service_name, module_name, file_path, function_name, line_num, col_num, stack_trace_protected, request_id, correlation_id, trace_id, user_id, tenant_id, endpoint, http_status, environment, dedupe_hash, occurrence_count, status, first_seen_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'open', ?, ?)`,
        [
          errorId,
          errorCode,
          input.category,
          input.severity,
          input.title.slice(0, 180),
          input.safeMessageEn,
          input.safeMessageAr,
          safeTech,
          input.serviceName || 'platform',
          input.moduleName || '',
          frame.filePath,
          frame.fnName,
          frame.line,
          frame.col,
          safeStack,
          input.requestId || `req_${crypto.randomBytes(4).toString('hex')}`,
          correlationId,
          input.traceId || correlationId,
          input.userId || '',
          input.tenantId || 'default',
          input.endpoint || '',
          input.httpStatus ?? 500,
          input.environment || process.env.NODE_ENV || 'development',
          dedupeHash,
          now,
          now,
        ],
        'platform_errors',
        'INSERT'
      );
    }

    if ((input.severity === 'high' || input.severity === 'critical') && this.notifications) {
      void this.notifications
        .dispatch({
          dedupeKey: `error:${errorCode}:${input.serviceName || 'platform'}`,
          type: 'error.captured',
          category: 'errors',
          severity: input.severity,
          titleEn: `${errorCode}: ${input.title}`,
          titleAr: `${errorCode}: ${input.safeMessageAr}`,
          descriptionEn: `${input.safeMessageEn} (Ref: ${errorId})`,
          descriptionAr: `${input.safeMessageAr} (المرجع: ${errorId})`,
          sourceService: input.serviceName || 'error_tracking',
          operationId: correlationId,
          channels: ['in_app', 'websocket', 'admin_alerts'],
        })
        .catch(() => {});
    }

    return {
      errorId,
      errorCode,
      correlationId,
      safeResponse: {
        error: input.safeMessageEn,
        errorCode,
        errorId,
        correlationId,
        safeMessageEn: input.safeMessageEn,
        safeMessageAr: input.safeMessageAr,
        httpStatus: input.httpStatus ?? 500,
      },
    };
  }

  /**
   * Lists error records. Technical stack traces and internal file paths are ONLY included
   * when `includeProtectedDiagnostics` is explicitly true (super_admin/admin/developer).
   */
  public listErrors(options: {
    status?: string;
    severity?: string;
    category?: string;
    limit?: number;
    offset?: number;
    includeProtectedDiagnostics?: boolean;
  } = {}) {
    const limit = Math.min(200, Math.max(1, options.limit ?? 25));
    const offset = Math.max(0, options.offset ?? 0);
    let where = 'WHERE 1=1';
    const params: Array<string | number> = [];
    if (options.status) {
      where += ' AND status = ?';
      params.push(options.status);
    }
    if (options.severity) {
      where += ' AND severity = ?';
      params.push(options.severity);
    }
    if (options.category) {
      where += ' AND category = ?';
      params.push(options.category);
    }

    const total = Number(this.db.connection.get<{ c: number }>(`SELECT COUNT(*) AS c FROM platform_errors ${where}`, params, 'platform_errors')?.c ?? 0);
    const cols = options.includeProtectedDiagnostics
      ? '*'
      : 'id, error_code, category, severity, title, safe_message_en, safe_message_ar, service_name, request_id, correlation_id, trace_id, endpoint, http_status, environment, occurrence_count, status, assigned_to, resolution_notes, first_seen_at, last_seen_at, resolved_at';

    const items = this.db.connection.all<Record<string, unknown>>(
      `SELECT ${cols} FROM platform_errors ${where} ORDER BY last_seen_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
      'platform_errors'
    );
    return { items, total };
  }

  public updateErrorWorkflow(
    errorId: string,
    patch: { status?: 'open' | 'acknowledged' | 'investigating' | 'resolved' | 'ignored'; assignedTo?: string; resolutionNotes?: string }
  ) {
    const existing = this.db.connection.get<Record<string, unknown>>('SELECT * FROM platform_errors WHERE id = ?', [errorId], 'platform_errors');
    if (!existing) throw new Error(`Error "${errorId}" not found.`);
    const nextStatus = patch.status ?? String(existing.status);
    const resolvedAt: string | null =
      nextStatus === 'resolved' ? new Date().toISOString() : existing.resolved_at ? String(existing.resolved_at) : null;
    this.db.connection.run(
      'UPDATE platform_errors SET status = ?, assigned_to = ?, resolution_notes = ?, resolved_at = ? WHERE id = ?',
      [nextStatus, patch.assignedTo ?? String(existing.assigned_to || ''), patch.resolutionNotes ?? String(existing.resolution_notes || ''), resolvedAt, errorId],
      'platform_errors',
      'UPDATE'
    );
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM platform_errors WHERE id = ?', [errorId], 'platform_errors');
  }

  // ── SEPARATE WARNING MANAGEMENT SYSTEM ───────────────────────────────────
  public createWarning(input: CreateWarningInput) {
    const now = new Date().toISOString();
    const id = `wrn_${crypto.randomBytes(6).toString('hex')}`;
    const warningCode = input.warningCode || `WRN-${input.category.toUpperCase()}-001`;
    const escalated = input.severity === 'critical' ? 1 : 0;

    this.db.connection.run(
      `INSERT INTO platform_warnings
       (id, warning_code, category, severity, source_service, title_en, title_ar, description_en, description_ar, affected_resource, recommended_action_en, recommended_action_ar, acknowledged, escalated, escalated_to, status, tenant_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'active', ?, ?)`,
      [
        id,
        warningCode,
        input.category,
        input.severity,
        input.sourceService,
        input.titleEn,
        input.titleAr,
        input.descriptionEn,
        input.descriptionAr,
        input.affectedResource || '',
        input.recommendedActionEn || '',
        input.recommendedActionAr || '',
        escalated,
        escalated ? 'admin' : '',
        input.tenantId || 'default',
        now,
      ],
      'platform_warnings',
      'INSERT'
    );

    if ((input.severity === 'high' || input.severity === 'critical') && this.notifications) {
      void this.notifications
        .dispatch({
          dedupeKey: `warning:${warningCode}:${input.sourceService}`,
          type: 'warning.raised',
          category: 'warnings',
          severity: input.severity,
          titleEn: `[Warning] ${input.titleEn}`,
          titleAr: `[تحذير] ${input.titleAr}`,
          descriptionEn: input.descriptionEn,
          descriptionAr: input.descriptionAr,
          sourceService: input.sourceService,
          channels: ['in_app', 'websocket', 'system_monitoring_alerts'],
        })
        .catch(() => {});
    }

    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM platform_warnings WHERE id = ?', [id], 'platform_warnings');
  }

  public listWarnings(options: { category?: string; severity?: string; status?: string; limit?: number; offset?: number } = {}) {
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
    if (options.status) {
      where += ' AND status = ?';
      params.push(options.status);
    }
    const total = Number(this.db.connection.get<{ c: number }>(`SELECT COUNT(*) AS c FROM platform_warnings ${where}`, params, 'platform_warnings')?.c ?? 0);
    const items = this.db.connection.all<Record<string, unknown>>(
      `SELECT * FROM platform_warnings ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
      'platform_warnings'
    );
    return { items, total };
  }

  public updateWarning(warningId: string, action: 'acknowledge' | 'resolve' | 'escalate' | 'suppress', actor: ActorContext, escalateTo?: string) {
    const existing = this.db.connection.get<Record<string, unknown>>('SELECT * FROM platform_warnings WHERE id = ?', [warningId], 'platform_warnings');
    if (!existing) throw new Error(`Warning "${warningId}" not found.`);
    const now = new Date().toISOString();
    if (action === 'acknowledge') {
      this.db.connection.run(
        "UPDATE platform_warnings SET acknowledged = 1, acknowledged_by = ?, acknowledged_at = ?, status = 'acknowledged' WHERE id = ?",
        [actor.email, now, warningId],
        'platform_warnings',
        'ACKNOWLEDGE'
      );
    } else if (action === 'resolve') {
      this.db.connection.run(
        "UPDATE platform_warnings SET status = 'resolved', resolved_at = ? WHERE id = ?",
        [now, warningId],
        'platform_warnings',
        'RESOLVE'
      );
    } else if (action === 'escalate') {
      this.db.connection.run(
        'UPDATE platform_warnings SET escalated = 1, escalated_to = ? WHERE id = ?',
        [escalateTo || 'super_admin', warningId],
        'platform_warnings',
        'ESCALATE'
      );
    } else if (action === 'suppress') {
      this.db.connection.run("UPDATE platform_warnings SET status = 'suppressed' WHERE id = ?", [warningId], 'platform_warnings', 'SUPPRESS');
    }
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM platform_warnings WHERE id = ?', [warningId], 'platform_warnings');
  }

  public createExpressErrorMiddleware() {
    return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
      const e = err as Error & { statusCode?: number; code?: string };
      const status = e?.statusCode && e.statusCode >= 400 && e.statusCode < 600 ? e.statusCode : 500;
      const category: ErrorCategoryCode =
        status === 401 ? 'AUTH' : status === 403 ? 'PERMISSION' : status === 400 || status === 422 ? 'VALIDATION' : 'SYSTEM';
      const captured = this.captureError({
        category,
        errorCode: e?.code || `ERR-${category}-0001`,
        severity: status >= 500 ? 'high' : 'low',
        title: e?.message ? scrubSecrets(e.message) : 'Unhandled API exception',
        safeMessageEn: status >= 500 ? 'An unexpected internal error occurred. Reference the error ID with support.' : e?.message || 'Request failed.',
        safeMessageAr: status >= 500 ? 'حدث خطأ داخلي غير متوقع. يرجى مشاركة معرف الخطأ مع الدعم.' : 'تعذر تنفيذ الطلب.',
        technicalDetail: e?.message || 'Unknown error',
        stack: e?.stack,
        serviceName: 'api_gateway',
        endpoint: req.originalUrl,
        httpStatus: status,
      });
      res.status(status).json(captured.safeResponse);
    };
  }
}
