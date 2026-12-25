import { useState } from 'react';
import { FlaskConical, Play } from 'lucide-react';
import type { Locale, ServiceRuntimeStatus, ServiceTestResult } from '../types.ts';
import { ServiceStatusBadge } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface TestingCenterPageProps {
  services: ServiceRuntimeStatus[];
  testHistory: ServiceTestResult[];
  locale: Locale;
  t: Record<string, any>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function TestingCenterPage({
  services,
  testHistory,
  locale,
  t,
  onRefresh,
  onNotify,
}: TestingCenterPageProps) {
  const [selected, setSelected] = useState<string[]>(['application', 'runtime', 'cryptography', 'file_storage', 'database', 'redis']);
  const [running, setRunning] = useState(false);

  const toggleSelect = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runSelected = async () => {
    if (selected.length === 0) return;
    setRunning(true);
    try {
      const res = await emsApi.testBatch(selected);
      onNotify(`Completed test suites for ${res.testedCount} services.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Batch test failed.', 'error');
    } finally {
      setRunning(false);
    }
  };

  const runAllCore = async () => {
    setRunning(true);
    try {
      const coreIds = services.slice(0, 18).map((s) => s.id);
      const res = await emsApi.testBatch(coreIds);
      onNotify(`Completed test suites for ${res.testedCount} core services.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test failed.', 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.testing.title}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.testing.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={running || selected.length === 0}
            onClick={runSelected}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {t.testing.testSelected} ({selected.length})
          </button>
          <button
            type="button"
            disabled={running}
            onClick={runAllCore}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            {t.testing.testAll}
          </button>
        </div>
      </div>

      {/* Selector grid */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-56 overflow-y-auto ems-scroll">
          {services.map((s) => {
            const checked = selected.includes(s.id);
            return (
              <label
                key={s.id}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                  checked
                    ? 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-slate-900 dark:text-slate-100'
                    : 'border-slate-100 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <input type="checkbox" checked={checked} onChange={() => toggleSelect(s.id)} className="rounded" />
                <span className="truncate">{String(s.categoryNumber).padStart(2, '0')}. {locale === 'ar' ? s.nameAr : s.name}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Results history */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.testing.historyTitle}</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{testHistory.length}</span>
        </div>
        {testHistory.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">{t.testing.noTests}</div>
        ) : (
          <div className="overflow-x-auto ems-scroll max-h-[55vh]">
            <table className="w-full text-start border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-4 text-start font-medium">Service</th>
                  <th className="py-2.5 px-4 text-start font-medium">Check</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.testing.result}</th>
                  <th className="py-2.5 px-4 text-end font-medium">{t.testing.duration}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.testing.error}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {testHistory.map((r) => (
                  <tr key={r.testId} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">{r.serviceId}</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">{r.testName}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <ServiceStatusBadge status={r.result} label={t.statuses[r.result] ?? r.result} />
                    </td>
                    <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-500">{r.durationMs}ms</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-md truncate" title={r.errorDescription}>
                      {r.errorDescription || (r.recommendations.length > 0 ? (locale === 'ar' ? r.recommendationsAr[0] : r.recommendations[0]) : '—')}
                    </td>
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
