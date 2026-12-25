import { Play, RotateCw, Settings2, Square, FlaskConical, FileSearch, ScrollText } from 'lucide-react';
import type { Locale, ServiceRuntimeStatus } from '../types.ts';
import { ServiceStatusBadge } from './SharedWidgets.tsx';

interface ServiceCardProps {
  service: ServiceRuntimeStatus;
  locale: Locale;
  t: Record<string, any>;
  busy?: boolean;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
  onRestart: (id: string) => void;
  onConfigure: (id: string) => void;
  onTest: (id: string) => void;
  onDiagnose: (id: string) => void;
  onViewLogs: (id: string) => void;
}

export function ServiceCard({
  service,
  locale,
  t,
  busy = false,
  onOpen,
  onClose,
  onRestart,
  onConfigure,
  onTest,
  onDiagnose,
  onViewLogs,
}: ServiceCardProps) {
  const title = locale === 'ar' ? service.nameAr : service.name;
  const description = locale === 'ar' ? service.descriptionAr : service.description;
  const category = locale === 'ar' ? service.categoryAr : service.category;
  const capLabel = t.services.capability[service.adapterCapability] ?? service.adapterCapability;

  return (
    <div className="flex flex-col justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 transition-colors hover:border-slate-300 dark:hover:border-slate-700">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {String(service.categoryNumber).padStart(2, '0')} · {category} · {capLabel}
            </p>
            <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {title}
            </h3>
          </div>
          <ServiceStatusBadge status={service.state} label={t.statuses[service.state] ?? service.state} />
        </div>

        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 min-h-[2.25rem]">
          {description}
        </p>

        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span>
              {t.services.completeness}: {service.configuredKeysCount}/{service.totalKeysCount}
            </span>
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {service.configCompleteness}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                service.configCompleteness === 100
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : service.missingRequiredKeys.length > 0
                    ? 'bg-amber-500'
                    : 'bg-blue-600 dark:bg-blue-500'
              }`}
              style={{ width: `${service.configCompleteness}%` }}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span>{service.enabled ? t.common.enabled : t.common.disabled}</span>
          <span aria-hidden="true">·</span>
          <span>
            {t.services.lastTest}: {service.lastTestResult ? (t.statuses[service.lastTestResult] ?? service.lastTestResult) : '—'}
          </span>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
        {service.state === 'RUNNING' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onClose(service.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Square className="w-3 h-3" aria-hidden="true" />
            {t.common.close}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onOpen(service.id)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3 h-3" aria-hidden="true" />
            {t.common.open}
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => onRestart(service.id)}
          title={t.common.restart}
          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => onTest(service.id)}
          title={t.common.test}
          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onConfigure(service.id)}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-blue-600 hover:bg-blue-700 text-white cursor-pointer ms-auto"
        >
          <Settings2 className="w-3 h-3" aria-hidden="true" />
          {t.common.configure}
        </button>

        <button
          type="button"
          onClick={() => onDiagnose(service.id)}
          title={t.common.diagnostics}
          className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onViewLogs(service.id)}
          title={t.common.viewLogs}
          className="p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <ScrollText className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
