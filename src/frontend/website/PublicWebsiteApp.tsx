import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  ExternalLink,
  Search,
  ShieldCheck,
} from 'lucide-react';
import heroIllustration from '../../assets/images/cloud_architecture_hero_1798215830812.jpg';
import { websiteApi, type PageMetaPayload } from '../shared/websiteApi.ts';
import { sendAnalyticsEvent } from '../shared/analyticsClient.ts';
import { PageLayout } from '../../core/page/PageLayout.tsx';
import { globalPageRegistry } from '../../core/page/registerAllPages.ts';
import { REQUIRED_PAGE_COMPONENTS, type PageDefinition } from '../../core/page/PageSchema.ts';
import { WebsiteHeader } from './components/WebsiteHeader.tsx';
import { WebsiteFooter } from './components/WebsiteFooter.tsx';
import { ConsentBanner } from './components/ConsentBanner.tsx';
import { AdSlot } from './components/AdSlot.tsx';
import type {
  BlogArticleRecord,
  CareerJobRecord,
  FaqItemRecord,
  Lang,
  NavigationConfig,
  PageRecord,
  TestimonialRecord,
  WebsiteSettings,
} from '../../modules/website/types.ts';

interface PublicWebsiteAppProps {
  currentPath: string;
  locale: Lang;
  theme: 'light' | 'dark';
  onNavigate: (path: string) => void;
  onLocaleChange: (next: Lang) => void;
  onThemeToggle: () => void;
  onNotFound: (missingPath: string) => void;
}

export function PublicWebsiteApp({
  currentPath,
  locale,
  theme,
  onNavigate,
  onLocaleChange,
  onThemeToggle,
  onNotFound,
}: PublicWebsiteAppProps) {
  const isAr = locale === 'ar';
  const ArrowIcon = isAr ? ArrowLeft : ArrowRight;

  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [navigation, setNavigation] = useState<NavigationConfig | null>(null);
  const [locales, setLocales] = useState<Record<string, Record<string, any>>>({});
  const [allPages, setAllPages] = useState<Array<Pick<PageRecord, 'id' | 'slug' | 'path' | 'category' | 'template' | 'title' | 'description' | 'allowAds' | 'updatedAt'>>>([]);
  const [activePage, setActivePage] = useState<PageRecord | null>(null);
  const [pageMeta, setPageMeta] = useState<PageMetaPayload | null>(null);
  const [articles, setArticles] = useState<BlogArticleRecord[]>([]);
  const [jobs, setJobs] = useState<CareerJobRecord[]>([]);
  const [faqs, setFaqs] = useState<FaqItemRecord[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialRecord[]>([]);
  const [liveStatus, setLiveStatus] = useState<{
    summary: { total: number; running: number; degraded: number; failed: number; stopped: number };
    services: Array<{ id: string; categoryNumber: number; name: string; nameAr: string; category: string; categoryAr: string; state: string; maintenanceActive: boolean }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Consent state (persists only preference flags — never tokens)
  const [consentOpen, setConsentOpen] = useState(false);
  const [consent, setConsent] = useState<{ analytics: boolean; advertising: boolean }>(() => {
    try {
      const saved = window.localStorage.getItem('stratum_consent');
      if (saved) return JSON.parse(saved) as { analytics: boolean; advertising: boolean };
    } catch {
      // Ignore storage errors
    }
    return { analytics: false, advertising: false };
  });

  useEffect(() => {
    try {
      if (!window.localStorage.getItem('stratum_consent')) {
        setConsentOpen(true);
      }
    } catch {
      // Ignore
    }
  }, []);

  // Filters & interactive forms
  const [serviceSearch, setServiceSearch] = useState('');
  const [articleFilter, setArticleFilter] = useState('all');
  const [contactForm, setContactForm] = useState({ name: '', email: '', company: '', topic: 'enterprise', message: '' });
  const [contactState, setContactState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [contactError, setContactError] = useState('');

  // Load shared site metadata & content once
  useEffect(() => {
    Promise.all([
      websiteApi.getPublicSettings(),
      websiteApi.getNavigation(),
      websiteApi.getPublishedPages(),
      websiteApi.getPublicContent(),
      websiteApi.getLiveStatus(),
    ])
      .then(([s, nav, pg, content, status]) => {
        setSettings(s);
        setNavigation(nav);
        setAllPages(pg.pages);
        setArticles(content.articles);
        setJobs(content.jobs);
        setFaqs(content.faqs);
        setTestimonials(content.testimonials);
        setLiveStatus(status);
      })
      .catch(() => {});
  }, []);

  // Load locale files whenever language switches
  useEffect(() => {
    websiteApi
      .getLocales(locale)
      .then((res) => setLocales(res.namespaces))
      .catch(() => {});
  }, [locale]);

  // Match article detail or job detail sub-routes
  const articleDetailSlug = currentPath.startsWith('/blog/') && currentPath !== '/blog/categories' && currentPath !== '/blog/tags'
    ? currentPath.slice('/blog/'.length)
    : null;
  const jobDetailSlug = currentPath.startsWith('/careers/') ? currentPath.slice('/careers/'.length) : null;

  // Resolve active CMS page for current path
  useEffect(() => {
    const cleanPath = currentPath === '/' ? '/' : currentPath.replace(/\/+$/, '');
    if (articleDetailSlug || jobDetailSlug) {
      setLoading(false);
      setActivePage(null);
      setPageMeta(null);
      return;
    }

    const matchedSlug =
      cleanPath === '/'
        ? 'home'
        : cleanPath === '/blog/categories'
          ? 'blog-categories'
          : cleanPath === '/blog/tags'
            ? 'blog-tags'
            : cleanPath.replace(/^\/+/, '');

    setLoading(true);
    websiteApi
      .getPageBySlug(matchedSlug, locale)
      .then(({ page, meta }) => {
        setActivePage(page);
        setPageMeta(meta);
      })
      .catch((err: Error & { status?: number }) => {
        if (err.status === 404) {
          onNotFound(cleanPath);
        }
      })
      .finally(() => setLoading(false));
  }, [currentPath, locale, articleDetailSlug, jobDetailSlug, onNotFound]);

  const handleSaveConsent = async (prefs: { analytics: boolean; advertising: boolean }) => {
    setConsent(prefs);
    setConsentOpen(false);
    try {
      window.localStorage.setItem('stratum_consent', JSON.stringify(prefs));
      await websiteApi.saveConsent(prefs);
    } catch {
      // Ignore
    }
  };

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactState('sending');
    setContactError('');
    try {
      await websiteApi.submitContact(contactForm);
      setContactState('sent');
      setContactForm({ name: '', email: '', company: '', topic: 'enterprise', message: '' });
      sendAnalyticsEvent({ type: 'form_submit', path: currentPath, language: locale, consentAnalytics: consent.analytics, label: 'contact' });
    } catch (err) {
      setContactState('error');
      setContactError(err instanceof Error ? err.message : 'Submission failed.');
    }
  };

  const filteredServices = useMemo(() => {
    if (!liveStatus) return [];
    const q = serviceSearch.trim().toLowerCase();
    return liveStatus.services.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.nameAr.includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
    );
  }, [liveStatus, serviceSearch]);

  const selectedArticle = articleDetailSlug ? articles.find((a) => a.slug === articleDetailSlug) : null;
  const selectedJob = jobDetailSlug ? jobs.find((j) => j.slug === jobDetailSlug) : null;
  const filteredArticles = useMemo(() => {
    if (articleFilter === 'all') return articles;
    return articles.filter((a) => a.category === articleFilter || a.kind === articleFilter);
  }, [articles, articleFilter]);

  const pub = locales.public ?? {};
  const heroLoc = pub.hero ?? {};

  const cleanRoutePath = currentPath === '/' ? '/' : currentPath.replace(/\/+$/, '');
  const matchedRouteSlug =
    cleanRoutePath === '/'
      ? 'home'
      : cleanRoutePath === '/blog/categories'
        ? 'blog-categories'
        : cleanRoutePath === '/blog/tags'
          ? 'blog-tags'
          : cleanRoutePath.replace(/^\/+/, '');

  const resolvedPageDef: PageDefinition = useMemo(() => {
    if (articleDetailSlug) {
      const base = globalPageRegistry.get('public:blog-detail')!;
      return {
        ...base,
        path: cleanRoutePath,
        head: {
          ...base.head,
          canonicalPath: cleanRoutePath,
          title: selectedArticle
            ? { ar: `${selectedArticle.title.ar} – ستراتوم كلاود`, en: `${selectedArticle.title.en} – Stratum Cloud` }
            : base.head.title,
          description: selectedArticle ? selectedArticle.excerpt : base.head.description,
        },
      };
    }
    if (jobDetailSlug) {
      const base = globalPageRegistry.get('public:career-detail')!;
      return {
        ...base,
        path: cleanRoutePath,
        head: {
          ...base.head,
          canonicalPath: cleanRoutePath,
          title: selectedJob
            ? { ar: `${selectedJob.title.ar} – ستراتوم كلاود`, en: `${selectedJob.title.en} – Stratum Cloud` }
            : base.head.title,
          description: selectedJob ? selectedJob.summary : base.head.description,
        },
      };
    }
    const registered = globalPageRegistry.get(`public:${matchedRouteSlug}`);
    if (registered) return registered;

    return {
      id: `public:dynamic-${matchedRouteSlug || 'page'}`,
      name: activePage?.title.en || matchedRouteSlug || 'Public Page',
      path: cleanRoutePath,
      pageType: 'public',
      version: '1.0.0',
      structure: REQUIRED_PAGE_COMPONENTS,
      head: {
        title: activePage?.title ?? { ar: 'ستراتوم كلاود', en: 'Stratum Cloud' },
        description: activePage?.description ?? { ar: 'صفحة عامة ديناميكية', en: 'Dynamic public page' },
        canonicalPath: cleanRoutePath,
        robots: 'index, follow',
        ogType: 'website',
        twitterCard: 'summary_large_image',
      },
      headr: {
        variant: 'public',
        showLogo: true,
        showNav: true,
        showAdminLink: true,
        showLanguageSwitcher: true,
        showThemeSwitcher: true,
      },
      body: {
        maxWidthClass: '',
        paddingClass: '',
        ariaLabel: activePage?.title[locale] || 'Public Page',
      },
      spider: {
        pageId: `public:dynamic-${matchedRouteSlug || 'page'}`,
        analyticsEvent: 'page_view',
        trackAnalytics: true,
        lifecycleTag: 'active',
      },
      section1: { id: `dynamic-${matchedRouteSlug}-s1`, title: { en: 'Introduction', ar: 'المقدمة' } },
      section2: { id: `dynamic-${matchedRouteSlug}-s2`, title: { en: 'Primary Content', ar: 'المحتوى الرئيسي' } },
      section3: { id: `dynamic-${matchedRouteSlug}-s3`, title: { en: 'Related & Support', ar: 'محتوى ذو صلة ودعم' } },
      footer: {
        variant: 'full',
        showNavigation: true,
        showLegal: true,
        showContact: true,
        showSocial: true,
        showLanguageOption: true,
      },
      permissions: ['public'],
      seoEnabled: true,
      analyticsEnabled: true,
      visibility: 'public',
      lifecycle: 'active',
    };
  }, [articleDetailSlug, jobDetailSlug, selectedArticle, selectedJob, matchedRouteSlug, cleanRoutePath, activePage, locale]);

  const section1Content = loading ? null : articleDetailSlug && selectedArticle ? (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-14 pb-6 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('/blog')}
        className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
      >
        {isAr ? 'العودة إلى المدونة' : 'Back to Blog'}
      </button>
      <div className="text-xs text-slate-500 flex items-center gap-2 tabular-nums">
        <span className="uppercase">{selectedArticle.category}</span>
        <span aria-hidden="true">·</span>
        <span>{selectedArticle.publishedAt.slice(0, 10)}</span>
        <span aria-hidden="true">·</span>
        <span>{selectedArticle.readTimeMinutes} min</span>
      </div>
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
        {selectedArticle.title[locale]}
      </h1>
      <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
        {selectedArticle.excerpt[locale]}
      </p>
    </div>
  ) : jobDetailSlug && selectedJob ? (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-14 pb-6 space-y-6">
      <button type="button" onClick={() => onNavigate('/careers')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
        {isAr ? 'العودة للوظائف' : 'Back to Careers'}
      </button>
      <div className="space-y-2">
        <div className="text-xs text-slate-500">
          {selectedJob.department[locale]} · {selectedJob.location[locale]} · {selectedJob.employmentType}
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{selectedJob.title[locale]}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{selectedJob.summary[locale]}</p>
      </div>
    </div>
  ) : activePage ? (
    <div>
      {activePage.path !== '/' && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
          <nav aria-label="Breadcrumb" className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-1.5 text-xs text-slate-500">
            <button type="button" onClick={() => onNavigate('/')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
              {isAr ? 'الرئيسية' : 'Home'}
            </button>
            <ChevronRight className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
            <span className="text-slate-900 dark:text-slate-200 font-medium">{activePage.title[locale]}</span>
          </nav>
        </div>
      )}

      {activePage.template === 'home' ? (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.15]">
                {heroLoc.title || activePage.title[locale]}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                {heroLoc.subtitle || activePage.description[locale]}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/trial')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  {heroLoc.primaryCta || (isAr ? 'ابدأ التجربة المجانية' : 'Start Free Trial')}
                  <ArrowIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/platform')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-900 text-sm font-medium transition-colors cursor-pointer"
                >
                  {heroLoc.secondaryCta || (isAr ? 'استكشف المنصة' : 'Explore Platform')}
                </button>
              </div>
            </div>
            <div className="lg:col-span-6">
              <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 aspect-video">
                <img
                  src={heroIllustration}
                  alt={isAr ? 'مخطط معماري للبنية السحابية المعيارية' : 'Modular enterprise cloud infrastructure layers'}
                  loading="eager"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6 text-start">
              <div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">{liveStatus?.summary.total ?? 75}</div>
                <div className="text-xs text-slate-500 mt-1">{pub.metrics?.serviceCategories || (isAr ? 'فئة خدمة' : 'Service Categories')}</div>
              </div>
              <div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">624</div>
                <div className="text-xs text-slate-500 mt-1">{pub.metrics?.envVariables || (isAr ? 'متغير إعداد مُدار' : 'Managed Config Keys')}</div>
              </div>
              <div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">75</div>
                <div className="text-xs text-slate-500 mt-1">{pub.metrics?.versionedApis || (isAr ? 'واجهة REST مُصدَرة' : 'Versioned REST APIs')}</div>
              </div>
              <div>
                <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">AR / EN</div>
                <div className="text-xs text-slate-500 mt-1">{pub.metrics?.localesSupported || (isAr ? 'لغة مدعومة (RTL/LTR)' : 'Languages (RTL/LTR)')}</div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-3">
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {activePage.title[locale]}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
              {activePage.description[locale]}
            </p>
          </div>
        </div>
      )}
    </div>
  ) : null;

  const section2Content = loading ? (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-24 text-center text-sm text-slate-500">
      {locales.common?.loading || (isAr ? 'جارٍ التحميل...' : 'Loading...')}
    </div>
  ) : articleDetailSlug && selectedArticle ? (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 pb-14 space-y-6">
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-8 whitespace-pre-line">
        {selectedArticle.body[locale]}
      </div>
      <AdSlot pageType="blog" path={currentPath} placementId="blog-article-inline" locale={locale} consentAdvertising={consent.advertising} />
    </article>
  ) : jobDetailSlug && selectedJob ? (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pb-14 space-y-6">
      <div className="space-y-2 pt-4 border-t border-slate-200 dark:border-slate-800">
        <h2 className="text-sm font-semibold">{isAr ? 'المتطلبات' : 'Requirements'}</h2>
        <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
          {selectedJob.requirements.map((req, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>{req[locale]}</span>
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={() => onNavigate('/contact')}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
      >
        {isAr ? 'التقدم عبر صفحة التواصل' : 'Apply via Contact'}
        <ArrowIcon className="w-4 h-4" />
      </button>
    </div>
  ) : activePage ? (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 space-y-16">
      {activePage.blocks.map((block) => {
        if (block.type === 'grid') {
          return (
            <section key={block.id} className="space-y-6">
              {block.heading && (
                <div className="max-w-2xl space-y-2">
                  <h2 className="text-2xl font-semibold tracking-tight">{block.heading[locale]}</h2>
                  {block.body && <p className="text-sm text-slate-600 dark:text-slate-400">{block.body[locale]}</p>}
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {(block.items ?? []).map((item, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title[locale]}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.description[locale]}</p>
                    </div>
                    {item.href && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.href!)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
                      >
                        {isAr ? 'استكشف' : 'Explore'}
                        <ArrowIcon className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === 'pricing_tiers') {
          return (
            <section key={block.id} className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {(block.items ?? []).map((tier, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg border p-6 flex flex-col justify-between gap-6 ${
                    idx === 1
                      ? 'border-blue-600 bg-white dark:bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="space-y-3">
                    <h3 className="text-base font-semibold">{tier.title[locale]}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{tier.description[locale]}</p>
                    <div className="text-2xl font-bold tabular-nums pt-2" dir="ltr">{tier.price}</div>
                    <ul className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
                      {(tier.features ?? []).map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                          <span>{f[locale]}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(tier.href || '/contact')}
                    className={`w-full py-2 px-4 rounded-md text-xs font-medium cursor-pointer ${
                      idx === 1
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isAr ? 'اختر الباقة' : 'Choose Plan'}
                  </button>
                </div>
              ))}
            </section>
          );
        }

        if (block.type === 'status_board') {
          return (
            <section key={block.id} className="space-y-5">
              {block.heading && <h2 className="text-xl font-semibold">{block.heading[locale]}</h2>}
              {liveStatus && (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500">{isAr ? 'إجمالي الخدمات' : 'Total Services'}</span>
                      <div className="text-xl font-semibold mt-0.5">{liveStatus.summary.total}</div>
                    </div>
                    <div>
                      <span className="text-emerald-700 dark:text-emerald-400">{isAr ? 'قيد التشغيل' : 'Running'}</span>
                      <div className="text-xl font-semibold mt-0.5">{liveStatus.summary.running}</div>
                    </div>
                    <div>
                      <span className="text-amber-700 dark:text-amber-400">{isAr ? 'متراجعة' : 'Degraded'}</span>
                      <div className="text-xl font-semibold mt-0.5">{liveStatus.summary.degraded}</div>
                    </div>
                    <div>
                      <span className="text-red-700 dark:text-red-400">{isAr ? 'غير متاحة' : 'Failed'}</span>
                      <div className="text-xl font-semibold mt-0.5">{liveStatus.summary.failed}</div>
                    </div>
                  </div>
                  {activePage.template === 'status' && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                      <table className="w-full text-xs text-start">
                        <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5 text-start font-medium">#</th>
                            <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الخدمة' : 'Service'}</th>
                            <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الفئة' : 'Category'}</th>
                            <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الحالة' : 'State'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {liveStatus.services.map((s) => (
                            <tr key={s.id}>
                              <td className="px-4 py-2 tabular-nums text-slate-400">{s.categoryNumber}</td>
                              <td className="px-4 py-2 font-medium">{isAr ? s.nameAr : s.name}</td>
                              <td className="px-4 py-2 text-slate-500">{isAr ? s.categoryAr : s.category}</td>
                              <td className="px-4 py-2 font-mono text-[11px]">{s.maintenanceActive ? 'MAINTENANCE' : s.state}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </section>
          );
        }

        if (block.type === 'article_list') {
          return (
            <section key={block.id} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {block.heading && <h2 className="text-xl font-semibold">{block.heading[locale]}</h2>}
                <div className="flex flex-wrap gap-2 text-xs">
                  {['all', 'blog', 'guide', 'tutorial', 'news', 'case_study'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setArticleFilter(f)}
                      className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                        articleFilter === f
                          ? 'border-blue-600 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredArticles.map((art) => (
                  <article key={art.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="text-[11px] text-slate-500 uppercase tabular-nums">
                        {art.kind} · {art.publishedAt.slice(0, 10)} · {art.readTimeMinutes}m
                      </div>
                      <h3 className="text-sm font-semibold leading-snug">{art.title[locale]}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{art.excerpt[locale]}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/blog/${art.slug}`)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
                    >
                      {isAr ? 'اقرأ المقال' : 'Read Article'}
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </button>
                  </article>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === 'faq_list') {
          return (
            <section key={block.id} className="space-y-4 max-w-3xl">
              {block.heading && <h2 className="text-xl font-semibold">{block.heading[locale]}</h2>}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                {faqs.map((faq) => (
                  <details key={faq.id} className="p-5 group">
                    <summary className="text-sm font-medium cursor-pointer list-none flex items-center justify-between gap-3">
                      <span>{faq.question[locale]}</span>
                      <span className="text-slate-400 group-open:rotate-45 transition-transform text-lg leading-none">+</span>
                    </summary>
                    <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {faq.answer[locale]}
                    </p>
                  </details>
                ))}
              </div>
            </section>
          );
        }

        if (block.type === 'jobs_list') {
          return (
            <section key={block.id} className="space-y-4">
              {jobs.map((job) => (
                <div key={job.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs text-slate-500">
                      {job.department[locale]} · {job.location[locale]} · {job.employmentType}
                    </div>
                    <h3 className="text-base font-semibold">{job.title[locale]}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{job.summary[locale]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/careers/${job.slug}`)}
                    className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    {isAr ? 'عرض التفاصيل' : 'View Role'}
                  </button>
                </div>
              ))}
            </section>
          );
        }

        if (block.type === 'contact_form') {
          return (
            <section key={block.id} className="max-w-xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              <form onSubmit={handleContactSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">{pub.contact?.name || (isAr ? 'الاسم' : 'Name')}</label>
                    <input required value={contactForm.name} onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">{pub.contact?.email || (isAr ? 'البريد الإلكتروني' : 'Email')}</label>
                    <input required type="email" dir="ltr" value={contactForm.email} onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1">{pub.contact?.company || (isAr ? 'المؤسسة' : 'Organization')}</label>
                    <input value={contactForm.company} onChange={(e) => setContactForm({ ...contactForm, company: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">{pub.contact?.topic || (isAr ? 'الموضوع' : 'Topic')}</label>
                    <select value={contactForm.topic} onChange={(e) => setContactForm({ ...contactForm, topic: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                      <option value="enterprise">Enterprise</option>
                      <option value="support">Support</option>
                      <option value="security">Security</option>
                      <option value="sales">Sales</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">{pub.contact?.message || (isAr ? 'الرسالة' : 'Message')}</label>
                  <textarea required rows={4} value={contactForm.message} onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
                </div>
                {contactState === 'sent' && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">{pub.contact?.sent || (isAr ? 'تم استلام رسالتك.' : 'Thank you. Your inquiry has been recorded.')}</p>
                )}
                {contactState === 'error' && (
                  <p className="text-xs text-red-700 dark:text-red-400">{contactError}</p>
                )}
                <button type="submit" disabled={contactState === 'sending'} className="px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60">
                  {isAr ? 'إرسال الرسالة' : 'Send Inquiry'}
                </button>
              </form>
            </section>
          );
        }

        if (block.type === 'sitemap_tree') {
          const groups = ['core', 'product', 'developers', 'content', 'company', 'support', 'legal', 'custom'] as const;
          return (
            <section key={block.id} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {groups.map((grp) => {
                const list = allPages.filter((p) => p.category === grp);
                if (list.length === 0) return null;
                return (
                  <div key={grp} className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{grp}</h3>
                    <ul className="space-y-1.5 text-xs">
                      {list.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => onNavigate(p.path)} className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer text-start">
                            {p.title[locale]}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Machine-Readable</h3>
                <ul className="space-y-1.5 text-xs font-mono" dir="ltr">
                  <li><a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1">/sitemap.xml <ExternalLink className="w-3 h-3" /></a></li>
                  <li><a href="/sitemap-index.xml" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1">/sitemap-index.xml <ExternalLink className="w-3 h-3" /></a></li>
                  <li><a href="/robots.txt" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1">/robots.txt <ExternalLink className="w-3 h-3" /></a></li>
                  <li><a href="/ads.txt" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline inline-flex items-center gap-1">/ads.txt <ExternalLink className="w-3 h-3" /></a></li>
                </ul>
              </div>
            </section>
          );
        }

        if (block.type === 'ad_slot') {
          return (
            <AdSlot
              key={block.id}
              pageType={activePage.template}
              path={activePage.path}
              placementId={block.adPlacementId}
              locale={locale}
              consentAdvertising={consent.advertising}
            />
          );
        }

        return (
          <section key={block.id} className="space-y-6 max-w-4xl">
            {block.body && <p className="text-sm text-slate-700 dark:text-slate-300 leading-8">{block.body[locale]}</p>}
            {(block.items ?? []).length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {(block.items ?? []).map((item, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                    <h3 className="text-sm font-semibold">{item.title[locale]}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.description[locale]}</p>
                  </div>
                ))}
              </div>
            )}
            {activePage.allowAds && (
              <AdSlot pageType={activePage.template} path={activePage.path} locale={locale} consentAdvertising={consent.advertising} />
            )}
          </section>
        );
      })}

      {activePage.template === 'services' && liveStatus && (
        <section className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="search"
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              placeholder={isAr ? 'ابحث في 75 خدمة...' : 'Search 75 services...'}
              className="w-full ps-9 pe-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredServices.map((s) => (
              <div key={s.id} className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-slate-400 tabular-nums">#{s.categoryNumber} · {isAr ? s.categoryAr : s.category}</div>
                  <div className="text-sm font-medium truncate">{isAr ? s.nameAr : s.name}</div>
                </div>
                <span className="text-[11px] font-mono text-slate-500 shrink-0">{s.state}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {['reviews', 'testimonials', 'customers'].includes(activePage.slug) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {testimonials.map((item) => (
            <blockquote key={item.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">“{item.quote[locale]}”</p>
              <footer className="text-xs text-slate-500">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{item.author}</span> · {item.role[locale]} · {item.company}
              </footer>
            </blockquote>
          ))}
        </section>
      )}
    </div>
  ) : null;

  const section3Content = !loading && activePage && activePage.template === 'home' ? (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>{isAr ? 'جاهزية مؤسسية' : 'Enterprise Governance'}</span>
          </div>
          <h2 className="text-xl font-semibold">
            {pub.sections?.readyToStart || (isAr ? 'هل أنت مستعد لإدارة منصتك السحابية بوضوح؟' : 'Ready to govern your cloud stack with clarity?')}
          </h2>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <button type="button" onClick={() => onNavigate('/admin')} className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            {isAr ? 'فتح لوحة الإدارة' : 'Open Admin Console'}
          </button>
          <button type="button" onClick={() => onNavigate('/contact')} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer">
            {isAr ? 'تواصل مع المبيعات' : 'Contact Sales'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <PageLayout
        page={resolvedPageDef}
        locale={locale}
        theme={theme}
        consentAnalytics={consent.analytics}
        onNavigate={onNavigate}
        onLocaleChange={onLocaleChange}
        onThemeToggle={onThemeToggle}
        titleOverride={pageMeta?.title}
        descriptionOverride={pageMeta?.description}
        canonicalUrlOverride={pageMeta?.canonicalUrl}
        robotsOverride={pageMeta?.robots}
        jsonLdOverride={pageMeta?.jsonLd}
        hreflangOverride={pageMeta?.hreflang}
        headrSlot={
          <>
            <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 focus:bg-blue-600 focus:text-white focus:px-3 focus:py-2 focus:rounded-md text-xs">
              {locales.common?.skipToContent || 'Skip to main content'}
            </a>
            <WebsiteHeader
              settings={settings}
              navigation={navigation}
              locale={locale}
              theme={theme}
              currentPath={currentPath}
              onNavigate={onNavigate}
              onLocaleChange={onLocaleChange}
              onThemeToggle={onThemeToggle}
              t={locales}
            />
          </>
        }
        section1Slot={section1Content}
        section2Slot={section2Content}
        section3Slot={section3Content}
        footerSlot={
          <WebsiteFooter
            settings={settings}
            navigation={navigation}
            locale={locale}
            onNavigate={onNavigate}
            onOpenConsent={() => setConsentOpen(true)}
          />
        }
      />

      <ConsentBanner
        locale={locale}
        open={consentOpen}
        initialAnalytics={consent.analytics}
        initialAdvertising={consent.advertising}
        onSave={handleSaveConsent}
        onNavigate={onNavigate}
      />
    </>
  );
}
