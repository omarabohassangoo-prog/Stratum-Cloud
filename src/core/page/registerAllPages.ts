import { REQUIRED_PAGE_COMPONENTS, type GlobalPageType, type PageDefinition, type PageRole } from './PageSchema.ts';
import { PageRegistry } from './PageRegistry.ts';

function makeDef(params: {
  id: string;
  name: string;
  path: string;
  pageType: GlobalPageType;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
  permissions?: PageRole[];
  visibility?: PageDefinition['visibility'];
  seoEnabled?: boolean;
  analyticsEnabled?: boolean;
  headrVariant?: PageDefinition['headr']['variant'];
  footerVariant?: PageDefinition['footer']['variant'];
  section1Title?: { en: string; ar: string };
  section2Title?: { en: string; ar: string };
  section3Title?: { en: string; ar: string };
}): PageDefinition {
  return {
    id: params.id,
    name: params.name,
    path: params.path,
    pageType: params.pageType,
    version: '1.0.0',
    structure: REQUIRED_PAGE_COMPONENTS,
    head: {
      title: { en: params.titleEn, ar: params.titleAr },
      description: { en: params.descEn, ar: params.descAr },
      canonicalPath: params.path,
      robots: params.seoEnabled === false ? 'noindex, nofollow' : 'index, follow',
      ogType: 'website',
      twitterCard: 'summary_large_image',
    },
    headr: {
      variant: params.headrVariant ?? 'public',
      showLogo: true,
      showNav: params.headrVariant === 'public',
      showAdminLink: params.headrVariant !== 'admin',
      showLanguageSwitcher: true,
      showThemeSwitcher: true,
    },
    body: {
      maxWidthClass: '',
      paddingClass: '',
      ariaLabel: params.name,
    },
    spider: {
      pageId: params.id,
      analyticsEvent: 'page_view',
      trackAnalytics: params.analyticsEnabled !== false,
      lifecycleTag: 'active',
    },
    section1: { id: `${params.id}-section-1`, title: params.section1Title ?? { en: 'Introduction', ar: 'المقدمة' } },
    section2: { id: `${params.id}-section-2`, title: params.section2Title ?? { en: 'Primary Content', ar: 'المحتوى الرئيسي' } },
    section3: { id: `${params.id}-section-3`, title: params.section3Title ?? { en: 'Related & Support', ar: 'محتوى ذو صلة ودعم' } },
    footer: {
      variant: params.footerVariant ?? 'full',
      showNavigation: params.footerVariant !== 'minimal',
      showLegal: true,
      showContact: params.footerVariant === 'full',
      showSocial: params.footerVariant === 'full',
      showLanguageOption: true,
    },
    permissions: params.permissions ?? ['public'],
    seoEnabled: params.seoEnabled !== false,
    analyticsEnabled: params.analyticsEnabled !== false,
    visibility: params.visibility ?? 'public',
    lifecycle: 'active',
  };
}

const PUBLIC_PAGES: Array<[string, string, string, GlobalPageType]> = [
  ['home', '/', 'Home', 'public'],
  ['about', '/about', 'About Us', 'public'],
  ['features', '/features', 'Features', 'public'],
  ['platform', '/platform', 'Platform Overview', 'public'],
  ['services', '/services', 'Services', 'public'],
  ['solutions', '/solutions', 'Solutions', 'public'],
  ['products', '/products', 'Products', 'public'],
  ['pricing', '/pricing', 'Pricing', 'public'],
  ['plans', '/plans', 'Plans & Subscriptions', 'public'],
  ['trial', '/trial', 'Free Trial', 'public'],
  ['enterprise', '/enterprise', 'Enterprise Solutions', 'public'],
  ['customers', '/customers', 'Customer Success', 'public'],
  ['case-studies', '/case-studies', 'Case Studies', 'public'],
  ['reviews', '/reviews', 'Customer Reviews', 'public'],
  ['testimonials', '/testimonials', 'Testimonials', 'public'],
  ['partners', '/partners', 'Partners', 'public'],
  ['integrations', '/integrations', 'Integrations', 'public'],
  ['api-overview', '/api-overview', 'API Overview', 'documentation'],
  ['developers', '/developers', 'Developer Portal', 'documentation'],
  ['api-docs', '/api-docs', 'API Documentation', 'documentation'],
  ['docs', '/docs', 'Documentation Center', 'documentation'],
  ['knowledge-base', '/knowledge-base', 'Knowledge Base', 'documentation'],
  ['tutorials', '/tutorials', 'Tutorials', 'documentation'],
  ['guides', '/guides', 'Guides', 'documentation'],
  ['blog', '/blog', 'Blog', 'public'],
  ['blog-categories', '/blog/categories', 'Blog Categories', 'public'],
  ['blog-tags', '/blog/tags', 'Blog Tags', 'public'],
  ['blog-detail', '/blog/:slug', 'Blog Article Detail', 'public'],
  ['news', '/news', 'News', 'public'],
  ['press', '/press', 'Press & Media', 'public'],
  ['careers', '/careers', 'Careers', 'public'],
  ['career-detail', '/careers/:slug', 'Job Details', 'public'],
  ['contact', '/contact', 'Contact Us', 'support'],
  ['support', '/support', 'Support Center', 'support'],
  ['help', '/help', 'Help Center', 'support'],
  ['faq', '/faq', 'FAQ', 'support'],
  ['community', '/community', 'Community', 'support'],
  ['status', '/status', 'System Status', 'support'],
  ['security', '/security', 'Security Center', 'public'],
  ['privacy', '/privacy', 'Privacy Policy', 'public'],
  ['terms', '/terms', 'Terms of Service', 'public'],
  ['cookies', '/cookies', 'Cookie Policy', 'public'],
  ['acceptable-use', '/acceptable-use', 'Acceptable Use Policy', 'public'],
  ['dpa', '/dpa', 'Data Processing Agreement', 'public'],
  ['accessibility', '/accessibility', 'Accessibility Statement', 'public'],
  ['sitemap', '/sitemap', 'Sitemap', 'public'],
];

const AUTH_SLUGS = [
  'login',
  'register',
  'verify-email',
  'verify-phone',
  'forgot-password',
  'reset-password',
  'change-password',
  'activate',
  'two-factor',
  'mfa',
  'oauth/callback',
  'social',
  'invite',
  'recovery',
  'session-expired',
  'locked',
  'suspended',
  'access-denied',
  'logout',
];

const ERROR_CODES = [
  '400', '401', '403', '404', '405', '408', '409', '410', '413', '414', '415',
  '422', '429', '500', '501', '502', '503', '504',
  'network-error', 'connection-lost', 'browser-not-supported', 'javascript-disabled', 'init-failed',
];

const MAINTENANCE_VARIANTS = [
  'scheduled', 'emergency', 'temporary_unavailable', 'system_upgrade',
  'database_maintenance', 'platform_migration', 'service_specific',
  'countdown', 'completed', 'status',
];

const ADMIN_PAGES: Array<[string, string, string, string, GlobalPageType, PageRole[]]> = [
  ['overview', 'Environment Dashboard', 'لوحة البيئة', '/admin', 'admin', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
  ['operations', 'Operations, Modes & Diagnostics', 'العمليات والحالة والأخطاء', '/admin/operations', 'management', ['operator', 'developer', 'auditor', 'admin', 'super_admin']],
  ['communications', 'Notifications & Email Engine', 'الإشعارات والبريد الإلكتروني', '/admin/communications', 'management', ['support', 'operator', 'manager', 'admin', 'super_admin']],
  ['governance', 'Governance, Billing, RBAC & GDPR', 'الحوكمة والفوترة والصلاحيات', '/admin/governance', 'management', ['accountant', 'auditor', 'manager', 'admin', 'super_admin']],
  ['website', 'Website & CMS Administration', 'إدارة الموقع والمحتوى', '/admin/website', 'management', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
  ['gateway', 'API Gateway & OpenAPI', 'بوابة API والتوثيق', '/admin/gateway', 'service_app', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
  ['apps', 'Independent Service Apps', 'تطبيقات الخدمات', '/admin/apps', 'service_app', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
  ['variables', 'Variables Manager', 'إدارة المتغيرات', '/admin/variables', 'settings', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
  ['services', 'Services Dashboard', 'لوحة الخدمات', '/admin/services', 'role_dashboard', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
  ['configure', 'Service Configuration', 'تهيئة الخدمات', '/admin/configure', 'settings', ['operator', 'admin', 'super_admin']],
  ['testing', 'Service Testing Center', 'مركز الاختبارات', '/admin/testing', 'management', ['operator', 'admin', 'super_admin']],
  ['lifecycle', 'Service Lifecycle Manager', 'إدارة دورة الحياة', '/admin/lifecycle', 'management', ['operator', 'admin', 'super_admin']],
  ['history', 'Configuration History', 'سجل التغييرات', '/admin/history', 'analytics', ['auditor', 'operator', 'admin', 'super_admin']],
  ['logs', 'Logs & Diagnostics', 'السجلات والتشخيص', '/admin/logs', 'analytics', ['auditor', 'operator', 'admin', 'super_admin']],
  ['security', 'Security & Secrets', 'الأمان والأسرار', '/admin/security', 'settings', ['admin', 'super_admin']],
  ['deployment', 'Deployment & Readiness', 'النشر والجاهزية', '/admin/deployment', 'management', ['operator', 'admin', 'super_admin']],
  ['database', 'SQLite Database Engine', 'محرك قاعدة البيانات', '/admin/database', 'management', ['viewer', 'auditor', 'operator', 'admin', 'super_admin']],
];

const ROLE_PANEL_PAGES: Array<[string, string, string, string, PageRole[]]> = [
  ['manager', 'Manager Operations Panel', 'لوحة المدير', '/panel/manager', ['manager', 'admin', 'super_admin']],
  ['developer', 'Developer Workspace', 'لوحة المطور', '/panel/developer', ['developer', 'admin', 'super_admin']],
  ['accountant', 'Billing & Invoices Panel', 'لوحة المحاسب والفوترة', '/panel/accountant', ['accountant', 'admin', 'super_admin']],
  ['support', 'Support & Notifications Desk', 'لوحة الدعم الفني', '/panel/support', ['support', 'admin', 'super_admin']],
  ['user', 'User Workspace', 'مساحة المستخدم', '/panel/user', ['user', 'viewer', 'support', 'accountant', 'developer', 'operator', 'manager', 'auditor', 'admin', 'super_admin']],
];

export function createGlobalPageRegistry(): PageRegistry {
  const registry = new PageRegistry();

  // 1. All Public, Documentation & Support Pages (46)
  for (const [slug, path, name, pageType] of PUBLIC_PAGES) {
    registry.register(
      makeDef({
        id: `public:${slug}`,
        name,
        path,
        pageType,
        titleEn: `${name} – Stratum Cloud`,
        titleAr: `${name} – ستراتوم كلاود`,
        descEn: `${name} on Stratum Cloud modular enterprise platform.`,
        descAr: `${name} في منصة ستراتوم كلاود المؤسسية.`,
        headrVariant: 'public',
        footerVariant: 'full',
      })
    );
  }

  // 2. All Authentication Portal Pages (19)
  for (const slug of AUTH_SLUGS) {
    registry.register(
      makeDef({
        id: `auth:${slug}`,
        name: `Auth: ${slug}`,
        path: `/auth/${slug}`,
        pageType: 'auth',
        titleEn: `Authentication (${slug}) – Stratum Cloud`,
        titleAr: `المصادقة (${slug}) – ستراتوم كلاود`,
        descEn: 'Centralized Stratum Cloud authentication portal.',
        descAr: 'بوابة المصادقة الموحدة لستراتوم كلاود.',
        seoEnabled: false,
        analyticsEnabled: false,
        headrVariant: 'minimal',
        footerVariant: 'minimal',
      })
    );
  }

  // 3. All Error Pages (23)
  for (const code of ERROR_CODES) {
    registry.register(
      makeDef({
        id: `error:${code}`,
        name: `Error ${code}`,
        path: `/error/${code}`,
        pageType: 'error',
        titleEn: `Error ${code} – Stratum Cloud`,
        titleAr: `خطأ ${code} – ستراتوم كلاود`,
        descEn: 'Safe, multilingual error handling page.',
        descAr: 'صفحة خطأ آمنة ومتعددة اللغات.',
        seoEnabled: false,
        analyticsEnabled: false,
        headrVariant: 'error',
        footerVariant: 'minimal',
      })
    );
  }

  // 4. All Maintenance Pages (10)
  for (const variant of MAINTENANCE_VARIANTS) {
    registry.register(
      makeDef({
        id: `maintenance:${variant}`,
        name: `Maintenance: ${variant}`,
        path: variant === 'scheduled' ? '/maintenance' : `/maintenance/${variant}`,
        pageType: 'maintenance',
        titleEn: `Maintenance (${variant}) – Stratum Cloud`,
        titleAr: `الصيانة (${variant}) – ستراتوم كلاود`,
        descEn: 'Scheduled and emergency platform maintenance status.',
        descAr: 'حالة الصيانة المجدولة والطارئة للمنصة.',
        seoEnabled: false,
        analyticsEnabled: false,
        headrVariant: 'maintenance',
        footerVariant: 'minimal',
      })
    );
  }

  // 5. Admin Authentication Gate (1)
  registry.register(
    makeDef({
      id: 'admin:auth-gate',
      name: 'Admin Console Sign-In',
      path: '/admin/login',
      pageType: 'auth',
      titleEn: 'Administrator Sign-In – Stratum Cloud',
      titleAr: 'دخول المسؤول – ستراتوم كلاود',
      descEn: 'Protected administrator authentication gate.',
      descAr: 'بوابة مصادقة المسؤول المحمية.',
      seoEnabled: false,
      analyticsEnabled: false,
      headrVariant: 'minimal',
      footerVariant: 'minimal',
    })
  );

  // 6. All Admin Console & Service Application Pages (17)
  for (const [id, nameEn, nameAr, path, pageType, permissions] of ADMIN_PAGES) {
    registry.register(
      makeDef({
        id: `admin:${id}`,
        name: nameEn,
        path,
        pageType,
        titleEn: `${nameEn} – Stratum Cloud Admin`,
        titleAr: `${nameAr} – إدارة ستراتوم كلاود`,
        descEn: nameEn,
        descAr: nameAr,
        permissions,
        visibility: 'admin_only',
        seoEnabled: false,
        analyticsEnabled: false,
        headrVariant: 'admin',
        footerVariant: 'compact',
      })
    );
  }

  // 7. Role-Based Panel Workspaces (/panel/*)
  for (const [id, nameEn, nameAr, path, permissions] of ROLE_PANEL_PAGES) {
    registry.register(
      makeDef({
        id: `panel:${id}`,
        name: nameEn,
        path,
        pageType: 'role_dashboard',
        titleEn: `${nameEn} – Stratum Cloud`,
        titleAr: `${nameAr} – ستراتوم كلاود`,
        descEn: nameEn,
        descAr: nameAr,
        permissions,
        visibility: 'authenticated',
        seoEnabled: false,
        analyticsEnabled: false,
        headrVariant: 'admin',
        footerVariant: 'compact',
      })
    );
  }

  return registry;
}

export const globalPageRegistry = createGlobalPageRegistry();
