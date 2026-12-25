import crypto from 'node:crypto';
import type { DatabaseEngine } from '../database/index.ts';
import type { ActorContext } from '../environment/types.ts';

export class PrivacyGdprEngine {
  private readonly db: DatabaseEngine;

  constructor(db: DatabaseEngine) {
    this.db = db;
    this.seedDefaults();
  }

  public seedDefaults(): void {
    const now = new Date().toISOString();
    this.db.runInTransaction(() => {
      const inventory: Array<[string, string, string, string[], string, string, string, number]> = [
        ['gdi_users', 'Identity & Accounts', 'users', ['email', 'name', 'primary_role'], 'contract', 'Account authentication & RBAC provisioning', 'مصادقة الحسابات وإدارة الصلاحيات', 1095],
        ['gdi_sessions', 'Sessions & Telemetry', 'sessions', ['ip_hash', 'expires_at'], 'legitimate_interest', 'Session security & idle/absolute timeout enforcement', 'أمان الجلسات وانتهاء الصلاحية', 90],
        ['gdi_devices', 'Device Signals (Consent-Gated)', 'user_devices', ['browser_family', 'os_family', 'last_ip_masked'], 'consent', 'Recognized device management & remote logout', 'إدارة الأجهزة المعترف بها وتسجيل الخروج عن بعد', 30],
        ['gdi_analytics', 'Anonymized Analytics', 'visitor_sessions', ['visitor_hash', 'locale'], 'consent', 'Aggregated platform traffic metrics (daily salted hash)', 'قياسات الزوار المجمعة دون تتبع شخصي', 180],
        ['gdi_billing', 'Invoices & Tax Compliance', 'invoices', ['tenant_id', 'invoice_number', 'amount_cents'], 'legal_obligation', 'Statutory tax & accounting record retention', 'حفظ السجلات الضريبية والمحاسبية النظامية', 2555],
      ];
      for (const [id, cat, tbl, fields, basis, pEn, pAr, days] of inventory) {
        this.db.connection.run(
          `INSERT OR IGNORE INTO gdpr_data_inventory (id, data_category, table_name, fields_json, lawful_basis, purpose_en, purpose_ar, retention_days, encrypted_at_rest, cross_border, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
          [id, cat, tbl, JSON.stringify(fields), basis, pEn, pAr, days, now],
          'gdpr_data_inventory',
          'SEED'
        );
      }

      const processing: Array<[string, string, string, string, string, string[], string, string]> = [
        ['gpr_auth', 'User Authentication & Access Control', 'مصادقة المستخدمين والتحكم بالوصول', 'contract', 'Registered platform users', ['email', 'scrypt_hash', 'role'], 'Scrypt hashing, HMAC sessions, TOTP MFA, brute-force lockout', 'تجزئة scrypt وجلسات موقعة والمصادقة الثنائية'],
        ['gpr_notifications', 'Operational & Security Notifications', 'إشعارات العمليات والأمان', 'legitimate_interest', 'Platform administrators & users', ['email', 'notification_preferences'], 'Channel consent filtering with mandatory security alert safeguards', 'تصفية تفضيلات القنوات مع تنبيهات الأمان الإلزامية'],
      ];
      for (const [id, nEn, nAr, basis, subj, cats, sEn, sAr] of processing) {
        this.db.connection.run(
          `INSERT OR IGNORE INTO gdpr_processing_records (id, activity_name_en, activity_name_ar, controller_name, lawful_basis, data_subjects, categories_json, security_measures_en, security_measures_ar, created_at)
           VALUES (?, ?, ?, 'Stratum Cloud', ?, ?, ?, ?, ?, ?)`,
          [id, nEn, nAr, basis, subj, JSON.stringify(cats), sEn, sAr, now],
          'gdpr_processing_records',
          'SEED'
        );
      }

      const policies: Array<[string, string, number, 'anonymize' | 'delete' | 'archive']> = [
        ['grp_sessions', 'sessions', 90, 'delete'],
        ['grp_devices', 'user_devices', 30, 'delete'],
        ['grp_logs', 'audit_logs', 365, 'archive'],
        ['grp_analytics', 'analytics_events', 180, 'anonymize'],
      ];
      for (const [id, res, days, action] of policies) {
        this.db.connection.run(
          `INSERT OR IGNORE INTO gdpr_retention_policies (id, resource_type, retention_days, action_on_expiry, auto_enforce, updated_at)
           VALUES (?, ?, ?, ?, 0, ?)`,
          [id, res, days, action, now],
          'gdpr_retention_policies',
          'SEED'
        );
      }
    });
  }

  public getOverview() {
    return {
      inventory: this.db.connection.all<Record<string, unknown>>('SELECT * FROM gdpr_data_inventory ORDER BY data_category ASC', [], 'gdpr_data_inventory'),
      processingRecords: this.db.connection.all<Record<string, unknown>>('SELECT * FROM gdpr_processing_records ORDER BY created_at DESC', [], 'gdpr_processing_records'),
      retentionPolicies: this.db.connection.all<Record<string, unknown>>('SELECT * FROM gdpr_retention_policies ORDER BY resource_type ASC', [], 'gdpr_retention_policies'),
      subjectRequests: this.db.connection.all<Record<string, unknown>>('SELECT * FROM gdpr_subject_requests ORDER BY created_at DESC LIMIT 100', [], 'gdpr_subject_requests'),
      breachIncidents: this.db.connection.all<Record<string, unknown>>('SELECT * FROM gdpr_breach_incidents ORDER BY detected_at DESC LIMIT 50', [], 'gdpr_breach_incidents'),
      consents: this.db.connection.all<Record<string, unknown>>('SELECT * FROM consent_records ORDER BY updated_at DESC LIMIT 100', [], 'consent_records'),
    };
  }

  public createSubjectRequest(params: {
    subjectEmail: string;
    requestType: 'access' | 'rectification' | 'erasure' | 'restriction' | 'portability' | 'objection';
    notes?: string;
    userId?: string;
    tenantId?: string;
  }) {
    const cleanEmail = params.subjectEmail.trim().toLowerCase();
    const id = `dsr_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const dueAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(); // 30-day statutory SLA window
    this.db.connection.run(
      `INSERT INTO gdpr_subject_requests (id, tenant_id, user_id, subject_email, request_type, status, notes, due_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?, ?)`,
      [id, params.tenantId ?? 'default', params.userId ?? '', cleanEmail, params.requestType, params.notes ?? '', dueAt, now],
      'gdpr_subject_requests',
      'INSERT'
    );
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM gdpr_subject_requests WHERE id = ?', [id], 'gdpr_subject_requests');
  }

  /**
   * Executes a Data Subject Request (e.g., generates real portability JSON bundle or anonymizes user PII for erasure).
   */
  public processSubjectRequest(requestId: string, action: 'complete' | 'reject', actor: ActorContext, resolutionSummary?: string) {
    const reqRow = this.db.connection.get<Record<string, unknown>>('SELECT * FROM gdpr_subject_requests WHERE id = ?', [requestId], 'gdpr_subject_requests');
    if (!reqRow) throw new Error(`Subject request "${requestId}" not found.`);

    const now = new Date().toISOString();
    let exportedBundle: Record<string, unknown> | undefined;

    if (action === 'complete') {
      const email = String(reqRow.subject_email);
      const user = this.db.connection.get<Record<string, unknown>>(
        'SELECT id, tenant_id, email, name, primary_role, email_verified, status, mfa_enabled, last_login_at, created_at FROM users WHERE email = ?',
        [email],
        'users'
      );

      if (reqRow.request_type === 'portability' || reqRow.request_type === 'access') {
        const notifications = user
          ? this.db.connection.all<Record<string, unknown>>('SELECT id, category, title_en, created_at FROM notifications WHERE related_user_id = ? LIMIT 100', [String(user.id)], 'notifications')
          : [];
        const devices = user
          ? this.db.connection.all<Record<string, unknown>>('SELECT id, device_name, browser_family, os_family, last_seen_at FROM user_devices WHERE user_id = ?', [String(user.id)], 'user_devices')
          : [];
        exportedBundle = { exportedAt: now, subjectEmail: email, account: user ?? null, notifications, devices };
      } else if (reqRow.request_type === 'erasure' && user && user.id !== 'env_super_admin' && user.primary_role !== 'super_admin') {
        const anonEmail = `erased_${crypto.randomBytes(4).toString('hex')}@redacted.local`;
        this.db.runInTransaction(() => {
          this.db.connection.run(
            "UPDATE users SET email = ?, name = 'Erased User', status = 'deleted', deleted_at = ?, updated_at = ? WHERE id = ?",
            [anonEmail, now, now, String(user.id)],
            'users',
            'GDPR_ERASURE'
          );
          this.db.connection.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', [now, String(user.id)], 'sessions', 'GDPR_ERASURE');
          this.db.connection.run('DELETE FROM user_devices WHERE user_id = ?', [String(user.id)], 'user_devices', 'GDPR_ERASURE');
        });
      }
    }

    this.db.connection.run(
      'UPDATE gdpr_subject_requests SET status = ?, handled_by = ?, resolution_summary = ?, completed_at = ? WHERE id = ?',
      [action === 'complete' ? 'completed' : 'rejected', actor.email, resolutionSummary ?? `Processed (${action}) by ${actor.email}`, now, requestId],
      'gdpr_subject_requests',
      'COMPLETE'
    );

    return {
      request: this.db.connection.get<Record<string, unknown>>('SELECT * FROM gdpr_subject_requests WHERE id = ?', [requestId], 'gdpr_subject_requests'),
      portabilityBundle: exportedBundle,
    };
  }

  public reportBreachIncident(params: {
    titleEn: string;
    titleAr: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    affectedRecordsEstimate: number;
    affectedCategories: string[];
    authorityNotificationRequired: boolean;
    actorEmail: string;
  }) {
    const id = `gbi_${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    this.db.connection.run(
      `INSERT INTO gdpr_breach_incidents (id, title_en, title_ar, severity, affected_records_estimate, affected_categories_json, containment_status, authority_notification_required, reported_by, detected_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'investigating', ?, ?, ?, ?)`,
      [id, params.titleEn, params.titleAr, params.severity, params.affectedRecordsEstimate, JSON.stringify(params.affectedCategories), params.authorityNotificationRequired ? 1 : 0, params.actorEmail, now, now],
      'gdpr_breach_incidents',
      'INSERT'
    );
    return this.db.connection.get<Record<string, unknown>>('SELECT * FROM gdpr_breach_incidents WHERE id = ?', [id], 'gdpr_breach_incidents');
  }
}
