import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type {
  EnvironmentProfile,
  Locale,
  PageId,
  SystemOverviewMetrics,
  ValidationReport,
} from '../types.ts';
import { ServiceStatusBadge } from '../components/SharedWidgets.tsx';

interface OverviewPageProps {
  overview: SystemOverviewMetrics;
  validation: ValidationReport;
  snapshots: Array<{ id: string; version: number; environment: string; createdAt: string; reason: string; checksum: string; variableCount: number }>;
  locale: Locale;
  t: Record<string, any>;
  onSwitchProfile: (profile: EnvironmentProfile) => void;
  onReload: () => void;
  onNavigate: (page: PageId) => void;
}

export function OverviewPage({
  overview,
  validation,
  snapshots,
  locale,
  t,
  onSwitchProfile,
  onReload,
  onNavigate,
}: OverviewPageProps) {
  const kpis = [
    { label: t.overview.totalVariables, value: overview.totalVariables, sub: `${overview.configuredVariables} ${t.overview.configuredOf} ${overview.totalVariables}` },
    { label: t.overview.registeredServices, value: overview.totalServices, sub: `${overview.sensitiveVariables} ${t.overview.sensitiveCount}` },
    { label: t.overview.activeServices, value: overview.activeServices, sub: t.statuses.RUNNING },
    { label: t.overview.inactiveServices, value: overview.inactiveServices, sub: `${overview.disabledServices} ${t.statuses.DISABLED}` },
    { label: t.overview.failedServices, value: overview.failedServices, sub: overview.failedServices > 0 ? t.statuses.FAILED : t.statuses.HEALTHY },
    { label: t.overview.requiringConfig, value: overview.servicesRequiringConfig, sub: t.statuses.NOT_CONFIGURED },
    { label: t.overview.withWarnings, value: overview.servicesWithWarnings, sub: `${validation.warningCount} ${t.statuses.WARNING}` },
    { label: t.overview.systemHealth, value: `${overview.overallHealthScore}%`, sub: t.statuses[overview.overallHealth] },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.nav.overview}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t.overview.profileTitle}: {overview.environment} · v{overview.snapshotVersion} · {new Date(overview.lastReloadAt).toLocaleString(locale === 'ar' ? 'ar' : 'en')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-0.5">
            {(['development', 'testing', 'staging', 'production'] as EnvironmentProfile[]).map((env) => (
              <button
                key={env}
                type="button"
                onClick={() => onSwitchProfile(env)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  overview.environment === env
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {env}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onReload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            {t.header.reload}
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums tracking-tight">
              {item.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {item.sub}
            </p>
          </div>
        ))}
      </div>

      {/* Two-column Validation + Snapshots */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.overview.validationTitle}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {validation.errorCount} errors · {validation.warningCount} warnings
            </span>
          </div>

          {validation.issues.length === 0 ? (
            <div className="p-8 text-center text-sm text-emerald-700 dark:text-emerald-400 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              <span>{t.overview.validationEmpty}</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto ems-scroll">
              {validation.issues.map((issue, idx) => (
                <div key={`${issue.key}-${idx}`} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          issue.severity === 'error' ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {issue.key}
                      </span>
                      <span className="text-xs text-slate-400">· {issue.code}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {locale === 'ar' ? issue.messageAr : issue.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('variables')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {t.common.edit}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.overview.snapshotsTitle}
            </h3>
            <ServiceStatusBadge status={overview.overallHealth} label={t.statuses[overview.overallHealth]} />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto ems-scroll">
            {snapshots.map((s) => (
              <div key={s.id} className="px-5 py-3">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">v{s.version}</span>
                  <span className="text-slate-500 dark:text-slate-400">{s.environment}</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">{s.reason}</p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                  {s.checksum.slice(0, 16)} · {s.variableCount} keys
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
