import { useEffect, useState } from 'react';
import { AlertTriangle, Home, LifeBuoy, RefreshCw } from 'lucide-react';
import { PageLayout, globalPageRegistry } from '../../core/page/index.ts';
import { websiteApi } from '../shared/websiteApi.ts';
import type { ErrorTemplateRecord, Lang } from '../../modules/website/types.ts';

interface ErrorPagesAppProps {
  code: string;
  locale: Lang;
  theme?: 'light' | 'dark';
  onNavigate: (path: string) => void;
  onLocaleChange: (next: Lang) => void;
  onThemeToggle?: () => void;
}

/**
 * Dedicated Error Pages renderer enforcing the mandatory 8-component PageLayout
 * (Head -> Headr -> Body[Spider, Section1, Section2, Section3] -> Footer) across all 23 error templates.
 */
export function ErrorPagesApp({ code, locale, theme = 'light', onNavigate, onLocaleChange, onThemeToggle }: ErrorPagesAppProps) {
  const isAr = locale === 'ar';
  const [template, setTemplate] = useState<ErrorTemplateRecord | null>(null);
  const [correlationId, setCorrelationId] = useState('');

  useEffect(() => {
    websiteApi
      .getErrorTemplate(code)
      .then((res) => {
        setTemplate(res.template);
        setCorrelationId(res.correlationId);
      })
      .catch(() => {});
  }, [code]);

  const pageDef = globalPageRegistry.get(`error:${code}`) ?? globalPageRegistry.get('error:404')!;

  return (
    <PageLayout
      page={{
        ...pageDef,
        body: { ...pageDef.body, maxWidthClass: 'max-w-lg', paddingClass: 'px-4 py-14 space-y-6' },
      }}
      locale={locale}
      theme={theme}
      onNavigate={onNavigate}
      onLocaleChange={onLocaleChange}
      onThemeToggle={onThemeToggle}
      titleOverride={`${template?.code ?? code} ${template?.title[locale] ?? (isAr ? 'خطأ' : 'Error')} | Stratum Cloud`}
      section1Slot={
        <div className="rounded-t-lg border border-b-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 pb-4 space-y-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
              {template?.code ?? code}
            </span>
          </div>
          <h1 className="text-xl font-semibold">
            {template?.title[locale] ?? (isAr ? 'حدث خطأ' : 'Something went wrong')}
          </h1>
        </div>
      }
      section2Slot={
        <div className="border-x border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 py-4 space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {template?.description[locale]}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed">
            {template?.recovery[locale]}
          </p>
          {correlationId && (
            <div className="text-xs font-mono text-slate-500 border-y border-slate-100 dark:border-slate-800 py-2.5 flex items-center justify-between gap-2" dir="ltr">
              <span>{isAr ? 'معرّف الطلب:' : 'Reference ID:'}</span>
              <span className="text-slate-800 dark:text-slate-200">{correlationId}</span>
            </div>
          )}
        </div>
      }
      section3Slot={
        <div className="rounded-b-lg border border-t-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 pt-4 space-y-4">
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>{isAr ? 'العودة للرئيسية' : 'Return Home'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/support')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              <LifeBuoy className="w-3.5 h-3.5" />
              <span>{isAr ? 'الدعم الفني' : 'Support'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            {isAr
              ? 'لا يتم عرض أي مسارات أخطاء داخلية أو أسرار أو إعلانات على صفحات الأخطاء.'
              : 'Stack traces, internal details, secrets, and advertisements are never displayed on error pages.'}
          </p>
        </div>
      }
    />
  );
}
