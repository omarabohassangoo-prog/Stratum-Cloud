# Public Website, Auth Portal, Error & Maintenance System

## Overview

This system extends the existing Stratum Cloud platform and reuses its single centralized `EmsAuthStore` and `EnvironmentManagementSystem` (75 service categories, 624 `.env` keys).

## Implementation Status Matrix (Honest)

| Area | Status | Notes |
| --- | --- | --- |
| Public Website Pages (44+ core pages + dynamic CMS) | `INTEGRATED` | Served dynamically at `/`, `/about`, `/features`, `/pricing`, `/services`, `/docs`, `/blog`, `/careers`, `/status`, `/contact`, legal pages, `/sitemap`, and custom admin pages |
| 4-Tier Content Resolution (`DB -> Settings -> Locales -> Defaults`) | `TESTED` | Implemented in `WebsiteStore.resolveText`; empty DB fields never overwrite valid translations |
| Structured Locales (`/locales/{ar,en}/*.json`) | `INTEGRATED` | 7 namespaces per language (`common`, `navigation`, `public`, `auth`, `errors`, `maintenance`, `seo`) |
| Authentication Portal (19 flows under `/auth/*`) | `INTEGRATED` | Reuses centralized `EmsAuthStore` with rate limiting and brute-force lockout; external SMTP/SMS/OAuth delivery remains `BLOCKED` pending credentials |
| Error Pages (23 templates under `/error/:code` + 404) | `INTEGRATED` | Safe correlation ID, recovery links, zero stack traces, zero ads, `<noscript>` fallback |
| Maintenance Pages (10 variants + global gate + admin bypass) | `INTEGRATED` | Live countdown, progress bar, status updates, history, and `/admin` bypass |
| Technical SEO (`robots.txt`, `sitemap.xml`, `sitemap-index.xml`, `hreflang`, JSON-LD, 301/302 redirects, SEO audit) | `TESTED` | Open-redirect validation enforced; Search Console API marked `BLOCKED` pending authorized Google credentials |
| First-Party Privacy Analytics & Consent Banner | `TESTED` | DNT honoring, IP anonymization, PII/secret stripping, 3s deduplication, retention pruning |
| External Analytics (GA4, GTM, Google Search Console) | `BLOCKED` | Requires real measurement IDs / verified Google credentials; honestly marked not connected |
| Google AdSense Policy Engine & `ads.txt` | `TESTED` | Forbidden-page blocklist enforced server-side (`login`, `register`, `admin`, `error`, `maintenance`, `checkout`, `status`), consent-gated; account verification remains `not_configured` until valid publisher verification |
| Website Administration Hub (`/admin` → Website & CMS) | `INTEGRATED` | RBAC-protected tabs covering pages/workflow, SEO/redirects, analytics, AdSense, maintenance, settings, and audit history |
| Core Web Vitals Optimization (lazy images, caching, reduced motion, font preconnect) | `PARTIALLY_IMPLEMENTED` | Client/server caching & lazy hero/assets active; automated Lighthouse CI run requires external headless Chrome pipeline |

## Dedicated APIs

- Public read-only: `/api/v1/public/{pages,navigation,content,settings,locales,status,errors,maintenance,contact}`
- Auth portal: `/api/v1/auth/portal/{status,login,register,forgot-password,logout}`
- SEO: `/api/v1/seo/{meta/:slug,sitemap.xml,sitemap-index.xml,robots.txt,settings,audit,redirects}` plus root `/robots.txt`, `/sitemap.xml`, `/sitemap-index.xml`
- Analytics & consent: `/api/v1/analytics/{events,dashboard,settings}`, `/api/v1/consent/{config,preferences}`
- Google AdSense: `/api/v1/adsense/{ads.txt,evaluate,settings,diagnostics}` plus root `/ads.txt`
- Maintenance: `/api/v1/maintenance/{status,settings,updates}`
- Website Admin (RBAC): `/api/v1/website-management/{overview,pages,settings,navigation,articles,error-templates,audit}`
