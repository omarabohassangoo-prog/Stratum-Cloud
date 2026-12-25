import { useEffect, useState } from 'react';
import { FlaskConical, Play, RotateCw, Save, Square } from 'lucide-react';
import type { EnvVariableRecord, Locale, ServiceRuntimeStatus } from '../types.ts';
import { ServiceStatusBadge } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface ServiceConfigPageProps {
  services: ServiceRuntimeStatus[];
  selectedServiceId: string;
  onSelectService: (id: string) => void;
  locale: Locale;
  t: Record<string, any>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
  onOpenLifecycle: (action: 'open' | 'close' | 'restart' | 'test', serviceId: string) => Promise<void>;
}

export function ServiceConfigPage({
  services,
  selectedServiceId,
  onSelectService,
  locale,
  t,
  onRefresh,
  onNotify,
  onOpenLifecycle,
}: ServiceConfigPageProps) {
  const [vars, setVars] = useState<EnvVariableRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [dependencies, setDependencies] = useState<string[]>([]);
  const [dependents, setDependents] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const selectedService = services.find((s) => s.id === selectedServiceId) ?? services[0];

  useEffect(() => {
    if (!selectedService) return;
    let cancelled = false;
    setLoading(true);
    emsApi
      .getServiceDetail(selectedService.id)
      .then((detail) => {
        if (cancelled) return;
        setVars(detail.variables);
        setDependencies(detail.dependencies);
        setDependents(detail.dependents);
        const init: Record<string, string> = {};
        for (const v of detail.variables) {
          init[v.key] = v.isSensitive ? '' : v.value;
        }
        setDrafts(init);
      })
      .catch((err) => {
        if (!cancelled) onNotify(err instanceof Error ? err.message : 'Failed to load service configuration.', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedService?.id, onNotify]);

  const handleSaveField = async (v: EnvVariableRecord) => {
    const val = drafts[v.key] ?? '';
    if (v.isSensitive && val.trim() === '') return;
    setSavingKey(v.key);
    try {
      const res = await emsApi.updateVariable(v.key, {
        value: val,
        reason: `Configured ${selectedService?.id} field ${v.key}`,
      });
      if (!res.success) {
        onNotify(res.error || 'Failed to save.', 'error');
        return;
      }
      onNotify(`${v.key} saved.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingKey(null);
    }
  };

  if (!selectedService) {
    return null;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.configure.title}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.configure.subtitle}</p>
        </div>
        <select
          value={selectedService.id}
          onChange={(e) => onSelectService(e.target.value)}
          className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 min-w-[260px]"
        >
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {String(s.categoryNumber).padStart(2, '0')}. {locale === 'ar' ? s.nameAr : s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Service summary strip */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {locale === 'ar' ? selectedService.nameAr : selectedService.name}
            </h3>
            <ServiceStatusBadge status={selectedService.state} label={t.statuses[selectedService.state] ?? selectedService.state} />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {locale === 'ar' ? selectedService.descriptionAr : selectedService.description}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {t.configure.dependencies}: {dependencies.length > 0 ? dependencies.join(', ') : t.common.none}
            {' · '}
            {t.configure.dependents}: {dependents.length > 0 ? dependents.join(', ') : t.common.none}
          </p>
          {selectedService.adapterLimitation && (
            <p className="text-xs text-amber-700 dark:text-amber-400 pt-1">
              {t.configure.adapterNote}: {locale === 'ar' ? selectedService.adapterLimitation.ar : selectedService.adapterLimitation.en}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenLifecycle('open', selectedService.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.open}
          </button>
          <button
            type="button"
            onClick={() => onOpenLifecycle('close', selectedService.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.close}
          </button>
          <button
            type="button"
            onClick={() => onOpenLifecycle('restart', selectedService.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.restart}
          </button>
          <button
            type="button"
            onClick={() => onOpenLifecycle('test', selectedService.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.test}
          </button>
        </div>
      </div>

      {/* Dynamic schema-driven form */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
        {loading ? (
          <div className="p-8 text-sm text-slate-500 dark:text-slate-400">{t.common.loading}</div>
        ) : vars.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 dark:text-slate-400">{t.common.noResults}</div>
        ) : (
          vars.map((v) => (
            <div key={v.key} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0 lg:w-5/12">
                <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                  {v.key}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {locale === 'ar' ? v.description.ar : v.description.en} · {v.type} ·{' '}
                  {v.required ? t.common.required : t.common.optional}
                  {v.isSensitive ? ` · ${t.common.sensitive}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 lg:w-7/12">
                {v.type === 'boolean' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const next = (drafts[v.key] ?? v.value) === 'true' ? 'false' : 'true';
                      setDrafts((prev) => ({ ...prev, [v.key]: next }));
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer min-w-[84px] ${
                      (drafts[v.key] ?? v.value) === 'true'
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {(drafts[v.key] ?? v.value) === 'true' ? 'true' : 'false'}
                  </button>
                ) : v.enumValues ? (
                  <select
                    value={drafts[v.key] ?? ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [v.key]: e.target.value }))}
                    className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  >
                    {v.enumValues.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={v.isSensitive ? 'password' : v.type === 'number' ? 'number' : 'text'}
                    dir="ltr"
                    value={drafts[v.key] ?? ''}
                    placeholder={v.isSensitive ? (v.isEmpty ? 'Not set' : v.maskedValue) : ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [v.key]: e.target.value }))}
                    className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                )}
                <button
                  type="button"
                  disabled={savingKey === v.key || (v.isSensitive && !(drafts[v.key] ?? '').trim())}
                  onClick={() => handleSaveField(v)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {t.configure.saveField}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
