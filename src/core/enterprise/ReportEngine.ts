import crypto from 'node:crypto';
import type { DatabaseEngine } from '../database/index.ts';
import type { ServiceAccessControl } from '../environment/ServiceAccessControl.ts';
import type { ActorContext } from '../environment/types.ts';

export type ReportDataSource =
  | 'users'
  | 'services'
  | 'auth'
  | 'sessions'
  | 'notifications'
  | 'emails'
  | 'errors'
  | 'warnings'
  | 'permissions'
  | 'operations'
  | 'transactions'
  | 'invoices'
  | 'payments'
  | 'analytics'
  | 'health'
  | 'security'
  | 'audit_logs'
  | 'storage'
  | 'jobs';

const DATA_SOURCE_TABLE: Record<ReportDataSource, { table: string; columns: string[]; orderCol: string; nameEn: string; nameAr: string }> = {
  users: { table: 'users', columns: ['id', 'tenant_id', 'email', 'name', 'primary_role', 'status', 'mfa_enabled', 'created_at'], orderCol: 'created_at', nameEn: 'Users Directory Report', nameAr: 'تقرير دليل المستخدمين' },
  services: { table: 'services', columns: ['id', 'category_number', 'name', 'category', 'state', 'implementation_status', 'version'], orderCol: 'category_number', nameEn: 'Platform Services Inventory', nameAr: 'تقرير جرد الخدمات' },
  auth: { table: 'login_attempts', columns: ['id', 'email', 'success', 'failure_reason', 'attempted_at'], orderCol: 'attempted_at', nameEn: 'Authentication Attempts', nameAr: 'تقرير محاولات المصادقة' },
  sessions: { table: 'sessions', columns: ['id', 'user_id', 'tenant_id', 'revoked_at', 'expires_at', 'created_at'], orderCol: 'created_at', nameEn: 'Active & Revoked Sessions', nameAr: 'تقرير الجلسات' },
  notifications: { table: 'notifications', columns: ['id', 'category', 'severity', 'title_en', 'source_service', 'read_status', 'created_at'], orderCol: 'created_at', nameEn: 'Operation Notifications Report', nameAr: 'تقرير إشعارات العمليات' },
  emails: { table: 'email_delivery_logs', columns: ['id', 'recipient_email', 'template_key', 'transport_mode', 'status', 'latency_ms', 'created_at'], orderCol: 'created_at', nameEn: 'Email Delivery Report', nameAr: 'تقرير تسليم البريد' },
  errors: { table: 'platform_errors', columns: ['id', 'error_code', 'category', 'severity', 'title', 'service_name', 'occurrence_count', 'status', 'last_seen_at'], orderCol: 'last_seen_at', nameEn: 'Centralized Errors Report', nameAr: 'تقرير الأخطاء المركزي' },
  warnings: { table: 'platform_warnings', columns: ['id', 'warning_code', 'category', 'severity', 'source_service', 'title_en', 'status', 'created_at'], orderCol: 'created_at', nameEn: 'System Warnings Report', nameAr: 'تقرير التحذيرات' },
  permissions: { table: 'rbac_policies', columns: ['id', 'role_id', 'resource', 'action', 'effect', 'updated_at'], orderCol: 'updated_at', nameEn: 'RBAC Policies Report', nameAr: 'تقرير سياسات الصلاحيات' },
  operations: { table: 'service_lifecycle_history', columns: ['id', 'service_id', 'from_state', 'to_state', 'actor_email', 'reason', 'created_at'], orderCol: 'created_at', nameEn: 'Service Lifecycle Operations', nameAr: 'تقرير عمليات دورة حياة الخدمات' },
  transactions: { table: 'subscription_billing', columns: ['id', 'tenant_id', 'plan_name', 'status', 'monthly_amount_cents', 'updated_at'], orderCol: 'updated_at', nameEn: 'Subscription Transactions', nameAr: 'تقرير معاملات الاشتراكات' },
  invoices: { table: 'invoices', columns: ['id', 'tenant_id', 'invoice_number', 'status', 'amount_cents', 'currency', 'issued_at'], orderCol: 'issued_at', nameEn: 'Financial Invoices Report', nameAr: 'تقرير الفواتير المالية' },
  payments: { table: 'invoices', columns: ['id', 'invoice_number', 'status', 'amount_cents', 'currency', 'issued_at'], orderCol: 'issued_at', nameEn: 'Payments Summary Report', nameAr: 'تقرير ملخص المدفوعات' },
  analytics: { table: 'analytics_events', columns: ['id', 'event_type', 'path', 'locale', 'timestamp'], orderCol: 'timestamp', nameEn: 'Visitor Analytics Events', nameAr: 'تقرير تحليلات الزوار' },
  health: { table: 'service_health_checks', columns: ['id', 'service_id', 'healthy', 'latency_ms', 'summary', 'checked_at'], orderCol: 'checked_at', nameEn: 'Service Health Telemetry', nameAr: 'تقرير صحة الخدمات' },
  security: { table: 'account_security_events', columns: ['id', 'email', 'event_type', 'severity', 'created_at'], orderCol: 'created_at', nameEn: 'Security Events Audit', nameAr: 'تقرير الأحداث الأمنية' },
  audit_logs: { table: 'audit_logs', columns: ['id', 'actor_email', 'area', 'action', 'target_id', 'created_at'], orderCol: 'created_at', nameEn: 'Platform Audit Trail', nameAr: 'تقرير سجل التدقيق' },
  storage: { table: 'media_assets', columns: ['id', 'filename', 'mime_type', 'size_bytes', 'created_at'], orderCol: 'created_at', nameEn: 'Storage & Media Assets', nameAr: 'تقرير أصول التخزين والوسائط' },
  jobs: { table: 'background_jobs', columns: ['id', 'queue_name', 'job_type', 'status', 'attempts', 'created_at'], orderCol: 'created_at', nameEn: 'Background Jobs Report', nameAr: 'تقرير المهام الخلفية' },
};

function sanitizeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  // Prevent CSV/Excel formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replaceAll('"', '""')}"`;
}

function escapeXml(val: unknown): string {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export class ReportEngine {
  private readonly db: DatabaseEngine;
  private readonly accessControl: ServiceAccessControl;

  constructor(db: DatabaseEngine, accessControl: ServiceAccessControl) {
    this.db = db;
    this.accessControl = accessControl;
    this.seedDefaultReportTemplates();
  }

  public seedDefaultReportTemplates(): void {
    const now = new Date().toISOString();
    this.db.runInTransaction(() => {
      for (const [source, meta] of Object.entries(DATA_SOURCE_TABLE)) {
        this.db.connection.run(
          `INSERT OR IGNORE INTO report_templates
           (id, template_key, data_source, name_en, name_ar, description_en, description_ar, columns_json, default_filters_json, permitted_roles_json, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, 1, ?, ?)`,
          [
            `rtpl_${source}`,
            `std_${source}`,
            source,
            meta.nameEn,
            meta.nameAr,
            `Standard live SQLite report for ${source}`,
            `تقرير مباشر من قاعدة البيانات للمصدر ${source}`,
            JSON.stringify(meta.columns),
            JSON.stringify(['super_admin', 'admin', 'manager', 'auditor', 'accountant', 'developer']),
            now,
            now,
          ],
          'report_templates',
          'SEED'
        );
      }
    });
  }

  public listTemplates() {
    return this.db.connection.all<Record<string, unknown>>(
      'SELECT * FROM report_templates ORDER BY data_source ASC',
      [],
      'report_templates'
    );
  }

  public listExecutions(limit = 50) {
    return this.db.connection.all<Record<string, unknown>>(
      'SELECT * FROM report_executions ORDER BY created_at DESC LIMIT ?',
      [limit],
      'report_executions'
    );
  }

  public executeReport(params: {
    templateKeyOrSource: string;
    format: 'json' | 'csv' | 'excel_xls' | 'html_pdf';
    limit?: number;
    actor: ActorContext;
    locale?: 'ar' | 'en';
  }): {
    executionId: string;
    dataSource: ReportDataSource;
    format: string;
    rowCount: number;
    contentType: string;
    filename: string;
    body: string | { columns: string[]; rows: Record<string, unknown>[] };
  } {
    this.accessControl.assertPermission(params.actor, params.format === 'json' ? 'reports:read' : 'reports:export');

    const start = Date.now();
    const tpl = this.db.connection.get<Record<string, unknown>>(
      'SELECT * FROM report_templates WHERE template_key = ? OR id = ? OR data_source = ? LIMIT 1',
      [params.templateKeyOrSource, params.templateKeyOrSource, params.templateKeyOrSource],
      'report_templates'
    );

    const source = (tpl ? String(tpl.data_source) : params.templateKeyOrSource) as ReportDataSource;
    const spec = DATA_SOURCE_TABLE[source];
    if (!spec) {
      throw new Error(`Unsupported report data source "${params.templateKeyOrSource}".`);
    }

    // Check role permissions stored on template
    if (tpl?.permitted_roles_json && params.actor.role !== 'super_admin') {
      try {
        const permitted = JSON.parse(String(tpl.permitted_roles_json)) as string[];
        if (permitted.length > 0 && !permitted.includes(params.actor.role)) {
          const err = new Error(`Role "${params.actor.role}" is not permitted to run report "${source}".`);
          (err as Error & { statusCode?: number }).statusCode = 403;
          throw err;
        }
      } catch (e) {
        if ((e as { statusCode?: number }).statusCode === 403) throw e;
      }
    }

    const rowLimit = Math.min(500, Math.max(1, params.limit ?? 100));
    const rows = this.db.connection.all<Record<string, unknown>>(
      `SELECT ${spec.columns.join(', ')} FROM ${spec.table} ORDER BY ${spec.orderCol} DESC LIMIT ?`,
      [rowLimit],
      spec.table
    );

    const execId = `rex_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    this.db.connection.run(
      `INSERT INTO report_executions (id, template_id, data_source, format, row_count, actor_email, tenant_id, filters_json, status, duration_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'default', '{}', 'completed', ?, ?)`,
      [execId, tpl ? String(tpl.id) : `rtpl_${source}`, source, params.format, rows.length, params.actor.email, Date.now() - start, now],
      'report_executions',
      'INSERT'
    );

    if (params.format === 'csv') {
      const header = spec.columns.map(sanitizeCsvCell).join(',');
      const lines = rows.map((r) => spec.columns.map((c) => sanitizeCsvCell(r[c])).join(','));
      return {
        executionId: execId,
        dataSource: source,
        format: 'csv',
        rowCount: rows.length,
        contentType: 'text/csv; charset=utf-8',
        filename: `report-${source}.csv`,
        body: `\uFEFF${[header, ...lines].join('\n')}`,
      };
    }

    if (params.format === 'excel_xls') {
      const hdrCells = spec.columns.map((c) => `<Cell><Data ss:Type="String">${escapeXml(c)}</Data></Cell>`).join('');
      const xmlRows = rows
        .map(
          (r) =>
            `<Row>${spec.columns
              .map((c) => {
                const v = r[c];
                const isNum = typeof v === 'number';
                return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeXml(v)}</Data></Cell>`;
              })
              .join('')}</Row>`
        )
        .join('');
      const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${escapeXml(source.slice(0, 28))}">
    <Table><Row>${hdrCells}</Row>${xmlRows}</Table>
  </Worksheet>
</Workbook>`;
      return {
        executionId: execId,
        dataSource: source,
        format: 'excel_xls',
        rowCount: rows.length,
        contentType: 'application/vnd.ms-excel; charset=utf-8',
        filename: `report-${source}.xls`,
        body: workbook,
      };
    }

    if (params.format === 'html_pdf') {
      const locale = params.locale ?? 'en';
      const dir = locale === 'ar' ? 'rtl' : 'ltr';
      const html = `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8"/><title>${escapeXml(spec.nameEn)}</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;direction:${dir};">
  <h2>${escapeXml(locale === 'ar' ? spec.nameAr : spec.nameEn)}</h2>
  <p style="font-size:12px;color:#475569;">${now} · ${rows.length} rows</p>
  <table style="width:100%;border-collapse:collapse;font-size:12px;">
    <thead><tr style="background:#f1f5f9;">${spec.columns.map((c) => `<th style="border:1px solid #cbd5e1;padding:6px;text-align:start;">${escapeXml(c)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${spec.columns.map((c) => `<td style="border:1px solid #cbd5e1;padding:6px;">${escapeXml(r[c])}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>
</body></html>`;
      return {
        executionId: execId,
        dataSource: source,
        format: 'html_pdf',
        rowCount: rows.length,
        contentType: 'text/html; charset=utf-8',
        filename: `report-${source}.html`,
        body: html,
      };
    }

    return {
      executionId: execId,
      dataSource: source,
      format: 'json',
      rowCount: rows.length,
      contentType: 'application/json',
      filename: `report-${source}.json`,
      body: { columns: spec.columns, rows },
    };
  }
}
