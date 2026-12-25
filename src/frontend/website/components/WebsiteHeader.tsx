import { useState } from 'react';
import { Globe, Layers, Menu, Moon, Sun, X } from 'lucide-react';
import type { Lang, NavigationConfig, WebsiteSettings } from '../../../modules/website/types.ts';

interface WebsiteHeaderProps {
  settings: WebsiteSettings | null;
  navigation: NavigationConfig | null;
  locale: Lang;
  theme: 'light' | 'dark';
  currentPath: string;
  onNavigate: (path: string) => void;
  onLocaleChange: (next: Lang) => void;
  onThemeToggle: () => void;
  t: Record<string, any>;
}

export function WebsiteHeader({
  settings,
  navigation,
  locale,
  theme,
  currentPath,
  onNavigate,
  onLocaleChange,
  onThemeToggle,
  t,
}: WebsiteHeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const common = t.common ?? {};
  const headerLinks = (navigation?.header ?? []).slice().sort((a, b) => a.order - b.order);
  const brand = settings?.siteName?.[locale] || common.brand || 'Stratum Cloud';

  const handleLink = (href: string) => {
    setMobileOpen(false);
    onNavigate(href);
  };

  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => handleLink('/')}
          className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 font-semibold text-sm tracking-tight cursor-pointer shrink-0"
        >
          <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span className="whitespace-nowrap">{brand}</span>
        </button>

        <nav aria-label="Primary" className="hidden lg:flex items-center gap-1 min-w-0">
          {headerLinks.map((item) => {
            const active = currentPath === item.href;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleLink(item.href)}
                className={`px-3 py-1.5 text-sm rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 font-medium'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
                }`}
              >
                {item.label[locale] || item.label.en}
              </button>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onLocaleChange(locale === 'ar' ? 'en' : 'ar')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Switch language"
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{locale === 'ar' ? 'EN' : 'عربي'}</span>
          </button>

          <button
            type="button"
            onClick={onThemeToggle}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer shrink-0"
            aria-label={theme === 'dark' ? common.lightMode || 'Light' : common.darkMode || 'Dark'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {settings?.headerShowAdminLink !== false && (
            <button
              type="button"
              onClick={() => handleLink('/admin')}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {common.adminConsole || (locale === 'ar' ? 'لوحة الإدارة' : 'Admin Console')}
            </button>
          )}

          <button
            type="button"
            onClick={() => handleLink('/auth/login')}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {common.signIn || (locale === 'ar' ? 'دخول' : 'Sign In')}
          </button>

          <button
            type="button"
            onClick={() => handleLink('/trial')}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {common.getStarted || (locale === 'ar' ? 'ابدأ الآن' : 'Get Started')}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="lg:hidden p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-4 space-y-2 shadow-lg">
          {headerLinks.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleLink(item.href)}
              className="block w-full text-start px-3 py-2 text-sm rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              {item.label[locale] || item.label.en}
            </button>
          ))}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onLocaleChange(locale === 'ar' ? 'en' : 'ar')}
              className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {locale === 'ar' ? 'English' : 'العربية'}
            </button>
            <button
              type="button"
              onClick={onThemeToggle}
              className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {theme === 'dark' ? common.lightMode || 'Light' : common.darkMode || 'Dark'}
            </button>
            <button
              type="button"
              onClick={() => handleLink('/admin')}
              className="px-3 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {common.adminConsole || 'Admin'}
            </button>
            <button
              type="button"
              onClick={() => handleLink('/auth/login')}
              className="px-3 py-1.5 text-xs rounded-md bg-blue-600 text-white"
            >
              {common.signIn || 'Sign In'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
