import { LogOut, Menu, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AuthUser, Locale, PageId, Theme } from '../types.ts';
import { LanguageSwitcher, ThemeSwitcher } from './SharedWidgets.tsx';

interface EnvironmentHeaderProps {
  activePage: PageId;
  user: AuthUser;
  environment: string;
  locale: Locale;
  theme: Theme;
  t: Record<string, any>;
  onOpenMobileMenu: () => void;
  onLocaleChange: (next: Locale) => void;
  onThemeToggle: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
  refreshing: boolean;
}

export function EnvironmentHeader({
  activePage,
  user,
  environment,
  locale,
  theme,
  t,
  onOpenMobileMenu,
  onLocaleChange,
  onThemeToggle,
  onRefresh,
  onSignOut,
  refreshing,
}: EnvironmentHeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          aria-label="Open menu"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="text-slate-500 dark:text-slate-400 truncate hidden sm:inline">{environment}</span>
          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
          <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
            {t.nav[activePage]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span className="hidden md:inline">{t.header.refresh}</span>
        </button>

        <LanguageSwitcher locale={locale} onChange={onLocaleChange} />
        <ThemeSwitcher
          theme={theme}
          onToggle={onThemeToggle}
          lightLabel={t.header.light}
          darkLabel={t.header.dark}
        />

        <div className="hidden xl:flex items-center gap-1.5 ps-2 ms-1 border-s border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          <span className="truncate max-w-[140px]">{user.role}</span>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title={t.auth.signOut}
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{t.auth.signOut}</span>
        </button>
      </div>
    </header>
  );
}
