# Enterprise SQLite Database Architecture

## 1. End-to-End Layered Data Flow

Every interaction traverses a strict, role-checked, parameterized pipeline with zero direct client-to-database access:

```text
User Browser (React Public / Admin UI)
  └─> Frontend API Clients (src/frontend/environment/services/emsApi.ts, src/frontend/shared/websiteApi.ts)
        └─> Express Server + API Gateway (/api/*, /api/v1/*)
              └─> Auth & RBAC Guard (EmsAuthStore + AccessControl)
                    └─> Independent Service App / Module Store (WebsiteStore, EmsAuthStore, DatabaseServiceApp, TenantsServiceApp)
                          └─> Validation & Secret Guard (DatabaseValidator)
                                └─> Repository Layer (src/repositories/*)
                                      └─> Core Database Engine (src/core/database/*)
                                            └─> SQLite (.ems-data/platform.db in WAL mode)
```

## 2. Core Engine Modules (`src/core/database/`)

| Module | Responsibility |
| :--- | :--- |
| `DatabaseConfiguration.ts` | Resolves runtime path, WAL mode, `foreign_keys`, busy timeout, sync level, cache TTL, and backup retention. |
| `DatabaseConnectionManager.ts` | Opens `node:sqlite` `DatabaseSync` connection, applies PRAGMAs, and manages an LRU cache of prepared statements (`DatabaseStatement`). |
| `DatabaseTransactionManager.ts` | Executes atomic transactions (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`) with nested `SAVEPOINT` support via depth tracking. |
| `DatabaseQueryBuilder.ts` | Enforces identifier allowlists, parameterized `WHERE` / `LIKE` search, soft-delete filtering, tenant scoping, and clamped pagination. |
| `DatabaseSchemaRegistry.ts` | Authoritative metadata registry of all 68 tables (domain, owner service, sensitive redacted columns, FKs, indexes). |
| `DatabaseValidator.ts` | Rejects invalid SQL identifiers and blocks raw API keys, passwords, or private keys (`assertNoPlaintextSecrets`). |
| `DatabaseVersionManager.ts` & `DatabaseMigrationManager.ts` | Tracks `schema_migrations` checksums and applies versioned schema migrations atomically. |
| `DatabaseIntegrityChecker.ts` | Runs `PRAGMA integrity_check` and `PRAGMA foreign_key_check`. |
| `DatabaseBackupManager.ts` | Online hot backup via SQLite Backup API (`node:sqlite` `backup()`), SHA-256 checksum computation, integrity probe, and retention pruning. |
| `DatabaseRestoreManager.ts` | Validates SHA-256 + integrity of backup, takes a pre-restore safety snapshot, replaces active DB safely, and records `database_recovery_logs`. |
| `DatabaseSeedManager.ts` | Idempotent seed for `default` tenant, `org_stratum` organization, 5 RBAC roles, 16+ permissions, `ar`/`en` locales, and layout presets. |

## 3. Relational Schema Domains (68 Tables)

Migration: `database/migrations/001_initial_enterprise_schema.sql` and `src/core/database/migrations/001_initial_enterprise_schema.ts`.

- **A. Platform Core (11 tables):** `tenants`, `organizations`, `users`, `roles`, `permissions`, `user_roles`, `role_permissions`, `sessions`, `auth_tokens`, `api_keys`, `audit_logs`.
- **B. Service Management (8 tables):** `services`, `service_configurations`, `service_dependencies`, `service_api_endpoints`, `service_versions`, `service_health_checks`, `service_events`, `service_lifecycle_history`.
- **C. Website Management & Mandatory 8-Component CMS (14 tables):** `pages`, `page_components` (`Head`, `Headr`, `Body`, `Spider`, `Section1`, `Section2`, `Section3`, `Footer`), `page_templates`, `page_revisions`, `page_localizations`, `navigation_menus`, `navigation_items`, `headers`, `footers`, `media_assets`, `content_items`, `articles`, `faqs`, `career_jobs`, `testimonials`.
- **D. Authentication & Account Security (7 tables):** `login_attempts`, `password_reset_tokens`, `email_verification_tokens`, `mfa_configurations`, `oauth_connections`, `invitations`, `account_security_events`.
- **E. Analytics & Tracking (8 tables):** `visitor_sessions`, `page_views`, `analytics_events`, `traffic_sources`, `campaigns`, `conversion_events`, `daily_analytics_aggregates`, `consent_records`.
- **F. AdSense, Maintenance & Errors (7 tables):** `adsense_accounts`, `adsense_ad_units`, `adsense_placements`, `adsense_page_policies`, `maintenance_windows`, `maintenance_updates`, `error_page_configs`, `error_events`.
- **G. Settings, Feature Flags & Runtime Persistence (9 tables):** `global_settings`, `tenant_settings`, `website_settings`, `seo_settings`, `robots_configurations`, `redirect_rules`, `feature_flags`, `env_configuration_metadata`, `background_jobs`, `contact_submissions`, `billing_subscriptions`, `billing_invoices`.
- **H. Languages, Themes & Schema Governance (5 tables):** `languages`, `translations`, `themes`, `schema_migrations`, `database_backups`, `database_recovery_logs`.

## 4. Mandatory 8-Component Page Enforcement

Every page created or synced in `pages` automatically populates 8 ordered rows in `page_components` (`1. Head`, `2. Headr`, `3. Body`, `4. Spider`, `5. Section1`, `6. Section2`, `7. Section3`, `8. Footer`).
`PageComponentRepository.validateMandatoryComponentsForPage(pageId)` validates inside the transaction that all 8 exact names exist in exact positions `1..8` and `enabled = 1` before any page can be published (`status = 'published' | 'scheduled'`).

## 5. Backup & Restore Runbook

1. **Create Online Backup:** `POST /api/v1/database/backups` (or Database Console -> Backups & Migrations).
2. **Verify Backup:** `POST /api/v1/database/backups/:id/verify` checks file presence, recalculates SHA-256, and verifies SQLite header/integrity.
3. **Restore Backup:** `POST /api/v1/database/backups/:id/restore` (admin/super_admin only) automatically creates a `pre_restore` snapshot first, closes active statements, restores safely, verifies integrity, invalidates read caches, and logs the event to `database_recovery_logs`.

## 6. SQLite-to-PostgreSQL Migration Path

All domain access is abstracted behind `src/repositories/` interfaces (`PlatformRepositories`) using ISO-8601 UTC timestamps, UUID/prefix IDs, JSON text payloads, and explicit junction tables. Transitioning to PostgreSQL requires only implementing a `PgConnectionManager` adapter satisfying `DatabaseConnectionManager`'s parameterized query methods and converting `PRAGMA` diagnostics to `pg_stat_*` queries without changing service applications or React frontends.
