-- Enterprise SQLite Initial Migration (001_initial_enterprise_schema)
-- Engine pragmas:
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Authoritative statements are executed transactionally by
-- src/core/database/migrations/001_initial_enterprise_schema.ts via DatabaseMigrationManager.
-- Domains covered:
--   A. Platform Core (tenants, organizations, users, roles, permissions, user_roles, role_permissions, sessions, auth_tokens, api_keys, audit_logs)
--   B. Service Management (services, service_configurations, service_dependencies, service_api_endpoints, service_versions, service_health_checks, service_events, service_lifecycle_history)
--   C. Website Management (pages, page_templates, page_revisions, page_localizations, navigation_menus, navigation_items, headers, footers, media_assets)
--   D. Mandatory 8-Component Page Structure (page_components: Head, Headr, Body, Spider, Section1, Section2, Section3, Footer; page_sections)
--   E. Content Management (content_items, articles, news_items, faqs, testimonials, career_jobs, categories, tags, content_localizations, content_revisions, publication_workflows)
--   F. Authentication (login_sessions, password_reset_tokens, email_verification_tokens, phone_verification_tokens, mfa_configurations, login_attempts, account_security_events)
--   G. Settings & Config (global_settings, tenant_settings, service_settings, website_settings, language_settings, theme_settings, feature_flags, env_configuration_metadata)
--   H. SEO (seo_metadata, canonical_urls, sitemap_records, redirect_rules, robots_configurations, structured_data, hreflang_configurations, seo_audit_results)
--   I. Visitor Analytics (visitor_sessions, analytics_events, page_views, traffic_sources, campaigns, conversion_events, daily_aggregates, consent_records, analytics_integrations)
--   J. Google AdSense (adsense_accounts, adsense_publisher_configs, ad_units, ad_placements, ad_placement_rules, ad_performance_metrics, ads_txt_configs, adsense_consent_configs, adsense_policy_diagnostics)
--   K. Error & Maintenance (error_page_configs, error_events, maintenance_windows, maintenance_announcements, maintenance_affected_services, maintenance_history)
--   L. Persistent Platform Services (contact_submissions, subscription_billing, invoices, background_jobs, database_recovery_logs)
