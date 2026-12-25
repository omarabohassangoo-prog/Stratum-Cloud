import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  PageLayout,
  PageRegistry,
  REQUIRED_PAGE_COMPONENTS,
  globalPageRegistry,
  type PageDefinition,
  type RequiredPageComponent,
} from '../core/page/index.ts';

function run(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function extractComponentOrder(html: string): Array<{ name: string; order: string }> {
  const re = /data-page-component="([^"]+)"[^>]*data-page-order="([^"]+)"/g;
  const out: Array<{ name: string; order: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    out.push({ name: match[1], order: match[2] });
  }
  return out;
}

function makeSamplePage(overrides: Partial<PageDefinition> = {}): PageDefinition {
  const base = globalPageRegistry.get('public:home')!;
  return { ...base, ...overrides };
}

console.log('=== Global Page Architecture Compliance Test Suite ===\n');

// 1. Registry compliance report across all 112 pages
run('All registered platform pages pass 8-component compliance', () => {
  const report = globalPageRegistry.generateComplianceReport();
  assert.ok(report.totalRegistered >= 112, `Expected >= 112 registered pages, found ${report.totalRegistered}`);
  assert.equal(report.violationCount, 0, `Violations found: ${JSON.stringify(report.violations)}`);
  assert.equal(report.compliantCount, report.totalRegistered);
  console.log(`      Report: ${report.compliantCount}/${report.totalRegistered} compliant, 0 violations`);
});

// 2. Registry rejects missing components
run('PageRegistry rejects definition missing a required component', () => {
  const reg = new PageRegistry();
  const missingSpider = REQUIRED_PAGE_COMPONENTS.filter((c) => c !== 'Spider');
  assert.throws(
    () => reg.register(makeSamplePage({ id: 'invalid:missing', structure: missingSpider })),
    /Invalid page architecture|Expected exactly 8/i
  );
});

// 3. Registry rejects reordered components
run('PageRegistry rejects reordered components (Headr before Head)', () => {
  const reg = new PageRegistry();
  const swapped = ['Headr', 'Head', 'Body', 'Spider', 'Section1', 'Section2', 'Section3', 'Footer'] as unknown as readonly RequiredPageComponent[];
  assert.throws(
    () => reg.register(makeSamplePage({ id: 'invalid:order', structure: swapped })),
    /Invalid component at position 1/i
  );
});

// 4. Registry enforces exact spelling "Headr" (rejects "Header")
run('PageRegistry enforces exact component spelling "Headr"', () => {
  const reg = new PageRegistry();
  const wrongSpelling = ['Head', 'Header', 'Body', 'Spider', 'Section1', 'Section2', 'Section3', 'Footer'] as unknown as readonly RequiredPageComponent[];
  assert.throws(
    () => reg.register(makeSamplePage({ id: 'invalid:spelling', structure: wrongSpelling })),
    /expected "Headr"/i
  );
});

// 5. Render representative pages across every major area and verify exact DOM order
const SAMPLE_PAGE_IDS = [
  'public:home',
  'public:docs',
  'public:status',
  'auth:login',
  'error:404',
  'maintenance:scheduled',
  'admin:auth-gate',
  'admin:overview',
  'admin:website',
  'admin:security',
];

run('SSR DOM renders exact 8-component order across all page categories', () => {
  for (const id of SAMPLE_PAGE_IDS) {
    const page = globalPageRegistry.get(id);
    assert.ok(page, `Missing page in registry: ${id}`);
    const html = renderToStaticMarkup(
      React.createElement(PageLayout, {
        page,
        locale: 'en',
        theme: 'light',
        section1Slot: React.createElement('h1', null, page.name),
        section2Slot: React.createElement('p', null, 'Primary content'),
        section3Slot: React.createElement('div', null, 'Secondary content'),
      })
    );
    const found = extractComponentOrder(html);
    assert.deepEqual(
      found.map((f) => f.name),
      [...REQUIRED_PAGE_COMPONENTS],
      `Wrong component order rendered for ${id}: ${JSON.stringify(found)}`
    );
    assert.deepEqual(
      found.map((f) => f.order),
      ['1', '2', '3', '4', '5', '6', '7', '8'],
      `Wrong component order numbers for ${id}: ${JSON.stringify(found)}`
    );
  }
});

// 6. RTL / LTR direction synchronization
run('PageLayout renders correct RTL (Arabic) and LTR (English) direction attributes', () => {
  const home = globalPageRegistry.get('public:home')!;
  const arHtml = renderToStaticMarkup(
    React.createElement(PageLayout, { page: home, locale: 'ar', theme: 'light' })
  );
  const enHtml = renderToStaticMarkup(
    React.createElement(PageLayout, { page: home, locale: 'en', theme: 'dark' })
  );
  assert.ok(arHtml.includes('dir="rtl"'), 'Arabic render missing dir="rtl"');
  assert.ok(arHtml.includes('data-page-lang="ar"'), 'Arabic render missing data-page-lang="ar"');
  assert.ok(arHtml.includes('data-page-dir="rtl"'), 'Arabic render missing data-page-dir="rtl"');
  assert.ok(enHtml.includes('dir="ltr"'), 'English render missing dir="ltr"');
  assert.ok(enHtml.includes('data-page-lang="en"'), 'English render missing data-page-lang="en"');
  assert.ok(enHtml.includes('data-page-dir="ltr"'), 'English render missing data-page-dir="ltr"');
});

// 7. Empty sections keep valid DOM slots without throwing
run('Empty Section1, Section2, and Section3 retain valid structural DOM slots', () => {
  const page = globalPageRegistry.get('public:about')!;
  const html = renderToStaticMarkup(
    React.createElement(PageLayout, { page, locale: 'en', theme: 'light' })
  );
  const found = extractComponentOrder(html);
  assert.deepEqual(
    found.map((f) => f.name),
    [...REQUIRED_PAGE_COMPONENTS]
  );
  assert.ok(html.includes('data-page-component="Section1"'));
  assert.ok(html.includes('data-page-component="Section2"'));
  assert.ok(html.includes('data-page-component="Section3"'));
});

// 8. RBAC permission gating via PageRegistry.canAccess
run('PageRegistry.canAccess enforces role-based permissions accurately', () => {
  assert.equal(globalPageRegistry.canAccess('public:home', 'public'), true);
  assert.equal(globalPageRegistry.canAccess('admin:security', 'public'), false);
  assert.equal(globalPageRegistry.canAccess('admin:security', 'viewer'), false);
  assert.equal(globalPageRegistry.canAccess('admin:security', 'admin'), true);
  assert.equal(globalPageRegistry.canAccess('admin:security', 'super_admin'), true);
  assert.equal(globalPageRegistry.canAccess('admin:overview', 'viewer'), true);
  assert.equal(globalPageRegistry.canAccess('admin:nonexistent', 'super_admin'), false);
});

// 9. Head metadata and Spider attributes present
run('Head and Spider components emit required metadata attributes', () => {
  const page = globalPageRegistry.get('public:pricing')!;
  const html = renderToStaticMarkup(
    React.createElement(PageLayout, {
      page,
      locale: 'en',
      theme: 'light',
      titleOverride: 'Custom Pricing Title',
    })
  );
  assert.ok(html.includes('data-page-title="Custom Pricing Title"'), 'Missing titleOverride in Head');
  assert.ok(html.includes('data-spider-page-id="public:pricing"'), 'Missing Spider pageId');
  assert.ok(html.includes('data-spider-lifecycle="active"'), 'Missing Spider lifecycle');
});

// 10. Verify Body wraps Spider -> Section1 -> Section2 -> Section3 inside <main>
run('Body landmark (<main>) directly encloses Spider, Section1, Section2, and Section3', () => {
  const page = globalPageRegistry.get('admin:overview')!;
  const html = renderToStaticMarkup(
    React.createElement(PageLayout, { page, locale: 'en', theme: 'light' })
  );
  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/);
  assert.ok(mainMatch, 'Missing <main> element for Body component');
  const inner = mainMatch[1];
  const sIdx = inner.indexOf('data-page-component="Spider"');
  const s1Idx = inner.indexOf('data-page-component="Section1"');
  const s2Idx = inner.indexOf('data-page-component="Section2"');
  const s3Idx = inner.indexOf('data-page-component="Section3"');
  assert.ok(sIdx >= 0 && s1Idx > sIdx && s2Idx > s1Idx && s3Idx > s2Idx, 'Body children out of order');
  assert.ok(html.indexOf('data-page-component="Head"') < html.indexOf('data-page-component="Headr"'));
  assert.ok(html.indexOf('data-page-component="Headr"') < html.indexOf('<main'));
  assert.ok(html.indexOf('</main>') < html.indexOf('data-page-component="Footer"'));
});

if (!process.exitCode) {
  console.log('\nAll 10 Global Page Architecture tests passed.');
}
