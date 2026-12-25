import { Layers } from 'lucide-react';
import type { Lang, NavigationConfig, WebsiteSettings } from '../../../modules/website/types.ts';

interface WebsiteFooterProps {
  settings: WebsiteSettings | null;
  navigation: NavigationConfig | null;
  locale: Lang;
  onNavigate: (path: string) => void;
  onOpenConsent: () => void;
}

export function WebsiteFooter({ settings, navigation, locale, onNavigate, onOpenConsent }: WebsiteFooterProps) {
  const isAr = locale === 'ar';
  const brand = settings?.siteName?.[locale] || (isAr ? 'ستراتوم كلاود' : 'Stratum Cloud');
  const columns = navigation?.footer ?? [];

  return (
    <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-8">
          <div className="col-span-2 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-sm">
              <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>{brand}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-xs">
              {settings?.tagline?.[locale] ||
                (isAr
                  ? 'بنية سحابية مؤسسية معيارية بحوكمة شاملة وإدارة ثنائية اللغة.'
                  : 'Modular enterprise cloud infrastructure with end-to-end governance and bilingual controls.')}
            </p>
            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 pt-1" dir="ltr">
              <div>{settings?.contactEmail || 'hello@stratum.cloud'}</div>
              <div>{settings?.phone || '+1 (415) 555-0194'}</div>
            </div>
          </div>

          {columns.map((col) => (
            <div key={col.id} className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {col.heading[locale] || col.heading.en}
              </h3>
              <ul className="space-y-2">
                {col.links.map((link) => (
                  <li key={link.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(link.href)}
                      className="text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer text-start"
                    >
                      {link.label[locale] || link.label.en}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>{settings?.footerLegalNote?.[locale] || '© 2026 Stratum Cloud.'}</span>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => onNavigate('/status')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              {isAr ? 'حالة النظام' : 'System Status'}
            </button>
            <button type="button" onClick={() => onNavigate('/accessibility')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              {isAr ? 'إمكانية الوصول' : 'Accessibility'}
            </button>
            <button type="button" onClick={onOpenConsent} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              {isAr ? 'تفضيلات ملفات الارتباط' : 'Cookie Preferences'}
            </button>
            <button type="button" onClick={() => onNavigate('/maintenance')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              {isAr ? 'الصيانة' : 'Maintenance'}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
