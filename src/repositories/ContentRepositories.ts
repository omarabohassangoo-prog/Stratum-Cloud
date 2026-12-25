import crypto from 'node:crypto';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';
import type {
  BlogArticleRecord,
  CareerJobRecord,
  FaqItemRecord,
  TestimonialRecord,
  WebsiteSettings,
} from '../modules/website/types.ts';

function repoDeps(engine: DatabaseEngine) {
  return {
    conn: engine.connection,
    qb: engine.queryBuilder,
    tx: engine.tx,
    validator: engine.validator,
    perf: engine.perf,
    cacheTtlMs: engine.configuration.config.readCacheTtlMs,
  };
}

export class ContentRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  slug: string;
  kind: string;
  status: string;
  category_slug: string;
  tags_json: string;
  author_name: string;
  metadata_json: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'content_items',
      columns: ['id', 'tenant_id', 'slug', 'kind', 'status', 'category_slug', 'tags_json', 'author_name', 'metadata_json', 'published_at', 'created_at', 'updated_at', 'deleted_at'],
      softDeletable: true,
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public saveArticle(article: BlogArticleRecord, tenantId = 'default'): void {
    const now = new Date().toISOString();
    const contentId = `ci_${article.id}`;
    this.tx.runInTransaction(() => {
      this.conn.run(
        `INSERT INTO content_items (id, tenant_id, slug, kind, status, category_slug, tags_json, author_name, metadata_json, published_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, kind, slug) DO UPDATE SET
           status = excluded.status,
           category_slug = excluded.category_slug,
           tags_json = excluded.tags_json,
           author_name = excluded.author_name,
           updated_at = excluded.updated_at`,
        [contentId, tenantId, article.slug, article.kind, article.status, article.category, JSON.stringify(article.tags), article.author, JSON.stringify({ readTimeMinutes: article.readTimeMinutes }), article.publishedAt, now, now],
        'content_items',
        'SAVE_CONTENT_ITEM'
      );

      this.conn.run(
        `INSERT INTO articles (id, content_item_id, slug, kind, category, read_time_minutes, tags_json, author_name, status, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET
           kind = excluded.kind,
           category = excluded.category,
           read_time_minutes = excluded.read_time_minutes,
           tags_json = excluded.tags_json,
           status = excluded.status`,
        [article.id, contentId, article.slug, article.kind, article.category, article.readTimeMinutes, JSON.stringify(article.tags), article.author, article.status, article.publishedAt],
        'articles',
        'SAVE_ARTICLE'
      );

      for (const lang of ['ar', 'en'] as const) {
        this.conn.run(
          `INSERT INTO content_localizations (id, content_item_id, lang, title, excerpt, body)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(content_item_id, lang) DO UPDATE SET title = excluded.title, excerpt = excluded.excerpt, body = excluded.body`,
          [`cl_${crypto.randomBytes(4).toString('hex')}`, contentId, lang, article.title[lang], article.excerpt[lang], article.body[lang]],
          'content_localizations',
          'SAVE_CONTENT_LOC'
        );
      }
    });
    this.invalidateCache();
  }

  public syncSeedContent(params: {
    articles: BlogArticleRecord[];
    faqs: FaqItemRecord[];
    jobs: CareerJobRecord[];
    testimonials: TestimonialRecord[];
  }, tenantId = 'default'): void {
    const now = new Date().toISOString();
    this.tx.runInTransaction(() => {
      for (const a of params.articles) this.saveArticle(a, tenantId);

      for (const f of params.faqs) {
        const cid = `ci_${f.id}`;
        this.conn.run(
          `INSERT OR IGNORE INTO content_items (id, tenant_id, slug, kind, status, category_slug, created_at, updated_at)
           VALUES (?, ?, ?, 'faq', 'published', ?, ?, ?)`,
          [cid, tenantId, f.id, f.category, now, now],
          'content_items',
          'SEED_FAQ'
        );
        this.conn.run(
          `INSERT OR IGNORE INTO faqs (id, content_item_id, category, sort_order, published) VALUES (?, ?, ?, ?, ?)`,
          [f.id, cid, f.category, f.order, f.published ? 1 : 0],
          'faqs',
          'SEED_FAQ'
        );
        for (const lang of ['ar', 'en'] as const) {
          this.conn.run(
            `INSERT OR IGNORE INTO content_localizations (id, content_item_id, lang, title, excerpt, body) VALUES (?, ?, ?, ?, '', ?)`,
            [`cl_${crypto.randomBytes(4).toString('hex')}`, cid, lang, f.question[lang], f.answer[lang]],
            'content_localizations',
            'SEED_FAQ_LOC'
          );
        }
      }

      for (const t of params.testimonials) {
        const cid = `ci_${t.id}`;
        this.conn.run(
          `INSERT OR IGNORE INTO content_items (id, tenant_id, slug, kind, status, created_at, updated_at)
           VALUES (?, ?, ?, 'testimonial', 'published', ?, ?)`,
          [cid, tenantId, t.id, now, now],
          'content_items',
          'SEED_TESTIMONIAL'
        );
        this.conn.run(
          `INSERT OR IGNORE INTO testimonials (id, content_item_id, author, role_ar, role_en, company, rating) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [t.id, cid, t.author, t.role.ar, t.role.en, t.company, t.rating],
          'testimonials',
          'SEED_TESTIMONIAL'
        );
        for (const lang of ['ar', 'en'] as const) {
          this.conn.run(
            `INSERT OR IGNORE INTO content_localizations (id, content_item_id, lang, title, excerpt, body) VALUES (?, ?, ?, ?, '', ?)`,
            [`cl_${crypto.randomBytes(4).toString('hex')}`, cid, lang, t.author, t.quote[lang]],
            'content_localizations',
            'SEED_TESTIMONIAL_LOC'
          );
        }
      }

      for (const j of params.jobs) {
        const cid = `ci_${j.id}`;
        this.conn.run(
          `INSERT OR IGNORE INTO content_items (id, tenant_id, slug, kind, status, published_at, created_at, updated_at)
           VALUES (?, ?, ?, 'job', ?, ?, ?, ?)`,
          [cid, tenantId, j.slug, j.status, j.postedAt, now, now],
          'content_items',
          'SEED_JOB'
        );
        this.conn.run(
          `INSERT OR IGNORE INTO career_jobs (id, content_item_id, slug, department_ar, department_en, location_ar, location_en, employment_type, requirements_json, status, posted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [j.id, cid, j.slug, j.department.ar, j.department.en, j.location.ar, j.location.en, j.employmentType, JSON.stringify(j.requirements), j.status, j.postedAt],
          'career_jobs',
          'SEED_JOB'
        );
        for (const lang of ['ar', 'en'] as const) {
          this.conn.run(
            `INSERT OR IGNORE INTO content_localizations (id, content_item_id, lang, title, excerpt, body) VALUES (?, ?, ?, ?, ?, '')`,
            [`cl_${crypto.randomBytes(4).toString('hex')}`, cid, lang, j.title[lang], j.summary[lang]],
            'content_localizations',
            'SEED_JOB_LOC'
          );
        }
      }
    });
  }
}

export class TranslationRepository extends DatabaseRepository<{
  code: 'ar' | 'en';
  name: string;
  direction: 'rtl' | 'ltr';
  enabled: number;
  is_default: number;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'language_settings',
      primaryKey: 'code',
      columns: ['code', 'name', 'direction', 'enabled', 'is_default', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }
}

export class SettingsRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  settings_json: string;
  updated_by: string;
  updated_at: string;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'website_settings',
      columns: ['id', 'tenant_id', 'settings_json', 'updated_by', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public getWebsiteSettings(tenantId = 'default'): WebsiteSettings | null {
    const row = this.conn.get<{ settings_json: string }>(
      'SELECT settings_json FROM website_settings WHERE tenant_id = ? LIMIT 1',
      [tenantId],
      this.table
    );
    return row ? (JSON.parse(row.settings_json) as WebsiteSettings) : null;
  }

  public saveWebsiteSettings(settings: WebsiteSettings, updatedBy = 'system', tenantId = 'default'): void {
    const now = new Date().toISOString();
    this.conn.run(
      `INSERT INTO website_settings (id, tenant_id, settings_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET settings_json = excluded.settings_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [`ws_${tenantId}`, tenantId, JSON.stringify(settings), updatedBy, now],
      this.table,
      'SAVE_WEBSITE_SETTINGS'
    );
    this.invalidateCache();
  }

  public saveGlobalSetting(key: string, value: unknown, updatedBy = 'system'): void {
    this.conn.run(
      `INSERT INTO global_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      [key, JSON.stringify(value), updatedBy, new Date().toISOString()],
      'global_settings',
      'SAVE_GLOBAL_SETTING'
    );
  }
}
