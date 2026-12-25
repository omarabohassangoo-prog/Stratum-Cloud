import { useEffect, useState } from 'react';
import { FileSearch, Search } from 'lucide-react';
import type { Locale, ServiceDiagnosticReport, ServiceLogEntry, ServiceRuntimeStatus } from '../types.ts';
import { ServiceStatusBadge } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface LogsPageProps {
  services: ServiceRuntimeStatus[];
  initialServiceId?: string;
  locale: Locale;
  t: Record<string, any>;
}

export function LogsPage({ services, initialServiceId = 'database', locale, t }: LogsPageProps) {
  const [logs, setLogs] = useState<ServiceLogEntry[]>([]);
  const [level, setLevel] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [diagServiceId, setDiagServiceId] = useState(initialServiceId);
  const [report, setReport] = useState<ServiceDiagnosticReport | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);

  useEffect(() => {
    setDiagServiceId(initialServiceId);
  }, [initialServiceId]);

  useEffect(() => {
    emsApi
      .getLogs({ level: level || undefined, category: category || undefined, search: search || undefined })
      .then((res) => setLogs(res.logs))
      .catch(() => {});
  }, [level, category, search]);

  const runDiagnostics = async () => {
    setLoadingDiag(true);
    try {
      const res = await emsApi.getDiagnostics(diagServiceId);
      setReport(res.diagnostics);
    } finally {
      setLoadingDiag(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.logs.title}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.logs.subtitle}</p>
      </div>

      {/* Diagnostic generator */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.logs.diagnosticsTitle}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={diagServiceId}
              onChange={(e) => setDiagServiceId(e.target.value)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {String(s.categoryNumber).padStart(2, '0')}. {locale === 'ar' ? s.nameAr : s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loadingDiag}
              onClick={runDiagnostics}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            >
              <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
              {t.logs.runDiag}
            </button>
          </div>
        </div>

        {report && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {locale === 'ar' ? report.serviceNameAr : report.serviceName}
              </span>
              <ServiceStatusBadge status={report.state} label={t.statuses[report.state] ?? report.state} />
              <span className="text-slate-500 tabular-nums">{t.services.completeness}: {report.configCompleteness}%</span>
              <span className="text-slate-500">· {t.services.capability[report.adapterCapability]}</span>
            </div>
            {report.missingRequired.length > 0 && (
              <p className="text-amber-700 dark:text-amber-400 font-mono">
                Missing: {report.missingRequired.join(', ')}
              </p>
            )}
            {(locale === 'ar' ? report.recommendationsAr : report.recommendations).length > 0 && (
              <ul className="list-disc list-inside space-y-1 text-slate-600 dark:text-slate-300">
                {(locale === 'ar' ? report.recommendationsAr : report.recommendations).map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.search}
            className="w-full rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="">{t.logs.filterLevel}: {t.common.all}</option>
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
          <option value="debug">debug</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="">{t.logs.filterCategory}: {t.common.all}</option>
          {['system', 'lifecycle', 'config', 'test', 'health', 'security', 'validation'].map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Log stream */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">{t.logs.noLogs}</div>
        ) : (
          <div className="overflow-x-auto ems-scroll max-h-[55vh]">
            <table className="w-full text-start border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2 px-4 text-start font-medium">{t.history.timestamp}</th>
                  <th className="py-2 px-4 text-start font-medium">{t.logs.filterLevel}</th>
                  <th className="py-2 px-4 text-start font-medium">{t.logs.filterCategory}</th>
                  <th className="py-2 px-4 text-start font-medium">Service</th>
                  <th className="py-2 px-4 text-start font-medium">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                {logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleTimeString(locale === 'ar' ? 'ar' : 'en')}
                    </td>
                    <td className={`py-2 px-4 whitespace-nowrap ${
                      entry.level === 'error'
                        ? 'text-red-700 dark:text-red-400'
                        : entry.level === 'warn'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-400'
                    }`}>
                      {entry.level}
                    </td>
                    <td className="py-2 px-4 text-slate-500 whitespace-nowrap">{entry.category}</td>
                    <td className="py-2 px-4 text-slate-900 dark:text-slate-100 whitespace-nowrap">{entry.serviceId}</td>
                    <td className="py-2 px-4 text-slate-700 dark:text-slate-300 font-sans">{entry.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
