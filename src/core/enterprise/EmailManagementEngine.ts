import crypto from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import type { DatabaseEngine } from '../database/index.ts';
import type { EnvironmentManagementSystem } from '../environment/EnvironmentManagementSystem.ts';

export interface EmailTemplateSeed {
  key: string;
  category: string;
  nameEn: string;
  nameAr: string;
  subjectEn: string;
  subjectAr: string;
  bodyEn: string;
  bodyAr: string;
  variables: string[];
}

const TWENTY_TEMPLATES: EmailTemplateSeed[] = [
  { key: 'welcome', category: 'onboarding', nameEn: 'Welcome Email', nameAr: 'رسالة الترحيب', subjectEn: 'Welcome to {{brandName}}, {{userName}}', subjectAr: 'مرحباً بك في {{brandName}}، {{userName}}', bodyEn: 'Hello {{userName}}, your enterprise workspace is active on {{brandName}}.', bodyAr: 'مرحباً {{userName}}، مساحة عملك المؤسسية نشطة الآن على {{brandName}}.', variables: ['brandName', 'userName', 'workspaceUrl'] },
  { key: 'account_activation', category: 'auth', nameEn: 'Account Activation', nameAr: 'تفعيل الحساب', subjectEn: 'Activate your {{brandName}} account', subjectAr: 'تفعيل حسابك في {{brandName}}', bodyEn: 'Hello {{userName}}, activate your account via {{actionUrl}} (expires in {{expiresMinutes}} min).', bodyAr: 'مرحباً {{userName}}، فعّل حسابك عبر الرابط {{actionUrl}} (ينتهي خلال {{expiresMinutes}} دقيقة).', variables: ['brandName', 'userName', 'actionUrl', 'expiresMinutes'] },
  { key: 'email_verification', category: 'auth', nameEn: 'Email Verification', nameAr: 'التحقق من البريد الإلكتروني', subjectEn: 'Verify your email address', subjectAr: 'التحقق من عنوان البريد الإلكتروني', bodyEn: 'Verification code: {{code}}. Or visit {{actionUrl}}.', bodyAr: 'رمز التحقق: {{code}}. أو افتح الرابط {{actionUrl}}.', variables: ['userName', 'code', 'actionUrl'] },
  { key: 'password_reset', category: 'auth', nameEn: 'Password Reset', nameAr: 'إعادة تعيين كلمة المرور', subjectEn: 'Password reset instructions', subjectAr: 'تعليمات إعادة تعيين كلمة المرور', bodyEn: 'Use this link to reset your password: {{actionUrl}}. Valid for {{expiresMinutes}} minutes.', bodyAr: 'استخدم هذا الرابط لإعادة تعيين كلمة المرور: {{actionUrl}}. صالح لمدة {{expiresMinutes}} دقيقة.', variables: ['userName', 'actionUrl', 'expiresMinutes'] },
  { key: 'password_changed', category: 'security', nameEn: 'Password Changed', nameAr: 'تغيير كلمة المرور', subjectEn: 'Your password was changed', subjectAr: 'تم تغيير كلمة المرور الخاصة بك', bodyEn: 'Hi {{userName}}, your password changed at {{timestamp}}. Contact support immediately if this was not you.', bodyAr: 'مرحباً {{userName}}، تم تغيير كلمة المرور في {{timestamp}}. تواصل مع الدعم فوراً إذا لم تقم بذلك.', variables: ['userName', 'timestamp'] },
  { key: 'login_notification', category: 'security', nameEn: 'Login Notification', nameAr: 'إشعار تسجيل الدخول', subjectEn: 'New sign-in to {{brandName}}', subjectAr: 'تسجيل دخول جديد إلى {{brandName}}', bodyEn: 'Sign-in detected for {{userEmail}} from {{ipMasked}} at {{timestamp}}.', bodyAr: 'تم رصد تسجيل دخول للحساب {{userEmail}} من {{ipMasked}} في {{timestamp}}.', variables: ['brandName', 'userEmail', 'ipMasked', 'timestamp'] },
  { key: 'new_device_notification', category: 'security', nameEn: 'New Device Notification', nameAr: 'إشعار جهاز جديد', subjectEn: 'New device registered on your account', subjectAr: 'تسجيل جهاز جديد على حسابك', bodyEn: 'A new device ({{deviceName}} · {{osFamily}}) signed in at {{timestamp}}.', bodyAr: 'تم تسجيل الدخول من جهاز جديد ({{deviceName}} · {{osFamily}}) في {{timestamp}}.', variables: ['deviceName', 'osFamily', 'timestamp'] },
  { key: 'two_factor_auth', category: 'security', nameEn: 'Two-Factor Authentication Code', nameAr: 'رمز المصادقة الثنائية', subjectEn: 'Your 2FA security code: {{code}}', subjectAr: 'رمز المصادقة الثنائية: {{code}}', bodyEn: 'Your one-time 2FA verification code is {{code}}. Expires in {{expiresMinutes}} minutes.', bodyAr: 'رمز التحقق الثنائي المؤقت هو {{code}}. ينتهي خلال {{expiresMinutes}} دقيقة.', variables: ['code', 'expiresMinutes'] },
  { key: 'security_alert', category: 'security', nameEn: 'Critical Security Alert', nameAr: 'تنبيه أمني حرج', subjectEn: '[Security Alert] {{alertTitle}}', subjectAr: '[تنبيه أمني] {{alertTitle}}', bodyEn: 'Security event detected: {{alertDescription}}. Action: {{recommendedAction}}.', bodyAr: 'تم رصد حدث أمني: {{alertDescription}}. الإجراء الموصى به: {{recommendedAction}}.', variables: ['alertTitle', 'alertDescription', 'recommendedAction'] },
  { key: 'new_user_invitation', category: 'onboarding', nameEn: 'New User Invitation', nameAr: 'دعوة مستخدم جديد', subjectEn: 'You have been invited to {{organizationName}}', subjectAr: 'تمت دعوتك للانضمام إلى {{organizationName}}', bodyEn: '{{invitedBy}} invited you with role {{roleName}}. Accept at {{actionUrl}}.', bodyAr: 'قام {{invitedBy}} بدعوتك بصلاحية {{roleName}}. اقبل الدعوة عبر {{actionUrl}}.', variables: ['organizationName', 'invitedBy', 'roleName', 'actionUrl'] },
  { key: 'payment_confirmation', category: 'billing', nameEn: 'Payment Confirmation', nameAr: 'تأكيد الدفع', subjectEn: 'Payment received ({{amountFormatted}})', subjectAr: 'تم استلام الدفعة ({{amountFormatted}})', bodyEn: 'Thank you. Payment {{paymentRef}} of {{amountFormatted}} succeeded on {{timestamp}}.', bodyAr: 'شكراً لك. تمت معالجة الدفعة {{paymentRef}} بمبلغ {{amountFormatted}} بنجاح في {{timestamp}}.', variables: ['paymentRef', 'amountFormatted', 'timestamp'] },
  { key: 'invoice_delivery', category: 'billing', nameEn: 'Invoice Delivery', nameAr: 'إرسال الفاتورة', subjectEn: 'Invoice {{invoiceNumber}} from {{brandName}}', subjectAr: 'الفاتورة {{invoiceNumber}} من {{brandName}}', bodyEn: 'Invoice {{invoiceNumber}} total {{amountFormatted}} is ready. View at {{invoiceUrl}}.', bodyAr: 'الفاتورة {{invoiceNumber}} بإجمالي {{amountFormatted}} جاهزة. للعرض: {{invoiceUrl}}.', variables: ['invoiceNumber', 'brandName', 'amountFormatted', 'invoiceUrl'] },
  { key: 'payment_failure', category: 'billing', nameEn: 'Payment Failure Notice', nameAr: 'إشعار فشل الدفع', subjectEn: 'Action required: payment failed for {{invoiceNumber}}', subjectAr: 'إجراء مطلوب: فشل دفع الفاتورة {{invoiceNumber}}', bodyEn: 'Payment for {{invoiceNumber}} ({{amountFormatted}}) failed: {{failureReason}}.', bodyAr: 'تعذر سداد الفاتورة {{invoiceNumber}} ({{amountFormatted}}): {{failureReason}}.', variables: ['invoiceNumber', 'amountFormatted', 'failureReason'] },
  { key: 'subscription_activation', category: 'billing', nameEn: 'Subscription Activation', nameAr: 'تفعيل الاشتراك', subjectEn: 'Your {{planName}} subscription is active', subjectAr: 'تم تفعيل اشتراك {{planName}}', bodyEn: 'Plan {{planName}} is now active until {{renewalDate}}.', bodyAr: 'خطة {{planName}} نشطة الآن حتى {{renewalDate}}.', variables: ['planName', 'renewalDate'] },
  { key: 'subscription_expiration', category: 'billing', nameEn: 'Subscription Expiration Notice', nameAr: 'تنبيه انتهاء الاشتراك', subjectEn: 'Your {{planName}} subscription expires soon', subjectAr: 'اشتراك {{planName}} على وشك الانتهاء', bodyEn: 'Your {{planName}} subscription expires on {{expirationDate}}. Renew to avoid interruption.', bodyAr: 'ينتهي اشتراك {{planName}} في {{expirationDate}}. يرجى التجديد لتجنب انقطاع الخدمة.', variables: ['planName', 'expirationDate'] },
  { key: 'subscription_renewal', category: 'billing', nameEn: 'Subscription Renewal', nameAr: 'تجديد الاشتراك', subjectEn: 'Subscription {{planName}} renewed', subjectAr: 'تم تجديد اشتراك {{planName}}', bodyEn: 'Your {{planName}} subscription renewed cleanly. Next billing date: {{renewalDate}}.', bodyAr: 'تم تجديد اشتراك {{planName}} بنجاح. تاريخ الفاتورة القادم: {{renewalDate}}.', variables: ['planName', 'renewalDate'] },
  { key: 'account_suspension', category: 'account', nameEn: 'Account Suspension Notice', nameAr: 'إشعار تعليق الحساب', subjectEn: 'Account suspended: {{userEmail}}', subjectAr: 'تم تعليق الحساب: {{userEmail}}', bodyEn: 'Your account has been suspended. Reason: {{reason}}. Contact {{supportEmail}}.', bodyAr: 'تم تعليق حسابك. السبب: {{reason}}. تواصل مع {{supportEmail}}.', variables: ['userEmail', 'reason', 'supportEmail'] },
  { key: 'account_restoration', category: 'account', nameEn: 'Account Restoration Notice', nameAr: 'إشعار استعادة الحساب', subjectEn: 'Your account has been restored', subjectAr: 'تمت استعادة حسابك', bodyEn: 'Welcome back {{userName}}. Your account {{userEmail}} is active again.', bodyAr: 'مرحباً بعودتك {{userName}}. حسابك {{userEmail}} نشط مجدداً.', variables: ['userName', 'userEmail'] },
  { key: 'maintenance_announcement', category: 'operations', nameEn: 'Maintenance Announcement', nameAr: 'إعلان صيانة النظام', subjectEn: 'Scheduled Maintenance: {{windowTitle}}', subjectAr: 'صيانة مجدولة: {{windowTitle}}', bodyEn: 'Platform maintenance scheduled from {{startsAt}} to {{endsAt}} ({{timezone}}). Impact: {{impactSummary}}.', bodyAr: 'صيانة مجدولة للمنصة من {{startsAt}} إلى {{endsAt}} ({{timezone}}). الأثر: {{impactSummary}}.', variables: ['windowTitle', 'startsAt', 'endsAt', 'timezone', 'impactSummary'] },
  { key: 'general_notification', category: 'general', nameEn: 'General System Notification', nameAr: 'إشعار نظام عام', subjectEn: '{{title}}', subjectAr: '{{title}}', bodyEn: '{{message}}', bodyAr: '{{message}}', variables: ['title', 'message', 'brandName'] },
];

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function interpolate(template: string, vars: Record<string, string>, htmlEscapeValues: boolean): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, key: string) => {
    const val = vars[key] ?? `{{${key}}}`;
    return htmlEscapeValues ? escapeHtml(val) : val;
  });
}

function buildHtmlWrapper(locale: 'ar' | 'en', subject: string, bodyHtml: string, brandName: string, primaryColor = '#1d4ed8'): string {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#f8fafc;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;direction:${dir};">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
    <div style="padding:18px 24px;background:${escapeHtml(primaryColor)};color:#ffffff;font-weight:600;font-size:15px;">
      ${escapeHtml(brandName)}
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.65;">
      <h2 style="margin:0 0 12px 0;font-size:17px;color:#0f172a;">${escapeHtml(subject)}</h2>
      <p style="margin:0 0 16px 0;color:#334155;">${bodyHtml}</p>
    </div>
    <div style="padding:14px 24px;background:#f1f5f9;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
      ${locale === 'ar' ? 'رسالة آلية من منصة ستراتوم كلاود' : 'Automated notification from Stratum Cloud'}
    </div>
  </div>
</body>
</html>`;
}

export class EmailManagementEngine {
  private readonly db: DatabaseEngine;
  private readonly ems: EnvironmentManagementSystem;

  constructor(db: DatabaseEngine, ems: EnvironmentManagementSystem) {
    this.db = db;
    this.ems = ems;
    this.seedEmailDefaults();
  }

  public seedEmailDefaults(): void {
    const now = new Date().toISOString();
    const snap = this.ems.envManager.getCurrentSnapshot().values;
    const smtpHost = snap.SMTP_HOST?.trim() || '';
    const smtpPort = Number(snap.SMTP_PORT || 587) || 587;
    const smtpConfigured = Boolean(smtpHost && snap.SMTP_USER && snap.SMTP_PASS);

    this.db.runInTransaction(() => {
      this.db.connection.run(
        `INSERT OR IGNORE INTO email_providers (id, name, provider_type, host, port, secure, env_username_key, env_password_key, status, rate_limit_per_min, is_default, updated_at)
         VALUES (?, ?, 'smtp', ?, ?, 1, 'SMTP_USER', 'SMTP_PASS', ?, 60, 1, ?)`,
        ['prov_primary_smtp', 'Primary SMTP Relay', smtpHost, smtpPort, smtpConfigured ? 'configured' : 'unconfigured', now],
        'email_providers',
        'SEED'
      );

      this.db.connection.run(
        `INSERT OR IGNORE INTO email_accounts (id, provider_id, label, from_name_en, from_name_ar, from_email, reply_to, purpose, active, is_default, created_at, updated_at)
         VALUES (?, 'prov_primary_smtp', 'System Transactional', 'Stratum Cloud', 'ستراتوم كلاود', ?, ?, 'transactional', 1, 1, ?, ?)`,
        ['acc_transactional', snap.SMTP_FROM_EMAIL || 'noreply@stratum.cloud', snap.SMTP_FROM_EMAIL || 'support@stratum.cloud', now, now],
        'email_accounts',
        'SEED'
      );

      for (const tpl of TWENTY_TEMPLATES) {
        const htmlEn = buildHtmlWrapper('en', tpl.subjectEn, tpl.bodyEn, 'Stratum Cloud');
        const htmlAr = buildHtmlWrapper('ar', tpl.subjectAr, tpl.bodyAr, 'ستراتوم كلاود');
        this.db.connection.run(
          `INSERT OR IGNORE INTO email_templates
           (id, template_key, category, name_en, name_ar, subject_en, subject_ar, html_en, html_ar, text_en, text_ar, variables_json, branding_json, version, active, updated_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'system', ?, ?)`,
          [
            `etpl_${tpl.key}`,
            tpl.key,
            tpl.category,
            tpl.nameEn,
            tpl.nameAr,
            tpl.subjectEn,
            tpl.subjectAr,
            htmlEn,
            htmlAr,
            tpl.bodyEn,
            tpl.bodyAr,
            JSON.stringify(tpl.variables),
            JSON.stringify({ primaryColor: '#1d4ed8', brandNameEn: 'Stratum Cloud', brandNameAr: 'ستراتوم كلاود' }),
            now,
            now,
          ],
          'email_templates',
          'SEED'
        );
      }
    });
  }

  public getSmtpTransportStatus(): { configured: boolean; host: string; port: number; reason: string } {
    const snap = this.ems.envManager.getCurrentSnapshot().values;
    const host = (snap.SMTP_HOST || '').trim();
    const port = Number(snap.SMTP_PORT || 587) || 587;
    const hasCreds = Boolean(host && snap.SMTP_USER?.trim() && snap.SMTP_PASS?.trim());
    return {
      configured: hasCreds,
      host,
      port,
      reason: hasCreds
        ? `SMTP configured (${host}:${port})`
        : 'SMTP_HOST, SMTP_USER, or SMTP_PASS is not configured in .env; messages will be recorded in email_queue with status queued_no_smtp.',
    };
  }

  public listTemplates(filter?: { category?: string; activeOnly?: boolean }) {
    let sql = 'SELECT * FROM email_templates WHERE 1=1';
    const params: Array<string | number> = [];
    if (filter?.category) {
      sql += ' AND category = ?';
      params.push(filter.category);
    }
    if (filter?.activeOnly) {
      sql += ' AND active = 1';
    }
    sql += ' ORDER BY category ASC, template_key ASC';
    return this.db.connection.all<Record<string, unknown>>(sql, params, 'email_templates');
  }

  public getTemplate(keyOrId: string) {
    return this.db.connection.get<Record<string, unknown>>(
      'SELECT * FROM email_templates WHERE template_key = ? OR id = ?',
      [keyOrId, keyOrId],
      'email_templates'
    );
  }

  public updateTemplate(
    templateKey: string,
    patch: {
      subjectEn?: string;
      subjectAr?: string;
      htmlEn?: string;
      htmlAr?: string;
      textEn?: string;
      textAr?: string;
      active?: boolean;
      brandingJson?: Record<string, string>;
    },
    actorEmail: string
  ) {
    const existing = this.getTemplate(templateKey);
    if (!existing) throw new Error(`Email template "${templateKey}" not found.`);
    const now = new Date().toISOString();
    const nextVersion = Number(existing.version || 1) + 1;

    this.db.runInTransaction(() => {
      this.db.connection.run(
        `INSERT INTO email_template_versions (id, template_id, version, subject_en, subject_ar, html_en, html_ar, text_en, text_ar, edited_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `etv_${crypto.randomBytes(5).toString('hex')}`,
          String(existing.id),
          Number(existing.version || 1),
          String(existing.subject_en),
          String(existing.subject_ar),
          String(existing.html_en),
          String(existing.html_ar),
          String(existing.text_en),
          String(existing.text_ar),
          actorEmail,
          now,
        ],
        'email_template_versions',
        'ARCHIVE'
      );

      this.db.connection.run(
        `UPDATE email_templates SET
          subject_en = ?, subject_ar = ?, html_en = ?, html_ar = ?, text_en = ?, text_ar = ?,
          branding_json = ?, version = ?, active = ?, updated_by = ?, updated_at = ?
         WHERE id = ?`,
        [
          patch.subjectEn ?? String(existing.subject_en),
          patch.subjectAr ?? String(existing.subject_ar),
          patch.htmlEn ?? String(existing.html_en),
          patch.htmlAr ?? String(existing.html_ar),
          patch.textEn ?? String(existing.text_en),
          patch.textAr ?? String(existing.text_ar),
          patch.brandingJson ? JSON.stringify(patch.brandingJson) : String(existing.branding_json),
          nextVersion,
          patch.active === undefined ? Number(existing.active) : patch.active ? 1 : 0,
          actorEmail,
          now,
          String(existing.id),
        ],
        'email_templates',
        'UPDATE'
      );
    });

    return this.getTemplate(templateKey);
  }

  public renderTemplate(templateKey: string, locale: 'ar' | 'en', vars: Record<string, string>) {
    const tpl = this.getTemplate(templateKey);
    if (!tpl) throw new Error(`Email template "${templateKey}" not found.`);
    const mergedVars: Record<string, string> = {
      brandName: locale === 'ar' ? 'ستراتوم كلاود' : 'Stratum Cloud',
      timestamp: new Date().toISOString(),
      supportEmail: 'support@stratum.cloud',
      ...vars,
    };
    const rawSubj = locale === 'ar' ? String(tpl.subject_ar) : String(tpl.subject_en);
    const rawHtml = locale === 'ar' ? String(tpl.html_ar) : String(tpl.html_en);
    const rawText = locale === 'ar' ? String(tpl.text_ar) : String(tpl.text_en);

    return {
      templateKey: String(tpl.template_key),
      version: Number(tpl.version),
      locale,
      subject: interpolate(rawSubj, mergedVars, false),
      html: interpolate(rawHtml, mergedVars, true),
      text: interpolate(rawText, mergedVars, false),
    };
  }

  public isSuppressed(email: string): { suppressed: boolean; reason?: string } {
    const row = this.db.connection.get<{ reason: string }>(
      'SELECT reason FROM email_suppression_list WHERE email = ?',
      [email.trim().toLowerCase()],
      'email_suppression_list'
    );
    return row ? { suppressed: true, reason: row.reason } : { suppressed: false };
  }

  public addSuppression(email: string, reason: 'hard_bounce' | 'complaint' | 'unsubscribed' | 'manual', notes = '') {
    const clean = email.trim().toLowerCase();
    const now = new Date().toISOString();
    this.db.connection.run(
      `INSERT INTO email_suppression_list (id, email, reason, notes, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET reason = excluded.reason, notes = excluded.notes`,
      [`sup_${crypto.randomBytes(5).toString('hex')}`, clean, reason, notes, now],
      'email_suppression_list',
      'UPSERT'
    );
    if (reason === 'hard_bounce' || reason === 'complaint') {
      this.db.connection.run(
        `INSERT INTO email_bounces_complaints (id, email, event_type, sub_type, diagnostic_code, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [`eb_${crypto.randomBytes(5).toString('hex')}`, clean, reason === 'complaint' ? 'complaint' : 'bounce', reason, notes, now],
        'email_bounces_complaints',
        'INSERT'
      );
    }
  }

  public async sendTemplatedEmail(params: {
    templateKey: string;
    recipientEmail: string;
    locale?: 'ar' | 'en';
    variables?: Record<string, string>;
    tenantId?: string;
    accountId?: string;
  }): Promise<{
    queueId: string;
    status: string;
    transportDetail: string;
    subject: string;
  }> {
    const cleanEmail = params.recipientEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Invalid recipient email address.');
    }

    const locale = params.locale ?? 'en';
    const rendered = this.renderTemplate(params.templateKey, locale, params.variables ?? {});
    const now = new Date().toISOString();
    const queueId = `emq_${crypto.randomBytes(6).toString('hex')}`;
    const sup = this.isSuppressed(cleanEmail);

    if (sup.suppressed) {
      this.db.connection.run(
        `INSERT INTO email_queue (id, tenant_id, account_id, template_key, recipient_email, locale, subject, html_body, text_body, status, last_error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'suppressed', ?, ?)`,
        [queueId, params.tenantId ?? 'default', params.accountId ?? 'acc_transactional', params.templateKey, cleanEmail, locale, rendered.subject, rendered.html, rendered.text, `Suppressed: ${sup.reason}`, now],
        'email_queue',
        'INSERT'
      );
      this.db.connection.run(
        `INSERT INTO email_delivery_logs (id, queue_id, recipient_email, template_key, provider_id, transport_mode, status, smtp_response, latency_ms, created_at)
         VALUES (?, ?, ?, ?, 'prov_primary_smtp', 'suppression_guard', 'suppressed', ?, 0, ?)`,
        [`edl_${crypto.randomBytes(5).toString('hex')}`, queueId, cleanEmail, params.templateKey, `Recipient suppressed (${sup.reason})`, now],
        'email_delivery_logs',
        'INSERT'
      );
      return { queueId, status: 'suppressed', transportDetail: `Blocked by suppression list (${sup.reason})`, subject: rendered.subject };
    }

    const smtpStatus = this.getSmtpTransportStatus();
    if (!smtpStatus.configured) {
      this.db.connection.run(
        `INSERT INTO email_queue (id, tenant_id, account_id, template_key, recipient_email, locale, subject, html_body, text_body, status, last_error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued_no_smtp', ?, ?)`,
        [queueId, params.tenantId ?? 'default', params.accountId ?? 'acc_transactional', params.templateKey, cleanEmail, locale, rendered.subject, rendered.html, rendered.text, smtpStatus.reason, now],
        'email_queue',
        'INSERT'
      );
      this.db.connection.run(
        `INSERT INTO email_delivery_logs (id, queue_id, recipient_email, template_key, provider_id, transport_mode, status, smtp_response, latency_ms, created_at)
         VALUES (?, ?, ?, ?, 'prov_primary_smtp', 'unconfigured', 'queued_no_smtp', ?, 0, ?)`,
        [`edl_${crypto.randomBytes(5).toString('hex')}`, queueId, cleanEmail, params.templateKey, smtpStatus.reason, now],
        'email_delivery_logs',
        'INSERT'
      );
      return { queueId, status: 'queued_no_smtp', transportDetail: smtpStatus.reason, subject: rendered.subject };
    }

    // Real TCP probe to configured SMTP relay (without fake delivery claims)
    const start = Date.now();
    const probe = await this.probeSmtpBanner(smtpStatus.host, smtpStatus.port);
    const latency = Date.now() - start;
    const status = probe.reachable ? 'queued' : 'retrying';

    this.db.connection.run(
      `INSERT INTO email_queue (id, tenant_id, account_id, template_key, recipient_email, locale, subject, html_body, text_body, status, attempts, last_error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [queueId, params.tenantId ?? 'default', params.accountId ?? 'acc_transactional', params.templateKey, cleanEmail, locale, rendered.subject, rendered.html, rendered.text, status, probe.detail, now],
      'email_queue',
      'INSERT'
    );
    this.db.connection.run(
      `INSERT INTO email_delivery_logs (id, queue_id, recipient_email, template_key, provider_id, transport_mode, status, smtp_response, latency_ms, created_at)
       VALUES (?, ?, ?, ?, 'prov_primary_smtp', 'smtp_tcp', ?, ?, ?, ?)`,
      [`edl_${crypto.randomBytes(5).toString('hex')}`, queueId, cleanEmail, params.templateKey, status, probe.detail, latency, now],
      'email_delivery_logs',
      'INSERT'
    );
    return { queueId, status, transportDetail: probe.detail, subject: rendered.subject };
  }

  public async testProviderConnectivity(providerId = 'prov_primary_smtp') {
    const smtpStatus = this.getSmtpTransportStatus();
    if (!smtpStatus.configured) {
      return { ok: false, providerId, status: 'unconfigured', message: smtpStatus.reason, latencyMs: 0 };
    }
    const start = Date.now();
    const probe = await this.probeSmtpBanner(smtpStatus.host, smtpStatus.port);
    return {
      ok: probe.reachable,
      providerId,
      status: probe.reachable ? 'configured' : 'degraded',
      message: probe.detail,
      latencyMs: Date.now() - start,
    };
  }

  private probeSmtpBanner(host: string, port: number): Promise<{ reachable: boolean; detail: string }> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (reachable: boolean, detail: string) => {
        if (settled) return;
        settled = true;
        resolve({ reachable, detail });
      };
      const socket = port === 465 ? tls.connect({ host, port, timeout: 2500 }) : net.createConnection({ host, port, timeout: 2500 });
      socket.once('data', (chunk) => {
        const banner = chunk.toString('utf8').split(/\r?\n/)[0] || 'SMTP connected';
        socket.destroy();
        done(true, `SMTP reachable: ${banner.slice(0, 120)}`);
      });
      socket.once('timeout', () => {
        socket.destroy();
        done(false, `SMTP connection timed out (${host}:${port})`);
      });
      socket.once('error', (err) => {
        socket.destroy();
        done(false, `SMTP probe error: ${err.message}`);
      });
    });
  }

  public getOverview() {
    const providers = this.db.connection.all<Record<string, unknown>>('SELECT * FROM email_providers ORDER BY is_default DESC', [], 'email_providers');
    const accounts = this.db.connection.all<Record<string, unknown>>('SELECT * FROM email_accounts ORDER BY is_default DESC', [], 'email_accounts');
    const queue = this.db.connection.all<Record<string, unknown>>('SELECT id, tenant_id, template_key, recipient_email, locale, subject, status, attempts, last_error, created_at FROM email_queue ORDER BY created_at DESC LIMIT 100', [], 'email_queue');
    const logs = this.db.connection.all<Record<string, unknown>>('SELECT * FROM email_delivery_logs ORDER BY created_at DESC LIMIT 100', [], 'email_delivery_logs');
    const suppression = this.db.connection.all<Record<string, unknown>>('SELECT * FROM email_suppression_list ORDER BY created_at DESC LIMIT 100', [], 'email_suppression_list');
    const bounces = this.db.connection.all<Record<string, unknown>>('SELECT * FROM email_bounces_complaints ORDER BY created_at DESC LIMIT 100', [], 'email_bounces_complaints');

    return {
      transport: this.getSmtpTransportStatus(),
      templateCount: this.listTemplates().length,
      providers,
      accounts,
      queue,
      logs,
      suppression,
      bounces,
    };
  }
}
