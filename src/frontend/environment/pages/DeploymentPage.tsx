import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { Locale, ServiceAppSummary } from '../types.ts';
import { emsApi } from '../services/emsApi.ts';

interface DeploymentPageProps {
  locale: Locale;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function DeploymentPage({ locale, onNotify }: DeploymentPageProps) {
  const isAr = locale === 'ar';
  const [counts, setCounts] = useState({ total: 0, integrated: 0, implemented: 0, tested: 0, designed: 0, blocked: 0, productionReady: 0 });
  const [services, setServices] = useState<ServiceAppSummary[]>([]);
  const [selectedId, setSelectedId] = useState('cache');
  const [dockerfile, setDockerfile] = useState('');
  const [compose, setCompose] = useState('');

  useEffect(() => {
    emsApi
      .getPlatformServices()
      .then((res) => {
        setCounts(res.counts);
        setServices(res.services);
      })
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Failed loading deployment status.', 'error'));
  }, [onNotify]);

  useEffect(() => {
    emsApi
      .getDeploymentBlueprint(selectedId)
      .then((res) => {
        setDockerfile(res.dockerfile || '');
        setCompose(res.compose || '');
      })
      .catch(() => {});
  }, [selectedId]);

  const downloadText = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {isAr ? 'مصفوفة الجاهزية وملفات النشر المستقل' : 'Implementation Status Matrix & Deployment Blueprints'}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {isAr
            ? 'تقرير صادق يوضح الخدمات المتكاملة فعلياً مقابل الخدمات التي تنتظر بنية خارجية أو بيانات اعتماد.'
            : 'Honest readiness breakdown distinguishing live integrated services from services awaiting external infrastructure or credentials.'}
        </p>
      </div>

      {/* Status Counts */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total', value: counts.total, color: 'text-slate-900 dark:text-slate-100' },
          { label: 'INTEGRATED', value: counts.integrated, color: 'text-emerald-700 dark:text-emerald-400' },
          { label: 'IMPLEMENTED', value: counts.implemented, color: 'text-blue-700 dark:text-blue-400' },
          { label: 'TESTED', value: counts.tested, color: 'text-indigo-700 dark:text-indigo-400' },
          { label: 'DESIGNED', value: counts.designed, color: 'text-slate-600 dark:text-slate-400' },
          { label: 'BLOCKED', value: counts.blocked, color: 'text-amber-700 dark:text-amber-400' },
        ].map((item) => (
          <div key={item.label} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <p className="text-[11px] font-mono text-slate-500">{item.label}</p>
            <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${item.color}`}>{item.value}</p>
          </div>
        ))}
      </div>

      {/* Per-service Dockerfile & Compose viewer */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {String(s.categoryNumber).padStart(2, '0')}. {isAr ? s.nameAr : s.name} ({s.implementationStatus})
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadText(`Dockerfile.${selectedId}`, dockerfile)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Dockerfile
            </button>
            <button
              type="button"
              onClick={() => downloadText(`docker-compose.${selectedId}.yml`, compose)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              docker-compose.yml
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" dir="ltr">
          <div>
            <p className="text-xs font-mono text-slate-500 mb-1.5">services/{selectedId}/Dockerfile</p>
            <pre className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-[11px] font-mono overflow-auto max-h-64 ems-scroll">
              {dockerfile}
            </pre>
          </div>
          <div>
            <p className="text-xs font-mono text-slate-500 mb-1.5">docker-compose.yml</p>
            <pre className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-[11px] font-mono overflow-auto max-h-64 ems-scroll">
              {compose}
            </pre>
          </div>
        </div>
      </div>

      {/* Full matrix table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto ems-scroll max-h-[50vh]">
          <table className="w-full text-start border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2.5 px-4 text-start font-medium">#</th>
                <th className="py-2.5 px-4 text-start font-medium">Service</th>
                <th className="py-2.5 px-4 text-start font-medium">API Base</th>
                <th className="py-2.5 px-4 text-start font-medium">Status</th>
                <th className="py-2.5 px-4 text-start font-medium">DB</th>
                <th className="py-2.5 px-4 text-start font-medium">Notes / Blocker</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {services.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 px-4 font-mono tabular-nums text-slate-400">{String(s.categoryNumber).padStart(2, '0')}</td>
                  <td className="py-2 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {isAr ? s.nameAr : s.name}
                  </td>
                  <td className="py-2 px-4 font-mono text-blue-700 dark:text-blue-400 whitespace-nowrap" dir="ltr">{s.basePath}</td>
                  <td className="py-2 px-4 font-mono whitespace-nowrap">{s.implementationStatus}</td>
                  <td className="py-2 px-4 text-slate-500">{s.requiresDatabase ? 'Yes' : 'No'}</td>
                  <td className="py-2 px-4 text-slate-500 max-w-md truncate">
                    {s.blockerReason ? (isAr ? s.blockerReasonAr : s.blockerReason) : s.hasDedicatedLogic ? 'Dedicated logic active' : 'Gateway & contract ready'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
