import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, AlertOctagon, AlertTriangle, Calendar, Gauge, RefreshCw, ShieldAlert, Wrench } from 'lucide-react';
import type { Locale, ServiceRuntimeStatus } from '../types.ts';
import type { OperationalMode } from '../../../core/environment/types.ts';
import { enterpriseApi, type SystemStatusPayload } from '../services/enterpriseApi.ts';

const ALL_MODES: OperationalMode[] = [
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

interface OperationsCenterPageProps {
  locale: Locale;
  services: ServiceRuntimeStatus[];
  onRefreshWorkspace: () => Promise<void>;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
  initialTab?: 'status' | 'errors_warnings' | 'performance';
}

export function OperationsCenterPage({
  locale,
  services,
  onRefreshWorkspace,
  onNotify,
  initialTab = 'status',
}: OperationsCenterPageProps) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<'status' | 'errors_warnings' | 'performance'>(initialTab);
  const [loading, setLoading] = useState(true);

  const [status, setStatus] = useState<SystemStatusPayload | null>(null);
  const [schedules, setSchedules] = useState<Array<Record<string, unknown>>>([]);
  const [modeHistory, setModeHistory] = useState<Array<Record<string, unknown>>>([]);
  const [selectedMode, setSelectedMode] = useState<OperationalMode>('READY');
  const [readOnlyFlag, setReadOnlyFlag] = useState(false);
  const [bannerEn, setBannerEn] = useState('');
  const [bannerAr, setBannerAr] = useState('');
  const [reasonEn, setReasonEn] = useState('');
  const [reasonAr, setReasonAr] = useState('');

  const [schedTitleEn, setSchedTitleEn] = useState('Scheduled Maintenance Window');
  const [schedTitleAr, setSchedTitleAr] = useState('نافذة صيانة مجدولة');
  const [schedMode, setSchedMode] = useState<OperationalMode>('MAINTENANCE');
  const [schedTimezone, setSchedTimezone] = useState('UTC');

  // Errors & Warnings strictly separated
  const [errorsList, setErrorsList] = useState<Array<Record<string, unknown>>>([]);
  const [errorsTotal, setErrorsTotal] = useState(0);
  const [includeDiag, setIncludeDiag] = useState(false);
  const [warningsList, setWarningsList] = useState<Array<Record<string, unknown>>>([]);
  const [warningsTotal, setWarningsTotal] = useState(0);

  const [newWarnTitleEn, setNewWarnTitleEn] = useState('');
  const [newWarnTitleAr, setNewWarnTitleAr] = useState('');
  const [newWarnCategory, setNewWarnCategory] = useState('configuration');
  const [newWarnSeverity, setNewWarnSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');

  // Performance & Service policies
  const [perf, setPerf] = useState<Awaited<ReturnType<typeof enterpriseApi.getPerformanceMetrics>> | null>(null);
  const [benchResult, setBenchResult] = useState<{ iterations: number; dbQueryTotalMs: number; dbP95Ms: number; dbThroughputOpsSec: number } | null>(null);
  const [selectedSvc, setSelectedSvc] = useState(services[0]?.id ?? 'database');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [st, sc, er, wr, pf] = await Promise.all([
        enterpriseApi.getSystemStatus(),
        enterpriseApi.getSystemSchedules().catch(() => ({ schedules: [], history: [] })),
        enterpriseApi.listErrors({ limit: 40 }).catch(() => ({ items: [], total: 0, includeProtectedDiagnostics: false })),
        enterpriseApi.listWarnings({ limit: 40 }).catch(() => ({ items: [], total: 0 })),
        enterpriseApi.getPerformanceMetrics().catch(() => null),
      ]);
      setStatus(st.status);
      setSelectedMode(st.status.currentMode);
      setReadOnlyFlag(st.status.readOnly);
      setBannerEn(st.status.customBannerEn);
      setBannerAr(st.status.customBannerAr);
      setSchedules(sc.schedules);
      setModeHistory(sc.history);
      setErrorsList(er.items);
      setErrorsTotal(er.total);
      setIncludeDiag(er.includeProtectedDiagnostics);
      setWarningsList(wr.items);
      setWarningsTotal(wr.total);
      setPerf(pf);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load operations state.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleModeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await enterpriseApi.setSystemMode({
        mode: selectedMode,
        readOnly: readOnlyFlag,
        customBannerEn: bannerEn,
        customBannerAr: bannerAr,
        reasonEn: reasonEn || `Mode updated to ${selectedMode}`,
        reasonAr: reasonAr || `تم التحديث إلى ${selectedMode}`,
      });
      onNotify(isAr ? 'تم تحديث وضع النظام وبثه لحظياً.' : `Operational mode set to ${selectedMode}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Mode update denied.', 'error');
    }
  };

  const handleAddSchedule = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const start = new Date(Date.now() + 3600_000).toISOString();
      const end = new Date(Date.now() + 7200_000).toISOString();
      await enterpriseApi.addSystemSchedule({
        titleEn: schedTitleEn,
        titleAr: schedTitleAr,
        mode: schedMode,
        timezone: schedTimezone,
        startsAt: start,
        endsAt: end,
      });
      onNotify(isAr ? 'تمت إضافة نافذة الصيانة المجدولة.' : 'Scheduled operational window recorded.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Schedule error.', 'error');
    }
  };

  const handleErrorWorkflow = async (id: string, nextStatus: string) => {
    try {
      await enterpriseApi.updateErrorWorkflow(id, { status: nextStatus });
      onNotify(isAr ? 'تم تحديث حالة الخطأ.' : `Error marked ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const handleWarningAction = async (id: string, action: 'acknowledge' | 'resolve' | 'escalate' | 'suppress') => {
    try {
      await enterpriseApi.warningAction(id, action);
      onNotify(isAr ? 'تم تنفيذ إجراء التحذير.' : `Warning action (${action}) completed.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Warning action failed.', 'error');
    }
  };

  const handleCreateWarning = async (e: FormEvent) => {
    e.preventDefault();
    if (!newWarnTitleEn.trim()) return;
    try {
      await enterpriseApi.createWarning({
        category: newWarnCategory,
        severity: newWarnSeverity,
        sourceService: 'monitoring',
        titleEn: newWarnTitleEn.trim(),
        titleAr: newWarnTitleAr.trim() || newWarnTitleEn.trim(),
        descriptionEn: 'Operator recorded operational warning.',
        descriptionAr: 'تحذير تشغيلي مسجل من المشغل.',
      });
      setNewWarnTitleEn('');
      setNewWarnTitleAr('');
      onNotify(isAr ? 'تم تسجيل التحذير في النظام المنفصل.' : 'Warning created in dedicated warnings store.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create warning.', 'error');
    }
  };

  const handleBenchmark = async () => {
    try {
      const res = await enterpriseApi.runBenchmark(200);
      setBenchResult(res.benchmark);
      onNotify(isAr ? 'اكتمل اختبار الأداء القياسي.' : 'SQLite micro-benchmark completed.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Benchmark denied.', 'error');
    }
  };

  const handleToggleServiceMaintenance = async (svc: ServiceRuntimeStatus) => {
    const currentlyInMaint = svc.state === 'MAINTENANCE';
    try {
      await enterpriseApi.setServiceMaintenance(
        svc.id,
        !currentlyInMaint,
        !currentlyInMaint ? 'Service-scoped maintenance activated' : 'Restored from maintenance',
        !currentlyInMaint ? 'تفعيل صيانة الخدمة' : 'إنهاء صيانة الخدمة'
      );
      onNotify(isAr ? 'تم تحديث وضع صيانة الخدمة.' : `Service ${svc.id} maintenance updated.`);
      await onRefreshWorkspace();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Maintenance toggle failed.', 'error');
    }
  };

  const handleRecoverService = async (serviceId: string) => {
    try {
      const res = await enterpriseApi.recoverService(serviceId);
      onNotify(res.detail, res.recovered ? 'success' : 'error');
      await onRefreshWorkspace();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Recovery attempt failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {isAr ? 'مركز العمليات والحالة والأخطاء والتحذيرات' : 'Operations, Operational Modes & Diagnostics Center'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'إدارة الأوضاع التشغيلية الـ 14، والفصل الصارم بين الأخطاء والتحذيرات، ومقاييس الأداء اللحظية.'
              : 'Control 14 operational modes, strictly separate errors vs warnings, and monitor real p50/p95/p99 performance.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث الكل' : 'Refresh'}</span>
        </button>
      </div>

      {/* Tab Strip */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'status', icon: Activity, labelEn: 'System Status & 14 Modes', labelAr: 'حالة النظام والأوضاع الـ 14' },
          { id: 'errors_warnings', icon: ShieldAlert, labelEn: `Errors (${errorsTotal}) & Warnings (${warningsTotal})`, labelAr: `الأخطاء (${errorsTotal}) والتحذيرات (${warningsTotal})` },
          { id: 'performance', icon: Gauge, labelEn: 'Performance & Recovery', labelAr: 'الأداء والتعافي التلقائي' },
        ].map(({ id, icon: Icon, labelEn, labelAr }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id as typeof tab)}
            className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isAr ? labelAr : labelEn}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: SYSTEM STATUS & 14 OPERATIONAL MODES */}
      {tab === 'status' && status && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{isAr ? 'الوضع التشغيلي الحالي' : 'Active Operational Mode'}</p>
                <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">{status.currentMode}</p>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums text-end">
                <span>{status.readOnly ? (isAr ? 'وضع القراءة فقط مفعّل' : 'READ-ONLY ENFORCED') : (isAr ? 'الكتابة مسموحة' : 'READ/WRITE ACTIVE')}</span>
                <span className="mx-2" aria-hidden="true">·</span>
                <span>{status.updatedBy}</span>
              </div>
            </div>

            <form onSubmit={handleModeSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {isAr ? 'اختيار الوضع التشغيلي (14 وضعاً)' : 'Target Operational Mode (14 Modes)'}
                  </label>
                  <select
                    value={selectedMode}
                    onChange={(e) => setSelectedMode(e.target.value as OperationalMode)}
                    className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
                  >
                    {ALL_MODES.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <label className="min-h-[44px] flex items-center gap-2.5 pt-5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={readOnlyFlag}
                    onChange={(e) => setReadOnlyFlag(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <span>{isAr ? 'فرض وضع القراءة فقط (منع عمليات POST/PUT/DELETE بـ HTTP 503)' : 'Enforce Read-Only Guard (Rejects mutations with HTTP 503)'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'شريط الإعلان (إنجليزي)' : 'Custom Banner (English)'}</label>
                  <input value={bannerEn} onChange={(e) => setBannerEn(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'شريط الإعلان (عربي)' : 'Custom Banner (Arabic)'}</label>
                  <input dir="rtl" value={bannerAr} onChange={(e) => setBannerAr(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'سبب التحول (EN)' : 'Reason (English)'}</label>
                  <input value={reasonEn} onChange={(e) => setReasonEn(e.target.value)} placeholder="Release window / inspection" className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'سبب التحول (AR)' : 'Reason (Arabic)'}</label>
                  <input dir="rtl" value={reasonAr} onChange={(e) => setReasonAr(e.target.value)} placeholder="نافذة إطلاق / فحص" className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
                </div>
              </div>

              <button type="submit" className="min-h-[44px] px-5 py-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
                {isAr ? 'تطبيق الوضع وبث التحديث لحظياً' : 'Apply Operational Mode & Broadcast'}
              </button>
            </form>
          </div>

          <div className="space-y-4">
            <form onSubmit={handleAddSchedule} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{isAr ? 'جدولة صيانة أو عطلة رسمية' : 'Schedule Maintenance / Holiday'}</span>
              </div>
              <input value={schedTitleEn} onChange={(e) => setSchedTitleEn(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" placeholder="Title (EN)" />
              <input dir="rtl" value={schedTitleAr} onChange={(e) => setSchedTitleAr(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs" placeholder="العنوان (AR)" />
              <div className="grid grid-cols-2 gap-2">
                <select value={schedMode} onChange={(e) => setSchedMode(e.target.value as OperationalMode)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs font-mono">
                  <option value="MAINTENANCE">MAINTENANCE</option>
                  <option value="HOLIDAY">HOLIDAY</option>
                  <option value="VACATION">VACATION</option>
                  <option value="READ_ONLY">READ_ONLY</option>
                </select>
                <input value={schedTimezone} onChange={(e) => setSchedTimezone(e.target.value)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs" placeholder="Timezone" />
              </div>
              <button type="submit" className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer">
                {isAr ? 'إضافة نافذة (+1 ساعة)' : 'Schedule (+1h Window)'}
              </button>
            </form>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {isAr ? `الجداول والسجل (${schedules.length + modeHistory.length})` : `Schedules (${schedules.length}) & Mode History`}
              </h3>
              <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                {modeHistory.slice(0, 8).map((h) => (
                  <div key={String(h.id)} className="pb-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-900 dark:text-slate-100">
                      {String(h.previous_mode)} → {String(h.new_mode)}
                    </span>
                    <span className="text-slate-500 truncate">{String(h.actor_email)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CENTRALIZED ERRORS VS SEPARATE WARNINGS */}
      {tab === 'errors_warnings' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Errors Panel */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertOctagon className="w-4 h-4 text-red-600 dark:text-red-400" />
                <h3 className="text-sm font-semibold">
                  {isAr ? 'إدارة الأخطاء المركزية' : 'Centralized Error Management'}
                </h3>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {includeDiag ? (isAr ? 'التشخيص المحمي متاح للمسؤول' : 'diagnostics:authorized') : (isAr ? 'التفاصيل التقنية محجوبة' : 'diagnostics:redacted')}
              </span>
            </div>

            {errorsList.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {isAr ? 'لا توجد أخطاء مسجلة.' : 'Zero runtime errors recorded.'}
              </p>
            ) : (
              <div className="space-y-3 max-h-[520px] overflow-y-auto">
                {errorsList.map((err) => {
                  const id = String(err.id);
                  return (
                    <div key={id} className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-red-700 dark:text-red-400">
                          {String(err.error_code)}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {String(err.severity)} · x{String(err.occurrence_count)} · {String(err.status)}
                        </span>
                      </div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {isAr ? String(err.safe_message_ar || err.title) : String(err.safe_message_en || err.title)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono truncate">
                        {String(err.service_name)} · {String(err.endpoint || 'internal')} · {String(err.correlation_id)}
                      </p>
                      {includeDiag && Boolean(err.technical_detail) && (
                        <p className="text-[11px] font-mono bg-slate-50 dark:bg-slate-950 p-2 rounded border border-slate-200 dark:border-slate-800 break-all text-slate-700 dark:text-slate-300">
                          {String(err.technical_detail)}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        {['acknowledged', 'investigating', 'resolved'].map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void handleErrorWorkflow(id, st)}
                            className="min-h-[36px] px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Separate Warnings Panel */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-semibold">
                  {isAr ? 'نظام إدارة التحذيرات المنفصل' : 'Separate Warning Management System'}
                </h3>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">{warningsTotal}</span>
            </div>

            <form onSubmit={handleCreateWarning} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                value={newWarnTitleEn}
                onChange={(e) => setNewWarnTitleEn(e.target.value)}
                placeholder={isAr ? 'عنوان التحذير EN' : 'Warning title (EN)'}
                className="sm:col-span-2 min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
              />
              <select value={newWarnCategory} onChange={(e) => setNewWarnCategory(e.target.value)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs">
                <option value="configuration">configuration</option>
                <option value="performance">performance</option>
                <option value="security">security</option>
                <option value="storage">storage</option>
                <option value="database">database</option>
                <option value="expiration">expiration</option>
                <option value="gdpr_compliance">gdpr_compliance</option>
              </select>
              <select value={newWarnSeverity} onChange={(e) => setNewWarnSeverity(e.target.value as typeof newWarnSeverity)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs">
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
                <option value="critical">critical</option>
              </select>
              <input
                dir="rtl"
                value={newWarnTitleAr}
                onChange={(e) => setNewWarnTitleAr(e.target.value)}
                placeholder="عنوان التحذير بالعربية (اختياري)"
                className="sm:col-span-3 min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs"
              />
              <button type="submit" className="min-h-[44px] rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium px-3 cursor-pointer">
                {isAr ? 'تسجيل تحذير' : 'Add Warning'}
              </button>
            </form>

            {warningsList.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                {isAr ? 'لا توجد تحذيرات نشطة.' : 'Zero operational warnings.'}
              </p>
            ) : (
              <div className="space-y-3 max-h-[440px] overflow-y-auto">
                {warningsList.map((w) => {
                  const id = String(w.id);
                  return (
                    <div key={id} className="rounded-md border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                          {String(w.warning_code)}
                        </span>
                        <span className="text-slate-500">
                          {String(w.category)} · {String(w.severity)} · {String(w.status)}
                        </span>
                      </div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {isAr ? String(w.title_ar || w.title_en) : String(w.title_en)}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {(['acknowledge', 'resolve', 'escalate', 'suppress'] as const).map((act) => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => void handleWarningAction(id, act)}
                            className="min-h-[36px] px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PERFORMANCE METRICS & PER-SERVICE MAINTENANCE / AUTO-RECOVERY */}
      {tab === 'performance' && (
        <div className="space-y-6">
          {perf && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { labelEn: 'API p95 / p99 (ms)', labelAr: 'زمن الاستجابة p95 / p99', val: `${perf.api.p95LatencyMs} / ${perf.api.p99LatencyMs} ms` },
                { labelEn: 'DB Avg Latency', labelAr: 'متوسط استجابة SQLite', val: `${perf.database.avgLatencyMs} ms` },
                { labelEn: 'Live WebSockets', labelAr: 'اتصالات WebSocket الحية', val: `${perf.websocket.connectedClients} (${perf.websocket.authenticatedClients} auth)` },
                { labelEn: 'Heap Memory RSS', labelAr: 'الذاكرة المستخدمة', val: `${perf.memoryMb.heapUsed} / ${perf.memoryMb.rss} MB` },
              ].map((card) => (
                <div key={card.labelEn} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{isAr ? card.labelAr : card.labelEn}</p>
                  <p className="text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{card.val}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{isAr ? 'اختبار الأداء القياسي لقاعدة SQLite' : 'SQLite Engine Micro-Benchmark'}</h3>
                <button type="button" onClick={() => void handleBenchmark()} className="min-h-[44px] px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
                  {isAr ? 'تشغيل 200 استعلام' : 'Run 200-Query Benchmark'}
                </button>
              </div>
              {benchResult && (
                <div className="grid grid-cols-3 gap-3 text-xs tabular-nums pt-2">
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">{isAr ? 'الوقت الكلي' : 'Total Time'}</span>
                    <span className="font-semibold text-sm">{benchResult.dbQueryTotalMs} ms</span>
                  </div>
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">p95</span>
                    <span className="font-semibold text-sm">{benchResult.dbP95Ms} ms</span>
                  </div>
                  <div className="p-3 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">{isAr ? 'الإنتاجية' : 'Throughput'}</span>
                    <span className="font-semibold text-sm">{benchResult.dbThroughputOpsSec} ops/s</span>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm font-semibold">{isAr ? 'صيانة كل خدمة والتعافي التلقائي' : 'Per-Service Maintenance & Auto-Recovery'}</h3>
              </div>

              <select
                value={selectedSvc}
                onChange={(e) => setSelectedSvc(e.target.value)}
                className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.categoryNumber}. {isAr ? s.nameAr : s.name} ({s.state})
                  </option>
                ))}
              </select>

              {(() => {
                const svc = services.find((s) => s.id === selectedSvc);
                if (!svc) return null;
                return (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => void handleToggleServiceMaintenance(svc)}
                      className="min-h-[44px] px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
                    >
                      {isAr ? 'تبديل وضع صيانة الخدمة' : 'Toggle Service Maintenance'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRecoverService(svc.id)}
                      className="min-h-[44px] px-4 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
                    >
                      {isAr ? 'تشغيل التعافي التلقائي الآن' : 'Execute Auto-Recovery Policy'}
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
