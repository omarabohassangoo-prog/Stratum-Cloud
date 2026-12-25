import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Locale, ServiceRuntimeStatus } from '../types.ts';
import { ServiceCard } from '../components/ServiceCard.tsx';

interface ServicesPageProps {
  services: ServiceRuntimeStatus[];
  locale: Locale;
  t: Record<string, any>;
  busyServiceId: string | null;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
  onRestart: (id: string) => void;
  onConfigure: (id: string) => void;
  onTest: (id: string) => void;
  onDiagnose: (id: string) => void;
  onViewLogs: (id: string) => void;
}

export function ServicesPage({
  services,
  locale,
  t,
  busyServiceId,
  onOpen,
  onClose,
  onRestart,
  onConfigure,
  onTest,
  onDiagnose,
  onViewLogs,
}: ServicesPageProps) {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');

  const groups = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of services) {
      map.set(s.category, locale === 'ar' ? s.categoryAr : s.category);
    }
    return Array.from(map.entries());
  }, [services, locale]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (group !== 'all' && s.category !== group) return false;
      if (stateFilter !== 'all' && s.state !== stateFilter) return false;
      if (!q) return true;
      return (
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.nameAr.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.categoryAr.toLowerCase().includes(q)
      );
    });
  }, [services, search, group, stateFilter]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.services.title}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.services.subtitle}</p>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.services.searchPlaceholder}
            className="w-full rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 outline-none"
          />
        </div>

        <select
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="all">{t.services.allGroups} ({services.length})</option>
          {groups.map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>

        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
        >
          <option value="all">{t.common.all}</option>
          {(['RUNNING', 'CONFIGURED', 'REGISTERED', 'DEGRADED', 'FAILED', 'STOPPED', 'DISABLED'] as const).map((st) => (
            <option key={st} value={st}>{t.statuses[st] ?? st}</option>
          ))}
        </select>

        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums lg:ms-auto">
          {filtered.length} / {services.length}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {t.common.noResults}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((svc) => (
            <ServiceCard
              key={svc.id}
              service={svc}
              locale={locale}
              t={t}
              busy={busyServiceId === svc.id}
              onOpen={onOpen}
              onClose={onClose}
              onRestart={onRestart}
              onConfigure={onConfigure}
              onTest={onTest}
              onDiagnose={onDiagnose}
              onViewLogs={onViewLogs}
            />
          ))}
        </div>
      )}
    </div>
  );
}
