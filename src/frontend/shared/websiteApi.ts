import { emsApi } from '../environment/services/emsApi.ts';
import type {
  AdSenseSettings,
  AnalyticsEventType,
  BlogArticleRecord,
  CareerJobRecord,
  ConsentPreferences,
  ContentStatus,
  ErrorTemplateRecord,
  FaqItemRecord,
  Lang,
  MaintenanceState,
  MediaAssetRecord,
  NavigationConfig,
  PageRecord,
  RedirectRule,
  SeoAuditReport,
  TestimonialRecord,
  WebsiteSettings,
} from '../../modules/website/types.ts';

async function apiFetch<T>(url: string, init?: RequestInit, requireAuth = false): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  const token = emsApi.getToken();
  if (requireAuth && token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...init, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'error' in data
        ? String((data as { error: unknown }).error)
        : `HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = res.status;
    if (typeof data === 'object' && data && 'errorCode' in data) {
      err.code = String((data as { errorCode: unknown }).errorCode);
    }
    throw err;
  }
  return data as T;
}

export interface PageMetaPayload {
  slug: string;
  path: string;
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  og: { type: string; title: string; description: string; image: string; url: string; siteName: string };
  twitter: { card: string; site: string; title: string; description: string };
  hreflang: Array<{ lang: string; href: string }>;
  jsonLd: Array<Record<string, unknown>>;
}

export const websiteApi = {
  // Public
  getPublicSettings: () => apiFetch<WebsiteSettings>('/api/v1/public/settings'),
  getNavigation: () => apiFetch<NavigationConfig>('/api/v1/public/navigation'),
  getPublishedPages: () =>
    apiFetch<{ pages: Array<Pick<PageRecord, 'id' | 'slug' | 'path' | 'category' | 'template' | 'title' | 'description' | 'allowAds' | 'updatedAt'>> }>('/api/v1/public/pages'),
  getPageBySlug: (slug: string, lang: Lang) =>
    apiFetch<{ page: PageRecord; meta: PageMetaPayload }>(`/api/v1/public/pages/${encodeURIComponent(slug)}?lang=${lang}`),
  getPublicContent: (kind?: string) =>
    apiFetch<{
      articles: BlogArticleRecord[];
      jobs: CareerJobRecord[];
      faqs: FaqItemRecord[];
      testimonials: TestimonialRecord[];
      media: MediaAssetRecord[];
    }>(`/api/v1/public/content${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`),
  getLocales: (lang: Lang) =>
    apiFetch<{ lang: Lang; namespaces: Record<string, Record<string, any>> }>(`/api/v1/public/locales/${lang}`),
  getLiveStatus: () =>
    apiFetch<{
      summary: { total: number; running: number; degraded: number; failed: number; stopped: number };
      maintenance: { globalActive: boolean; emergencyActive: boolean; variant: string };
      services: Array<{ id: string; categoryNumber: number; name: string; nameAr: string; category: string; categoryAr: string; state: string; maintenanceActive: boolean }>;
    }>('/api/v1/public/status'),
  getErrorTemplate: (code: string) =>
    apiFetch<{ template: ErrorTemplateRecord; correlationId: string }>(`/api/v1/public/errors/${encodeURIComponent(code)}`),
  getMaintenance: () => apiFetch<MaintenanceState>('/api/v1/public/maintenance'),
  submitContact: (payload: { name: string; email: string; company: string; topic: string; message: string }) =>
    apiFetch<{ received: boolean; id: string }>('/api/v1/public/contact', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Auth Portal (centralized auth store)
  getAuthPortalStatus: () =>
    apiFetch<{
      registrationEnabled: boolean;
      requireEmailVerification: boolean;
      mfaRecommended: boolean;
      oauthConfigured: boolean;
      captchaMode: string;
      setupRequired: boolean;
      smtpConfigured: boolean;
      smsConfigured: boolean;
    }>('/api/v1/auth/portal/status'),
  portalLogin: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: { id: string; email: string; name: string; role: string }; permissions: string[] }>('/api/v1/auth/portal/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  portalRegister: (payload: { name: string; email: string; password: string }) =>
    apiFetch<{ user: { id: string; email: string; role: string }; notice: string; emailVerificationRequired: boolean; verificationEmailSent: boolean }>('/api/v1/auth/portal/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  portalForgotPassword: (email: string) =>
    apiFetch<{ accepted: boolean; emailDelivered: boolean; notice: string }>('/api/v1/auth/portal/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  // Consent, Analytics & AdSense evaluation
  getConsentConfig: () =>
    apiFetch<{ essential: true; analyticsAvailable: boolean; advertisingAvailable: boolean; respectDoNotTrack: boolean; privacyPolicyUrl: string; cookiePolicyUrl: string }>('/api/v1/consent/config'),
  saveConsent: (prefs: { analytics: boolean; advertising: boolean }) =>
    apiFetch<ConsentPreferences>('/api/v1/consent/preferences', {
      method: 'POST',
      body: JSON.stringify(prefs),
    }),
  trackEvent: (payload: { type: AnalyticsEventType; path: string; referrer?: string; language: Lang; consentAnalytics: boolean; campaign?: string; label?: string }) =>
    apiFetch<{ accepted: boolean; reason?: string }>('/api/v1/analytics/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  evaluateAds: (payload: { pageType: string; path: string; lang: Lang; device: 'desktop' | 'tablet' | 'mobile'; consentAdvertising: boolean; placementId?: string }) =>
    apiFetch<{ allowed: boolean; reason: string; placements: Array<{ id: string; position: string; unit?: { name: string; slotId: string; format: string } }> }>('/api/v1/adsense/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin management endpoints (require Bearer token)
  adminOverview: () =>
    apiFetch<{
      summary: Record<string, number | boolean | string>;
      settings: WebsiteSettings;
      navigation: NavigationConfig;
      seoAudit: SeoAuditReport;
      analytics: {
        settings: Record<string, any>;
        totals: Record<string, number>;
        topPages: Array<{ name: string; count: number }>;
        trafficSources: Array<{ name: string; count: number }>;
        devices: Array<{ name: string; count: number }>;
        browsers: Array<{ name: string; count: number }>;
        languages: Array<{ name: string; count: number }>;
        eventBreakdown: Array<{ name: string; count: number }>;
        recentEvents: Array<{ id: string; type: string; path: string; language: string; device: string; timestamp: string }>;
      };
      adsenseDiagnostics: { enabled: boolean; accountApprovalStatus: string; forbiddenPagesProtected: string[]; unitsCount: number; placementsCount: number; issues: string[] };
      maintenance: MaintenanceState;
      auditLog: Array<{ id: string; timestamp: string; actor: string; role: string; area: string; action: string; target: string; summary: string }>;
      contactSubmissions: Array<{ id: string; name: string; email: string; company: string; topic: string; message: string; createdAt: string }>;
    }>('/api/v1/website-management/overview', undefined, true),
  adminGetPages: () => apiFetch<{ pages: PageRecord[] }>('/api/v1/website-management/pages', undefined, true),
  adminSavePage: (page: Partial<PageRecord> & { slug: string }) =>
    apiFetch<{ page: PageRecord }>('/api/v1/website-management/pages', { method: 'POST', body: JSON.stringify(page) }, true),
  adminSetWorkflow: (slug: string, status: ContentStatus) =>
    apiFetch<{ page: PageRecord }>(`/api/v1/website-management/pages/${encodeURIComponent(slug)}/workflow`, { method: 'POST', body: JSON.stringify({ status }) }, true),
  adminRollbackPage: (slug: string, version: number) =>
    apiFetch<{ page: PageRecord }>(`/api/v1/website-management/pages/${encodeURIComponent(slug)}/rollback`, { method: 'POST', body: JSON.stringify({ version }) }, true),
  adminDeletePage: (slug: string) =>
    apiFetch<{ deleted: boolean }>(`/api/v1/website-management/pages/${encodeURIComponent(slug)}`, { method: 'DELETE' }, true),
  adminGetPageComponents: (slug: string) =>
    apiFetch<{
      slug: string;
      components: Array<{
        id: string;
        page_id: string;
        component_name: 'Head' | 'Headr' | 'Body' | 'Spider' | 'Section1' | 'Section2' | 'Section3' | 'Footer';
        position_order: number;
        enabled: number;
        config_json: string;
        content_json: string;
        updated_at: string;
      }>;
    }>(`/api/v1/website-management/pages/${encodeURIComponent(slug)}/components`, undefined, true),
  adminUpdatePageComponent: (
    slug: string,
    componentName: 'Head' | 'Headr' | 'Body' | 'Spider' | 'Section1' | 'Section2' | 'Section3' | 'Footer',
    payload: { config?: Record<string, unknown>; content?: Record<string, unknown>; enabled?: boolean }
  ) =>
    apiFetch<{
      slug: string;
      components: Array<{
        id: string;
        page_id: string;
        component_name: 'Head' | 'Headr' | 'Body' | 'Spider' | 'Section1' | 'Section2' | 'Section3' | 'Footer';
        position_order: number;
        enabled: number;
        config_json: string;
        content_json: string;
        updated_at: string;
      }>;
    }>(
      `/api/v1/website-management/pages/${encodeURIComponent(slug)}/components/${encodeURIComponent(componentName)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      true
    ),
  adminUpdateSettings: (patch: Partial<WebsiteSettings>) =>
    apiFetch<{ settings: WebsiteSettings }>('/api/v1/website-management/settings', { method: 'PUT', body: JSON.stringify(patch) }, true),
  adminUpdateSeo: (patch: Record<string, unknown>) =>
    apiFetch<{ seo: Record<string, any> }>('/api/v1/seo/settings', { method: 'PUT', body: JSON.stringify(patch) }, true),
  adminGetSeo: () => apiFetch<{ seo: Record<string, any>; redirects: RedirectRule[] }>('/api/v1/seo/settings', undefined, true),
  adminAddRedirect: (rule: { fromPath: string; toPath: string; statusCode: 301 | 302 }) =>
    apiFetch<{ redirect: RedirectRule }>('/api/v1/seo/redirects', { method: 'POST', body: JSON.stringify(rule) }, true),
  adminDeleteRedirect: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/v1/seo/redirects/${encodeURIComponent(id)}`, { method: 'DELETE' }, true),
  adminUpdateAnalytics: (patch: Record<string, unknown>) =>
    apiFetch('/api/v1/analytics/settings', { method: 'PUT', body: JSON.stringify(patch) }, true),
  adminGetAdSense: () => apiFetch<{ adsense: AdSenseSettings; diagnostics: Record<string, any> }>('/api/v1/adsense/settings', undefined, true),
  adminUpdateAdSense: (patch: Partial<AdSenseSettings>) =>
    apiFetch<{ adsense: AdSenseSettings; diagnostics: Record<string, any> }>('/api/v1/adsense/settings', { method: 'PUT', body: JSON.stringify(patch) }, true),
  adminUpdateMaintenance: (patch: Partial<MaintenanceState>) =>
    apiFetch<{ maintenance: MaintenanceState }>('/api/v1/maintenance/settings', { method: 'PUT', body: JSON.stringify(patch) }, true),
  adminAddMaintenanceUpdate: (payload: { status: 'investigating' | 'in_progress' | 'monitoring' | 'resolved'; message: { en: string; ar: string } }) =>
    apiFetch<{ maintenance: MaintenanceState }>('/api/v1/maintenance/updates', { method: 'POST', body: JSON.stringify(payload) }, true),
};
