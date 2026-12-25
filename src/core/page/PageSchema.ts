export const REQUIRED_PAGE_COMPONENTS = [
  'Head',
  'Headr',
  'Body',
  'Spider',
  'Section1',
  'Section2',
  'Section3',
  'Footer',
] as const;

export type RequiredPageComponent = (typeof REQUIRED_PAGE_COMPONENTS)[number];

export type GlobalPageType =
  | 'public'
  | 'auth'
  | 'user_dashboard'
  | 'admin'
  | 'role_dashboard'
  | 'service_app'
  | 'settings'
  | 'management'
  | 'seo'
  | 'analytics'
  | 'adsense'
  | 'error'
  | 'maintenance'
  | 'documentation'
  | 'support';

export type PageRole =
  | 'public'
  | 'user'
  | 'viewer'
  | 'support'
  | 'accountant'
  | 'auditor'
  | 'developer'
  | 'operator'
  | 'manager'
  | 'admin'
  | 'super_admin';

export interface PageHeadConfig {
  title: { ar: string; en: string };
  description: { ar: string; en: string };
  canonicalPath?: string;
  robots?: string;
  ogType?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  structuredData?: Array<Record<string, unknown>>;
  preloadLinks?: Array<{ href: string; as: string; type?: string }>;
  pageClassName?: string;
}

export interface PageHeadrConfig {
  variant: 'public' | 'minimal' | 'admin' | 'error' | 'maintenance';
  showLogo?: boolean;
  showNav?: boolean;
  showSearch?: boolean;
  showNotifications?: boolean;
  showUserNav?: boolean;
  showAuthActions?: boolean;
  showAdminLink?: boolean;
  showLanguageSwitcher?: boolean;
  showThemeSwitcher?: boolean;
}

export interface PageBodyConfig {
  maxWidthClass?: string;
  paddingClass?: string;
  containerClass?: string;
  ariaLabel?: string;
  loading?: boolean;
}

export interface PageSpiderConfig {
  pageId: string;
  analyticsEvent?: 'page_view' | 'navigation' | 'custom';
  trackAnalytics?: boolean;
  autoRefreshMs?: number;
  lifecycleTag?: string;
}

export interface PageSectionConfig {
  id: string;
  title?: { ar: string; en: string };
  ariaLabel?: string;
  hidden?: boolean;
  emptyStateMessage?: { ar: string; en: string };
  className?: string;
}

export interface PageFooterConfig {
  variant: 'full' | 'compact' | 'minimal';
  showNavigation?: boolean;
  showLegal?: boolean;
  showContact?: boolean;
  showSocial?: boolean;
  showLanguageOption?: boolean;
}

export interface PageDefinition {
  id: string;
  name: string;
  path: string;
  pageType: GlobalPageType;
  version: string;
  structure: readonly RequiredPageComponent[];
  head: PageHeadConfig;
  headr: PageHeadrConfig;
  body: PageBodyConfig;
  spider: PageSpiderConfig;
  section1: PageSectionConfig;
  section2: PageSectionConfig;
  section3: PageSectionConfig;
  footer: PageFooterConfig;
  permissions: PageRole[];
  seoEnabled: boolean;
  analyticsEnabled: boolean;
  visibility: 'public' | 'authenticated' | 'admin_only';
  lifecycle: 'active' | 'draft' | 'deprecated';
}

export interface PageValidationResult {
  valid: boolean;
  pageId: string;
  errors: string[];
  componentOrder: string[];
}

/**
 * Validates strictly that a page definition contains all 8 mandatory structural
 * components in the exact required order.
 */
export function validatePageDefinition(def: PageDefinition): PageValidationResult {
  const errors: string[] = [];
  if (!def.id || !def.id.trim()) errors.push('Page ID is required.');
  if (!def.name || !def.name.trim()) errors.push('Page name is required.');
  if (!def.path || !def.path.startsWith('/')) errors.push('Page path must start with "/".');

  const structure = Array.isArray(def.structure) ? def.structure : [];
  if (structure.length !== REQUIRED_PAGE_COMPONENTS.length) {
    errors.push(
      `Expected exactly ${REQUIRED_PAGE_COMPONENTS.length} structural components, received ${structure.length}.`
    );
  }
  for (let i = 0; i < REQUIRED_PAGE_COMPONENTS.length; i++) {
    const expected = REQUIRED_PAGE_COMPONENTS[i];
    if (structure[i] !== expected) {
      errors.push(
        `Invalid component at position ${i + 1}: expected "${expected}", received "${String(structure[i] ?? 'missing')}".`
      );
    }
  }

  if (!def.head) errors.push('Missing Head configuration.');
  if (!def.headr) errors.push('Missing Headr configuration.');
  if (!def.body) errors.push('Missing Body configuration.');
  if (!def.spider) errors.push('Missing Spider configuration.');
  if (!def.section1) errors.push('Missing Section1 configuration.');
  if (!def.section2) errors.push('Missing Section2 configuration.');
  if (!def.section3) errors.push('Missing Section3 configuration.');
  if (!def.footer) errors.push('Missing Footer configuration.');

  return {
    valid: errors.length === 0,
    pageId: def.id || 'unknown',
    errors,
    componentOrder: [...structure],
  };
}
