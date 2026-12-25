import type { DatabaseConnectionManager } from './DatabaseConnectionManager.ts';
import type { DatabaseRelationshipManager } from './DatabaseRelationshipManager.ts';
import type { TableSchemaMeta } from './types.ts';

interface DomainMapping {
  domain: string;
  ownerService: string;
  tenantScoped: boolean;
  softDeletable: boolean;
  publicInspectAllowed: boolean;
  sensitiveColumns: string[];
  description: string;
}

const DOMAIN_MAP: Record<string, DomainMapping> = {
  tenants: { domain: 'A. Platform Core', ownerService: 'organizations_tenants', tenantScoped: false, softDeletable: true, publicInspectAllowed: true, sensitiveColumns: [], description: 'Platform multi-tenant isolation registry' },
  organizations: { domain: 'A. Platform Core', ownerService: 'organizations_tenants', tenantScoped: true, softDeletable: true, publicInspectAllowed: true, sensitiveColumns: [], description: 'Organizations scoped under tenants' },
  users: { domain: 'A. Platform Core', ownerService: 'users_accounts', tenantScoped: true, softDeletable: true, publicInspectAllowed: true, sensitiveColumns: ['password_salt', 'password_hash'], description: 'Registered user accounts (scrypt hashes only)' },
  roles: { domain: 'A. Platform Core', ownerService: 'authorization_rbac', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'RBAC role definitions' },
  permissions: { domain: 'A. Platform Core', ownerService: 'authorization_rbac', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Granular RBAC permission codes' },
  user_roles: { domain: 'A. Platform Core', ownerService: 'authorization_rbac', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'User-to-role assignments per tenant' },
  role_permissions: { domain: 'A. Platform Core', ownerService: 'authorization_rbac', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Role-to-permission join table' },
  sessions: { domain: 'A. Platform Core', ownerService: 'session_management', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['token_hash', 'ip_hash'], description: 'Active session registry (hashed tokens only)' },
  auth_tokens: { domain: 'A. Platform Core', ownerService: 'authentication', tenantScoped: true, softDeletable: false, publicInspectAllowed: false, sensitiveColumns: ['token_hash'], description: 'Hashed authentication and service tokens' },
  api_keys: { domain: 'A. Platform Core', ownerService: 'api_keys', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['key_hash'], description: 'API key prefixes and SHA-256 hashes' },
  audit_logs: { domain: 'A. Platform Core', ownerService: 'audit_logs', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Immutable platform audit history' },
  services: { domain: 'B. Service Management', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'All 75 registered platform service categories' },
  service_configurations: { domain: 'B. Service Management', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Per-service masked configuration metadata' },
  service_dependencies: { domain: 'B. Service Management', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Directed service dependency graph' },
  service_api_endpoints: { domain: 'B. Service Management', ownerService: 'api_gateway', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Versioned REST API catalog per service' },
  service_versions: { domain: 'B. Service Management', ownerService: 'api_versioning', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Service release version tracking' },
  service_health_checks: { domain: 'B. Service Management', ownerService: 'health_checks', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Recorded health check outcomes' },
  service_events: { domain: 'B. Service Management', ownerService: 'event_bus', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Persisted domain event log' },
  service_lifecycle_history: { domain: 'B. Service Management', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Service state transition log' },
  pages: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: true, softDeletable: true, publicInspectAllowed: true, sensitiveColumns: [], description: 'Dynamic and core website pages' },
  page_components: { domain: 'D. Mandatory Page Structure', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'All 8 mandatory structural components per page' },
  page_sections: { domain: 'D. Mandatory Page Structure', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Section1, Section2, Section3 slot content' },
  page_templates: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Reusable page templates' },
  page_revisions: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Versioned CMS page snapshots' },
  page_localizations: { domain: 'C. Website Management', ownerService: 'localization_translation', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Arabic/English localized page fields' },
  navigation_menus: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Header & footer navigation menus' },
  navigation_items: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Ordered navigation links' },
  headers: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Headr component configuration presets' },
  footers: { domain: 'C. Website Management', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Footer component configuration presets' },
  media_assets: { domain: 'C. Website Management', ownerService: 'file_storage', tenantScoped: true, softDeletable: true, publicInspectAllowed: true, sensitiveColumns: [], description: 'Website image and document metadata' },
  content_items: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: true, softDeletable: true, publicInspectAllowed: true, sensitiveColumns: [], description: 'Unified content items across articles, FAQs, jobs, news' },
  articles: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Blog posts, guides, tutorials, case studies' },
  news_items: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Press and product announcements' },
  faqs: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Frequently asked questions' },
  testimonials: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Verified customer reviews and quotes' },
  career_jobs: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Open roles directory' },
  categories: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Content taxonomy categories' },
  tags: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Content tags' },
  content_localizations: { domain: 'E. Content Management', ownerService: 'localization_translation', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Localized content copy (ar/en)' },
  content_revisions: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Content revision history' },
  publication_workflows: { domain: 'E. Content Management', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Editorial workflow state transitions' },
  login_sessions: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['ip_hash'], description: 'Tracked sign-in sessions' },
  password_reset_tokens: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: false, sensitiveColumns: ['token_hash'], description: 'Hashed password reset requests' },
  email_verification_tokens: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: false, sensitiveColumns: ['token_hash'], description: 'Hashed email verification tokens' },
  phone_verification_tokens: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: false, sensitiveColumns: ['code_hash'], description: 'Hashed phone OTP codes' },
  mfa_configurations: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: false, sensitiveColumns: ['secret_encrypted'], description: 'Encrypted MFA configuration metadata' },
  login_attempts: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['ip_hash'], description: 'Failed and succeeded login attempts' },
  account_security_events: { domain: 'F. Authentication', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Account lockouts and security alerts' },
  global_settings: { domain: 'G. Settings & Config', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Global non-secret application settings' },
  tenant_settings: { domain: 'G. Settings & Config', ownerService: 'organizations_tenants', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Per-tenant configuration overrides' },
  service_settings: { domain: 'G. Settings & Config', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Per-service persistent runtime flags' },
  website_settings: { domain: 'G. Settings & Config', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Public brand, contact, header/footer config' },
  language_settings: { domain: 'G. Settings & Config', ownerService: 'localization_translation', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Supported RTL/LTR language profiles' },
  theme_settings: { domain: 'G. Settings & Config', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Default UI theme and tokens' },
  feature_flags: { domain: 'G. Settings & Config', ownerService: 'feature_flags', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Boolean platform feature toggles' },
  env_configuration_metadata: { domain: 'G. Settings & Config', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: '.env variable metadata (zero raw secret values)' },
  seo_metadata: { domain: 'H. SEO', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Per-page SEO titles, descriptions, keywords' },
  canonical_urls: { domain: 'H. SEO', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Canonical URL paths' },
  sitemap_records: { domain: 'H. SEO', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Published URLs included in sitemap.xml' },
  redirect_rules: { domain: 'H. SEO', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Validated 301/302 URL redirect rules' },
  robots_configurations: { domain: 'H. SEO', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'robots.txt and global SEO settings' },
  structured_data: { domain: 'H. SEO', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Schema.org JSON-LD blocks' },
  hreflang_configurations: { domain: 'H. SEO', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Arabic/English hreflang alternates' },
  seo_audit_results: { domain: 'H. SEO', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Historical SEO audit snapshots' },
  visitor_sessions: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Anonymized visitor sessions (salted daily hash)' },
  analytics_events: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Consent-gated first-party analytics events' },
  page_views: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Page view metrics linked to events' },
  traffic_sources: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Referrer traffic aggregation' },
  campaigns: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'UTM campaign tracking aggregates' },
  conversion_events: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Signup, login, subscription, and form conversions' },
  daily_aggregates: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Daily precomputed analytics rollups' },
  consent_records: { domain: 'I. Visitor Analytics', ownerService: 'gdpr_privacy', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'GDPR consent choices (analytics & advertising)' },
  analytics_integrations: { domain: 'I. Visitor Analytics', ownerService: 'analytics', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'GA4 / GTM / retention config' },
  adsense_accounts: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Publisher account verification state' },
  adsense_publisher_configs: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Full AdSense publisher policy configuration' },
  ad_units: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Configured responsive ad slots' },
  ad_placements: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Placement targeting rules per page/device/lang' },
  ad_placement_rules: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Forbidden page exclusions (auth/admin/error/maintenance)' },
  ad_performance_metrics: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Daily AdSense placement evaluation counts' },
  ads_txt_configs: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'ads.txt seller authorization text' },
  adsense_consent_configs: { domain: 'J. Google AdSense', ownerService: 'gdpr_privacy', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'CMP consent gating config' },
  adsense_policy_diagnostics: { domain: 'J. Google AdSense', ownerService: 'application', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Recorded AdSense policy readiness checks' },
  error_page_configs: { domain: 'K. Error & Maintenance', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'All 23 localized HTTP/client error templates' },
  error_events: { domain: 'K. Error & Maintenance', ownerService: 'error_tracking', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Non-sensitive application error telemetry' },
  maintenance_windows: { domain: 'K. Error & Maintenance', ownerService: 'maintenance_diagnostics', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Global/service maintenance mode state' },
  maintenance_announcements: { domain: 'K. Error & Maintenance', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Live maintenance status timeline updates' },
  maintenance_affected_services: { domain: 'K. Error & Maintenance', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Per-service maintenance impact flags' },
  maintenance_history: { domain: 'K. Error & Maintenance', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Completed maintenance archive' },
  contact_submissions: { domain: 'L. Platform Services', ownerService: 'application', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Validated contact & enterprise sales inquiries' },
  subscription_billing: { domain: 'L. Platform Services', ownerService: 'subscriptions_billing', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Tenant subscription plans' },
  invoices: { domain: 'L. Platform Services', ownerService: 'invoices_tax', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Billing invoice metadata' },
  background_jobs: { domain: 'L. Platform Services', ownerService: 'queue_background_jobs', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Persistent background job queue' },
  database_recovery_logs: { domain: 'L. Platform Services', ownerService: 'backup_restore', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Backup verification and restore history' },
  service_policies: { domain: 'M. Service Governance', ownerService: 'environment_configuration', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Per-service maintenance, auto-recovery, SLA & access policies' },
  service_errors: { domain: 'M. Service Governance', ownerService: 'error_tracking', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Redacted service-level error summaries' },
  email_providers: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'SMTP provider definitions referencing env secrets' },
  email_accounts: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Sender email identities and reply-to profiles' },
  email_templates: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: '20 bilingual AR/EN transactional & lifecycle templates' },
  email_template_versions: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Email template version history' },
  email_queue: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['html_body', 'text_body'], description: 'Outbound email dispatch and retry queue' },
  email_delivery_logs: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'SMTP & sandbox delivery attempt logs' },
  email_suppression_list: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Suppressed recipient addresses (bounces/complaints/unsubscribed)' },
  email_bounces_complaints: { domain: 'N. Email Engine', ownerService: 'email_smtp', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Email bounce & complaint event log' },
  notifications: { domain: 'O. Notifications & Channels', ownerService: 'notifications', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Centralized operation & alert notifications' },
  notification_channels: { domain: 'O. Notifications & Channels', ownerService: 'notifications', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['config_json'], description: 'Multi-channel notification adapters (10 channels)' },
  notification_channel_logs: { domain: 'O. Notifications & Channels', ownerService: 'notifications', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Channel dispatch execution logs' },
  notification_preferences: { domain: 'O. Notifications & Channels', ownerService: 'notifications', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'User notification channel consent & opt-in preferences' },
  platform_errors: { domain: 'P. Errors & Warnings', ownerService: 'error_tracking', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['technical_detail', 'stack_trace_protected', 'file_path'], description: 'Centralized platform error tracking (stack traces protected)' },
  platform_warnings: { domain: 'P. Errors & Warnings', ownerService: 'monitoring', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Separate warning management & escalation registry' },
  system_status_state: { domain: 'Q. Operational Modes', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Active platform operational mode & maintenance banner' },
  system_status_schedules: { domain: 'Q. Operational Modes', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Scheduled maintenance, holiday & vacation windows' },
  system_status_history: { domain: 'Q. Operational Modes', ownerService: 'maintenance_diagnostics', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Operational mode transition history' },
  user_devices: { domain: 'R. Sessions, MFA & RBAC', ownerService: 'session_management', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: ['fingerprint_hash', 'last_ip_masked'], description: 'Consent-aware registered user devices' },
  mfa_recovery_codes: { domain: 'R. Sessions, MFA & RBAC', ownerService: 'authentication', tenantScoped: false, softDeletable: false, publicInspectAllowed: false, sensitiveColumns: ['code_hash'], description: 'Hashed MFA backup recovery codes' },
  dashboard_routes: { domain: 'R. Sessions, MFA & RBAC', ownerService: 'authorization_rbac', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Configurable role-to-dashboard route registry' },
  rbac_policies: { domain: 'R. Sessions, MFA & RBAC', ownerService: 'authorization_rbac', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Fine-grained conditional & field-level RBAC rules' },
  unauthorized_access_events: { domain: 'R. Sessions, MFA & RBAC', ownerService: 'authorization_rbac', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Blocked authorization attempts & security monitoring' },
  invoice_templates: { domain: 'S. Invoices & Reports', ownerService: 'invoices_tax', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Bilingual AR/EN RTL/LTR invoice templates' },
  invoice_line_items: { domain: 'S. Invoices & Reports', ownerService: 'invoices_tax', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Line items & tax calculations linked to invoices' },
  report_templates: { domain: 'S. Invoices & Reports', ownerService: 'reporting', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Multi-source enterprise report definitions' },
  report_executions: { domain: 'S. Invoices & Reports', ownerService: 'reporting', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Report generation audit & export history' },
  gdpr_data_inventory: { domain: 'T. GDPR & Privacy', ownerService: 'gdpr_privacy', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Personal data classification & retention inventory' },
  gdpr_processing_records: { domain: 'T. GDPR & Privacy', ownerService: 'gdpr_privacy', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'GDPR Article 30 processing activity registry' },
  gdpr_retention_policies: { domain: 'T. GDPR & Privacy', ownerService: 'gdpr_privacy', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Automated retention & anonymization policies' },
  gdpr_subject_requests: { domain: 'T. GDPR & Privacy', ownerService: 'gdpr_privacy', tenantScoped: true, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Data Subject Requests (Access, Erasure, Portability)' },
  gdpr_breach_incidents: { domain: 'T. GDPR & Privacy', ownerService: 'gdpr_privacy', tenantScoped: false, softDeletable: false, publicInspectAllowed: true, sensitiveColumns: [], description: 'Privacy breach assessment & notification log' },
};

/**
 * Inspects live SQLite sqlite_master + PRAGMA metadata and merges with
 * canonical domain ownership, tenant scope, and sensitive column redaction rules.
 */
export class DatabaseSchemaRegistry {
  private readonly conn: DatabaseConnectionManager;
  private readonly relationships: DatabaseRelationshipManager;

  constructor(conn: DatabaseConnectionManager, relationships: DatabaseRelationshipManager) {
    this.conn = conn;
    this.relationships = relationships;
  }

  public getAllTables(): TableSchemaMeta[] {
    const tables = this.conn.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_schema_migrations' ORDER BY name ASC",
      [],
      'schema_registry'
    );

    return tables.map((t) => {
      const cols = this.conn.all<{ name: string; pk: number }>(`PRAGMA table_info("${t.name}")`, [], t.name);
      const fks = this.relationships.getForeignKeys(t.name);
      const idxs = this.relationships.getIndexes(t.name);
      const meta = DOMAIN_MAP[t.name] ?? {
        domain: 'Other',
        ownerService: 'database',
        tenantScoped: cols.some((c) => c.name === 'tenant_id'),
        softDeletable: cols.some((c) => c.name === 'deleted_at'),
        publicInspectAllowed: false,
        sensitiveColumns: [],
        description: t.name,
      };

      const pk = cols.find((c) => c.pk === 1)?.name ?? cols[0]?.name ?? 'id';
      return {
        name: t.name,
        domain: meta.domain,
        ownerService: meta.ownerService,
        description: meta.description,
        primaryKey: pk,
        columns: cols.map((c) => c.name),
        foreignKeys: fks.map((f) => ({
          column: f.from,
          referencesTable: f.table,
          referencesColumn: f.to,
        })),
        indexes: idxs.map((i) => i.name),
        tenantScoped: meta.tenantScoped,
        softDeletable: meta.softDeletable,
        publicInspectAllowed: meta.publicInspectAllowed,
        sensitiveColumns: meta.sensitiveColumns,
      };
    });
  }

  public getTableMeta(tableName: string): TableSchemaMeta | undefined {
    return this.getAllTables().find((t) => t.name === tableName);
  }
}
