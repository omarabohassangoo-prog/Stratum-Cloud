import { useEffect } from 'react';
import { usePageContext } from '../../core/page/PageContext.tsx';

export interface HeadProps {
  titleOverride?: string;
  descriptionOverride?: string;
  canonicalUrlOverride?: string;
  robotsOverride?: string;
  jsonLdOverride?: Array<Record<string, unknown>>;
  hreflangOverride?: Array<{ lang: string; href: string }>;
}

function setMetaTag(attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

/**
 * Structural Component #1: Head
 * Manages page-level metadata, SEO tags, OpenGraph, Twitter/X cards,
 * structured JSON-LD data, language, and RTL/LTR direction.
 */
export function Head({
  titleOverride,
  descriptionOverride,
  canonicalUrlOverride,
  robotsOverride,
  jsonLdOverride,
  hreflangOverride,
}: HeadProps) {
  const { page, locale, dir } = usePageContext();
  const title = titleOverride || page.head.title[locale] || page.head.title.en || page.name;
  const description = descriptionOverride || page.head.description[locale] || page.head.description.en || '';
  const robots = robotsOverride || page.head.robots || (page.seoEnabled ? 'index, follow' : 'noindex, nofollow');

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    document.title = title;

    if (description) setMetaTag('name', 'description', description);
    setMetaTag('name', 'robots', robots);
    setMetaTag('property', 'og:type', page.head.ogType || 'website');
    setMetaTag('property', 'og:title', title);
    if (description) setMetaTag('property', 'og:description', description);
    setMetaTag('name', 'twitter:card', page.head.twitterCard || 'summary_large_image');
    setMetaTag('name', 'twitter:title', title);
    if (description) setMetaTag('name', 'twitter:description', description);

    const canonicalHref =
      canonicalUrlOverride ||
      `${window.location.origin}${page.head.canonicalPath || page.path}`;
    let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;

    document.head.querySelectorAll('link[data-page-hreflang]').forEach((n) => n.remove());
    if (hreflangOverride?.length) {
      for (const alt of hreflangOverride) {
        const link = document.createElement('link');
        link.rel = 'alternate';
        link.hreflang = alt.lang;
        link.href = alt.href;
        link.setAttribute('data-page-hreflang', 'true');
        document.head.appendChild(link);
      }
    }

    document.head.querySelectorAll('script[data-page-jsonld]').forEach((n) => n.remove());
    const schemas = jsonLdOverride ?? page.head.structuredData ?? [];
    for (const schema of schemas) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-page-jsonld', 'true');
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    }
  }, [page, locale, dir, title, description, robots, canonicalUrlOverride, jsonLdOverride, hreflangOverride]);

  return (
    <div
      data-page-component="Head"
      data-page-order="1"
      data-page-title={title}
      data-page-lang={locale}
      data-page-dir={dir}
      hidden
      aria-hidden="true"
    />
  );
}
