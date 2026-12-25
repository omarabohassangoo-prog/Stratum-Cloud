import { useEffect, useState } from 'react';
import { Wrench } from 'lucide-react';
import { PageLayout, globalPageRegistry } from '../../core/page/index.ts';
import { websiteApi } from '../shared/websiteApi.ts';
import type { Lang, MaintenanceState } from '../../modules/website/types.ts';

interface MaintenancePagesAppProps {
  variantOverride?: string;
  locale: Lang;
  theme?: 'light' | 'dark';
  onNavigate: (path: string) => void;
  onLocaleChange: (next: Lang) => void;
  onThemeToggle?: () => void;
}

const VARIANT_LABELS: Record<string, { en: string; ar: string }> = {
  scheduled: { en: 'Scheduled Maintenance', ar: 'صيانة مجدولة' },
  emergency: { en: 'Emergency Maintenance', ar: 'صيانة طارئة' },
  temporary_unavailable: { en: 'Temporary Service Unavailable', ar: 'الخدمة غير متاحة مؤقتاً' },
  system_upgrade: { en: 'System Upgrade', ar: 'ترقية النظام' },
  database_maintenance: { en: 'Database Maintenance', ar: 'صيانة قاعدة البيانات' },
  platform_migration: { en: 'Platform Migration', ar: 'ترحيل المنصة' },
  service_specific: { en: 'Service-Specific Maintenance', ar: 'صيانة لخدمة محددة' },
  countdown: { en: 'Maintenance Countdown', ar: 'العد التنازلي للصيانة' },
  completed: { en: 'Maintenance Completed', ar: 'اكتملت الصيانة' },
  status: { en: 'Maintenance Status', ar: 'حالة الصيانة' },
};

/**
 * Maintenance Pages renderer enforcing the mandatory 8-component PageLayout
 * across all 10 maintenance variants with live countdown and admin bypass.
 */
export function MaintenancePagesApp({ variantOverride, locale, theme = 'light', onNavigate, onLocaleChange, onThemeToggle }: MaintenancePagesAppProps) {
  const isAr = locale === 'ar';
  const [state, setState] = useState<MaintenanceState | null>(null);
  const [remaining, setRemaining] = useState('');

  useEffect(() => {
    websiteApi.getMaintenance().then(setState).catch(() => {});
  }, []);

  useEffect(() => {
    if (!state?.endAt) return;
    const tick = () => {
      const diff = Date.parse(state.endAt) - Date.now();
      if (diff <= 0) {
        setRemaining('00:00:00');
        return;
      }
      const hrs = Math.floor(diff / 3600_000);
      const mins = Math.floor((diff % 3600_000) / 60_000);
      const secs = Math.floor((diff % 60_000) / 1000);
      setRemaining(`${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [state?.endAt]);

  const variantKey = variantOverride || state?.variant || 'scheduled';
  const label = VARIANT_LABELS[variantKey] ?? VARIANT_LABELS.scheduled;
  const pageDef =
    globalPageRegistry.get(`maintenance:${variantKey}`) ?? globalPageRegistry.get('maintenance:scheduled')!;

  return (
    <PageLayout
      page={{
        ...pageDef,
        body: { ...pageDef.body, maxWidthClass: 'max-w-3xl', paddingClass: 'px-4 sm:px-6 py-14 space-y-8' },
      }}
      locale={locale}
      theme={theme}
      onNavigate={onNavigate}
      onLocaleChange={onLocaleChange}
      onThemeToggle={onThemeToggle}
      titleOverride={`${label[locale]} | Stratum Cloud`}
      section1Slot={
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-3">
          <div className="flex items-center gap-2.5 text-amber-700 dark:text-amber-400 text-xs font-medium">
            <Wrench className="w-4 h-4" />
            <span>{label[locale]}</span>
          </div>
          <h1 className="text-2xl font-bold">{state?.title[locale] || label[locale]}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {state?.message[locale] || (isAr ? 'نقوم حالياً بإجراء تحديثات مجدولة.' : 'Routine platform maintenance is configured.')}
          </p>
        </div>
      }
      section2Slot={
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 space-y-6">
          {state && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-500">{isAr ? 'الوقت المتبقي المقدر' : 'Estimated Countdown'}</div>
                <div className="text-2xl font-mono font-bold tabular-nums mt-1" dir="ltr">{remaining || '--:--:--'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{isAr ? 'نسبة الإنجاز' : 'Progress'}</div>
                <div className="flex items-center gap-3 mt-2">
                  <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-blue-600 transition-all" style={{ width: `${state.progressPercent}%` }} />
                  </div>
                  <span className="text-xs font-mono tabular-nums">{state.progressPercent}%</span>
                </div>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => onNavigate('/status')} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
              {isAr ? 'حالة الخدمات المباشرة' : 'View Live Status'}
            </button>
            <button type="button" onClick={() => onNavigate('/')} className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer">
              {isAr ? 'العودة للرئيسية' : 'Return Home'}
            </button>
          </div>
        </div>
      }
      section3Slot={
        <div className="space-y-6">
          {state && state.updates.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold">{isAr ? 'تحديثات الحالة' : 'Status Updates'}</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                {state.updates.map((u) => (
                  <div key={u.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span>{u.message[locale]}</span>
                    <span className="font-mono text-slate-500 shrink-0">{u.status} · {u.timestamp.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {state && state.history.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold">{isAr ? 'سجل الصيانة' : 'Maintenance History'}</h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                {state.history.map((h) => (
                  <div key={h.id} className="p-4 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{h.title[locale]}</span>
                      <span className="font-mono text-slate-400">{h.startedAt.slice(0, 10)}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{h.summary[locale]}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      }
    />
  );
}
