import { createContext, useContext, type ReactNode } from 'react';
import type { PageDefinition } from './PageSchema.ts';

export interface PageContextValue {
  page: PageDefinition;
  locale: 'ar' | 'en';
  dir: 'rtl' | 'ltr';
  theme: 'light' | 'dark';
  userRole?: string;
  userEmail?: string;
  consentAnalytics?: boolean;
  onNavigate?: (path: string) => void;
  onLocaleChange?: (next: 'ar' | 'en') => void;
  onThemeToggle?: () => void;
}

const PageContext = createContext<PageContextValue | null>(null);

export function PageProvider({ value, children }: { value: PageContextValue; children: ReactNode }) {
  return <PageContext.Provider value={value}>{children}</PageContext.Provider>;
}

export function usePageContext(): PageContextValue {
  const ctx = useContext(PageContext);
  if (!ctx) {
    throw new Error('Page structural components must be rendered inside <PageLayout> / <PageProvider>.');
  }
  return ctx;
}
