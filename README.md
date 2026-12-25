# Stratum Cloud

**Bilingual enterprise cloud platform for service and environment management.** Stratum Cloud combines a React/Vite web app, an Express API, SQLite-backed state, and WebSocket updates. Its 75-service catalog reports which capabilities are integrated, implemented, designed, or still require external infrastructure.

This repository is public for discovery and review. **Public visibility is not an open-source license or permission to deploy, modify, redistribute, or commercially use the software.** See [LICENSE](LICENSE), [Commercial License](COMMERCIAL_LICENSE.md), and [Terms of Use](TERMS_OF_USE.md).

## Features

- Arabic/English interface with RTL/LTR support.
- Centralized environment configuration, service catalog, and role-based administration.
- Versioned service APIs, health endpoints, and real-time WebSocket notifications.
- SQLite persistence, migrations, backups, and integrity checks.
- Public-site CMS, bilingual content, technical SEO, sitemap, and robots endpoints.

The catalog is a readiness report, not a claim that all 75 services are production integrations. Review [services/README.md](services/README.md) for current status.

## Requirements

- Node.js 24+
- Bun 1+
- Docker and Docker Compose for container deployment

## Local development

```sh
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000`. The server loads `.env` when present; `.env.example` is a template, not a production configuration. Replace sample values and never commit secrets.

## Checks

```sh
bun run lint
bun run test
bun run build
```

The test command runs six suites covering the platform, website, page architecture, database, and enterprise features.

## Configuration and data

- SQLite databases, backups, and platform state live under `.ems-data/`.
- Some services use `storage/` for files.
- `EMS_HISTORY_KEY` is optional; when set, use at least 32 characters.
- `EMS_INTERNAL_TOKEN` is optional; when set, use at least 16 characters.
- Leave `EMS_ADMIN_PASSCODE` empty to complete the first-run administrator setup.

Keep production keys and runtime data out of Git, and back up the persistent data independently.

## Deployment and public website

The app requires a server; GitHub Pages cannot run its API, WebSocket service, or SQLite database. GitHub Actions checks changes and publishes a Docker image to GHCR on pushes to `main` and version tags. See the [deployment guide](docs/DEPLOYMENT.md) for VPS setup, persistent volumes, TLS, and GHCR.

The app implements SEO metadata, `robots.txt`, and sitemap endpoints, but search indexing requires a publicly reachable website and is never guaranteed. The repository currently has no configured public website URL.

## Documentation

- [Platform architecture](docs/ARCHITECTURE.md)
- [Database architecture](docs/DATABASE_ARCHITECTURE.md)
- [Database readiness report](docs/DATABASE_READINESS_REPORT.md)
- [Page architecture](docs/PAGE_ARCHITECTURE_REPORT.md)
- [Public website](docs/PUBLIC_WEBSITE.md)
- [Deployment guide](docs/DEPLOYMENT.md)
- [Independent service catalog](services/README.md)
- [Verification walkthrough](walkthrough.md)
- [Third-party license inventory](THIRD_PARTY_LICENSES.md)
- [Copyright notice](COPYRIGHT) · [NOTICE](NOTICE) · [Trademark notice](TRADEMARK_NOTICE.md)
- [Commercial license draft](COMMERCIAL_LICENSE.md)
- [Pricing fields awaiting approval](docs/PRICING_TEMPLATE.md) · [Example pricing configuration](config/commercial-plans.example.json)
- [Commercialization, security, and readiness status](docs/COMMERCIALIZATION_STATUS.md)

## العربية

منصة سحابية مؤسسية ثنائية اللغة لإدارة الخدمات والبيئة، تجمع واجهة React/Vite وخادم Express وقاعدة SQLite واتصال WebSocket. يضم كتالوجها 75 خدمة، مع توضيح الحالات المتكاملة والمطبقة والمصممة وتلك التي تحتاج إلى بنية خارجية.

المستودع عام للاطلاع والتعريف بالمشروع. **إتاحته للعامة لا تمنح ترخيصًا مفتوح المصدر أو حق تشغيل البرنامج أو تعديله أو إعادة توزيعه أو استخدامه تجاريًا.** راجع [الترخيص](LICENSE) و[مسودة الترخيص التجاري](COMMERCIAL_LICENSE.md) و[شروط الاستخدام](TERMS_OF_USE.md).

### المتطلبات والتشغيل

- Node.js 24 أو أحدث
- Bun 1 أو أحدث
- Docker وDocker Compose للنشر بالحاويات

```sh
bun install --frozen-lockfile
bun run dev
```

افتح `http://localhost:3000`. يحمّل الخادم ملف `.env` إن وُجد؛ وملف `.env.example` نموذج يجب استبدال قيمه التجريبية. لا ترفع الأسرار إلى Git.

### الفحص والبيانات

```sh
bun run lint
bun run test
bun run build
```

تُخزّن قاعدة SQLite والنسخ الاحتياطية في `.ems-data/`، وقد تستخدم بعض الخدمات مجلد `storage/`. احتفظ بأسرار الإنتاج والبيانات خارج Git وخذ نسخًا احتياطية منفصلة.

### النشر والتوثيق

يحتاج التطبيق إلى خادم؛ لا يستطيع GitHub Pages تشغيل API أو WebSocket أو SQLite. يفحص GitHub Actions المشروع وينشر صورة Docker إلى GHCR. راجع [دليل النشر](docs/DEPLOYMENT.md). يدعم التطبيق بيانات SEO وملفي `robots.txt` و`sitemap.xml`، لكن فهرسة الموقع تتطلب استضافة عامة ولا يمكن ضمانها.

لقائمة الوثائق والمعمارية والحالة الحالية للخدمات، ابدأ بقسم [التوثيق أعلاه](#documentation) و[كتالوج الخدمات](services/README.md).
