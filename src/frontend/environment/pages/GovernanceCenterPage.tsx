import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Database, Download, FileSpreadsheet, FileText, KeyRound, Lock, RefreshCw, Scale, ShieldCheck, Smartphone } from 'lucide-react';
import type { Locale } from '../types.ts';
import type { AccessRole } from '../../../core/environment/types.ts';
import { enterpriseApi } from '../services/enterpriseApi.ts';
import { EnterpriseCrudView, type CrudResourceName } from '../components/EnterpriseCrudView.tsx';

interface GovernanceCenterPageProps {
  locale: Locale;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
  onSignedOutAll?: () => void;
}

const TEN_ROLES: AccessRole[] = [
  'super_admin',
  'admin',
  'manager',
  'operator',
  'developer',
  'auditor',
  'accountant',
  'support',
  'viewer',
  'user',
];

const CRUD_CONFIGS: Record<
  CrudResourceName,
  { labelEn: string; labelAr: string; fields: Array<{ key: string; labelEn: string; labelAr: string; type?: 'text' | 'select'; options?: string[] }> }
> = {
  users: {
    labelEn: 'Users Directory',
    labelAr: 'دليل المستخدمين',
    fields: [
      { key: 'name', labelEn: 'Full Name', labelAr: 'الاسم الكامل' },
      { key: 'primary_role', labelEn: 'Role', labelAr: 'الدور', type: 'select', options: TEN_ROLES },
      { key: 'status', labelEn: 'Status', labelAr: 'الحالة', type: 'select', options: ['active', 'locked', 'suspended'] },
    ],
  },
  tenants: {
    labelEn: 'Tenants',
    labelAr: 'المستأجرون',
    fields: [
      { key: 'name', labelEn: 'Name (EN)', labelAr: 'الاسم (EN)' },
      { key: 'name_ar', labelEn: 'Name (AR)', labelAr: 'الاسم (AR)' },
      { key: 'plan', labelEn: 'Plan', labelAr: 'الخطة', type: 'select', options: ['standard', 'pro', 'enterprise'] },
      { key: 'status', labelEn: 'Status', labelAr: 'الحالة', type: 'select', options: ['active', 'suspended', 'archived'] },
    ],
  },
  notifications: {
    labelEn: 'Notifications',
    labelAr: 'الإشعارات',
    fields: [{ key: 'read_status', labelEn: 'Read Status (0/1)', labelAr: 'حالة القراءة', type: 'select', options: ['0', '1'] }],
  },
  warnings: {
    labelEn: 'Warnings',
    labelAr: 'التحذيرات',
    fields: [{ key: 'status', labelEn: 'Status', labelAr: 'الحالة', type: 'select', options: ['active', 'acknowledged', 'resolved', 'suppressed'] }],
  },
  gdpr_requests: {
    labelEn: 'GDPR Requests',
    labelAr: 'طلبات الخصوصية GDPR',
    fields: [
      { key: 'status', labelEn: 'Status', labelAr: 'الحالة', type: 'select', options: ['submitted', 'in_review', 'completed', 'rejected'] },
      { key: 'resolution_summary', labelEn: 'Resolution Notes', labelAr: 'ملخص المعالجة' },
    ],
  },
  report_templates: {
    labelEn: 'Report Templates',
    labelAr: 'قوالب التقارير',
    fields: [
      { key: 'name_en', labelEn: 'Name (EN)', labelAr: 'الاسم (EN)' },
      { key: 'name_ar', labelEn: 'Name (AR)', labelAr: 'الاسم (AR)' },
    ],
  },
  invoice_templates: {
    labelEn: 'Invoice Templates',
    labelAr: 'قوالب الفواتير',
    fields: [
      { key: 'company_name_en', labelEn: 'Company (EN)', labelAr: 'الشركة (EN)' },
      { key: 'company_name_ar', labelEn: 'Company (AR)', labelAr: 'الشركة (AR)' },
    ],
  },
};

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function GovernanceCenterPage({ locale, onNotify, onSignedOutAll }: GovernanceCenterPageProps) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<'billing_reports' | 'sessions_mfa' | 'rbac_routes' | 'gdpr' | 'crud'>('billing_reports');
  const [loading, setLoading] = useState(true);

  // Invoices & Reports
  const [invoices, setInvoices] = useState<Array<Record<string, unknown>>>([]);
  const [invoiceDesc, setInvoiceDesc] = useState('Enterprise Cloud Cluster');
  const [invoicePriceUsd, setInvoicePriceUsd] = useState('250');
  const [invoiceQty, setInvoiceQty] = useState('1');
  const [invoiceTaxRate, setInvoiceTaxRate] = useState('15');
  const [invoicePreviewUrl, setInvoicePreviewUrl] = useState<string | null>(null);

  const [reportTemplates, setReportTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [selectedReportSource, setSelectedReportSource] = useState('services');
  const [reportOutput, setReportOutput] = useState<{ rowCount: number; columns: string[]; rows: Array<Record<string, unknown>> } | null>(null);

  // Sessions, Devices & MFA
  const [sessions, setSessions] = useState<Array<Record<string, unknown>>>([]);
  const [devices, setDevices] = useState<Array<Record<string, unknown>>>([]);
  const [mfaEnrollment, setMfaEnrollment] = useState<{ secret: string; otpauthUrl: string; recoveryCodes: string[] } | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // RBAC & Dashboard Routes
  const [rbacOverview, setRbacOverview] = useState<Awaited<ReturnType<typeof enterpriseApi.getRbacOverview>> | null>(null);
  const [simRole, setSimRole] = useState<AccessRole>('accountant');
  const [simResource, setSimResource] = useState('invoices');
  const [simAction, setSimAction] = useState('read');
  const [simResult, setSimResult] = useState<{ allowed: boolean; reason: string } | null>(null);
  const [routeEdits, setRouteEdits] = useState<Record<string, string>>({});

  // GDPR & Privacy
  const [privacyOverview, setPrivacyOverview] = useState<Awaited<ReturnType<typeof enterpriseApi.getPrivacyOverview>> | null>(null);
  const [dsrEmail, setDsrEmail] = useState('');
  const [dsrType, setDsrType] = useState<'access' | 'portability' | 'erasure'>('portability');
  const [exportedBundleJson, setExportedBundleJson] = useState<string | null>(null);
  const [breachTitleEn, setBreachTitleEn] = useState('');

  // Reusable CRUD Explorer
  const [crudResource, setCrudResource] = useState<CrudResourceName>('users');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [inv, rep, ses, rbac, prv] = await Promise.all([
        enterpriseApi.listInvoices().catch(() => ({ items: [], total: 0 })),
        enterpriseApi.getReportTemplates().catch(() => ({ templates: [], executions: [] })),
        enterpriseApi.listSessionsAndDevices().catch(() => ({ sessions: [], devices: [] })),
        enterpriseApi.getRbacOverview().catch(() => null),
        enterpriseApi.getPrivacyOverview().catch(() => null),
      ]);
      setInvoices(inv.items);
      setReportTemplates(rep.templates);
      setSessions(ses.sessions);
      setDevices(ses.devices);
      setRbacOverview(rbac);
      if (rbac) {
        const edits: Record<string, string> = {};
        for (const r of rbac.dashboardRoutes) {
          edits[String(r.role_id)] = String(r.route_path);
        }
        setRouteEdits(edits);
      }
      setPrivacyOverview(prv);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load governance console.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateInvoice = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const unitCents = Math.max(100, Math.round(Number(invoicePriceUsd || 0) * 100));
      await enterpriseApi.createInvoice({
        currency: 'USD',
        status: 'issued',
        items: [
          {
            descriptionEn: invoiceDesc,
            descriptionAr: invoiceDesc,
            quantity: Math.max(1, Number(invoiceQty || 1)),
            unitPriceCents: unitCents,
            taxRate: Math.max(0, Number(invoiceTaxRate || 0)),
          },
        ],
      });
      onNotify(isAr ? 'تم إصدار الفاتورة وحساب الضريبة على الخادم.' : 'Invoice issued with server-computed tax totals.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invoice creation failed.', 'error');
    }
  };

  const handleDownloadInvoice = async (id: string, format: 'html' | 'pdf') => {
    try {
      const res = await enterpriseApi.downloadInvoice(id, format, locale);
      if (format === 'html') {
        setInvoicePreviewUrl(res.blobUrl);
      } else {
        const a = document.createElement('a');
        a.href = res.blobUrl;
        a.download = res.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Download failed.', 'error');
    }
  };

  const handleRunReport = async (format: 'json' | 'csv' | 'excel_xls' | 'html_pdf') => {
    try {
      const res = await enterpriseApi.runReport({
        dataSource: selectedReportSource,
        format,
        limit: 100,
        locale,
      });
      setReportOutput({ rowCount: res.rowCount, columns: res.columns, rows: res.rows.slice(0, 12) });
      if (format !== 'json') {
        triggerDownload(res.body, res.filename, res.contentType);
      }
      onNotify(isAr ? `تم إنشاء التقرير (${res.rowCount} سجل).` : `Generated ${selectedReportSource} report (${res.rowCount} rows).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Report execution denied.', 'error');
    }
  };

  const handleEnrollMfa = async () => {
    try {
      const enrolled = await enterpriseApi.enrollMfa();
      setMfaEnrollment(enrolled);
      onNotify(isAr ? 'تم توليد مفتاح TOTP ورموز الاسترداد.' : 'TOTP secret & backup codes generated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'MFA enrollment error.', 'error');
    }
  };

  const handleVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await enterpriseApi.verifyMfa(mfaCode.trim());
      setMfaCode('');
      onNotify(isAr ? 'تم تفعيل المصادقة الثنائية بنجاح.' : 'TOTP MFA verified and enabled on account.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid TOTP code.', 'error');
    }
  };

  const handleRevokeAllSessions = async () => {
    try {
      const res = await enterpriseApi.revokeAllSessions();
      onNotify(isAr ? `تم إنهاء ${res.revokedCount} جلسة نشطة.` : `Revoked ${res.revokedCount} session(s) remotely.`);
      onSignedOutAll?.();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Revoke failed.', 'error');
    }
  };

  const handleSaveDashboardRoute = async (role: AccessRole) => {
    try {
      await enterpriseApi.updateDashboardRoute(role, { routePath: routeEdits[role] || '/admin' });
      onNotify(isAr ? 'تم تحديث مسار التوجيه الآمن.' : `Updated dashboard route for ${role}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Route update rejected.', 'error');
    }
  };

  const handleSimulateRbac = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await enterpriseApi.testRbacAccess({ role: simRole, resource: simResource, action: simAction });
      setSimResult({ allowed: res.allowed, reason: res.reason });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Simulation failed.', 'error');
    }
  };

  const handleSubmitDsr = async (e: FormEvent) => {
    e.preventDefault();
    if (!dsrEmail.trim()) return;
    try {
      await enterpriseApi.createSubjectRequest({ subjectEmail: dsrEmail.trim(), requestType: dsrType });
      setDsrEmail('');
      onNotify(isAr ? 'تم تسجيل طلب صاحب البيانات GDPR.' : 'GDPR Data Subject Request recorded.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'DSR creation failed.', 'error');
    }
  };

  const handleProcessDsr = async (id: string, action: 'complete' | 'reject') => {
    try {
      const res = await enterpriseApi.processSubjectRequest(id, action);
      if (res.portabilityBundle) {
        setExportedBundleJson(JSON.stringify(res.portabilityBundle, null, 2));
      }
      onNotify(isAr ? 'تم تنفيذ طلب الخصوصية.' : `DSR ${action}d cleanly.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Processing failed.', 'error');
    }
  };

  const handleReportBreach = async (e: FormEvent) => {
    e.preventDefault();
    if (!breachTitleEn.trim()) return;
    try {
      await enterpriseApi.reportPrivacyBreach({
        titleEn: breachTitleEn.trim(),
        titleAr: breachTitleEn.trim(),
        severity: 'high',
        affectedRecordsEstimate: 12,
        authorityNotificationRequired: true,
      });
      setBreachTitleEn('');
      onNotify(isAr ? 'تم تسجيل حادث الخصوصية وفق المادة 33.' : 'Breach incident logged under GDPR Art. 33.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Breach report failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {isAr ? 'الحوكمة والفوترة والتقارير والصلاحيات والخصوصية' : 'Governance, Invoices, Reports, MFA, RBAC & GDPR'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'فواتير PDF، 19 مصدر تقارير، جلسات وأجهزة ومصادقة TOTP، صلاحيات 10 أدوار، وامتثال GDPR.'
              : 'PDF invoices, 19 SQLite report sources, TOTP MFA & remote logout, 10-role RBAC, GDPR workflows, and enterprise CRUD.'}
          </p>
        </div>
        <button type="button" onClick={() => void loadAll()} className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'billing_reports', icon: FileSpreadsheet, labelEn: 'Invoices & 19 Reports', labelAr: 'الفواتير و19 تقريراً' },
          { id: 'sessions_mfa', icon: KeyRound, labelEn: 'Sessions, Devices & TOTP MFA', labelAr: 'الجلسات والأجهزة وTOTP' },
          { id: 'rbac_routes', icon: Lock, labelEn: '10-Role RBAC & Routes', labelAr: 'الصلاحيات والمسارات' },
          { id: 'gdpr', icon: Scale, labelEn: 'GDPR & Privacy', labelAr: 'الخصوصية GDPR' },
          { id: 'crud', icon: Database, labelEn: 'CRUD Explorer', labelAr: 'مستكشف CRUD' },
        ].map(({ id, icon: Icon, labelEn, labelAr }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as typeof tab)}
            className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md cursor-pointer ${
              tab === id ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{isAr ? labelAr : labelEn}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: INVOICES (PDF/HTML) & REPORTS (19 SOURCES) */}
      {tab === 'billing_reports' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold">{isAr ? 'مولد الفواتير (حساب خادمي + PDF حقيقي)' : 'Invoice Engine (Server Totals & Binary PDF)'}</h3>
            </div>

            <form onSubmit={handleCreateInvoice} className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <input value={invoiceDesc} onChange={(e) => setInvoiceDesc(e.target.value)} className="col-span-2 min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3" placeholder="Item description" />
              <input type="number" min="1" value={invoiceQty} onChange={(e) => setInvoiceQty(e.target.value)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 tabular-nums" placeholder="Qty" />
              <input type="number" min="1" value={invoicePriceUsd} onChange={(e) => setInvoicePriceUsd(e.target.value)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 tabular-nums" placeholder="USD" />
              <input type="number" min="0" max="100" value={invoiceTaxRate} onChange={(e) => setInvoiceTaxRate(e.target.value)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 tabular-nums" placeholder="Tax %" />
              <button type="submit" className="col-span-3 min-h-[44px] rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer">
                {isAr ? 'إصدار الفاتورة وحساب الإجمالي على الخادم' : 'Issue Invoice (Trusted Backend Totals)'}
              </button>
            </form>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {invoices.map((inv) => {
                const id = String(inv.id);
                return (
                  <div key={id} className="rounded border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-semibold">{String(inv.invoice_number)}</span>
                      <span className="mx-2 text-slate-400">·</span>
                      <span className="tabular-nums font-medium">
                        ${(Number(inv.amount_cents || 0) / 100).toFixed(2)} {String(inv.currency)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void handleDownloadInvoice(id, 'html')} className="min-h-[36px] px-2.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer">
                        HTML
                      </button>
                      <button type="button" onClick={() => void handleDownloadInvoice(id, 'pdf')} className="min-h-[36px] inline-flex items-center gap-1 px-2.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 cursor-pointer">
                        <Download className="w-3 h-3" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {invoicePreviewUrl && (
              <iframe title="Invoice Preview" src={invoicePreviewUrl} className="w-full h-64 rounded border border-slate-200 dark:border-slate-800 bg-white" />
            )}
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-semibold">{isAr ? `تقارير SQLite المباشرة (${reportTemplates.length} مصدراً)` : `Live SQLite Reports (${reportTemplates.length} Sources)`}</h3>
            </div>

            <select value={selectedReportSource} onChange={(e) => setSelectedReportSource(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm">
              {reportTemplates.map((tpl) => {
                const src = String(tpl.data_source);
                return (
                  <option key={src} value={src}>
                    {src} — {isAr ? String(tpl.name_ar) : String(tpl.name_en)}
                  </option>
                );
              })}
            </select>

            <div className="flex flex-wrap gap-2">
              {(['json', 'csv', 'excel_xls', 'html_pdf'] as const).map((fmt) => (
                <button key={fmt} type="button" onClick={() => void handleRunReport(fmt)} className="min-h-[44px] px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-mono cursor-pointer">
                  {fmt === 'json' ? 'Preview JSON' : `Export ${fmt.toUpperCase()}`}
                </button>
              ))}
            </div>

            {reportOutput && (
              <div className="overflow-x-auto rounded border border-slate-200 dark:border-slate-800 max-h-72">
                <table className="w-full text-[11px] text-start">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {reportOutput.columns.slice(0, 5).map((col) => (
                        <th key={col} className="px-3 py-2 font-mono text-start">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {reportOutput.rows.map((r, idx) => (
                      <tr key={idx}>
                        {reportOutput.columns.slice(0, 5).map((col) => (
                          <td key={col} className="px-3 py-2 truncate max-w-[140px] tabular-nums">{String(r[col] ?? '—')}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SESSIONS, PRIVACY-CONSCIOUS DEVICES & TOTP MFA */}
      {tab === 'sessions_mfa' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold">{isAr ? 'المصادقة الثنائية TOTP MFA' : 'Two-Factor Authentication (TOTP)'}</h3>
            </div>
            <p className="text-xs text-slate-500">
              {isAr
                ? 'فعّل تطبيقات المصادقة القياسية RFC 6238 واحصل على رموز استرداد.'
                : 'Enroll RFC 6238 TOTP authenticator apps with single-use backup recovery codes.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleEnrollMfa()} className="min-h-[44px] px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
                {isAr ? 'توليد مفتاح MFA' : 'Enroll TOTP'}
              </button>
              <button type="button" onClick={() => void enterpriseApi.disableMfa().then(() => onNotify('MFA disabled.'))} className="min-h-[44px] px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs cursor-pointer">
                {isAr ? 'تعطيل MFA' : 'Disable MFA'}
              </button>
            </div>

            {mfaEnrollment && (
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2 text-xs">
                <p className="font-mono break-all text-[11px]">Secret: {mfaEnrollment.secret}</p>
                <p className="font-mono text-[11px] text-slate-500">Backup codes: {mfaEnrollment.recoveryCodes.join(' · ')}</p>
                <form onSubmit={handleVerifyMfa} className="flex gap-2 pt-1">
                  <input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="6-digit code" className="flex-1 min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono" />
                  <button type="submit" className="min-h-[44px] px-3 rounded bg-emerald-600 text-white font-medium cursor-pointer">Verify</button>
                </form>
              </div>
            )}
          </div>

          <div className="xl:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm font-semibold">{isAr ? `الجلسات (${sessions.length}) والأجهزة (${devices.length})` : `Active Sessions (${sessions.length}) & Recognized Devices (${devices.length})`}</h3>
              </div>
              <button type="button" onClick={() => void handleRevokeAllSessions()} className="min-h-[44px] px-4 py-2 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs font-medium cursor-pointer">
                {isAr ? 'تسجيل خروج من كل الجلسات' : 'Remote Logout All Sessions'}
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {devices.map((d) => {
                const did = String(d.id);
                return (
                  <div key={did} className="rounded border border-slate-200 dark:border-slate-800 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-medium">{String(d.device_name)} · {String(d.browser_family)} / {String(d.os_family)}</p>
                      <p className="text-[11px] font-mono text-slate-500">IP: {String(d.last_ip_masked || 'masked')} · Status: {String(d.status)}</p>
                    </div>
                    {String(d.status) === 'active' && (
                      <button type="button" onClick={() => void enterpriseApi.revokeDevice(did).then(loadAll)} className="min-h-[36px] px-3 rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 cursor-pointer">
                        {isAr ? 'إلغاء الجهاز' : 'Revoke'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: 10-ROLE RBAC & DASHBOARD ROUTES */}
      {tab === 'rbac_routes' && rbacOverview && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold">{isAr ? 'سجل مسارات لوحات التحكم حسب الدور (10 أدوار)' : 'Configurable Dashboard Route Registry (10 Roles)'}</h3>
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {rbacOverview.dashboardRoutes.map((r) => {
                const role = String(r.role_id) as AccessRole;
                return (
                  <div key={role} className="flex items-center gap-2">
                    <span className="w-28 font-mono font-medium shrink-0">{role}</span>
                    <input
                      dir="ltr"
                      value={routeEdits[role] ?? String(r.route_path)}
                      onChange={(e) => setRouteEdits((prev) => ({ ...prev, [role]: e.target.value }))}
                      className="flex-1 min-h-[40px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono"
                    />
                    <button type="button" onClick={() => void handleSaveDashboardRoute(role)} className="min-h-[40px] px-3 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">
                      {isAr ? 'حفظ' : 'Save'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold">{isAr ? 'محاكي اختبار الصلاحيات وسجل المحاولات المرفوضة' : 'Live RBAC Simulator & Unauthorized Attempts'}</h3>
            <form onSubmit={handleSimulateRbac} className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <select value={simRole} onChange={(e) => setSimRole(e.target.value as AccessRole)} className="min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 font-mono">
                {TEN_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <input value={simResource} onChange={(e) => setSimResource(e.target.value)} className="min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono" placeholder="resource" />
              <select value={simAction} onChange={(e) => setSimAction(e.target.value)} className="min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 font-mono">
                <option value="read">read</option>
                <option value="write">write</option>
                <option value="delete">delete</option>
                <option value="execute">execute</option>
                <option value="export">export</option>
              </select>
              <button type="submit" className="sm:col-span-3 min-h-[44px] rounded bg-blue-600 text-white font-medium cursor-pointer">
                {isAr ? 'محاكاة التحقق الفعلي' : 'Simulate Access Evaluation'}
              </button>
            </form>
            {simResult && (
              <div className={`rounded border p-3 text-xs ${simResult.allowed ? 'border-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300' : 'border-red-300 bg-red-50/40 dark:bg-red-950/20 text-red-700 dark:text-red-300'}`}>
                <strong>{simResult.allowed ? 'ALLOWED' : 'DENIED'}</strong> — {simResult.reason}
              </div>
            )}
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px] font-mono text-slate-500">
              {rbacOverview.unauthorizedAttempts.slice(0, 8).map((u) => (
                <div key={String(u.id)} className="border-b border-slate-100 dark:border-slate-800 py-1">
                  {String(u.actor_email)} ({String(u.actor_role)}) denied {String(u.permission_or_resource)}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GDPR & PRIVACY COMPLIANCE */}
      {tab === 'gdpr' && privacyOverview && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold">{isAr ? 'طلبات أصحاب البيانات (DSR) والتصدير/المحو' : 'Data Subject Requests (Portability & Erasure)'}</h3>
            <form onSubmit={handleSubmitDsr} className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <input type="email" required value={dsrEmail} onChange={(e) => setDsrEmail(e.target.value)} placeholder="subject@domain.com" className="sm:col-span-2 min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono" />
              <select value={dsrType} onChange={(e) => setDsrType(e.target.value as typeof dsrType)} className="min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2">
                <option value="portability">portability</option>
                <option value="access">access</option>
                <option value="erasure">erasure</option>
              </select>
              <button type="submit" className="sm:col-span-3 min-h-[44px] rounded bg-blue-600 text-white font-medium cursor-pointer">
                {isAr ? 'تقديم طلب GDPR' : 'Submit GDPR Subject Request'}
              </button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
              {privacyOverview.subjectRequests.map((req) => {
                const id = String(req.id);
                return (
                  <div key={id} className="rounded border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold">{String(req.subject_email)}</span>
                      <p className="text-[11px] text-slate-500">{String(req.request_type)} · {String(req.status)}</p>
                    </div>
                    {String(req.status) !== 'completed' && String(req.status) !== 'rejected' && (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => void handleProcessDsr(id, 'complete')} className="min-h-[36px] px-3 rounded bg-emerald-600 text-white cursor-pointer">Complete</button>
                        <button type="button" onClick={() => void handleProcessDsr(id, 'reject')} className="min-h-[36px] px-3 rounded border border-slate-300 dark:border-slate-700 cursor-pointer">Reject</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {exportedBundleJson && (
              <pre className="text-[11px] font-mono bg-slate-950 text-slate-100 p-3 rounded overflow-x-auto max-h-48">{exportedBundleJson}</pre>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-sm font-semibold">{isAr ? 'سجل المعالجة وسياسات الاحتفاظ وإبلاغ الحوادث' : 'Data Inventory, Retention Policies & Breach Register'}</h3>
            <div className="space-y-2 text-xs max-h-48 overflow-y-auto">
              {privacyOverview.inventory.map((item) => (
                <div key={String(item.id)} className="border-b border-slate-100 dark:border-slate-800 pb-2 flex items-center justify-between gap-2">
                  <span className="font-medium">{String(item.data_category)}</span>
                  <span className="font-mono text-slate-500">{String(item.lawful_basis)} · {String(item.retention_days)}d</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleReportBreach} className="flex gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
              <input value={breachTitleEn} onChange={(e) => setBreachTitleEn(e.target.value)} placeholder={isAr ? 'تسجيل حادث خصوصية...' : 'Log Art. 33 breach incident...'} className="flex-1 min-h-[44px] rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3" />
              <button type="submit" className="min-h-[44px] px-4 rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 font-medium cursor-pointer">
                {isAr ? 'تسجيل' : 'Log Incident'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 5: REUSABLE ENTERPRISE CRUD EXPLORER */}
      {tab === 'crud' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CRUD_CONFIGS) as CrudResourceName[]).map((resName) => (
              <button
                key={resName}
                type="button"
                onClick={() => setCrudResource(resName)}
                className={`min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-md cursor-pointer ${
                  crudResource === resName
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
                }`}
              >
                {isAr ? CRUD_CONFIGS[resName].labelAr : CRUD_CONFIGS[resName].labelEn}
              </button>
            ))}
          </div>

          <EnterpriseCrudView
            resource={crudResource}
            locale={locale}
            editableFields={CRUD_CONFIGS[crudResource].fields}
            onNotify={onNotify}
          />
        </div>
      )}
    </div>
  );
}
