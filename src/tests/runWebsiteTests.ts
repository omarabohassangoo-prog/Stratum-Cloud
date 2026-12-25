import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ActorContext } from '../core/environment/types.ts';
import { WebsiteStore } from '../modules/website/WebsiteStore.ts';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function run() {
  console.log('\n=== Enterprise Public Website, SEO, Analytics, AdSense & Maintenance — Test Suite ===\n');

  const workspaceRoot = path.resolve('.');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-website-test-'));
  const admin: ActorContext = { id: 'adm_1', email: 'admin@stratum.cloud', role: 'super_admin' };
  const store = new WebsiteStore(tmpDir, workspaceRoot);

  await test('Unit: Seeds 44 core public pages and all 23 required error templates', () => {
    const state = store.getState();
    assert.ok(state.pages.length >= 44, `Expected >=44 core pages, got ${state.pages.length}`);
    assert.equal(state.errorTemplates.length, 23);
    for (const code of ['400', '401', '403', '404', '405', '408', '409', '410', '413', '414', '415', '422', '429', '500', '501', '502', '503', '504', 'network-error', 'connection-lost', 'browser-not-supported', 'javascript-disabled', 'init-failed']) {
      assert.equal(store.getErrorTemplate(code).code, code);
    }
  });

  await test('Unit: 4-tier Content Resolution never lets empty DB value overwrite valid translation or default', () => {
    const r1 = store.resolveText({ dbValue: '   ', settingsValue: '', translationValue: 'From Locale', defaultValue: 'Default' });
    assert.equal(r1.value, 'From Locale');
    assert.equal(r1.source, 'translation');

    const r2 = store.resolveText({ dbValue: 'From DB', settingsValue: 'From Settings', translationValue: 'From Locale', defaultValue: 'Default' });
    assert.equal(r2.value, 'From DB');
    assert.equal(r2.source, 'database');
  });

  await test('Unit: Modular ar/en translation files load cleanly across all 7 namespaces', () => {
    const arBundle = store.getAllLocales('ar');
    const enBundle = store.getAllLocales('en');
    for (const ns of ['common', 'navigation', 'public', 'auth', 'errors', 'maintenance', 'seo']) {
      assert.ok(Object.keys(arBundle[ns]).length > 0, `Missing ar/${ns}.json content`);
      assert.ok(Object.keys(enBundle[ns]).length > 0, `Missing en/${ns}.json content`);
    }
  });

  await test('CMS: Create dynamic page, transition workflow, version snapshot, rollback, and delete', () => {
    const created = store.upsertPage(
      {
        slug: 'promo-launch',
        title: { en: 'Launch v1', ar: 'إطلاق 1' },
        description: { en: 'Initial draft', ar: 'مسودة أولية' },
        status: 'draft',
      },
      admin
    );
    assert.equal(created.version, 1);
    assert.equal(store.getPageBySlug('promo-launch'), undefined); // draft not public

    const published = store.updatePageWorkflow('promo-launch', 'published', admin);
    assert.equal(published.version, 2);
    assert.ok(store.getPageBySlug('promo-launch'));

    const edited = store.upsertPage({ slug: 'promo-launch', title: { en: 'Launch v2', ar: 'إطلاق 2' } }, admin);
    assert.equal(edited.version, 3);

    const rolled = store.rollbackPageVersion('promo-launch', 2, admin);
    assert.equal(rolled.title.en, 'Launch v1');

    assert.equal(store.deletePage('promo-launch', admin), true);
  });

  await test('SEO: Generates valid XML sitemap, sitemap index, hreflang, Schema.org JSON-LD, and audit report', () => {
    const xml = store.generateSitemapXml('https://stratum.cloud');
    assert.ok(xml.startsWith('<?xml version="1.0"'));
    assert.ok(xml.includes('<urlset'));
    assert.ok(xml.includes('hreflang="ar"'));
    assert.ok(xml.includes('hreflang="en"'));
    assert.ok(xml.includes('https://stratum.cloud/pricing'));

    const indexXml = store.generateSitemapIndexXml('https://stratum.cloud');
    assert.ok(indexXml.includes('<sitemapindex'));

    const faqMeta = store.buildPageMeta('faq', 'en', 'https://stratum.cloud');
    assert.equal((faqMeta.jsonLd[0] as Record<string, unknown>)['@type'], 'FAQPage');
    assert.ok(faqMeta.hreflang.length === 3);

    const audit = store.runSeoAudit();
    assert.ok(audit.totalPages >= 44);
    assert.ok(audit.disclaimer.includes('do not guarantee'));
  });

  await test('Security: Redirect validator blocks open redirects, javascript:, data:, and protocol-relative URLs', () => {
    assert.throws(() => store.validateRedirectTarget('javascript:alert(1)'));
    assert.throws(() => store.validateRedirectTarget('data:text/html,hi'));
    assert.throws(() => store.validateRedirectTarget('//evil.example/phish'));
    assert.throws(() => store.validateRedirectTarget('http://insecure.example'));
    assert.equal(store.validateRedirectTarget('/docs'), '/docs');
    assert.equal(store.validateRedirectTarget('https://stratum.cloud/docs'), 'https://stratum.cloud/docs');
  });

  await test('Privacy Analytics: Honors DNT, requires consent, blocks PII fields, deduplicates, and aggregates', () => {
    assert.equal(store.recordAnalyticsEvent({ type: 'page_view', path: '/', dnt: true, consentAnalytics: true }).reason, 'dnt_respected');
    assert.equal(store.recordAnalyticsEvent({ type: 'page_view', path: '/', dnt: false, consentAnalytics: false }).reason, 'consent_required');
    assert.equal(
      store.recordAnalyticsEvent({ type: 'form_submit', path: '/contact', consentAnalytics: true, extra: { password: 'leak' } }).reason,
      'sensitive_field_rejected'
    );
    const ok = store.recordAnalyticsEvent({ type: 'page_view', path: '/pricing', language: 'ar', ip: '203.0.113.10', userAgent: 'Mozilla/5.0 Chrome', consentAnalytics: true });
    assert.equal(ok.accepted, true);
    const dup = store.recordAnalyticsEvent({ type: 'page_view', path: '/pricing', language: 'ar', ip: '203.0.113.10', userAgent: 'Mozilla/5.0 Chrome', consentAnalytics: true });
    assert.equal(dup.reason, 'deduplicated');

    const summary = store.getAnalyticsSummary();
    assert.equal(summary.totals.pageViews, 1);
    assert.equal(summary.totals.uniqueVisitors, 1);
  });

  await test('AdSense Compliance: Strictly blocks forbidden pages and requires consent + verified publisher', () => {
    // Enable with valid publisher ID to test policy enforcement
    store.updateAdSenseSettings(
      {
        enabled: true,
        publisherId: 'pub-1234567890123456',
        adClient: 'ca-pub-1234567890123456',
        requireCmpConsent: true,
        units: [{ id: 'u1', name: 'Test Unit', slotId: '9988776655', format: 'auto', responsive: true, enabled: true }],
        placements: [{ id: 'p1', pageType: 'blog', position: 'article_inline', adUnitId: 'u1', devices: ['desktop'], languages: ['en', 'ar'], enabled: true, requiresConsent: true, maxAdsPerPage: 1 }],
      },
      admin
    );

    for (const forbidden of ['/auth/login', '/auth/register', '/admin', '/error/404', '/maintenance', '/checkout', '/status']) {
      const decision = store.evaluateAdPlacements({ pageType: 'blog', path: forbidden, lang: 'en', device: 'desktop', consentAdvertising: true });
      assert.equal(decision.allowed, false, `Expected ads blocked on ${forbidden}`);
      assert.equal(decision.reason, 'forbidden_page_type');
    }

    assert.equal(store.evaluateAdPlacements({ pageType: 'blog', path: '/blog/post', lang: 'en', device: 'desktop', consentAdvertising: false }).reason, 'advertising_consent_required');
    assert.equal(store.evaluateAdPlacements({ pageType: 'blog', path: '/blog/post', lang: 'en', device: 'desktop', consentAdvertising: true }).allowed, true);
  });

  await test('Maintenance: Toggles global maintenance, records updates, and appends history on resolution', () => {
    store.updateMaintenanceState({ globalActive: true, variant: 'database_maintenance', progressPercent: 45 }, admin);
    assert.equal(store.getMaintenanceState().globalActive, true);
    store.addMaintenanceUpdate({ status: 'resolved', message: { en: 'Upgrade complete.', ar: 'اكتملت الترقية.' } }, admin);
    assert.equal(store.getMaintenanceState().progressPercent, 100);
    assert.ok(store.getMaintenanceState().history.length >= 2);
  });

  fs.rmSync(tmpDir, { recursive: true, force: true });

  console.log(`\n=== Website Summary: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
