import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseLogger } from './DatabaseLogger.ts';
import type { DatabaseTransactionManager } from './DatabaseTransactionManager.ts';

const DEFAULT_ROLES = [
  { id: 'super_admin', name: 'super_admin', name_ar: 'مدير أعلى', level: 10, description: 'Full platform, security, database, and RBAC control.' },
  { id: 'admin', name: 'admin', name_ar: 'مدير', level: 8, description: 'Manage services, variables, website, and backups.' },
  { id: 'manager', name: 'manager', name_ar: 'مدير تشغيل', level: 7, description: 'Manage operations, billing approvals, warnings, and reports.' },
  { id: 'developer', name: 'developer', name_ar: 'مطور', level: 6, description: 'API gateway, testing, diagnostics, logs, and service telemetry.' },
  { id: 'operator', name: 'operator', name_ar: 'مشغل', level: 5, description: 'Manage service lifecycles, tests, and deployments.' },
  { id: 'accountant', name: 'accountant', name_ar: 'محاسب', level: 4, description: 'Invoices, billing plans, tax compliance, and financial reports.' },
  { id: 'support', name: 'support', name_ar: 'دعم فني', level: 3, description: 'Support center, user sessions, warnings, and safe diagnostics.' },
  { id: 'auditor', name: 'auditor', name_ar: 'مراقب', level: 3, description: 'Read audit history, diagnostics, errors, and compliance logs.' },
  { id: 'viewer', name: 'viewer', name_ar: 'مشاهد', level: 2, description: 'Read-only status and overview access.' },
  { id: 'user', name: 'user', name_ar: 'مستخدم', level: 1, description: 'Standard authenticated portal user.' },
];

const DEFAULT_PERMISSIONS = [
  'env:read', 'env:write', 'env:delete', 'secret:read_metadata', 'secret:rotate',
  'service:read', 'service:configure', 'service:lifecycle', 'service:test', 'service:register', 'service:unregister', 'service:maintenance',
  'history:read', 'history:rollback', 'backup:create', 'backup:restore', 'export:run', 'import:run',
  'email:manage', 'notifications:read', 'notifications:manage', 'errors:read', 'errors:manage',
  'warnings:read', 'warnings:manage', 'system:mode_manage', 'rbac:manage',
  'billing:read', 'billing:manage', 'reports:read', 'reports:export', 'privacy:read', 'privacy:manage',
];

const ROLE_PERMISSION_MAP: Record<string, string[]> = {
  super_admin: DEFAULT_PERMISSIONS,
  admin: DEFAULT_PERMISSIONS.filter((p) => p !== 'service:unregister'),
  manager: ['env:read', 'service:read', 'service:test', 'history:read', 'notifications:read', 'notifications:manage', 'errors:read', 'warnings:read', 'warnings:manage', 'billing:read', 'reports:read', 'reports:export', 'privacy:read'],
  developer: ['env:read', 'service:read', 'service:test', 'service:configure', 'history:read', 'notifications:read', 'errors:read', 'warnings:read', 'reports:read'],
  operator: ['env:read', 'service:read', 'service:lifecycle', 'service:test', 'service:maintenance', 'history:read', 'notifications:read', 'warnings:read', 'errors:read'],
  accountant: ['service:read', 'billing:read', 'billing:manage', 'reports:read', 'reports:export', 'notifications:read'],
  support: ['service:read', 'notifications:read', 'errors:read', 'warnings:read', 'privacy:read'],
  auditor: ['env:read', 'secret:read_metadata', 'service:read', 'history:read', 'errors:read', 'warnings:read', 'reports:read', 'reports:export', 'privacy:read', 'notifications:read'],
  viewer: ['env:read', 'service:read', 'notifications:read'],
  user: ['notifications:read', 'billing:read', 'privacy:read'],
};

/**
 * Performs idempotent enterprise database bootstrapping (default tenant,
 * organization, RBAC roles/permissions, languages, and default headers/footers).
 */
export class DatabaseSeedManager {
  private readonly conn: DatabaseConnectionManager;
  private readonly tx: DatabaseTransactionManager;
  private readonly logger: DatabaseLogger;

  constructor(deps: {
    conn: DatabaseConnectionManager;
    tx: DatabaseTransactionManager;
    logger: DatabaseLogger;
  }) {
    this.conn = deps.conn;
    this.tx = deps.tx;
    this.logger = deps.logger;
  }

  public seedCoreDefaults(): void {
    const now = new Date().toISOString();

    this.tx.runInTransaction(() => {
      // 1. Default multi-tenant anchor
      this.conn.run(
        `INSERT OR IGNORE INTO tenants (id, slug, name, name_ar, plan, status, isolation_mode, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['default', 'stratum-global', 'Stratum Cloud Global', 'ستراتوم كلاود العالمية', 'enterprise', 'active', 'row_scoped', now, now],
        'tenants',
        'SEED'
      );

      // 2. Default organization
      this.conn.run(
        `INSERT OR IGNORE INTO organizations (id, tenant_id, slug, name, name_ar, domain, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['org_stratum', 'default', 'stratum-hq', 'Stratum Enterprise HQ', 'مقر ستراتوم المؤسسي', 'stratum.cloud', 'active', now, now],
        'organizations',
        'SEED'
      );

      // 3. RBAC Roles & Permissions
      for (const r of DEFAULT_ROLES) {
        this.conn.run(
          `INSERT OR IGNORE INTO roles (id, name, name_ar, hierarchy_level, description, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [r.id, r.name, r.name_ar, r.level, r.description, now],
          'roles',
          'SEED'
        );
      }

      for (const code of DEFAULT_PERMISSIONS) {
        const domain = code.split(':')[0];
        this.conn.run(
          `INSERT OR IGNORE INTO permissions (id, code, domain, description, created_at)
           VALUES (?, ?, ?, ?, ?)`,
          [code, code, domain, `Permission: ${code}`, now],
          'permissions',
          'SEED'
        );
      }

      for (const [roleId, perms] of Object.entries(ROLE_PERMISSION_MAP)) {
        for (const permId of perms) {
          this.conn.run(
            `INSERT OR IGNORE INTO role_permissions (role_id, permission_id, created_at) VALUES (?, ?, ?)`,
            [roleId, permId, now],
            'role_permissions',
            'SEED'
          );
        }
      }

      // 4. Languages (Arabic RTL + English LTR)
      this.conn.run(
        `INSERT OR IGNORE INTO language_settings (code, name, direction, enabled, is_default, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ['ar', 'العربية', 'rtl', 1, 1, now],
        'language_settings',
        'SEED'
      );
      this.conn.run(
        `INSERT OR IGNORE INTO language_settings (code, name, direction, enabled, is_default, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ['en', 'English', 'ltr', 1, 0, now],
        'language_settings',
        'SEED'
      );

      // 5. Default Theme & AdSense Rules
      this.conn.run(
        `INSERT OR IGNORE INTO theme_settings (id, tenant_id, default_theme, tokens_json, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        ['theme_default', 'default', 'light', JSON.stringify({ palette: 'slate-blue', fontArabic: 'IBM Plex Sans Arabic', fontLatin: 'Inter' }), now],
        'theme_settings',
        'SEED'
      );

      // 6. Header & Footer presets for all variants
      for (const variant of ['public', 'minimal', 'admin', 'error', 'maintenance']) {
        this.conn.run(
          `INSERT OR IGNORE INTO headers (id, tenant_id, variant, config_json, updated_at) VALUES (?, ?, ?, ?, ?)`,
          [`hdr_${variant}`, 'default', variant, JSON.stringify({ variant, showLogo: true, showLanguageSwitcher: true, showThemeSwitcher: true }), now],
          'headers',
          'SEED'
        );
      }
      for (const variant of ['full', 'compact', 'minimal']) {
        this.conn.run(
          `INSERT OR IGNORE INTO footers (id, tenant_id, variant, config_json, updated_at) VALUES (?, ?, ?, ?, ?)`,
          [`ftr_${variant}`, 'default', variant, JSON.stringify({ variant, showLegal: true, showLanguageOption: true }), now],
          'footers',
          'SEED'
        );
      }

      // 7. System Operational Status singleton (14-mode system)
      this.conn.run(
        `INSERT OR IGNORE INTO system_status_state (id, current_mode, environment_badge, read_only, allowed_roles_json, custom_banner_en, custom_banner_ar, reason_en, reason_ar, timezone, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['global', 'READY', 'development', 0, JSON.stringify(DEFAULT_ROLES.map((r) => r.id)), '', '', 'All core systems ready and operational', 'جميع الأنظمة الأساسية جاهزة وتعمل', 'UTC', 'system', now],
        'system_status_state',
        'SEED'
      );

      // 8. Configurable Dashboard Route Registry
      const dashboardRoutes: Array<[string, string, string, string, string, string, number]> = [
        ['dr_super_admin', 'super_admin', '/admin', 'panel_admin', 'Admin Control Console', 'لوحة تحكم المسؤول الأعلى', 100],
        ['dr_admin', 'admin', '/admin', 'panel_admin', 'Administration Panel', 'لوحة الإدارة', 90],
        ['dr_manager', 'manager', '/panel/manager', 'panel_manager', 'Operations Manager Panel', 'لوحة مدير التشغيل', 80],
        ['dr_developer', 'developer', '/panel/developer', 'panel_developer', 'Developer & API Panel', 'لوحة المطور والواجهات', 75],
        ['dr_operator', 'operator', '/admin', 'panel_operator', 'Operations Console', 'لوحة المشغل', 70],
        ['dr_accountant', 'accountant', '/panel/accountant', 'panel_accountant', 'Finance & Invoices Panel', 'لوحة المحاسبة والفواتير', 65],
        ['dr_support', 'support', '/panel/support', 'panel_support', 'Customer Support Panel', 'لوحة الدعم الفني', 60],
        ['dr_auditor', 'auditor', '/admin', 'panel_auditor', 'Audit & Compliance Panel', 'لوحة المراقب والامتثال', 55],
        ['dr_viewer', 'viewer', '/panel/user', 'panel_user', 'Executive Viewer Panel', 'لوحة العرض', 30],
        ['dr_user', 'user', '/panel/user', 'panel_user', 'User Workspace', 'مساحة عمل المستخدم', 20],
      ];
      for (const [id, roleId, routePath, panelKey, labelEn, labelAr, priority] of dashboardRoutes) {
        this.conn.run(
          `INSERT OR IGNORE INTO dashboard_routes (id, role_id, route_path, panel_key, label_en, label_ar, priority, active, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
          [id, roleId, routePath, panelKey, labelEn, labelAr, priority, now],
          'dashboard_routes',
          'SEED'
        );
      }

      // 9. Default Invoice Template
      this.conn.run(
        `INSERT OR IGNORE INTO invoice_templates (id, template_key, name_en, name_ar, company_name_en, company_name_ar, tax_number, default_tax_rate, primary_color, layout_variant, include_qr, version, is_default, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, ?)`,
        ['inv_tpl_standard', 'standard_bilingual', 'Standard Bilingual Enterprise', 'النموذج المؤسسي ثنائي اللغة', 'Stratum Cloud Inc.', 'شركة ستراتوم كلاود', '300012345600003', 15.0, '#1d4ed8', 'modern', now],
        'invoice_templates',
        'SEED'
      );
      this.conn.run(
        `INSERT OR IGNORE INTO invoice_templates (id, template_key, name_en, name_ar, company_name_en, company_name_ar, tax_number, default_tax_rate, primary_color, layout_variant, include_qr, version, is_default, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, ?)`,
        ['inv_tpl_compact', 'compact_tax', 'Compact Tax Invoice', 'فاتورة ضريبية مختصرة', 'Stratum Cloud Inc.', 'شركة ستراتوم كلاود', '300012345600003', 15.0, '#0f172a', 'compact', now],
        'invoice_templates',
        'SEED'
      );
    });

    this.logger.info('DatabaseSeedManager', 'seedCoreDefaults', 'Verified enterprise core seed records');
  }
}
