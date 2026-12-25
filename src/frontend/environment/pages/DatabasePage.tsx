import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
  HardDriveDownload,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Table2,
  Trash2,
} from 'lucide-react';
import { emsApi } from '../services/emsApi.ts';
import type { Locale } from '../types.ts';

interface DatabasePageProps {
  locale: Locale;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

type DbTab = 'health' | 'schema' | 'tenants' | 'backups';

type EngineHealth = Awaited<ReturnType<typeof emsApi.getDbEngineHealth>>;
type EnginePerf = Awaited<ReturnType<typeof emsApi.getDbPerformance>>;
type SchemaResponse = Awaited<ReturnType<typeof emsApi.getDbSchema>>;
type TableInspectResponse = Awaited<ReturnType<typeof emsApi.inspectDbTable>>;
type BackupItem = Awaited<ReturnType<typeof emsApi.listDbBackups>>['backups'][number];
type RecoveryLogItem = Awaited<ReturnType<typeof emsApi.getDbRecoveryLogs>>['logs'][number];
type MigrationStatus = Awaited<ReturnType<typeof emsApi.getDbMigrationStatus>>;
type TenantsData = Awaited<ReturnType<typeof emsApi.listTenants>>;

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DatabasePage({ locale, onNotify }: DatabasePageProps) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<DbTab>('health');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [health, setHealth] = useState<EngineHealth | null>(null);
  const [perf, setPerf] = useState<EnginePerf | null>(null);
  const [schema, setSchema] = useState<SchemaResponse | null>(null);
  const [migrations, setMigrations] = useState<MigrationStatus | null>(null);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLogItem[]>([]);
  const [tenantsData, setTenantsData] = useState<TenantsData>({ tenants: [], organizations: [] });

  // Schema & table inspector state
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [selectedTable, setSelectedTable] = useState<string>('pages');
  const [tableSearch, setTableSearch] = useState('');
  const [tablePage, setTablePage] = useState(1);
  const [tableRows, setTableRows] = useState<TableInspectResponse | null>(null);
  const [tableLoading, setTableLoading] = useState(false);

  // Tenant creation form
  const [newTenant, setNewTenant] = useState({ slug: '', name: '', nameAr: '', plan: 'enterprise' });
  const [backupReason, setBackupReason] = useState('');
  const [integrityResult, setIntegrityResult] = useState<{
    ok: boolean;
    quickCheck: string[];
    foreignKeyViolations: number;
    checkedAt: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, p, s, m, b, r, tn] = await Promise.all([
        emsApi.getDbEngineHealth(false),
        emsApi.getDbPerformance(),
        emsApi.getDbSchema(),
        emsApi.getDbMigrationStatus(),
        emsApi.listDbBackups(),
        emsApi.getDbRecoveryLogs(),
        emsApi.listTenants(),
      ]);
      setHealth(h);
      setPerf(p);
      setSchema(s);
      setMigrations(m);
      setBackups(b.backups);
      setRecoveryLogs(r.logs);
      setTenantsData(tn);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load SQLite engine telemetry.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loadTablePreview = useCallback(
    async (tableName: string, pageNum: number, searchStr: string) => {
      if (!tableName) return;
      setTableLoading(true);
      try {
        const res = await emsApi.inspectDbTable(tableName, {
          page: pageNum,
          pageSize: 15,
          search: searchStr.trim() || undefined,
          sortOrder: 'DESC',
        });
        setTableRows(res);
      } catch (err) {
        setTableRows(null);
        onNotify(err instanceof Error ? err.message : 'Failed to inspect table.', 'error');
      } finally {
        setTableLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    if (tab === 'schema' && selectedTable) {
      void loadTablePreview(selectedTable, tablePage, tableSearch);
    }
  }, [tab, selectedTable, tablePage, tableSearch, loadTablePreview]);

  const domains = useMemo(() => {
    const set = new Set<string>();
    for (const tbl of schema?.tables ?? []) {
      set.add(tbl.domain);
    }
    return ['all', ...Array.from(set)];
  }, [schema]);

  const visibleTables = useMemo(() => {
    const list = schema?.tables ?? [];
    if (domainFilter === 'all') return list;
    return list.filter((t) => t.domain === domainFilter);
  }, [schema, domainFilter]);

  const handleIntegrityCheck = async () => {
    setBusyAction('integrity');
    try {
      const report = await emsApi.runDbIntegrityCheck();
      setIntegrityResult(report);
      onNotify(
        report.ok
          ? isAr
            ? 'نجح فحص سلامة SQLite والمفاتيح الأجنبية.'
            : 'SQLite integrity & foreign key check passed.'
          : isAr
            ? 'تم رصد ملاحظات في فحص السلامة.'
            : 'Integrity findings detected.',
        report.ok ? 'success' : 'error'
      );
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Integrity check failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckpoint = async () => {
    setBusyAction('checkpoint');
    try {
      await emsApi.checkpointDbWal();
      onNotify(isAr ? 'تم تفريغ سجل WAL بأمان.' : 'WAL journal checkpointed and truncated.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'WAL checkpoint failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateBackup = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction('backup-create');
    try {
      const res = await emsApi.createDbBackup(backupReason.trim() || 'Manual SQLite snapshot');
      setBackupReason('');
      onNotify(
        isAr
          ? `تم إنشاء نسخة احتياطية (${res.backup.fileName})`
          : `Created SQLite backup ${res.backup.fileName}`
      );
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup creation failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyBackup = async (id: string) => {
    setBusyAction(`verify-${id}`);
    try {
      const res = await emsApi.verifyDbBackup(id);
      onNotify(
        res.valid
          ? isAr
            ? 'البصمة وسلامة ملف SQLite متطابقتان.'
            : 'SHA-256 checksum & SQLite header verified.'
          : isAr
            ? 'فشل التحقق من النسخة الاحتياطية.'
            : 'Backup integrity check failed.',
        res.valid ? 'success' : 'error'
      );
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Verification failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreBackup = async (id: string) => {
    setBusyAction(`restore-${id}`);
    try {
      const outcome = await emsApi.restoreDbBackup(id);
      onNotify(
        isAr
          ? `تمت استعادة قاعدة البيانات وحفظ لقطة أمان مسبقة (${outcome.preRestoreBackupId}).`
          : `Database restored. Safety snapshot created: ${outcome.preRestoreBackupId}`
      );
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunMigrations = async () => {
    setBusyAction('migrate');
    try {
      const outcome = await emsApi.runDbMigrations();
      onNotify(
        isAr
          ? `تم التحقق من الترحيلات. الإصدار الحالي v${outcome.currentVersion}`
          : `Migrations verified. Active schema version v${outcome.currentVersion}`
      );
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Migration check failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateTenant = async (e: FormEvent) => {
    e.preventDefault();
    setBusyAction('tenant-create');
    try {
      const res = await emsApi.createTenant({
        slug: newTenant.slug,
        name: newTenant.name,
        nameAr: newTenant.nameAr || newTenant.name,
        plan: newTenant.plan,
      });
      setNewTenant({ slug: '', name: '', nameAr: '', plan: 'enterprise' });
      onNotify(isAr ? `تم إنشاء المستأجر ${res.tenant.slug}` : `Provisioned tenant ${res.tenant.slug}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Tenant creation failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateTenantStatus = async (id: string, status: 'active' | 'suspended' | 'archived') => {
    setBusyAction(`tenant-status-${id}`);
    try {
      await emsApi.updateTenant(id, { status });
      onNotify(isAr ? 'تم تحديث حالة المستأجر.' : 'Updated tenant status.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Tenant update failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteTenant = async (id: string) => {
    setBusyAction(`tenant-del-${id}`);
    try {
      await emsApi.deleteTenant(id);
      onNotify(isAr ? 'تم حذف المستأجر (حذف ناعم).' : 'Soft-deleted tenant.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Tenant deletion failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isAr ? 'محرك قاعدة البيانات SQLite وتدفق البيانات' : 'Enterprise SQLite Database Engine & Data Flow'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isAr
              ? 'مراقبة صحة المحرك والأداء واستكشاف الجداول المصفاة وإدارة المستأجرين والترحيلات والنسخ الاحتياطي.'
              : 'Live WAL engine health, query latency telemetry, redacted schema inspector, multi-tenant SQLite records, migrations, and atomic backups.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-blue-600 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث البيانات' : 'Refresh Telemetry'}</span>
        </button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            ['health', isAr ? 'الصحة والأداء' : 'Health & Performance', Activity],
            ['schema', isAr ? 'المخطط والجداول' : 'Schema & Table Explorer', Table2],
            ['tenants', isAr ? 'المستأجرون والمنظمات' : 'Tenants & Organizations', Building2],
            ['backups', isAr ? 'النسخ والترحيلات' : 'Backups & Migrations', HardDriveDownload],
          ] as Array<[DbTab, string, typeof Activity]>
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              tab === id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-500'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {loading && !health ? (
        <div className="py-14 text-center text-sm text-slate-500">{isAr ? 'جارٍ فحص محرك SQLite...' : 'Inspecting SQLite engine...'}</div>
      ) : (
        <>
          {/* 1. Health & Performance */}
          {tab === 'health' && health && perf && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">{isAr ? 'حالة المحرك' : 'Engine Status'}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <CheckCircle2 className={`w-4 h-4 ${health.healthy ? 'text-emerald-600' : 'text-red-600'}`} />
                    <span className="text-lg font-bold">
                      {health.healthy ? (isAr ? 'سليم ومتصل' : 'Healthy') : isAr ? 'يتطلب فحص' : 'Degraded'}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1" dir="ltr">
                    SQLite {health.sqliteVersion} · v{health.schemaVersion}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">{isAr ? 'وضع التسجيل والمفاتيح' : 'Journal & Integrity'}</div>
                  <div className="mt-1 text-lg font-bold font-mono uppercase">{health.journalMode}</div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    FK: {health.foreignKeysEnabled ? 'ON' : 'OFF'} · Integrity: {health.integrityOk ? 'OK' : 'WARN'}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">{isAr ? 'الجداول والسجلات' : 'Schema Footprint'}</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">
                    {health.tableCount} <span className="text-xs font-normal text-slate-500">{isAr ? 'جدول' : 'tables'}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums mt-1">
                    ~{health.totalRowsEstimate.toLocaleString()} {isAr ? 'سجل' : 'rows'} · {formatBytes(health.fileSizeBytes)}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <div className="text-xs text-slate-500">{isAr ? 'أداء الاستعلامات' : 'Query Performance'}</div>
                  <div className="mt-1 text-lg font-bold tabular-nums">{perf.avgLatencyMs} ms avg</div>
                  <div className="text-[11px] text-slate-500 tabular-nums mt-1">
                    {perf.totalQueries.toLocaleString()} queries · Cache {perf.cacheHitRatePercent}%
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{isAr ? 'عمليات الصيانة الفورية' : 'Engine Maintenance Controls'}</h3>
                    <span className="text-[11px] font-mono text-slate-500" dir="ltr">
                      WAL: {formatBytes(health.walSizeBytes)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isAr
                      ? 'تشغيل فحص سلامة قاعدة البيانات والتحقق من المفاتيح الأجنبية أو تفريغ ملف WAL مباشرة إلى الملف الرئيسي.'
                      : 'Run SQLite PRAGMA integrity_check + foreign_key_check or truncate the Write-Ahead Log directly into the primary database file.'}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleIntegrityCheck()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{isAr ? 'فحص سلامة القاعدة' : 'Run Integrity Check'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleCheckpoint()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-blue-600 cursor-pointer disabled:opacity-50"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تفريغ WAL' : 'Checkpoint WAL'}</span>
                    </button>
                  </div>
                  {integrityResult && (
                    <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1">
                      <div className="font-semibold">
                        {isAr ? 'نتيجة آخر فحص:' : 'Latest Integrity Result:'}{' '}
                        <span className={integrityResult.ok ? 'text-emerald-600' : 'text-red-600'}>
                          {integrityResult.ok ? 'PASS' : 'FAILED'}
                        </span>
                      </div>
                      <div className="font-mono text-slate-500" dir="ltr">
                        PRAGMA integrity_check = {integrityResult.quickCheck.join(', ')} · FK violations = {integrityResult.foreignKeyViolations}
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">{isAr ? 'مقاييس الأداء والاستعلامات البطيئة' : 'Runtime Metrics & Slow Query Log'}</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-2.5 rounded border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-500">Prepared</div>
                      <div className="font-mono font-semibold mt-0.5">{perf.preparedStatementsCached}</div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-500">Max Latency</div>
                      <div className="font-mono font-semibold mt-0.5">{perf.maxLatencyMs} ms</div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-500">Cache Hits</div>
                      <div className="font-mono font-semibold mt-0.5">{perf.cacheHits}</div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-500">Errors</div>
                      <div className="font-mono font-semibold mt-0.5">{perf.totalErrors}</div>
                    </div>
                  </div>
                  {perf.recentSlowQueries.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {isAr ? 'لا توجد استعلامات بطيئة مسجلة.' : 'No slow queries recorded in the current runtime window.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {perf.recentSlowQueries.slice(0, 6).map((q, idx) => (
                        <div key={idx} className="py-1.5 flex items-center justify-between font-mono" dir="ltr">
                          <span>{q.operation} · {q.table}</span>
                          <span className="text-amber-600">{q.durationMs} ms</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 2. Schema & Table Explorer */}
          {tab === 'schema' && schema && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {isAr ? `الجداول المسجلة (${visibleTables.length})` : `Registered Tables (${visibleTables.length})`}
                  </h3>
                  <select
                    value={domainFilter}
                    onChange={(e) => setDomainFilter(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  >
                    {domains.map((d) => (
                      <option key={d} value={d}>
                        {d === 'all' ? (isAr ? 'جميع النطاقات' : 'All Domains') : d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleTables.map((tbl) => {
                    const active = selectedTable === tbl.name;
                    return (
                      <button
                        key={tbl.name}
                        type="button"
                        onClick={() => {
                          setSelectedTable(tbl.name);
                          setTablePage(1);
                          setTableSearch('');
                        }}
                        className={`w-full text-start px-3 py-2.5 text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold" dir="ltr">{tbl.name}</span>
                          <span className="text-[10px] text-slate-400 tabular-nums">{tbl.columns.length} cols</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">{tbl.domain} · {tbl.ownerService}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-8 space-y-4">
                {tableRows ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold font-mono" dir="ltr">{tableRows.table}</h3>
                        <p className="text-[11px] text-slate-500">
                          PK: <span className="font-mono">{tableRows.primaryKey}</span> · {tableRows.total} {isAr ? 'سجل' : 'total rows'}
                          {tableRows.redactedColumns.length > 0 && (
                            <> · {isAr ? 'أعمدة محجوبة:' : 'Redacted:'} <span className="font-mono">{tableRows.redactedColumns.join(', ')}</span></>
                          )}
                        </p>
                      </div>
                      <div className="relative w-full sm:w-64">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute top-2.5 start-2.5" />
                        <input
                          type="search"
                          value={tableSearch}
                          onChange={(e) => {
                            setTableSearch(e.target.value);
                            setTablePage(1);
                          }}
                          placeholder={isAr ? 'بحث مقيد...' : 'Parameterized search...'}
                          className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent ps-8 pe-3 py-1.5 text-xs"
                        />
                      </div>
                    </div>

                    {tableLoading ? (
                      <div className="py-10 text-center text-xs text-slate-500">{isAr ? 'جارٍ تحميل السجلات...' : 'Querying SQLite...'}</div>
                    ) : tableRows.items.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">{isAr ? 'الجدول فارغ أو لا توجد نتائج مطابقة.' : 'No rows match this query.'}</div>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-md">
                        <table className="w-full text-[11px] text-start">
                          <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <tr>
                              {Object.keys(tableRows.items[0]).map((col) => (
                                <th key={col} className="px-3 py-2 font-mono font-medium whitespace-nowrap text-start" dir="ltr">
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono" dir="ltr">
                            {tableRows.items.map((row, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                                {Object.keys(tableRows.items[0]).map((col) => {
                                  const raw = row[col];
                                  const text = raw === null || raw === undefined ? 'NULL' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
                                  return (
                                    <td key={col} className="px-3 py-2 max-w-[220px] truncate text-slate-700 dark:text-slate-300" title={text}>
                                      {text}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                      <span>
                        {isAr ? `الصفحة ${tableRows.page}` : `Page ${tableRows.page}`}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={tablePage <= 1}
                          onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          {isAr ? 'السابق' : 'Prev'}
                        </button>
                        <button
                          type="button"
                          disabled={!tableRows.hasMore}
                          onClick={() => setTablePage((p) => p + 1)}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                        >
                          {isAr ? 'التالي' : 'Next'}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                    {isAr ? 'اختر جدولاً من القائمة لعرض صفوفه بأمان.' : 'Select a whitelisted table on the left to inspect safe, redacted rows.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. Tenants & Organizations */}
          {tab === 'tenants' && (
            <div className="space-y-6">
              <form onSubmit={handleCreateTenant} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
                <h3 className="text-sm font-semibold">{isAr ? 'إنشاء مستأجر ومنظمة جديدة (SQLite Transaction)' : 'Provision New Multi-Tenant Workspace'}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    required
                    placeholder="slug (e.g. acme-eu)"
                    dir="ltr"
                    value={newTenant.slug}
                    onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono"
                  />
                  <input
                    required
                    placeholder="Organization Name (EN)"
                    value={newTenant.name}
                    onChange={(e) => setNewTenant({ ...newTenant, name: e.target.value })}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
                  />
                  <input
                    placeholder="اسم المنظمة (AR)"
                    value={newTenant.nameAr}
                    onChange={(e) => setNewTenant({ ...newTenant, nameAr: e.target.value })}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
                  />
                  <select
                    value={newTenant.plan}
                    onChange={(e) => setNewTenant({ ...newTenant, plan: e.target.value })}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  >
                    <option value="standard">standard</option>
                    <option value="pro">pro</option>
                    <option value="enterprise">enterprise</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {isAr ? 'إنشاء المستأجر والمنظمة والاشتراك' : 'Create Tenant + Organization + Subscription'}
                </button>
              </form>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
                  {isAr ? `المستأجرون المسجلون (${tenantsData.tenants.length})` : `Active Tenants (${tenantsData.tenants.length})`}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 text-start font-medium">Slug</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الاسم' : 'Name'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الخطة' : 'Plan'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الحالة' : 'Status'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'إجراءات' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {tenantsData.tenants.map((tn) => (
                        <tr key={tn.id}>
                          <td className="px-4 py-2.5 font-mono" dir="ltr">{tn.slug}</td>
                          <td className="px-4 py-2.5 font-medium">{isAr ? tn.name_ar : tn.name}</td>
                          <td className="px-4 py-2.5 font-mono">{tn.plan}</td>
                          <td className="px-4 py-2.5">
                            <select
                              value={tn.status}
                              onChange={(e) => void handleUpdateTenantStatus(tn.id, e.target.value as 'active' | 'suspended' | 'archived')}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-[11px]"
                            >
                              <option value="active">active</option>
                              <option value="suspended">suspended</option>
                              <option value="archived">archived</option>
                            </select>
                          </td>
                          <td className="px-4 py-2.5">
                            {tn.id !== 'default' && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteTenant(tn.id)}
                                className="text-red-600 hover:underline cursor-pointer inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{isAr ? 'حذف' : 'Delete'}</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4. Backups, Restore & Migrations */}
          {tab === 'backups' && (
            <div className="space-y-6 text-xs">
              {migrations && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">
                        {isAr ? `الترحيلات المطبقة (الإصدار v${migrations.currentVersion})` : `Schema Migrations (Current v${migrations.currentVersion})`}
                      </h3>
                      <p className="text-slate-500 mt-0.5">
                        {isAr ? 'تُنفذ الترحيلات ذرياً داخل معاملات SQLite.' : 'Executed atomically inside SQLite transactions.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleRunMigrations()}
                      className="px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 font-medium hover:border-blue-600 cursor-pointer disabled:opacity-50"
                    >
                      {isAr ? 'التحقق وتشغيل المعلق' : 'Run Pending Migrations'}
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {migrations.available.map((m) => (
                      <div key={m.version} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold" dir="ltr">v{m.version} · {m.name}</span>
                          <p className="text-slate-500">{m.description}</p>
                        </div>
                        <span className="font-mono text-emerald-600">
                          {m.applied ? `Applied ${m.appliedAt?.slice(0, 19).replace('T', ' ') ?? ''}` : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateBackup} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold">{isAr ? 'إنشاء نسخة احتياطية فورية (SQLite Online Backup API)' : 'Create Online SQLite Backup'}</h3>
                <div className="flex flex-wrap gap-3">
                  <input
                    value={backupReason}
                    onChange={(e) => setBackupReason(e.target.value)}
                    placeholder={isAr ? 'سبب أو ملاحظة للنسخة الاحتياطية...' : 'Backup note or change ticket...'}
                    className="flex-1 min-w-[220px] rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
                  />
                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer disabled:opacity-50"
                  >
                    {isAr ? 'إنشاء نسخة احتياطية الآن' : 'Create Backup Now'}
                  </button>
                </div>
              </form>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
                  {isAr ? `سجل النسخ الاحتياطية (${backups.length})` : `SQLite Backups (${backups.length})`}
                </div>
                {backups.length === 0 ? (
                  <div className="p-6 text-center text-slate-500">{isAr ? 'لا توجد نسخ احتياطية بعد.' : 'No SQLite backups created yet.'}</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الملف' : 'Backup File'}</th>
                          <th className="px-4 py-2.5 text-start font-medium">SHA-256</th>
                          <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الحجم' : 'Size'}</th>
                          <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'النوع' : 'Trigger'}</th>
                          <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'إجراءات' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {backups.map((b) => (
                          <tr key={b.id}>
                            <td className="px-4 py-2.5 font-mono" dir="ltr">
                              <div>{b.fileName}</div>
                              <div className="text-[11px] text-slate-500">{b.createdBy} · {b.createdAt.slice(0, 19).replace('T', ' ')}</div>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-[11px]" dir="ltr">{b.checksumSha256.slice(0, 16)}…</td>
                            <td className="px-4 py-2.5 tabular-nums">{formatBytes(b.sizeBytes)}</td>
                            <td className="px-4 py-2.5 font-mono">{b.triggerType}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => void handleVerifyBackup(b.id)}
                                  className="text-blue-600 hover:underline cursor-pointer"
                                >
                                  {isAr ? 'تحقق' : 'Verify'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction !== null}
                                  onClick={() => void handleRestoreBackup(b.id)}
                                  className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>{isAr ? 'استعادة' : 'Restore'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {recoveryLogs.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                  <h3 className="text-sm font-semibold">{isAr ? 'سجل عمليات الاستعادة والتحقق' : 'Recovery & Verification Audit History'}</h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {recoveryLogs.slice(0, 15).map((l) => (
                      <div key={l.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <span className="font-mono font-semibold text-blue-600">{l.operation}</span> · {l.status} — {l.details}
                        </span>
                        <span className="font-mono text-slate-400" dir="ltr">{l.actor_email} · {l.created_at.slice(0, 19).replace('T', ' ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
