import type { ReactNode } from 'react';
import { Globe, Layers, Moon, Sun } from 'lucide-react';
import { usePageContext } from '../../core/page/PageContext.tsx';

export interface HeadrProps {
  children?: ReactNode;
}

/**
 * Structural Component #2: Headr
 * Renders configurable page header & navigation (logo, nav, user menu,
 * language/theme controls, and responsive actions).
 */
export function Headr({ children }: HeadrProps) {
  const { page, locale, theme, onNavigate, onLocaleChange, onThemeToggle } = usePageContext();
  const isAr = locale === 'ar';

  if (children) {
    return (
      <div data-page-component="Headr" data-page-order="2" className="shrink-0">
        {children}
      </div>
    );
  }

  return (
    <header
      data-page-component="Headr"
      data-page-order="2"
      className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0"
    >
      {page.headr.showLogo !== false && (
        <button
          type="button"
          onClick={() => onNavigate?.('/')}
          className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer shrink-0"
        >
          <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>{isAr ? 'ستراتوم كلاود' : 'Stratum Cloud'}</span>
        </button>
      )}

      <div className="flex items-center gap-2 shrink-0">
        {page.headr.showAdminLink && (
          <button
            type="button"
            onClick={() => onNavigate?.('/admin')}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            {isAr ? 'لوحة الإدارة' : 'Admin Console'}
          </button>
        )}
        {page.headr.showLanguageSwitcher !== false && onLocaleChange && (
          <button
            type="button"
            onClick={() => onLocaleChange(locale === 'ar' ? 'en' : 'ar')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Switch language"
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{locale === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
        )}
        {page.headr.showThemeSwitcher !== false && onThemeToggle && (
          <button
            type="button"
            onClick={onThemeToggle}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        )}
      </div>
    </header>
  );
}
