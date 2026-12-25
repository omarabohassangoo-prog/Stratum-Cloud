import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ActorContext } from '../../core/environment/types.ts';
import { DatabaseEngine } from '../../core/database/index.ts';
import type { RequiredPageComponent } from '../../core/page/PageSchema.ts';
import { createRepositories, type DbPageComponentRow, type PlatformRepositories } from '../../repositories/index.ts';
import type {
  AdPlacementRecord,
  AdSenseSettings,
  AdUnitRecord,
  AnalyticsEventRecord,
  AnalyticsEventType,
  BlogArticleRecord,
  CareerJobRecord,
  ContentStatus,
  ErrorTemplateRecord,
  FaqItemRecord,
  Lang,
  LocalizedText,
  MaintenanceState,
  MediaAssetRecord,
  NavigationConfig,
  PageRecord,
  RedirectRule,
  SeoAuditReport,
  TestimonialRecord,
  WebsiteAuditEntry,
  WebsiteContactSubmission,
  WebsiteDataState,
  WebsiteSettings,
} from './types.ts';
import { createInitialWebsiteState } from './seedData.ts';

const FORBIDDEN_ADS_KEYWORDS = [
  'login',
  'register',
  'password',
  'reset',
  'auth',
  'payment',
  'checkout',
  'billing',
  'dashboard',
  'admin',
  'error',
  'maintenance',
  'restricted',
  'private',
  'status',
];

const PII_FIELD_PATTERN = /(password|passcode|token|secret|card|cvv|ssn|iban|cookie|authorization)/i;

/**
 * Production SQLite-backed store powering the Public Website CMS, Mandatory 8-Component
 * Page Engine, Content Resolution Engine, SEO Engine, Privacy-Aware Visitor Analytics,
 * Consent Records, Policy-Compliant AdSense Engine, Error Templates, and Maintenance System.
 */
export class WebsiteStore {
  private readonly storeDir: string;
  private readonly legacyStatePath: string;
  private readonly legacyEventsPath: string;
  private readonly localesRoot: string;
  private readonly localeCache = new Map<string, Record<string, unknown>>();
  private readonly dedupWindow = new Map<string, number>();
  private readonly repos: PlatformRepositories;
  private readonly ownsEngine: boolean;
  private state: WebsiteDataState;
  private events: AnalyticsEventRecord[] = [];
  private readonly salt = crypto.randomBytes(16).toString('hex');

  constructor(dataDir: string, workspaceRoot: string, repos?: PlatformRepositories) {
    this.storeDir = path.resolve(dataDir, 'website');
    fs.mkdirSync(this.storeDir, { recursive: true });
    this.legacyStatePath = path.resolve(this.storeDir, 'state.json');
    this.legacyEventsPath = path.resolve(this.storeDir, 'analytics-events.json');
    this.localesRoot = path.resolve(workspaceRoot, 'locales');

    if (repos) {
      this.repos = repos;
      this.ownsEngine = false;
    } else {
      const engine = new DatabaseEngine({ dataDir: this.storeDir, dbFileName: 'website.db' });
      engine.initialize();
      this.repos = createRepositories(engine);
      this.ownsEngine = true;
    }

    this.state = this.loadOrSeedSqliteState();
    this.events = this.repos.analytics.loadEvents(5000);
    this.pruneAnalyticsEvents();
  }

  public getRepositories(): PlatformRepositories {
    return this.repos;
  }

  public close(): void {
    if (this.ownsEngine) {
      this.repos.engine.close();
    }
  }

  public getState(): WebsiteDataState {
    return this.state;
  }

  public getSettings(): WebsiteSettings {
    return this.state.settings;
  }

  public getPublicSettings() {
    const s = this.state.settings;
    return {
      siteName: s.siteName,
      tagline: s.tagline,
      logoText: s.logoText,
      faviconUrl: s.faviconUrl,
      contactEmail: s.contactEmail,
      supportEmail: s.supportEmail,
      salesEmail: s.salesEmail,
      phone: s.phone,
      address: s.address,
      socialLinks: s.socialLinks,
      defaultLanguage: s.defaultLanguage,
      supportedLanguages: s.supportedLanguages,
      siteBaseUrl: s.siteBaseUrl,
      themeDefault: s.themeDefault,
      headerShowStatus: s.headerShowStatus,
      headerShowAdminLink: s.headerShowAdminLink,
      footerLegalNote: s.footerLegalNote,
      authSettings: {
        registrationEnabled: s.authSettings.registrationEnabled,
        requireEmailVerification: s.authSettings.requireEmailVerification,
        mfaRecommended: s.authSettings.mfaRecommended,
        oauthConfigured: s.authSettings.oauthConfigured,
        captchaMode: s.authSettings.captchaMode,
      },
      errorSettings: s.errorSettings,
      performanceSettings: s.performanceSettings,
    };
  }

  /**
   * Loads modular translation JSON files from /locales/{lang}/{ns}.json safely.
   */
  public getLocaleNamespace(lang: Lang, namespace: string): Record<string, unknown> {
    if (!/^[a-z]+$/.test(namespace)) return {};
    const safeLang: Lang = lang === 'en' ? 'en' : 'ar';
    const cacheKey = `${safeLang}:${namespace}`;
    if (this.localeCache.has(cacheKey)) {
      return this.localeCache.get(cacheKey)!;
    }
    const target = path.resolve(this.localesRoot, safeLang, `${namespace}.json`);
    if (!target.startsWith(this.localesRoot + path.sep)) return {};
    try {
      if (fs.existsSync(target)) {
        const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as Record<string, unknown>;
        this.localeCache.set(cacheKey, parsed);
        return parsed;
      }
    } catch {
      // Fall back to empty object cleanly
    }
    return {};
  }

  public getAllLocales(lang: Lang): Record<string, Record<string, unknown>> {
    const namespaces = ['common', 'navigation', 'public', 'auth', 'errors', 'maintenance', 'seo'];
    const bundle: Record<string, Record<string, unknown>> = {};
    for (const ns of namespaces) {
      bundle[ns] = this.getLocaleNamespace(lang, ns);
    }
    return bundle;
  }

  /**
   * Explicit 4-tier Content Resolution Priority:
   * 1. Published database content
   * 2. Application settings
   * 3. Translation file fallback
   * 4. Safe application default
   */
  public resolveText(opts: {
    dbValue?: string | null;
    settingsValue?: string | null;
    translationValue?: string | null;
    defaultValue: string;
  }): { value: string; source: 'database' | 'settings' | 'translation' | 'default' } {
    if (typeof opts.dbValue === 'string' && opts.dbValue.trim().length > 0) {
      return { value: opts.dbValue.trim(), source: 'database' };
    }
    if (typeof opts.settingsValue === 'string' && opts.settingsValue.trim().length > 0) {
      return { value: opts.settingsValue.trim(), source: 'settings' };
    }
    if (typeof opts.translationValue === 'string' && opts.translationValue.trim().length > 0) {
      return { value: opts.translationValue.trim(), source: 'translation' };
    }
    return { value: opts.defaultValue, source: 'default' };
  }

  public resolveLocalized(text: LocalizedText | undefined, fallback: LocalizedText, lang: Lang): string {
    const primary = text?.[lang]?.trim();
    if (primary) return primary;
    const altLang: Lang = lang === 'ar' ? 'en' : 'ar';
    const secondary = text?.[altLang]?.trim();
    if (secondary) return secondary;
    return fallback[lang] || fallback[altLang] || '';
  }

  // ===== PAGES & MANDATORY 8-COMPONENT CMS =====
  public getPublishedPages(): PageRecord[] {
    const now = Date.now();
    return this.state.pages.filter((p) => {
      if (p.status === 'published') return true;
      if (p.status === 'scheduled' && p.publishAt && Date.parse(p.publishAt) <= now) return true;
      return false;
    });
  }

  public getPageBySlug(slug: string, includeUnpublished = false): PageRecord | undefined {
    const clean = slug.replace(/^\/+|\/+$/g, '') || 'home';
    const list = includeUnpublished ? this.state.pages : this.getPublishedPages();
    return list.find((p) => p.slug === clean || p.path === `/${clean}` || (clean === 'home' && p.path === '/'));
  }

  public getPageByPath(rawPath: string, includeUnpublished = false): PageRecord | undefined {
    const normalized = rawPath === '/' ? '/' : `/${rawPath.replace(/^\/+|\/+$/g, '')}`;
    const list = includeUnpublished ? this.state.pages : this.getPublishedPages();
    return list.find((p) => p.path === normalized);
  }

  public getPageComponents(slug: string): DbPageComponentRow[] {
    const page = this.getPageBySlug(slug, true);
    if (!page) throw new Error(`Page "${slug}" not found.`);
    return this.repos.pageComponents.getComponentsForPage(page.id);
  }

  public updatePageComponent(
    slug: string,
    componentName: RequiredPageComponent,
    config: Record<string, unknown>,
    content: Record<string, unknown>,
    enabled: boolean,
    actor: ActorContext
  ): DbPageComponentRow[] {
    const page = this.getPageBySlug(slug, true);
    if (!page) throw new Error(`Page "${slug}" not found.`);

    return this.repos.engine.runInTransaction(() => {
      this.repos.pageComponents.updateComponentConfig(page.id, componentName, config, content, enabled);
      if (page.status === 'published' || page.status === 'scheduled') {
        this.repos.pageComponents.validateMandatoryComponentsForPage(page.id);
      }
      this.recordAudit(actor, 'pages', 'UPDATE_PAGE_COMPONENT', `${page.slug}:${componentName}`, `Updated component enabled=${enabled}`);
      return this.repos.pageComponents.getComponentsForPage(page.id);
    });
  }

  public upsertPage(input: Partial<PageRecord> & { slug: string }, actor: ActorContext): PageRecord {
    const cleanSlug = input.slug.trim().toLowerCase().replace(/[^a-z0-9/-]/g, '-').replace(/^-+|-+$/g, '');
    if (!cleanSlug || cleanSlug.length > 80) {
      throw new Error('Invalid page slug.');
    }
    const cleanPath = cleanSlug === 'home' ? '/' : `/${cleanSlug.replace(/^\/+/, '')}`;
    const now = new Date().toISOString();
    const existing = this.state.pages.find((p) => p.slug === cleanSlug || (input.id && p.id === input.id));

    if (existing) {
      const nextVersion = existing.version + 1;
      const updated: PageRecord = {
        ...existing,
        title: input.title ?? existing.title,
        description: input.description ?? existing.description,
        category: input.category ?? existing.category,
        template: input.template ?? existing.template,
        status: input.status ?? existing.status,
        publishAt: input.publishAt ?? existing.publishAt,
        blocks: input.blocks ?? existing.blocks,
        seo: input.seo ? { ...existing.seo, ...input.seo, canonicalPath: cleanPath } : existing.seo,
        allowAds: input.allowAds !== undefined ? Boolean(input.allowAds) : existing.allowAds,
        version: nextVersion,
        updatedAt: now,
        updatedBy: actor.email,
      };
      updated.versions = [
        {
          version: nextVersion,
          savedAt: now,
          savedBy: actor.email,
          status: updated.status,
          title: updated.title,
          description: updated.description,
          blocks: updated.blocks,
        },
        ...existing.versions.slice(0, 19),
      ];

      const persisted = this.repos.pages.savePageRecord(updated);
      this.state.pages = this.state.pages.map((p) => (p.id === existing.id ? persisted : p));
      this.recordAudit(actor, 'pages', 'UPDATE_PAGE', persisted.slug, `Updated page v${nextVersion} (${persisted.status})`);
      return persisted;
    }

    const title: LocalizedText = input.title ?? { en: cleanSlug, ar: cleanSlug };
    const description: LocalizedText = input.description ?? { en: '', ar: '' };
    const blocks = input.blocks ?? [
      { id: `${cleanSlug}-rich`, type: 'rich_text', heading: title, body: description },
    ];
    const created: PageRecord = {
      id: `page_${crypto.randomBytes(5).toString('hex')}`,
      slug: cleanSlug,
      path: cleanPath,
      category: input.category ?? 'custom',
      template: input.template ?? 'custom',
      status: input.status ?? 'draft',
      publishAt: input.publishAt,
      title,
      description,
      blocks,
      seo: {
        title,
        description,
        focusKeyword: input.seo?.focusKeyword ?? cleanSlug,
        canonicalPath: cleanPath,
        robots: input.seo?.robots ?? 'index, follow',
        schemaType: input.seo?.schemaType ?? 'WebPage',
        indexable: input.seo?.indexable ?? true,
      },
      version: 1,
      versions: [
        { version: 1, savedAt: now, savedBy: actor.email, status: input.status ?? 'draft', title, description, blocks },
      ],
      allowAds: Boolean(input.allowAds),
      updatedAt: now,
      updatedBy: actor.email,
    };

    const persisted = this.repos.pages.savePageRecord(created);
    this.state.pages.push(persisted);
    this.recordAudit(actor, 'pages', 'CREATE_PAGE', persisted.slug, `Created dynamic page (${persisted.status})`);
    return persisted;
  }

  public deletePage(idOrSlug: string, actor: ActorContext): boolean {
    const idx = this.state.pages.findIndex((p) => p.id === idOrSlug || p.slug === idOrSlug);
    if (idx === -1) return false;
    const removed = this.state.pages[idx];
    if (removed.slug === 'home') {
      throw new Error('The Home page cannot be deleted.');
    }
    this.repos.pages.softDeleteBySlug(removed.slug);
    this.state.pages.splice(idx, 1);
    this.recordAudit(actor, 'pages', 'DELETE_PAGE', removed.slug, 'Soft-deleted page from CMS');
    return true;
  }

  public updatePageWorkflow(slug: string, status: ContentStatus, actor: ActorContext, publishAt?: string): PageRecord {
    const page = this.state.pages.find((p) => p.slug === slug);
    if (!page) throw new Error(`Page "${slug}" not found.`);
    return this.upsertPage({ ...page, status, publishAt }, actor);
  }

  public rollbackPageVersion(slug: string, version: number, actor: ActorContext): PageRecord {
    const page = this.state.pages.find((p) => p.slug === slug);
    if (!page) throw new Error(`Page "${slug}" not found.`);
    const snap = page.versions.find((v) => v.version === version);
    if (!snap) throw new Error(`Version ${version} not found.`);
    return this.upsertPage(
      { ...page, title: snap.title, description: snap.description, blocks: snap.blocks, status: snap.status },
      actor
    );
  }

  // ===== CONTENT & SETTINGS =====
  public updateSettings(patch: Partial<WebsiteSettings>, actor: ActorContext): WebsiteSettings {
    const next: WebsiteSettings = {
      ...this.state.settings,
      ...patch,
      socialLinks: patch.socialLinks ? { ...this.state.settings.socialLinks, ...patch.socialLinks } : this.state.settings.socialLinks,
      authSettings: patch.authSettings ? { ...this.state.settings.authSettings, ...patch.authSettings } : this.state.settings.authSettings,
      errorSettings: patch.errorSettings ? { ...this.state.settings.errorSettings, ...patch.errorSettings } : this.state.settings.errorSettings,
      performanceSettings: patch.performanceSettings
        ? { ...this.state.settings.performanceSettings, ...patch.performanceSettings }
        : this.state.settings.performanceSettings,
    };
    this.repos.settings.saveWebsiteSettings(next, actor.email);
    this.state.settings = next;
    this.recordAudit(actor, 'settings', 'UPDATE_SETTINGS', 'global', 'Updated global website settings');
    return this.state.settings;
  }

  public updateNavigation(nav: NavigationConfig, actor: ActorContext) {
    this.repos.navigation.saveNavigationConfig(nav);
    this.repos.settings.saveGlobalSetting('website_navigation', nav, actor.email);
    this.state.navigation = nav;
    this.recordAudit(actor, 'navigation', 'UPDATE_NAVIGATION', 'menus', 'Updated header/footer navigation');
    return this.state.navigation;
  }

  public addArticle(article: Omit<BlogArticleRecord, 'id' | 'publishedAt'>, actor: ActorContext): BlogArticleRecord {
    const created: BlogArticleRecord = {
      ...article,
      id: `art_${crypto.randomBytes(4).toString('hex')}`,
      publishedAt: new Date().toISOString(),
    };
    this.repos.content.saveArticle(created);
    this.state.articles.unshift(created);
    this.recordAudit(actor, 'content', 'CREATE_ARTICLE', created.slug, `Added ${created.kind} article`);
    return created;
  }

  public addContactSubmission(data: Omit<WebsiteContactSubmission, 'id' | 'createdAt'>): WebsiteContactSubmission {
    const record: WebsiteContactSubmission = {
      id: `cnt_${crypto.randomBytes(4).toString('hex')}`,
      name: data.name.trim().slice(0, 100),
      email: data.email.trim().slice(0, 160),
      company: (data.company || '').trim().slice(0, 120),
      topic: (data.topic || 'general').trim().slice(0, 60),
      message: data.message.trim().slice(0, 3000),
      createdAt: new Date().toISOString(),
    };
    this.repos.contacts.create({
      id: record.id,
      tenant_id: 'default',
      name: record.name,
      email: record.email,
      company: record.company,
      topic: record.topic,
      message: record.message,
      status: 'new',
      created_at: record.createdAt,
    });
    this.state.contactSubmissions.unshift(record);
    if (this.state.contactSubmissions.length > 200) {
      this.state.contactSubmissions = this.state.contactSubmissions.slice(0, 200);
    }
    return record;
  }

  // ===== SEO ENGINE =====
  public validateRedirectTarget(toPath: string): string {
    const clean = toPath.trim();
    if (!clean) throw new Error('Redirect target is required.');
    if (/^(javascript|data|vbscript):/i.test(clean) || clean.startsWith('//')) {
      throw new Error('Unsafe redirect target rejected.');
    }
    if (clean.startsWith('/')) {
      return clean;
    }
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') {
      throw new Error('External redirects must use HTTPS.');
    }
    return parsed.toString();
  }

  public addRedirect(input: { fromPath: string; toPath: string; statusCode: 301 | 302 }, actor: ActorContext): RedirectRule {
    const fromPath = input.fromPath.startsWith('/') ? input.fromPath.trim() : `/${input.fromPath.trim()}`;
    const toPath = this.validateRedirectTarget(input.toPath);
    if (fromPath === toPath) throw new Error('Redirect loop detected.');
    const rule: RedirectRule = {
      id: `red_${crypto.randomBytes(4).toString('hex')}`,
      fromPath,
      toPath,
      statusCode: input.statusCode === 302 ? 302 : 301,
      enabled: true,
      hits: 0,
      createdAt: new Date().toISOString(),
    };
    this.repos.seo.upsert('from_path', {
      id: rule.id,
      tenant_id: 'default',
      from_path: rule.fromPath,
      to_path: rule.toPath,
      status_code: rule.statusCode,
      enabled: 1,
      hits: 0,
      created_at: rule.createdAt,
    });
    this.state.redirects.push(rule);
    this.recordAudit(actor, 'seo', 'ADD_REDIRECT', fromPath, `${rule.statusCode} -> ${toPath}`);
    return rule;
  }

  public deleteRedirect(id: string, actor: ActorContext): boolean {
    const before = this.state.redirects.length;
    this.state.redirects = this.state.redirects.filter((r) => r.id !== id);
    if (this.state.redirects.length !== before) {
      this.repos.seo.delete(id);
      this.recordAudit(actor, 'seo', 'DELETE_REDIRECT', id, 'Removed redirect rule');
      return true;
    }
    return false;
  }

  public matchRedirect(rawPath: string): RedirectRule | undefined {
    const clean = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '');
    const rule = this.state.redirects.find((r) => r.enabled && r.fromPath === clean);
    if (rule) {
      rule.hits += 1;
      try {
        this.repos.seo.update(rule.id, { hits: rule.hits });
      } catch {
        // Non-blocking counter bump
      }
    }
    return rule;
  }

  public updateSeoSettings(patch: Partial<WebsiteDataState['seo']>, actor: ActorContext) {
    this.state.seo = { ...this.state.seo, ...patch };
    this.repos.seo.saveSeoConfig(this.state.seo);
    this.recordAudit(actor, 'seo', 'UPDATE_SEO_SETTINGS', 'seo', 'Updated SEO settings and robots.txt');
    return this.state.seo;
  }

  public buildPageMeta(slug: string, lang: Lang, baseUrlOverride?: string) {
    const baseUrl = (baseUrlOverride || this.state.settings.siteBaseUrl || 'http://localhost:3000').replace(/\/$/, '');
    const page = this.getPageBySlug(slug) ?? this.getPageBySlug('home')!;
    const seoLoc = this.getLocaleNamespace(lang, 'seo');
    const title = this.resolveText({
      dbValue: page.seo.title?.[lang] || page.title?.[lang],
      settingsValue: this.state.seo.defaultTitle?.[lang],
      translationValue: typeof seoLoc.defaultTitle === 'string' ? seoLoc.defaultTitle : undefined,
      defaultValue: 'Stratum Cloud',
    }).value;
    const description = this.resolveText({
      dbValue: page.seo.description?.[lang] || page.description?.[lang],
      settingsValue: this.state.seo.defaultDescription?.[lang],
      translationValue: typeof seoLoc.defaultDescription === 'string' ? seoLoc.defaultDescription : undefined,
      defaultValue: 'Enterprise cloud platform.',
    }).value;

    const canonicalUrl = `${baseUrl}${page.seo.canonicalPath || page.path}`;
    const hreflang = this.state.seo.enableHreflang
      ? [
          { lang: 'ar', href: `${canonicalUrl}${canonicalUrl.includes('?') ? '&' : '?'}lang=ar` },
          { lang: 'en', href: `${canonicalUrl}${canonicalUrl.includes('?') ? '&' : '?'}lang=en` },
          { lang: 'x-default', href: canonicalUrl },
        ]
      : [];

    const jsonLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': page.seo.schemaType || 'WebPage',
      name: title,
      description,
      url: canonicalUrl,
      inLanguage: lang,
    };

    if (page.seo.schemaType === 'WebSite') {
      jsonLd.publisher = {
        '@type': 'Organization',
        name: this.state.settings.siteName.en,
        url: baseUrl,
      };
    } else if (page.seo.schemaType === 'FAQPage') {
      const faqs = this.state.faqs.filter((f) => f.published);
      if (faqs.length >= 2) {
        jsonLd.mainEntity = faqs.map((f) => ({
          '@type': 'Question',
          name: f.question[lang],
          acceptedAnswer: { '@type': 'Answer', text: f.answer[lang] },
        }));
      } else {
        jsonLd['@type'] = 'WebPage';
      }
    }

    const breadcrumbJsonLd = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: lang === 'ar' ? 'الرئيسية' : 'Home', item: `${baseUrl}/` },
        ...(page.path !== '/'
          ? [{ '@type': 'ListItem', position: 2, name: page.title[lang], item: canonicalUrl }]
          : []),
      ],
    };

    return {
      slug: page.slug,
      path: page.path,
      title,
      description,
      canonicalUrl,
      robots: page.seo.indexable ? page.seo.robots : 'noindex, nofollow',
      og: {
        type: page.template === 'blog' ? 'article' : 'website',
        title: page.seo.ogTitle?.[lang] || title,
        description: page.seo.ogDescription?.[lang] || description,
        image: page.seo.socialImage || `${baseUrl}${this.state.seo.defaultOgImage}`,
        url: canonicalUrl,
        siteName: this.state.settings.siteName[lang],
      },
      twitter: {
        card: 'summary_large_image',
        site: this.state.seo.twitterHandle,
        title: page.seo.ogTitle?.[lang] || title,
        description: page.seo.ogDescription?.[lang] || description,
      },
      hreflang,
      jsonLd: [jsonLd, breadcrumbJsonLd],
    };
  }

  public generateSitemapXml(baseUrlOverride?: string): string {
    const baseUrl = (baseUrlOverride || this.state.settings.siteBaseUrl || 'http://localhost:3000').replace(/\/$/, '');
    const escapeXml = (str: string) =>
      str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const urls: string[] = [];
    for (const p of this.getPublishedPages()) {
      if (!p.seo.indexable) continue;
      const loc = escapeXml(`${baseUrl}${p.path}`);
      const lastmod = p.updatedAt.slice(0, 10);
      const alternates = this.state.seo.enableHreflang
        ? `\n    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(`${baseUrl}${p.path}?lang=ar`)}" />\n    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(`${baseUrl}${p.path}?lang=en`)}" />\n    <xhtml:link rel="alternate" hreflang="x-default" href="${loc}" />`
        : '';
      urls.push(
        `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${p.slug === 'home' ? 'daily' : 'weekly'}</changefreq>\n    <priority>${p.slug === 'home' ? '1.0' : '0.8'}</priority>${alternates}\n  </url>`
      );
    }

    if (this.state.seo.sitemapIncludeBlog) {
      for (const a of this.state.articles.filter((x) => x.status === 'published')) {
        const loc = escapeXml(`${baseUrl}/blog/${a.slug}`);
        urls.push(
          `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${a.publishedAt.slice(0, 10)}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`
        );
      }
    }

    if (this.state.seo.sitemapIncludeCareers) {
      for (const j of this.state.jobs.filter((x) => x.status === 'published')) {
        const loc = escapeXml(`${baseUrl}/careers/${j.slug}`);
        urls.push(
          `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${j.postedAt.slice(0, 10)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>`
        );
      }
    }

    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
  }

  public generateSitemapIndexXml(baseUrlOverride?: string): string {
    const baseUrl = (baseUrlOverride || this.state.settings.siteBaseUrl || 'http://localhost:3000').replace(/\/$/, '');
    const today = new Date().toISOString().slice(0, 10);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap>\n    <loc>${baseUrl}/sitemap.xml</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>\n</sitemapindex>\n`;
  }

  public runSeoAudit(): SeoAuditReport {
    const pages = this.getPublishedPages();
    const titleCount = new Map<string, string[]>();
    const descCount = new Map<string, string[]>();
    const validPaths = new Set(this.state.pages.map((p) => p.path));
    const issues: SeoAuditReport['issues'] = [];
    const brokenLinks: SeoAuditReport['brokenLinks'] = [];

    for (const p of pages) {
      const enTitle = p.seo.title.en.trim();
      const enDesc = p.seo.description.en.trim();
      if (!enTitle) {
        issues.push({ severity: 'error', slug: p.slug, code: 'MISSING_TITLE', message: 'English SEO title is empty.' });
      } else if (enTitle.length > 70) {
        issues.push({ severity: 'warning', slug: p.slug, code: 'TITLE_LONG', message: `Title exceeds 70 chars (${enTitle.length}).` });
      }
      if (!enDesc) {
        issues.push({ severity: 'warning', slug: p.slug, code: 'MISSING_DESC', message: 'English meta description is empty.' });
      } else if (enDesc.length < 40) {
        issues.push({ severity: 'info', slug: p.slug, code: 'DESC_SHORT', message: 'Meta description is shorter than recommended 40+ characters.' });
      }
      if (!p.seo.title.ar.trim()) {
        issues.push({ severity: 'warning', slug: p.slug, code: 'MISSING_AR_TITLE', message: 'Arabic SEO title is empty.' });
      }

      if (enTitle) titleCount.set(enTitle, [...(titleCount.get(enTitle) ?? []), p.slug]);
      if (enDesc) descCount.set(enDesc, [...(descCount.get(enDesc) ?? []), p.slug]);

      for (const block of p.blocks) {
        for (const item of block.items ?? []) {
          if (item.href && item.href.startsWith('/') && !item.href.startsWith('/auth/') && !item.href.startsWith('/admin') && !validPaths.has(item.href)) {
            brokenLinks.push({ sourceSlug: p.slug, targetHref: item.href, reason: 'Target page not found in CMS.' });
          }
        }
      }
    }

    const duplicateTitles = Array.from(titleCount.entries()).filter(([, s]) => s.length > 1).map(([t]) => t);
    const duplicateDescriptions = Array.from(descCount.entries()).filter(([, s]) => s.length > 1).map(([d]) => d);

    const report: SeoAuditReport = {
      generatedAt: new Date().toISOString(),
      totalPages: pages.length,
      indexablePages: pages.filter((p) => p.seo.indexable).length,
      issues,
      duplicateTitles,
      duplicateDescriptions,
      brokenLinks,
      disclaimer:
        'Technical SEO checks verify metadata completeness and internal consistency only; they do not guarantee search engine rankings or indexing.',
    };
    try {
      this.repos.seo.recordAuditResult(report);
    } catch {
      // Non-blocking audit log save
    }
    return report;
  }

  // ===== PRIVACY-AWARE ANALYTICS & CONSENT =====
  public recordConsent(params: { ip?: string; analytics: boolean; advertising: boolean }) {
    const sessionHash = crypto
      .createHash('sha256')
      .update(`${this.salt}:${params.ip || 'anon'}:${new Date().toISOString().slice(0, 10)}`)
      .digest('hex')
      .slice(0, 12);
    return this.repos.consent.recordConsent({
      sessionHash,
      analytics: params.analytics,
      advertising: params.advertising,
    });
  }

  public recordAnalyticsEvent(input: {
    type: AnalyticsEventType;
    path: string;
    referrer?: string;
    language?: Lang;
    userAgent?: string;
    ip?: string;
    dnt?: boolean;
    consentAnalytics?: boolean;
    campaign?: string;
    label?: string;
    extra?: Record<string, unknown>;
  }): { accepted: boolean; reason?: string } {
    if (!this.state.analytics.firstPartyEnabled) {
      return { accepted: false, reason: 'analytics_disabled' };
    }
    if (this.state.analytics.respectDoNotTrack && input.dnt) {
      return { accepted: false, reason: 'dnt_respected' };
    }
    if (!input.consentAnalytics) {
      return { accepted: false, reason: 'consent_required' };
    }
    if (input.extra) {
      for (const k of Object.keys(input.extra)) {
        if (PII_FIELD_PATTERN.test(k)) {
          return { accepted: false, reason: 'sensitive_field_rejected' };
        }
      }
    }
    const safePath = input.path.startsWith('/') ? input.path.split('?')[0].slice(0, 200) : '/';
    const ipHash = crypto
      .createHash('sha256')
      .update(`${this.salt}:${this.state.analytics.anonymizeIp ? (input.ip || 'anon').slice(0, 6) : (input.ip || 'anon')}:${new Date().toISOString().slice(0, 10)}`)
      .digest('hex')
      .slice(0, 12);

    const dedupKey = `${ipHash}:${input.type}:${safePath}`;
    const last = this.dedupWindow.get(dedupKey);
    if (last && Date.now() - last < 3000) {
      return { accepted: false, reason: 'deduplicated' };
    }
    this.dedupWindow.set(dedupKey, Date.now());

    const ua = (input.userAgent || '').toLowerCase();
    const device: AnalyticsEventRecord['device'] = /mobile|iphone|android/.test(ua)
      ? 'mobile'
      : /ipad|tablet/.test(ua)
        ? 'tablet'
        : 'desktop';
    const browser = /edg/.test(ua)
      ? 'Edge'
      : /chrome/.test(ua)
        ? 'Chrome'
        : /firefox/.test(ua)
          ? 'Firefox'
          : /safari/.test(ua)
            ? 'Safari'
            : 'Other';
    const os = /windows/.test(ua)
      ? 'Windows'
      : /mac/.test(ua)
        ? 'macOS'
        : /linux/.test(ua)
          ? 'Linux'
          : /android/.test(ua)
            ? 'Android'
            : /iphone|ipad|ios/.test(ua)
              ? 'iOS'
              : 'Other';

    const event: AnalyticsEventRecord = {
      id: `ev_${crypto.randomBytes(5).toString('hex')}`,
      type: input.type,
      path: safePath,
      referrer: (input.referrer || 'direct').slice(0, 180),
      language: input.language === 'en' ? 'en' : 'ar',
      device,
      browser,
      os,
      region: 'anonymized',
      sessionHash: ipHash,
      campaign: input.campaign?.slice(0, 60),
      label: input.label?.slice(0, 80),
      dedupKey,
      timestamp: new Date().toISOString(),
    };

    this.repos.analytics.recordEventRelational(event);
    this.events.push(event);
    if (this.events.length > 5000) {
      this.events = this.events.slice(-5000);
    }
    return { accepted: true };
  }

  public getAnalyticsSummary() {
    this.pruneAnalyticsEvents();
    const uniqueSessions = new Set(this.events.map((e) => e.sessionHash)).size;
    const pageViews = this.events.filter((e) => e.type === 'page_view');
    const byPage = new Map<string, number>();
    const bySource = new Map<string, number>();
    const byDevice = new Map<string, number>();
    const byBrowser = new Map<string, number>();
    const byLanguage = new Map<string, number>();
    const byType = new Map<string, number>();

    for (const e of this.events) {
      byType.set(e.type, (byType.get(e.type) ?? 0) + 1);
      byDevice.set(e.device, (byDevice.get(e.device) ?? 0) + 1);
      byBrowser.set(e.browser, (byBrowser.get(e.browser) ?? 0) + 1);
      byLanguage.set(e.language, (byLanguage.get(e.language) ?? 0) + 1);
      if (e.type === 'page_view') {
        byPage.set(e.path, (byPage.get(e.path) ?? 0) + 1);
        const refHost = e.referrer === 'direct' ? 'direct' : (() => {
          try {
            return new URL(e.referrer).hostname;
          } catch {
            return e.referrer.slice(0, 40);
          }
        })();
        bySource.set(refHost, (bySource.get(refHost) ?? 0) + 1);
      }
    }

    const toSortedList = (map: Map<string, number>) =>
      Array.from(map.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12);

    return {
      settings: this.state.analytics,
      totals: {
        totalEvents: this.events.length,
        pageViews: pageViews.length,
        uniqueVisitors: uniqueSessions,
        pagesPerSession: uniqueSessions > 0 ? Math.round((pageViews.length / uniqueSessions) * 100) / 100 : 0,
        registrations: byType.get('registration') ?? 0,
        logins: byType.get('login') ?? 0,
        subscriptions: byType.get('subscription') ?? 0,
      },
      topPages: toSortedList(byPage),
      trafficSources: toSortedList(bySource),
      devices: toSortedList(byDevice),
      browsers: toSortedList(byBrowser),
      languages: toSortedList(byLanguage),
      eventBreakdown: toSortedList(byType),
      recentEvents: [...this.events].reverse().slice(0, 30),
    };
  }

  public updateAnalyticsSettings(patch: Partial<WebsiteDataState['analytics']>, actor: ActorContext) {
    this.state.analytics = {
      ...this.state.analytics,
      ...patch,
      ga4Connected: Boolean(patch.ga4MeasurementId ?? this.state.analytics.ga4MeasurementId),
      gtmConnected: Boolean(patch.gtmContainerId ?? this.state.analytics.gtmContainerId),
    };
    this.repos.analytics.saveSettings(this.state.analytics);
    this.recordAudit(actor, 'analytics', 'UPDATE_ANALYTICS', 'analytics', 'Updated privacy & analytics settings');
    return this.state.analytics;
  }

  // ===== GOOGLE ADSENSE COMPLIANCE ENGINE =====
  public evaluateAdPlacements(params: {
    pageType: string;
    path: string;
    lang: Lang;
    device: 'desktop' | 'tablet' | 'mobile';
    consentAdvertising: boolean;
    placementId?: string;
  }): { allowed: boolean; reason: string; placements: Array<AdPlacementRecord & { unit?: AdUnitRecord }> } {
    const ad = this.state.adsense;
    const normalized = `${params.pageType} ${params.path}`.toLowerCase();

    if (
      ad.forbiddenPageTypes.some((f) => normalized.includes(f)) ||
      FORBIDDEN_ADS_KEYWORDS.some((kw) => normalized.includes(kw))
    ) {
      return { allowed: false, reason: 'forbidden_page_type', placements: [] };
    }
    if (!ad.enabled) {
      return { allowed: false, reason: 'adsense_disabled', placements: [] };
    }
    if (!ad.publisherId || !/^ca-pub-\d{10,20}$/.test(ad.adClient || ad.publisherId)) {
      return { allowed: false, reason: 'publisher_unverified', placements: [] };
    }
    if (ad.requireCmpConsent && !params.consentAdvertising) {
      return { allowed: false, reason: 'advertising_consent_required', placements: [] };
    }

    const matching = ad.placements
      .filter((p) => {
        if (!p.enabled) return false;
        if (params.placementId && p.id !== params.placementId) return false;
        if (p.pageType !== params.pageType && p.pageType !== 'all') return false;
        if (!p.devices.includes(params.device)) return false;
        if (!p.languages.includes(params.lang)) return false;
        return true;
      })
      .map((p) => ({
        ...p,
        unit: ad.units.find((u) => u.id === p.adUnitId && u.enabled),
      }))
      .filter((p) => Boolean(p.unit));

    return {
      allowed: matching.length > 0,
      reason: matching.length > 0 ? 'eligible' : 'no_active_placement',
      placements: matching.slice(0, matching[0]?.maxAdsPerPage ?? 1),
    };
  }

  public updateAdSenseSettings(patch: Partial<AdSenseSettings>, actor: ActorContext): AdSenseSettings {
    const nextPublisher = (patch.publisherId ?? this.state.adsense.publisherId).trim();
    const validPub = !nextPublisher || /^(pub|ca-pub)-\d{10,20}$/.test(nextPublisher);
    if (!validPub) {
      throw new Error('Publisher ID must follow Google format (pub-xxxxxxxxxxxxxxxx or ca-pub-xxxxxxxxxxxxxxxx).');
    }
    this.state.adsense = {
      ...this.state.adsense,
      ...patch,
      publisherId: nextPublisher,
      accountApprovalStatus: nextPublisher ? (patch.accountApprovalStatus ?? 'pending_verification') : 'not_configured',
    };
    this.repos.adsense.saveAdSenseConfig(this.state.adsense);
    this.recordAudit(actor, 'adsense', 'UPDATE_ADSENSE', 'adsense', 'Updated AdSense configuration');
    return this.state.adsense;
  }

  public getAdSenseDiagnostics() {
    const ad = this.state.adsense;
    const issues: string[] = [];
    if (!ad.publisherId) issues.push('Publisher ID is not configured.');
    if (ad.accountApprovalStatus !== 'verified') issues.push('Account approval status is not yet verified with Google.');
    if (!ad.adsTxtContent.includes('google.com')) issues.push('ads.txt does not yet contain a verified Google seller line.');
    return {
      enabled: ad.enabled,
      accountApprovalStatus: ad.accountApprovalStatus,
      forbiddenPagesProtected: ad.forbiddenPageTypes,
      unitsCount: ad.units.length,
      placementsCount: ad.placements.length,
      issues,
    };
  }

  // ===== MAINTENANCE MANAGER =====
  public getMaintenanceState(): MaintenanceState {
    return this.state.maintenance;
  }

  public updateMaintenanceState(patch: Partial<MaintenanceState>, actor: ActorContext): MaintenanceState {
    const prev = this.state.maintenance;
    this.state.maintenance = {
      ...prev,
      ...patch,
      serviceMaintenance: patch.serviceMaintenance
        ? { ...prev.serviceMaintenance, ...patch.serviceMaintenance }
        : prev.serviceMaintenance,
    };
    this.repos.maintenance.saveMaintenanceState(this.state.maintenance);
    this.recordAudit(
      actor,
      'maintenance',
      patch.emergencyActive ? 'EMERGENCY_MAINTENANCE' : 'UPDATE_MAINTENANCE',
      'maintenance',
      `Global=${this.state.maintenance.globalActive}, Variant=${this.state.maintenance.variant}`
    );
    return this.state.maintenance;
  }

  public addMaintenanceUpdate(update: { status: 'investigating' | 'in_progress' | 'monitoring' | 'resolved'; message: LocalizedText }, actor: ActorContext) {
    this.state.maintenance.updates.unshift({
      id: `upd_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
      status: update.status,
      message: update.message,
    });
    if (update.status === 'resolved') {
      this.state.maintenance.progressPercent = 100;
      this.state.maintenance.history.unshift({
        id: `mh_${crypto.randomBytes(4).toString('hex')}`,
        variant: this.state.maintenance.variant,
        title: this.state.maintenance.title,
        startedAt: this.state.maintenance.startAt,
        endedAt: new Date().toISOString(),
        summary: update.message,
      });
    }
    this.repos.maintenance.saveMaintenanceState(this.state.maintenance);
    this.recordAudit(actor, 'maintenance', 'ADD_STATUS_UPDATE', 'maintenance', update.status);
    return this.state.maintenance;
  }

  // ===== ERROR TEMPLATES & LOGGING =====
  public getErrorTemplate(code: string) {
    const clean = code.toLowerCase().trim();
    return this.state.errorTemplates.find((e) => e.code === clean) ?? this.state.errorTemplates.find((e) => e.code === '404')!;
  }

  public recordErrorEvent(params: { code: string; path: string; correlationId?: string; safeSummary: string }): void {
    this.repos.maintenance.recordErrorEvent(params);
  }

  // ===== AUDIT LOG =====
  public recordAudit(
    actor: ActorContext,
    area: WebsiteAuditEntry['area'],
    action: string,
    target: string,
    summary: string
  ): void {
    const entry: WebsiteAuditEntry = {
      id: `aud_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actor: actor.email,
      role: actor.role,
      area,
      action,
      target,
      summary: summary.slice(0, 240),
    };
    this.repos.auditLogs.append({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      area,
      action,
      targetType: area,
      targetId: target,
      summary: entry.summary,
    });
    this.state.auditLog.unshift(entry);
    if (this.state.auditLog.length > 500) {
      this.state.auditLog = this.state.auditLog.slice(0, 500);
    }
  }

  private pruneAnalyticsEvents(): void {
    const cutoffMs = Date.now() - Math.max(7, this.state.analytics.retentionDays) * 86400_000;
    const cutoffIso = new Date(cutoffMs).toISOString();
    this.events = this.events.filter((e) => Date.parse(e.timestamp) >= cutoffMs);
    this.repos.analytics.pruneOlderThan(cutoffIso);
  }

  // ===== SQLITE BOOTSTRAP & HYDRATION =====
  private loadOrSeedSqliteState(): WebsiteDataState {
    const existingPages = this.repos.pages.loadAllPages();
    if (existingPages.length > 0) {
      return this.hydrateFromSqlite(existingPages);
    }

    // Check legacy JSON state once if migrating an existing installation
    let sourceState: WebsiteDataState | null = null;
    try {
      if (fs.existsSync(this.legacyStatePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.legacyStatePath, 'utf8')) as WebsiteDataState;
        if (parsed && Array.isArray(parsed.pages) && parsed.settings) {
          sourceState = parsed;
        }
      }
    } catch {
      // Ignore corrupt legacy file
    }

    if (!sourceState) {
      sourceState = createInitialWebsiteState();
    }

    this.seedSqliteFromState(sourceState);

    // Also migrate legacy analytics events if present
    try {
      if (fs.existsSync(this.legacyEventsPath)) {
        const oldEvents = JSON.parse(fs.readFileSync(this.legacyEventsPath, 'utf8')) as AnalyticsEventRecord[];
        if (Array.isArray(oldEvents)) {
          for (const ev of oldEvents.slice(-1000)) {
            this.repos.analytics.recordEventRelational(ev);
          }
        }
      }
    } catch {
      // Non-critical
    }

    return sourceState;
  }

  private seedSqliteFromState(seed: WebsiteDataState): void {
    this.repos.engine.runInTransaction(() => {
      this.repos.settings.saveWebsiteSettings(seed.settings, 'seed');
      this.repos.settings.saveGlobalSetting('website_navigation', seed.navigation, 'seed');
      this.repos.settings.saveGlobalSetting('website_error_templates', seed.errorTemplates, 'seed');
      this.repos.navigation.saveNavigationConfig(seed.navigation);
      this.repos.media.syncMedia(seed.media);
      this.repos.seo.saveSeoConfig(seed.seo);
      this.repos.seo.syncRedirects(seed.redirects);
      this.repos.analytics.saveSettings(seed.analytics);
      this.repos.adsense.saveAdSenseConfig(seed.adsense);
      this.repos.maintenance.saveMaintenanceState(seed.maintenance);
      this.repos.maintenance.syncErrorTemplates(seed.errorTemplates);
      this.repos.content.syncSeedContent({
        articles: seed.articles,
        faqs: seed.faqs,
        jobs: seed.jobs,
        testimonials: seed.testimonials,
      });

      for (const page of seed.pages) {
        this.repos.pages.savePageRecord(page);
      }

      for (const c of seed.contactSubmissions) {
        this.repos.contacts.upsert('id', {
          id: c.id,
          tenant_id: 'default',
          name: c.name,
          email: c.email,
          company: c.company,
          topic: c.topic,
          message: c.message,
          status: 'new',
          created_at: c.createdAt,
        });
      }
    });
  }

  private hydrateFromSqlite(pages: PageRecord[]): WebsiteDataState {
    const defaults = createInitialWebsiteState();
    const settings = this.repos.settings.getWebsiteSettings() ?? defaults.settings;
    const navRow = this.repos.engine.connection.get<{ value_json: string }>(
      "SELECT value_json FROM global_settings WHERE key = 'website_navigation' LIMIT 1",
      [],
      'global_settings'
    );
    const navigation = navRow ? (JSON.parse(navRow.value_json) as NavigationConfig) : defaults.navigation;

    const errRow = this.repos.engine.connection.get<{ value_json: string }>(
      "SELECT value_json FROM global_settings WHERE key = 'website_error_templates' LIMIT 1",
      [],
      'global_settings'
    );
    const errorTemplates = errRow ? (JSON.parse(errRow.value_json) as ErrorTemplateRecord[]) : defaults.errorTemplates;

    const seo = this.repos.seo.loadSeoConfig() ?? defaults.seo;
    const analytics = this.repos.analytics.loadSettings() ?? defaults.analytics;
    const adsense = this.repos.adsense.loadAdSenseConfig() ?? defaults.adsense;
    const maintenance = this.repos.maintenance.loadMaintenanceState() ?? defaults.maintenance;

    const redirectRows = this.repos.seo.findAll({ limit: 500 }).items;
    const redirects: RedirectRule[] = redirectRows.map((r) => ({
      id: r.id,
      fromPath: r.from_path,
      toPath: r.to_path,
      statusCode: r.status_code === 302 ? 302 : 301,
      enabled: Boolean(r.enabled),
      hits: r.hits,
      createdAt: r.created_at,
    }));

    const mediaRows = this.repos.media.findAll({ limit: 500 }).items;
    const media: MediaAssetRecord[] = mediaRows.length > 0
      ? mediaRows.map((m) => ({
          id: m.id,
          title: m.file_name,
          url: m.url,
          alt: { ar: m.alt_ar, en: m.alt_en },
          mimeType: m.mime_type,
          width: m.width || undefined,
          height: m.height || undefined,
          uploadedAt: m.uploaded_at,
        }))
      : defaults.media;

    const articleRows = this.repos.engine.connection.all<{
      id: string;
      content_item_id: string;
      slug: string;
      kind: BlogArticleRecord['kind'];
      category: string;
      read_time_minutes: number;
      tags_json: string;
      author_name: string;
      status: ContentStatus;
      published_at: string;
    }>('SELECT * FROM articles ORDER BY published_at DESC LIMIT 200', [], 'articles');

    const articles: BlogArticleRecord[] = articleRows.length > 0
      ? articleRows.map((a) => {
          const locs = this.repos.engine.connection.all<{ lang: Lang; title: string; excerpt: string; body: string }>(
            'SELECT lang, title, excerpt, body FROM content_localizations WHERE content_item_id = ?',
            [a.content_item_id],
            'content_localizations'
          );
          const title: LocalizedText = { ar: a.slug, en: a.slug };
          const excerpt: LocalizedText = { ar: '', en: '' };
          const body: LocalizedText = { ar: '', en: '' };
          for (const l of locs) {
            title[l.lang] = l.title;
            excerpt[l.lang] = l.excerpt;
            body[l.lang] = l.body;
          }
          return {
            id: a.id,
            slug: a.slug,
            kind: a.kind,
            category: a.category,
            tags: JSON.parse(a.tags_json || '[]') as string[],
            title,
            excerpt,
            body,
            author: a.author_name,
            publishedAt: a.published_at,
            readTimeMinutes: a.read_time_minutes,
            status: a.status,
          };
        })
      : defaults.articles;

    const faqRows = this.repos.engine.connection.all<{
      id: string;
      content_item_id: string;
      category: string;
      sort_order: number;
      published: number;
    }>('SELECT * FROM faqs ORDER BY sort_order ASC', [], 'faqs');
    const faqs: FaqItemRecord[] = faqRows.length > 0
      ? faqRows.map((f) => {
          const locs = this.repos.engine.connection.all<{ lang: Lang; title: string; body: string }>(
            'SELECT lang, title, body FROM content_localizations WHERE content_item_id = ?',
            [f.content_item_id],
            'content_localizations'
          );
          const question: LocalizedText = { ar: '', en: '' };
          const answer: LocalizedText = { ar: '', en: '' };
          for (const l of locs) {
            question[l.lang] = l.title;
            answer[l.lang] = l.body;
          }
          return { id: f.id, category: f.category, question, answer, order: f.sort_order, published: Boolean(f.published) };
        })
      : defaults.faqs;

    const jobRows = this.repos.engine.connection.all<{
      id: string;
      content_item_id: string;
      slug: string;
      department_ar: string;
      department_en: string;
      location_ar: string;
      location_en: string;
      employment_type: string;
      requirements_json: string;
      status: ContentStatus;
      posted_at: string;
    }>('SELECT * FROM career_jobs ORDER BY posted_at DESC', [], 'career_jobs');
    const jobs: CareerJobRecord[] = jobRows.length > 0
      ? jobRows.map((j) => {
          const locs = this.repos.engine.connection.all<{ lang: Lang; title: string; excerpt: string }>(
            'SELECT lang, title, excerpt FROM content_localizations WHERE content_item_id = ?',
            [j.content_item_id],
            'content_localizations'
          );
          const title: LocalizedText = { ar: j.slug, en: j.slug };
          const summary: LocalizedText = { ar: '', en: '' };
          for (const l of locs) {
            title[l.lang] = l.title;
            summary[l.lang] = l.excerpt;
          }
          return {
            id: j.id,
            slug: j.slug,
            department: { ar: j.department_ar, en: j.department_en },
            location: { ar: j.location_ar, en: j.location_en },
            employmentType: j.employment_type,
            title,
            summary,
            requirements: JSON.parse(j.requirements_json || '[]') as LocalizedText[],
            status: j.status,
            postedAt: j.posted_at,
          };
        })
      : defaults.jobs;

    const testRows = this.repos.engine.connection.all<{
      id: string;
      content_item_id: string;
      author: string;
      role_ar: string;
      role_en: string;
      company: string;
      rating: number;
    }>('SELECT * FROM testimonials', [], 'testimonials');
    const testimonials: TestimonialRecord[] = testRows.length > 0
      ? testRows.map((t) => {
          const locs = this.repos.engine.connection.all<{ lang: Lang; body: string }>(
            'SELECT lang, body FROM content_localizations WHERE content_item_id = ?',
            [t.content_item_id],
            'content_localizations'
          );
          const quote: LocalizedText = { ar: '', en: '' };
          for (const l of locs) quote[l.lang] = l.body;
          return { id: t.id, author: t.author, role: { ar: t.role_ar, en: t.role_en }, company: t.company, rating: t.rating, quote, featured: true };
        })
      : defaults.testimonials;

    const contactRows = this.repos.contacts.findAll({ limit: 200, sortBy: 'created_at', sortOrder: 'DESC' }).items;
    const contactSubmissions: WebsiteContactSubmission[] = contactRows.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      company: c.company,
      topic: c.topic,
      message: c.message,
      createdAt: c.created_at,
    }));

    const auditRows = this.repos.auditLogs.findAll({ limit: 500, sortBy: 'created_at', sortOrder: 'DESC' }).items;
    const auditLog: WebsiteAuditEntry[] = auditRows.map((a) => ({
      id: a.id,
      timestamp: a.created_at,
      actor: a.actor_email,
      role: a.actor_role,
      area: a.area as WebsiteAuditEntry['area'],
      action: a.action,
      target: a.target_id,
      summary: a.summary,
    }));

    return {
      settings,
      navigation,
      pages,
      articles,
      jobs,
      faqs,
      testimonials,
      media,
      seo,
      redirects,
      analytics,
      adsense,
      maintenance,
      errorTemplates,
      auditLog,
      contactSubmissions,
    };
  }
}
