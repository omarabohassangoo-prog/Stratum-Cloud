export type Lang = 'ar' | 'en';

export interface LocalizedText {
  ar: string;
  en: string;
}

export type ContentStatus =
  | 'draft'
  | 'review'
  | 'approved'
  | 'published'
  | 'scheduled'
  | 'archived';

export type PageTemplate =
  | 'home'
  | 'marketing'
  | 'pricing'
  | 'services'
  | 'documentation'
  | 'blog'
  | 'careers'
  | 'status'
  | 'contact'
  | 'legal'
  | 'faq'
  | 'sitemap'
  | 'custom';

export type PageBlockType =
  | 'hero'
  | 'metrics'
  | 'grid'
  | 'split'
  | 'pricing_tiers'
  | 'faq_list'
  | 'article_list'
  | 'testimonials'
  | 'jobs_list'
  | 'cta'
  | 'rich_text'
  | 'status_board'
  | 'contact_form'
  | 'ad_slot'
  | 'sitemap_tree';

export interface PageBlock {
  id: string;
  type: PageBlockType;
  heading?: LocalizedText;
  body?: LocalizedText;
  items?: Array<{
    title: LocalizedText;
    description: LocalizedText;
    meta?: LocalizedText;
    href?: string;
    price?: string;
    features?: LocalizedText[];
  }>;
  ctaLabel?: LocalizedText;
  ctaHref?: string;
  adPlacementId?: string;
}

export interface PageSeoMetadata {
  title: LocalizedText;
  description: LocalizedText;
  focusKeyword: string;
  canonicalPath: string;
  ogTitle?: LocalizedText;
  ogDescription?: LocalizedText;
  socialImage?: string;
  robots: string;
  schemaType:
    | 'Organization'
    | 'WebSite'
    | 'WebPage'
    | 'BreadcrumbList'
    | 'Article'
    | 'BlogPosting'
    | 'Product'
    | 'SoftwareApplication'
    | 'Service'
    | 'FAQPage'
    | 'JobPosting'
    | 'ContactPage';
  indexable: boolean;
}

export interface PageVersionSnapshot {
  version: number;
  savedAt: string;
  savedBy: string;
  status: ContentStatus;
  title: LocalizedText;
  description: LocalizedText;
  blocks: PageBlock[];
}

export interface PageRecord {
  id: string;
  slug: string;
  path: string;
  category: 'core' | 'product' | 'developers' | 'content' | 'company' | 'support' | 'legal' | 'custom';
  template: PageTemplate;
  status: ContentStatus;
  publishAt?: string;
  title: LocalizedText;
  description: LocalizedText;
  blocks: PageBlock[];
  seo: PageSeoMetadata;
  version: number;
  versions: PageVersionSnapshot[];
  allowAds: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface NavMenuItem {
  id: string;
  label: LocalizedText;
  href: string;
  group?: string;
  order: number;
  external?: boolean;
}

export interface NavigationConfig {
  header: NavMenuItem[];
  footer: Array<{
    id: string;
    heading: LocalizedText;
    links: NavMenuItem[];
  }>;
}

export interface WebsiteSettings {
  siteName: LocalizedText;
  tagline: LocalizedText;
  logoText: string;
  faviconUrl: string;
  contactEmail: string;
  supportEmail: string;
  salesEmail: string;
  phone: string;
  address: LocalizedText;
  socialLinks: {
    github?: string;
    linkedin?: string;
    x?: string;
    youtube?: string;
  };
  defaultLanguage: Lang;
  supportedLanguages: Lang[];
  siteBaseUrl: string;
  themeDefault: 'light' | 'dark';
  headerShowStatus: boolean;
  headerShowAdminLink: boolean;
  footerLegalNote: LocalizedText;
  authSettings: {
    registrationEnabled: boolean;
    requireEmailVerification: boolean;
    mfaRecommended: boolean;
    lockoutAttempts: number;
    lockoutWindowMinutes: number;
    oauthConfigured: boolean;
    captchaMode: 'off' | 'risk_based' | 'always';
  };
  errorSettings: {
    showCorrelationId: boolean;
    supportUrl: string;
    statusUrl: string;
  };
  performanceSettings: {
    publicCacheSeconds: number;
    lazyImagesEnabled: boolean;
    compressionEnabled: boolean;
    prefetchEnabled: boolean;
  };
}

export interface BlogArticleRecord {
  id: string;
  slug: string;
  kind: 'blog' | 'news' | 'press' | 'case_study' | 'tutorial' | 'guide' | 'doc';
  category: string;
  tags: string[];
  title: LocalizedText;
  excerpt: LocalizedText;
  body: LocalizedText;
  author: string;
  publishedAt: string;
  readTimeMinutes: number;
  status: ContentStatus;
}

export interface CareerJobRecord {
  id: string;
  slug: string;
  department: LocalizedText;
  location: LocalizedText;
  employmentType: string;
  title: LocalizedText;
  summary: LocalizedText;
  requirements: LocalizedText[];
  status: ContentStatus;
  postedAt: string;
}

export interface FaqItemRecord {
  id: string;
  category: string;
  question: LocalizedText;
  answer: LocalizedText;
  order: number;
  published: boolean;
}

export interface TestimonialRecord {
  id: string;
  author: string;
  role: LocalizedText;
  company: string;
  rating: number;
  quote: LocalizedText;
  featured: boolean;
}

export interface MediaAssetRecord {
  id: string;
  title: string;
  url: string;
  alt: LocalizedText;
  mimeType: string;
  width?: number;
  height?: number;
  uploadedAt: string;
}

export interface RedirectRule {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302;
  enabled: boolean;
  hits: number;
  createdAt: string;
}

export interface SeoSettings {
  defaultTitle: LocalizedText;
  defaultDescription: LocalizedText;
  titleSuffix: string;
  robotsTxt: string;
  defaultOgImage: string;
  twitterHandle: string;
  googleSearchConsoleConnected: boolean;
  googleSearchConsoleProperty: string;
  enableHreflang: boolean;
  sitemapIncludeBlog: boolean;
  sitemapIncludeCareers: boolean;
}

export interface SeoAuditReport {
  generatedAt: string;
  totalPages: number;
  indexablePages: number;
  issues: Array<{
    severity: 'error' | 'warning' | 'info';
    slug: string;
    code: string;
    message: string;
  }>;
  duplicateTitles: string[];
  duplicateDescriptions: string[];
  brokenLinks: Array<{ sourceSlug: string; targetHref: string; reason: string }>;
  disclaimer: string;
}

export interface AnalyticsSettings {
  firstPartyEnabled: boolean;
  respectDoNotTrack: boolean;
  anonymizeIp: boolean;
  retentionDays: number;
  ga4MeasurementId: string;
  gtmContainerId: string;
  ga4Connected: boolean;
  gtmConnected: boolean;
  searchConsoleConnected: boolean;
}

export type AnalyticsEventType =
  | 'page_view'
  | 'navigation'
  | 'scroll_depth'
  | 'button_click'
  | 'form_submit'
  | 'registration'
  | 'login'
  | 'subscription'
  | 'purchase'
  | 'download'
  | 'search'
  | 'custom';

export interface AnalyticsEventRecord {
  id: string;
  type: AnalyticsEventType;
  path: string;
  referrer: string;
  language: Lang;
  device: 'desktop' | 'tablet' | 'mobile';
  browser: string;
  os: string;
  region: string;
  sessionHash: string;
  campaign?: string;
  label?: string;
  dedupKey: string;
  timestamp: string;
}

export interface ConsentPreferences {
  essential: true;
  analytics: boolean;
  advertising: boolean;
  updatedAt: string;
}

export type AdPlacementPosition =
  | 'hero_below'
  | 'content_mid'
  | 'content_bottom'
  | 'sidebar'
  | 'article_inline';

export interface AdUnitRecord {
  id: string;
  name: string;
  slotId: string;
  format: 'auto' | 'rectangle' | 'horizontal' | 'in_article';
  responsive: boolean;
  enabled: boolean;
}

export interface AdPlacementRecord {
  id: string;
  pageType: string;
  position: AdPlacementPosition;
  adUnitId: string;
  devices: Array<'desktop' | 'tablet' | 'mobile'>;
  languages: Lang[];
  enabled: boolean;
  requiresConsent: boolean;
  maxAdsPerPage: number;
}

export interface AdSenseSettings {
  enabled: boolean;
  autoAdsEnabled: boolean;
  publisherId: string;
  adClient: string;
  adsTxtContent: string;
  accountApprovalStatus: 'not_configured' | 'pending_verification' | 'verified';
  requireCmpConsent: boolean;
  units: AdUnitRecord[];
  placements: AdPlacementRecord[];
  forbiddenPageTypes: string[];
}

export type MaintenanceVariant =
  | 'scheduled'
  | 'emergency'
  | 'temporary_unavailable'
  | 'system_upgrade'
  | 'database_maintenance'
  | 'platform_migration'
  | 'service_specific'
  | 'countdown'
  | 'completed'
  | 'status';

export interface MaintenanceUpdateItem {
  id: string;
  timestamp: string;
  status: 'investigating' | 'in_progress' | 'monitoring' | 'resolved';
  message: LocalizedText;
}

export interface MaintenanceState {
  globalActive: boolean;
  emergencyActive: boolean;
  variant: MaintenanceVariant;
  title: LocalizedText;
  message: LocalizedText;
  startAt: string;
  endAt: string;
  estimatedCompletion: string;
  progressPercent: number;
  allowAdminBypass: boolean;
  affectedServiceIds: string[];
  serviceMaintenance: Record<
    string,
    {
      active: boolean;
      reason: LocalizedText;
      endAt?: string;
    }
  >;
  updates: MaintenanceUpdateItem[];
  history: Array<{
    id: string;
    variant: MaintenanceVariant;
    title: LocalizedText;
    startedAt: string;
    endedAt: string;
    summary: LocalizedText;
  }>;
}

export interface ErrorTemplateRecord {
  code: string;
  httpStatus?: number;
  category: 'client' | 'server' | 'runtime';
  title: LocalizedText;
  description: LocalizedText;
  recovery: LocalizedText;
  primaryAction: 'home' | 'retry' | 'sign_in' | 'status' | 'support';
}

export interface WebsiteAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: string;
  area: 'pages' | 'content' | 'navigation' | 'settings' | 'seo' | 'analytics' | 'adsense' | 'maintenance' | 'auth' | 'errors';
  action: string;
  target: string;
  summary: string;
}

export interface WebsiteContactSubmission {
  id: string;
  name: string;
  email: string;
  company: string;
  topic: string;
  message: string;
  createdAt: string;
}

export interface WebsiteDataState {
  settings: WebsiteSettings;
  navigation: NavigationConfig;
  pages: PageRecord[];
  articles: BlogArticleRecord[];
  jobs: CareerJobRecord[];
  faqs: FaqItemRecord[];
  testimonials: TestimonialRecord[];
  media: MediaAssetRecord[];
  seo: SeoSettings;
  redirects: RedirectRule[];
  analytics: AnalyticsSettings;
  adsense: AdSenseSettings;
  maintenance: MaintenanceState;
  errorTemplates: ErrorTemplateRecord[];
  auditLog: WebsiteAuditEntry[];
  contactSubmissions: WebsiteContactSubmission[];
}
