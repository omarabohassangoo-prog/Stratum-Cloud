import { useState } from 'react';
import { Shield } from 'lucide-react';
import type { Lang } from '../../../modules/website/types.ts';

interface ConsentBannerProps {
  locale: Lang;
  open: boolean;
  initialAnalytics: boolean;
  initialAdvertising: boolean;
  onSave: (prefs: { analytics: boolean; advertising: boolean }) => void;
  onNavigate: (path: string) => void;
}

export function ConsentBanner({
  locale,
  open,
  initialAnalytics,
  initialAdvertising,
  onSave,
  onNavigate,
}: ConsentBannerProps) {
  const isAr = locale === 'ar';
  const [expanded, setExpanded] = useState(false);
  const [analytics, setAnalytics] = useState(initialAnalytics);
  const [advertising, setAdvertising] = useState(initialAdvertising);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label={isAr ? 'تفضيلات الخصوصية وملفات الارتباط' : 'Privacy & Cookie Preferences'}
      className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 sm:max-w-lg z-50 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-5"
    >
      <div className="flex items-start gap-2.5">
        <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isAr ? 'تفضيلات الخصوصية وملفات الارتباط' : 'Privacy & Cookie Preferences'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {isAr
              ? 'نستخدم ملفات ارتباط أساسية لحماية المنصة. لا تُفعّل التحليلات أو الإعلانات إلا بموافقتك الصريحة مع احترام إشارة عدم التتبع.'
              : 'Essential cookies keep the platform secure. Analytics and advertising only activate with your explicit consent, and Do Not Track is respected.'}
            {' '}
            <button type="button" onClick={() => onNavigate('/cookies')} className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              {isAr ? 'سياسة ملفات الارتباط' : 'Cookie Policy'}
            </button>
          </p>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <label className="flex items-center justify-between gap-3 text-slate-700 dark:text-slate-300">
            <span>{isAr ? 'الأساسية (مطلوبة للأمان)' : 'Strictly Necessary'}</span>
            <input type="checkbox" checked disabled className="accent-blue-600" />
          </label>
          <label className="flex items-center justify-between gap-3 text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>{isAr ? 'تحليلات الطرف الأول (بدون PII)' : 'First-Party Analytics (no PII)'}</span>
            <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="accent-blue-600" />
          </label>
          <label className="flex items-center justify-between gap-3 text-slate-700 dark:text-slate-300 cursor-pointer">
            <span>{isAr ? 'الإعلانات (Google AdSense عند التفعيل)' : 'Advertising (when verified)'}</span>
            <input type="checkbox" checked={advertising} onChange={(e) => setAdvertising(e.target.checked)} className="accent-blue-600" />
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          {expanded ? (isAr ? 'إخفاء' : 'Hide') : (isAr ? 'تخصيص' : 'Customize')}
        </button>
        <button
          type="button"
          onClick={() => onSave({ analytics: false, advertising: false })}
          className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          {isAr ? 'الأساسية فقط' : 'Essential Only'}
        </button>
        <button
          type="button"
          onClick={() => onSave(expanded ? { analytics, advertising } : { analytics: true, advertising: true })}
          className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
        >
          {expanded ? (isAr ? 'حفظ التفضيلات' : 'Save Preferences') : (isAr ? 'قبول الكل' : 'Accept All')}
        </button>
      </div>
    </div>
  );
}
