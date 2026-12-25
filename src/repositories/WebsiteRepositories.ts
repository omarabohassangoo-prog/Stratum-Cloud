import crypto from 'node:crypto';
import { REQUIRED_PAGE_COMPONENTS, type RequiredPageComponent } from '../core/page/PageSchema.ts';
import { DatabaseRepository, type DatabaseEngine } from '../core/database/index.ts';
import type { Lang, LocalizedText, MediaAssetRecord, NavigationConfig, PageBlock, PageRecord } from '../modules/website/types.ts';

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

export interface DbPageRow {
  id: string;
  tenant_id: string;
  slug: string;
  path: string;
  category: string;
  template: string;
  status: string;
  publish_at: string | null;
  allow_ads: number;
  visibility: string;
  structure_verified: number;
  version: number;
  blocks_json: string;
  seo_json: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface DbPageComponentRow {
  id: string;
  page_id: string;
  component_name: RequiredPageComponent;
  position_order: number;
  enabled: number;
  config_json: string;
  content_json: string;
  updated_at: string;
}

export class PageComponentRepository extends DatabaseRepository<DbPageComponentRow> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'page_components',
      columns: ['id', 'page_id', 'component_name', 'position_order', 'enabled', 'config_json', 'content_json', 'updated_at'],
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public getComponentsForPage(pageId: string): DbPageComponentRow[] {
    return this.conn.all<DbPageComponentRow>(
      `SELECT ${this.columns.join(', ')} FROM page_components WHERE page_id = ? ORDER BY position_order ASC`,
      [pageId],
      this.table
    );
  }

  /**
   * Ensures all 8 mandatory structural components exist for a page in order 1..8.
   */
  public ensureMandatoryEight(pageId: string, pageTitle: LocalizedText, pageDesc: LocalizedText, blocks: PageBlock[] = []): void {
    const now = new Date().toISOString();
    for (let i = 0; i < REQUIRED_PAGE_COMPONENTS.length; i++) {
      const name = REQUIRED_PAGE_COMPONENTS[i];
      const existing = this.conn.get<{ id: string }>(
        'SELECT id FROM page_components WHERE page_id = ? AND component_name = ? LIMIT 1',
        [pageId, name],
        this.table
      );
      if (!existing) {
        this.conn.run(
          `INSERT INTO page_components (id, page_id, component_name, position_order, enabled, config_json, content_json, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
          [
            `cmp_${crypto.randomBytes(5).toString('hex')}`,
            pageId,
            name,
            i + 1,
            JSON.stringify({ component: name, order: i + 1 }),
            JSON.stringify(name === 'Section1' ? { title: pageTitle, description: pageDesc } : {}),
            now,
          ],
          this.table,
          'ENSURE_COMPONENT'
        );
      }
    }

    for (const slot of ['Section1', 'Section2', 'Section3'] as const) {
      this.conn.run(
        `INSERT INTO page_sections (id, page_id, section_slot, title_ar, title_en, blocks_json, visible, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(page_id, section_slot) DO UPDATE SET
           title_ar = excluded.title_ar,
           title_en = excluded.title_en,
           blocks_json = excluded.blocks_json,
           updated_at = excluded.updated_at`,
        [
          `sec_${crypto.randomBytes(5).toString('hex')}`,
          pageId,
          slot,
          pageTitle.ar,
          pageTitle.en,
          slot === 'Section2' ? JSON.stringify(blocks) : '[]',
          now,
        ],
        'page_sections',
        'UPSERT_SECTION'
      );
    }
    this.invalidateCache();
  }

  public updateComponentConfig(pageId: string, componentName: RequiredPageComponent, config: Record<string, unknown>, content: Record<string, unknown>, enabled = true): void {
    const pos = REQUIRED_PAGE_COMPONENTS.indexOf(componentName) + 1;
    if (pos < 1) throw new Error(`Unsupported component: ${componentName}`);
    const now = new Date().toISOString();
    this.conn.run(
      `INSERT INTO page_components (id, page_id, component_name, position_order, enabled, config_json, content_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(page_id, component_name) DO UPDATE SET
         enabled = excluded.enabled,
         config_json = excluded.config_json,
         content_json = excluded.content_json,
         updated_at = excluded.updated_at`,
      [
        `cmp_${crypto.randomBytes(5).toString('hex')}`,
        pageId,
        componentName,
        pos,
        enabled ? 1 : 0,
        JSON.stringify(config),
        JSON.stringify(content),
        now,
      ],
      this.table,
      'UPDATE_COMPONENT'
    );
    this.invalidateCache();
  }

  public validateMandatoryComponentsForPage(pageId: string): void {
    const rows = this.getComponentsForPage(pageId).filter((r) => r.enabled === 1);
    this.validator.assertMandatoryPageComponents(rows.map((r) => r.component_name));
  }
}

export class PageRepository extends DatabaseRepository<DbPageRow> {
  private readonly componentRepo: PageComponentRepository;

  constructor(engine: DatabaseEngine, componentRepo: PageComponentRepository) {
    super({
      ...repoDeps(engine),
      table: 'pages',
      columns: [
        'id', 'tenant_id', 'slug', 'path', 'category', 'template', 'status',
        'publish_at', 'allow_ads', 'visibility', 'structure_verified', 'version',
        'blocks_json', 'seo_json', 'updated_by', 'created_at', 'updated_at', 'deleted_at',
      ],
      softDeletable: true,
    });
    this.componentRepo = componentRepo;
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public loadAllPages(tenantId = 'default'): PageRecord[] {
    const rows = this.conn.all<DbPageRow>(
      `SELECT ${this.columns.join(', ')} FROM pages WHERE tenant_id = ? AND deleted_at IS NULL ORDER BY created_at ASC`,
      [tenantId],
      this.table
    );
    return rows.map((row) => this.hydratePageRecord(row));
  }

  public findPageRecordBySlug(slug: string, tenantId = 'default'): PageRecord | null {
    const clean = slug.replace(/^\/+|\/+$/g, '') || 'home';
    const row = this.conn.get<DbPageRow>(
      `SELECT ${this.columns.join(', ')} FROM pages WHERE tenant_id = ? AND (slug = ? OR path = ?) AND deleted_at IS NULL LIMIT 1`,
      [tenantId, clean, clean === 'home' ? '/' : `/${clean}`],
      this.table
    );
    return row ? this.hydratePageRecord(row) : null;
  }

  public savePageRecord(page: PageRecord, tenantId = 'default', skipMandatoryCheck = false): PageRecord {
    const now = new Date().toISOString();
    return this.tx.runInTransaction(() => {
      this.conn.run(
        `INSERT INTO pages (id, tenant_id, slug, path, category, template, status, publish_at, allow_ads, visibility, structure_verified, version, blocks_json, seo_json, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', 1, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, slug) DO UPDATE SET
           path = excluded.path,
           category = excluded.category,
           template = excluded.template,
           status = excluded.status,
           publish_at = excluded.publish_at,
           allow_ads = excluded.allow_ads,
           structure_verified = 1,
           version = excluded.version,
           blocks_json = excluded.blocks_json,
           seo_json = excluded.seo_json,
           updated_by = excluded.updated_by,
           updated_at = excluded.updated_at,
           deleted_at = NULL`,
        [
          page.id,
          tenantId,
          page.slug,
          page.path,
          page.category,
          page.template,
          page.status,
          page.publishAt ?? null,
          page.allowAds ? 1 : 0,
          page.version,
          JSON.stringify(page.blocks),
          JSON.stringify(page.seo),
          page.updatedBy,
          now,
          page.updatedAt || now,
        ],
        this.table,
        'SAVE_PAGE'
      );

      const persistedRow = this.conn.get<DbPageRow>(
        'SELECT id FROM pages WHERE tenant_id = ? AND slug = ? LIMIT 1',
        [tenantId, page.slug],
        this.table
      );
      const realPageId = persistedRow?.id ?? page.id;

      for (const lang of ['ar', 'en'] as Lang[]) {
        this.conn.run(
          `INSERT INTO page_localizations (id, page_id, lang, title, description, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(page_id, lang) DO UPDATE SET
             title = excluded.title,
             description = excluded.description,
             updated_at = excluded.updated_at`,
          [
            `pl_${crypto.randomBytes(4).toString('hex')}`,
            realPageId,
            lang,
            page.title[lang] || page.title.en || page.slug,
            page.description[lang] || page.description.en || '',
            now,
          ],
          'page_localizations',
          'UPSERT_LOC'
        );
      }

      if (!skipMandatoryCheck) {
        this.componentRepo.ensureMandatoryEight(realPageId, page.title, page.description, page.blocks);
        if (page.status === 'published' || page.status === 'scheduled') {
          this.componentRepo.validateMandatoryComponentsForPage(realPageId);
        }
      }

      this.conn.run(
        `INSERT OR IGNORE INTO page_revisions (id, page_id, version, status, snapshot_json, saved_by, saved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `rev_${crypto.randomBytes(5).toString('hex')}`,
          realPageId,
          page.version,
          page.status,
          JSON.stringify({
            title: page.title,
            description: page.description,
            blocks: page.blocks,
            status: page.status,
          }),
          page.updatedBy,
          page.updatedAt || now,
        ],
        'page_revisions',
        'SAVE_REVISION'
      );

      this.invalidateCache();
      return this.findPageRecordBySlug(page.slug, tenantId) ?? page;
    });
  }

  public softDeleteBySlug(slug: string, tenantId = 'default'): boolean {
    const res = this.conn.run(
      'UPDATE pages SET deleted_at = ?, updated_at = ? WHERE tenant_id = ? AND slug = ? AND deleted_at IS NULL',
      [new Date().toISOString(), new Date().toISOString(), tenantId, slug],
      this.table,
      'SOFT_DELETE_PAGE'
    );
    this.invalidateCache();
    return res.changes > 0;
  }

  private hydratePageRecord(row: DbPageRow): PageRecord {
    const locs = this.conn.all<{ lang: Lang; title: string; description: string }>(
      'SELECT lang, title, description FROM page_localizations WHERE page_id = ?',
      [row.id],
      'page_localizations'
    );
    const title: LocalizedText = { ar: row.slug, en: row.slug };
    const description: LocalizedText = { ar: '', en: '' };
    for (const l of locs) {
      title[l.lang] = l.title;
      description[l.lang] = l.description;
    }

    const revs = this.conn.all<{ version: number; status: string; snapshot_json: string; saved_by: string; saved_at: string }>(
      'SELECT version, status, snapshot_json, saved_by, saved_at FROM page_revisions WHERE page_id = ? ORDER BY version DESC LIMIT 20',
      [row.id],
      'page_revisions'
    );

    const blocks = JSON.parse(row.blocks_json || '[]') as PageBlock[];
    const seo = JSON.parse(row.seo_json || '{}');

    return {
      id: row.id,
      slug: row.slug,
      path: row.path,
      category: row.category as PageRecord['category'],
      template: row.template as PageRecord['template'],
      status: row.status as PageRecord['status'],
      publishAt: row.publish_at ?? undefined,
      title,
      description,
      blocks,
      seo,
      version: row.version,
      versions: revs.map((r) => {
        const parsed = JSON.parse(r.snapshot_json || '{}') as { title?: LocalizedText; description?: LocalizedText; blocks?: PageBlock[] };
        return {
          version: r.version,
          savedAt: r.saved_at,
          savedBy: r.saved_by,
          status: r.status as PageRecord['status'],
          title: parsed.title ?? title,
          description: parsed.description ?? description,
          blocks: parsed.blocks ?? blocks,
        };
      }),
      allowAds: Boolean(row.allow_ads),
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    };
  }
}

export class NavigationRepository extends DatabaseRepository<{ id: string; tenant_id: string; location: string; name: string; updated_at: string }> {
  constructor(engine: DatabaseEngine) {
    super({ ...repoDeps(engine), table: 'navigation_menus', columns: ['id', 'tenant_id', 'location', 'name', 'updated_at'] });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public saveNavigationConfig(nav: NavigationConfig, tenantId = 'default'): void {
    const now = new Date().toISOString();
    this.tx.runInTransaction(() => {
      const saveMenu = (location: string, name: string, items: Array<{ label: LocalizedText; href: string; external?: boolean; groupKey?: string }>) => {
        const menuId = `menu_${tenantId}_${location}`;
        this.conn.run(
          `INSERT INTO navigation_menus (id, tenant_id, location, name, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(location) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
          [menuId, tenantId, location, name, now],
          'navigation_menus',
          'SAVE_MENU'
        );
        this.conn.run('DELETE FROM navigation_items WHERE menu_id = ?', [menuId], 'navigation_items', 'CLEAR_ITEMS');
        items.forEach((it, idx) => {
          this.conn.run(
            `INSERT INTO navigation_items (id, menu_id, group_key, label_ar, label_en, href, external, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [`ni_${crypto.randomBytes(4).toString('hex')}`, menuId, it.groupKey ?? '', it.label.ar, it.label.en, it.href, it.external ? 1 : 0, idx],
            'navigation_items',
            'INSERT_ITEM'
          );
        });
      };

      saveMenu('header', 'Primary Header Navigation', nav.header);
      const flatFooter = nav.footer.flatMap((g) => g.links.map((l) => ({ ...l, groupKey: g.id })));
      saveMenu('footer', 'Primary Footer Navigation', flatFooter);
    });
  }
}

export class MediaRepository extends DatabaseRepository<{
  id: string;
  tenant_id: string;
  file_name: string;
  url: string;
  mime_type: string;
  alt_ar: string;
  alt_en: string;
  width: number;
  height: number;
  size_bytes: number;
  uploaded_at: string;
  deleted_at: string | null;
}> {
  constructor(engine: DatabaseEngine) {
    super({
      ...repoDeps(engine),
      table: 'media_assets',
      columns: ['id', 'tenant_id', 'file_name', 'url', 'mime_type', 'alt_ar', 'alt_en', 'width', 'height', 'size_bytes', 'uploaded_at', 'deleted_at'],
      softDeletable: true,
    });
    engine.registerCacheHook(() => this.invalidateCache());
  }

  public syncMedia(assets: MediaAssetRecord[], tenantId = 'default'): void {
    this.tx.runInTransaction(() => {
      for (const m of assets) {
        this.upsert('id', {
          id: m.id,
          tenant_id: tenantId,
          file_name: m.title,
          url: m.url,
          mime_type: m.mimeType,
          alt_ar: m.alt.ar,
          alt_en: m.alt.en,
          width: m.width ?? 0,
          height: m.height ?? 0,
          size_bytes: 0,
          uploaded_at: m.uploadedAt,
          deleted_at: null,
        });
      }
    });
  }
}
