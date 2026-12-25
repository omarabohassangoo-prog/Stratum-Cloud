# Commercialization and security readiness

This status reflects repository inspection on 2026-12-25. Legal drafts are not legal advice; payment, pricing, and use terms need owner approval and qualified legal review.

## Existing implementation

- The public website already has CMS, bilingual content, canonical/Open Graph/JSON-LD metadata, `robots.txt`, and dynamic sitemap endpoints.
- The application has SQLite migrations, authentication/RBAC, invoice generation, subscription-related schema, and a configuration catalog for Stripe/PayPal credentials.
- Payment configuration is disabled by default. The repository describes payment adapters as configuration-only; no verified checkout, provider webhook, purchaser license, or license-key validation flow was found.
- At the start of this review, the repository had no LICENSE, copyright notice, or third-party license inventory; this change adds proprietary-notice and license-inventory drafts. The licensing API, payment checkout, customer license portal, and authorized commercial download center remain unimplemented.
- Existing public source code and a public GitHub repository are discoverable; there is no official website URL or domain configured.

## Proposed license-service architecture

This is a design boundary, not implemented code. Before coding it, approve the pricing/usage catalog and a legally eligible payment provider.

1. Keep the license authority on a vendor-controlled HTTPS server, separate from customer-controlled application databases. Generate high-entropy license keys and store only a cryptographic hash server-side.
2. Represent each entitlement with a plan/version, purchaser or organization, status, start/expiry dates, approved limits, activation records, and auditable state changes.
3. Verify payment-provider webhook signatures, amounts, currency, event identity, and idempotency server-side. Issue or renew a key only after verified successful payment; never accept a client redirect as payment proof.
4. Have the deployed application validate keys with the vendor license API over HTTPS. Apply enforcement on the server as well as the UI; support expiry, renewal, suspension, revocation, and documented offline grace behavior.
5. Use an authenticated customer portal for purchases, invoices, keys, renewals, and downloads; keep administrator actions audited and protected by existing RBAC plus stronger account controls.
6. Store no card numbers or CVVs. Minimize purchaser data, define retention/deletion, publish a privacy notice, and use a payment processor's hosted checkout where eligible.
7. Keep paid release assets private. Give authorized customers time-limited download URLs; publish SHA-256 checksums and sign releases only after a signing-key custody process exists.

No technical check can make publicly visible source impossible to copy or patch. The legal license and the operational service are complementary controls, not DRM guarantees.

## Yemen and payment provider readiness

The owner reports operating from Yemen and has no currently eligible merchant/Merchant-of-Record account. No provider is selected. Live official-provider eligibility could not be verified in this session because external provider sites were unreachable. Do not enable live checkout or assume a provider can onboard or pay out to the seller. Obtain written provider eligibility and legal/tax advice first.

## Repository security observations

- Bun's lockfile audit returned an empty advisory result for the locked dependency tree during this review.
- GitHub secret-scanning reports no open alerts. This does not prove that no secret was ever committed or that all secret patterns are enabled.
- GitHub code-scanning has no analysis available. Dependabot alerts are disabled in repository settings. This change adds CodeQL and Bun Dependabot configuration, but the first hosted scans must complete before reporting findings.
- GitHub's dependency-graph SBOM endpoint was unavailable for this repository during review. The separate third-party inventory is generated from installed package license metadata and is not a legal compatibility certification.
- Seven installed packages declared a license in package metadata but had no matching package-level license file in the inspected install tree. The inventory lists them; preserve or obtain the original upstream license notices before redistributing bundled dependencies.
- The repository includes an architecture JPEG whose source/provenance is not recorded. The text asset under `public/assets/aistudio/` is byte-for-byte identical to `config/enterprise.env.example`. The app also loads font families from Google Fonts at runtime; their upstream terms remain separate.
- Security review found that Compose published plaintext port 3000 on every host interface. The deployment configuration now binds that port to `127.0.0.1`; a smoke test confirmed the loopback-only host binding and `/health` response.

## Operational blockers

- GitHub confirms this repository is public, but the active session cannot edit its description, topics, homepage, or security settings (GitHub API returned 403). The repository owner must apply those settings or grant the required administration permission.
- Suggested repository About description: “Bilingual Arabic/English enterprise cloud platform for service management, environment configuration, SQLite operations, and website administration.” Suggested topics: `arabic`, `cloud-platform`, `enterprise`, `environment-management`, `express`, `react`, `sqlite`, `typescript`, `websocket`.
- No public domain or production website URL exists. Search Console/Bing verification and public sitemap submission therefore cannot be completed. Search engines and GitHub Trending do not guarantee indexing or ranking.
- USD is the owner-approved proposed display currency; no price amounts, billing cadence, user/device/domain/deployment limits, refund policy, legal venue, or payment provider has been approved.
- No central license authority, verified purchase webhook, customer portal, private download center, signed paid release, or commercial release history has been implemented.
