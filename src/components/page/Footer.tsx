import type { ReactNode } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';

export interface FooterProps {
  children?: ReactNode;
}

/**
 * Structural Component #8: Footer
 * Configurable reusable page footer (navigation, legal links, contact,
 * copyright, language option). Supports custom slot overrides.
 */
export function Footer({ children }: FooterProps) {
  const { page, locale, onNavigate, onLocaleChange } = usePageContext();
  const isAr = locale === 'ar';

  if (children) {
    return (
      <div data-page-component="Footer" data-page-order="8" className="shrink-0">
        {children}
      </div>
    );
  }

  return (
    <footer
      data-page-component="Footer"
      data-page-order="8"
      className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 py-4 text-xs text-slate-500 dark:text-slate-400 shrink-0"
    >
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
        <span>
          {isAr
            ? '© 2026 ستراتوم كلاود. جميع الحقوق محفوظة.'
            : '© 2026 Stratum Cloud. All rights reserved.'}
        </span>
        <div className="flex flex-wrap items-center gap-4">
          {page.footer.showLegal !== false && (
            <>
              <button type="button" onClick={() => onNavigate?.('/privacy')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
                {isAr ? 'الخصوصية' : 'Privacy'}
              </button>
              <button type="button" onClick={() => onNavigate?.('/terms')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
                {isAr ? 'الشروط' : 'Terms'}
              </button>
              <button type="button" onClick={() => onNavigate?.('/status')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
                {isAr ? 'حالة النظام' : 'Status'}
              </button>
            </>
          )}
          {page.footer.showLanguageOption !== false && onLocaleChange && (
            <button type="button" onClick={() => onLocaleChange(locale === 'ar' ? 'en' : 'ar')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              {locale === 'ar' ? 'English' : 'العربية'}
            </button>
          )}
        </div>
      </div>
    </footer>
  );
}
