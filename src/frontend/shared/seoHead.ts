import type { PageMetaPayload } from './websiteApi.ts';

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Dynamically synchronizes page title, description, robots, canonical URL,
 * hreflang links, OpenGraph, Twitter/X cards, and Schema.org JSON-LD.
 */
export function applySeoHead(meta: PageMetaPayload) {
  document.title = meta.title;
  setMeta('name', 'description', meta.description);
  setMeta('name', 'robots', meta.robots);

  setMeta('property', 'og:type', meta.og.type);
  setMeta('property', 'og:title', meta.og.title);
  setMeta('property', 'og:description', meta.og.description);
  setMeta('property', 'og:url', meta.og.url);
  setMeta('property', 'og:site_name', meta.og.siteName);
  setMeta('property', 'og:image', meta.og.image);

  setMeta('name', 'twitter:card', meta.twitter.card);
  setMeta('name', 'twitter:title', meta.twitter.title);
  setMeta('name', 'twitter:description', meta.twitter.description);

  let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = meta.canonicalUrl;

  document.head.querySelectorAll('link[data-ems-hreflang]').forEach((n) => n.remove());
  for (const alt of meta.hreflang) {
    const link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = alt.lang;
    link.href = alt.href;
    link.setAttribute('data-ems-hreflang', 'true');
    document.head.appendChild(link);
  }

  document.head.querySelectorAll('script[data-ems-jsonld]').forEach((n) => n.remove());
  for (const block of meta.jsonLd) {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-ems-jsonld', 'true');
    script.textContent = JSON.stringify(block);
    document.head.appendChild(script);
  }
}
