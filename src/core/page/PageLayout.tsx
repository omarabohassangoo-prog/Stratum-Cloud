import type { ReactNode } from 'react';
import { PageProvider } from './PageContext.tsx';
import type { PageDefinition } from './PageSchema.ts';
import { Head } from '../../components/page/Head.tsx';
import { Headr } from '../../components/page/Headr.tsx';
import { Body } from '../../components/page/Body.tsx';
import { Spider } from '../../components/page/Spider.tsx';
import { Section1 } from '../../components/page/Section1.tsx';
import { Section2 } from '../../components/page/Section2.tsx';
import { Section3 } from '../../components/page/Section3.tsx';
import { Footer } from '../../components/page/Footer.tsx';

export interface PageLayoutProps {
  page: PageDefinition;
  locale: 'ar' | 'en';
  theme: 'light' | 'dark';
  userRole?: string;
  userEmail?: string;
  consentAnalytics?: boolean;
  onNavigate?: (path: string) => void;
  onLocaleChange?: (next: 'ar' | 'en') => void;
  onThemeToggle?: () => void;
  onSpiderInit?: () => void;
  onSpiderEvent?: (eventName: string, detail?: Record<string, unknown>) => void;
  headrSlot?: ReactNode;
  spiderSlot?: ReactNode;
  section1Slot?: ReactNode;
  section2Slot?: ReactNode;
  section3Slot?: ReactNode;
  footerSlot?: ReactNode;
  loading?: boolean;
  titleOverride?: string;
  descriptionOverride?: string;
  canonicalUrlOverride?: string;
  jsonLdOverride?: Array<Record<string, unknown>>;
  hreflangOverride?: Array<{ lang: string; href: string }>;
  robotsOverride?: string;
}

/**
 * Mandatory Global Page Structure Template.
 * Every page in the enterprise platform renders these EXACT 8 components in order:
 * 1. Head  2. Headr  3. Body -> (4. Spider, 5. Section1, 6. Section2, 7. Section3)  8. Footer
 */
export function PageLayout({
  page,
  locale,
  theme,
  userRole,
  userEmail,
  consentAnalytics = false,
  onNavigate,
  onLocaleChange,
  onThemeToggle,
  onSpiderInit,
  onSpiderEvent,
  headrSlot,
  spiderSlot,
  section1Slot,
  section2Slot,
  section3Slot,
  footerSlot,
  loading,
  titleOverride,
  descriptionOverride,
  canonicalUrlOverride,
  jsonLdOverride,
  hreflangOverride,
  robotsOverride,
}: PageLayoutProps) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <PageProvider
      value={{
        page,
        locale,
        dir,
        theme,
        userRole,
        userEmail,
        consentAnalytics,
        onNavigate,
        onLocaleChange,
        onThemeToggle,
      }}
    >
      <div
        data-page-id={page.id}
        data-page-type={page.pageType}
        data-page-version={page.version}
        dir={dir}
        className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      >
        <Head
          titleOverride={titleOverride}
          descriptionOverride={descriptionOverride}
          canonicalUrlOverride={canonicalUrlOverride}
          jsonLdOverride={jsonLdOverride}
          hreflangOverride={hreflangOverride}
          robotsOverride={robotsOverride}
        />

        <Headr>{headrSlot}</Headr>

        <Body loading={loading}>
          <Spider onInit={onSpiderInit} onEvent={onSpiderEvent}>
            {spiderSlot}
          </Spider>

          <Section1>{section1Slot}</Section1>

          <Section2>{section2Slot}</Section2>

          <Section3>{section3Slot}</Section3>
        </Body>

        <Footer>{footerSlot}</Footer>
      </div>
    </PageProvider>
  );
}
