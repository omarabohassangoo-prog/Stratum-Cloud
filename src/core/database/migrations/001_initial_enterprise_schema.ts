import type { MigrationDefinition } from '../types.ts';

export const MIGRATION_001_STATEMENTS: string[] = [
  // =========================================================================
  // A. PLATFORM CORE
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS tenants (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    plan TEXT NOT NULL DEFAULT 'enterprise',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
    isolation_mode TEXT NOT NULL DEFAULT 'row_scoped',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    domain TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    UNIQUE(tenant_id, slug),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    organization_id TEXT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    primary_role TEXT NOT NULL DEFAULT 'viewer',
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    phone_verified INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'suspended', 'deleted')),
    mfa_enabled INTEGER NOT NULL DEFAULT 0,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL
  );`,

  `CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    name_ar TEXT NOT NULL DEFAULT '',
    hierarchy_level INTEGER NOT NULL DEFAULT 1,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS permissions (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    domain TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS user_roles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    assigned_by TEXT,
    assigned_at TEXT NOT NULL,
    UNIQUE(user_id, role_id, tenant_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS role_permissions (
    role_id TEXT NOT NULL,
    permission_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    token_hash TEXT NOT NULL UNIQUE,
    ip_hash TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS auth_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    token_type TEXT NOT NULL CHECK (token_type IN ('access', 'refresh', 'service', 'invite')),
    token_hash TEXT NOT NULL UNIQUE,
    scope TEXT DEFAULT 'standard',
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    user_id TEXT,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes_json TEXT NOT NULL DEFAULT '[]',
    last_used_at TEXT,
    expires_at TEXT,
    revoked_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    actor_id TEXT,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    area TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'record',
    target_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // B. SERVICE MANAGEMENT
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    category_number INTEGER NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    category_ar TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'REGISTERED',
    implementation_status TEXT NOT NULL DEFAULT 'DESIGNED',
    requires_database INTEGER NOT NULL DEFAULT 0,
    version TEXT NOT NULL DEFAULT '1.0.0',
    description TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS service_configurations (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    environment TEXT NOT NULL DEFAULT 'development',
    config_json TEXT NOT NULL DEFAULT '{}',
    validation_valid INTEGER NOT NULL DEFAULT 1,
    missing_required_count INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL,
    UNIQUE(service_id, environment),
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_dependencies (
    service_id TEXT NOT NULL,
    depends_on_service_id TEXT NOT NULL,
    required INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    PRIMARY KEY (service_id, depends_on_service_id),
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE,
    FOREIGN KEY (depends_on_service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_api_endpoints (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    summary TEXT NOT NULL,
    summary_ar TEXT NOT NULL DEFAULT '',
    auth_required INTEGER NOT NULL DEFAULT 1,
    permission TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(service_id, method, path),
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_versions (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    version TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    changelog TEXT NOT NULL DEFAULT '',
    released_at TEXT NOT NULL,
    UNIQUE(service_id, version),
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_health_checks (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('healthy', 'degraded', 'unhealthy', 'stopped')),
    latency_ms REAL NOT NULL DEFAULT 0,
    message TEXT NOT NULL DEFAULT '',
    checked_at TEXT NOT NULL,
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_events (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    correlation_id TEXT DEFAULT '',
    payload_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'delivered',
    created_at TEXT NOT NULL,
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_lifecycle_history (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    from_state TEXT NOT NULL,
    to_state TEXT NOT NULL,
    actor_email TEXT NOT NULL DEFAULT 'system',
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  // =========================================================================
  // C & D. WEBSITE MANAGEMENT & MANDATORY 8-COMPONENT PAGE STRUCTURE
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS page_templates (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    layout_spec_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS headers (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    variant TEXT NOT NULL UNIQUE,
    config_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS footers (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    variant TEXT NOT NULL UNIQUE,
    config_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    slug TEXT NOT NULL,
    path TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'custom',
    template TEXT NOT NULL DEFAULT 'custom',
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'approved', 'published', 'scheduled', 'archived')),
    publish_at TEXT,
    allow_ads INTEGER NOT NULL DEFAULT 0,
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'authenticated', 'admin_only')),
    structure_verified INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    blocks_json TEXT NOT NULL DEFAULT '[]',
    seo_json TEXT NOT NULL DEFAULT '{}',
    updated_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    UNIQUE(tenant_id, slug),
    UNIQUE(tenant_id, path),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS page_localizations (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    lang TEXT NOT NULL CHECK (lang IN ('ar', 'en')),
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    UNIQUE(page_id, lang),
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS page_components (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    component_name TEXT NOT NULL CHECK (component_name IN ('Head', 'Headr', 'Body', 'Spider', 'Section1', 'Section2', 'Section3', 'Footer')),
    position_order INTEGER NOT NULL CHECK (position_order BETWEEN 1 AND 8),
    enabled INTEGER NOT NULL DEFAULT 1,
    config_json TEXT NOT NULL DEFAULT '{}',
    content_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    UNIQUE(page_id, component_name),
    UNIQUE(page_id, position_order),
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS page_sections (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    section_slot TEXT NOT NULL CHECK (section_slot IN ('Section1', 'Section2', 'Section3')),
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    blocks_json TEXT NOT NULL DEFAULT '[]',
    visible INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    UNIQUE(page_id, section_slot),
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS page_revisions (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    status TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    saved_by TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    UNIQUE(page_id, version),
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS navigation_menus (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    location TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS navigation_items (
    id TEXT PRIMARY KEY,
    menu_id TEXT NOT NULL,
    group_key TEXT DEFAULT '',
    label_ar TEXT NOT NULL,
    label_en TEXT NOT NULL,
    href TEXT NOT NULL,
    external INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (menu_id) REFERENCES navigation_menus(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    file_name TEXT NOT NULL,
    url TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    alt_ar TEXT NOT NULL DEFAULT '',
    alt_en TEXT NOT NULL DEFAULT '',
    width INTEGER DEFAULT 0,
    height INTEGER DEFAULT 0,
    size_bytes INTEGER DEFAULT 0,
    uploaded_at TEXT NOT NULL,
    deleted_at TEXT,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  // =========================================================================
  // E. CONTENT MANAGEMENT
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    slug TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    domain TEXT NOT NULL DEFAULT 'content',
    UNIQUE(tenant_id, slug, domain),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    slug TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    UNIQUE(tenant_id, slug),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS content_items (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    slug TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('article', 'blog', 'news', 'guide', 'tutorial', 'case_study', 'faq', 'testimonial', 'job')),
    status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'review', 'approved', 'published', 'scheduled', 'archived')),
    category_slug TEXT DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    author_name TEXT NOT NULL DEFAULT 'Stratum Editorial',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    published_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    deleted_at TEXT,
    UNIQUE(tenant_id, kind, slug),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS articles (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'blog',
    category TEXT NOT NULL DEFAULT 'engineering',
    read_time_minutes INTEGER NOT NULL DEFAULT 5,
    tags_json TEXT NOT NULL DEFAULT '[]',
    author_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'published',
    published_at TEXT NOT NULL,
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS news_items (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL DEFAULT 'Stratum Newsroom',
    published_at TEXT NOT NULL,
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS faqs (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL DEFAULT 'general',
    sort_order INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS testimonials (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL UNIQUE,
    author TEXT NOT NULL,
    role_ar TEXT NOT NULL,
    role_en TEXT NOT NULL,
    company TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS career_jobs (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    department_ar TEXT NOT NULL,
    department_en TEXT NOT NULL,
    location_ar TEXT NOT NULL,
    location_en TEXT NOT NULL,
    employment_type TEXT NOT NULL DEFAULT 'full_time',
    requirements_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'published',
    posted_at TEXT NOT NULL,
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS content_localizations (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL,
    lang TEXT NOT NULL CHECK (lang IN ('ar', 'en')),
    title TEXT NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    UNIQUE(content_item_id, lang),
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS content_revisions (
    id TEXT PRIMARY KEY,
    content_item_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    snapshot_json TEXT NOT NULL,
    saved_by TEXT NOT NULL,
    saved_at TEXT NOT NULL,
    FOREIGN KEY (content_item_id) REFERENCES content_items(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS publication_workflows (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    from_status TEXT NOT NULL,
    to_status TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    note TEXT DEFAULT '',
    transitioned_at TEXT NOT NULL
  );`,

  // =========================================================================
  // F. AUTHENTICATION & ACCOUNT SECURITY
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS login_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    token_jti TEXT NOT NULL UNIQUE,
    ip_hash TEXT DEFAULT '',
    user_agent TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    email TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    verified_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS phone_verification_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    phone_masked TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    verified_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS mfa_configurations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    method TEXT NOT NULL DEFAULT 'totp',
    secret_encrypted TEXT DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS login_attempts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    ip_hash TEXT DEFAULT '',
    success INTEGER NOT NULL,
    failure_reason TEXT DEFAULT '',
    attempted_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS account_security_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    email TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // G. SETTINGS & CONFIGURATION (no raw secrets/passwords stored)
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS global_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS tenant_settings (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    setting_key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(tenant_id, setting_key),
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS service_settings (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    setting_key TEXT NOT NULL,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(service_id, setting_key),
    FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS website_settings (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    settings_json TEXT NOT NULL,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS language_settings (
    code TEXT PRIMARY KEY CHECK (code IN ('ar', 'en')),
    name TEXT NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('rtl', 'ltr')),
    enabled INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS theme_settings (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    default_theme TEXT NOT NULL DEFAULT 'light',
    tokens_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS feature_flags (
    key TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS env_configuration_metadata (
    env_key TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    section TEXT NOT NULL,
    value_type TEXT NOT NULL,
    required INTEGER NOT NULL DEFAULT 0,
    sensitive INTEGER NOT NULL DEFAULT 0,
    is_configured INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,

  // =========================================================================
  // H. SEO
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS seo_metadata (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL UNIQUE,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    description_en TEXT NOT NULL DEFAULT '',
    focus_keyword TEXT NOT NULL DEFAULT '',
    schema_type TEXT NOT NULL DEFAULT 'WebPage',
    indexable INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS canonical_urls (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL UNIQUE,
    canonical_path TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS sitemap_records (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    changefreq TEXT NOT NULL DEFAULT 'weekly',
    priority REAL NOT NULL DEFAULT 0.8,
    lastmod TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS redirect_rules (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    from_path TEXT NOT NULL UNIQUE,
    to_path TEXT NOT NULL,
    status_code INTEGER NOT NULL DEFAULT 301 CHECK (status_code IN (301, 302)),
    enabled INTEGER NOT NULL DEFAULT 1,
    hits INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS robots_configurations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    robots_txt TEXT NOT NULL,
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS structured_data (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    schema_type TEXT NOT NULL,
    jsonld_payload TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS hreflang_configurations (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    lang TEXT NOT NULL,
    href_path TEXT NOT NULL,
    UNIQUE(page_id, lang),
    FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS seo_audit_results (
    id TEXT PRIMARY KEY,
    total_pages INTEGER NOT NULL,
    indexable_pages INTEGER NOT NULL,
    issues_count INTEGER NOT NULL,
    report_json TEXT NOT NULL,
    audited_at TEXT NOT NULL
  );`,

  // =========================================================================
  // I. VISITOR ANALYTICS & CONSENT
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS visitor_sessions (
    session_hash TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'ar',
    device TEXT NOT NULL DEFAULT 'desktop',
    browser TEXT NOT NULL DEFAULT 'Other',
    os TEXT NOT NULL DEFAULT 'Other',
    events_count INTEGER NOT NULL DEFAULT 1
  );`,

  `CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    source TEXT NOT NULL DEFAULT 'direct',
    events_count INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS traffic_sources (
    id TEXT PRIMARY KEY,
    referrer_host TEXT NOT NULL UNIQUE,
    visits_count INTEGER NOT NULL DEFAULT 0,
    last_visit_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS analytics_events (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    event_type TEXT NOT NULL,
    path TEXT NOT NULL,
    referrer TEXT NOT NULL DEFAULT 'direct',
    language TEXT NOT NULL DEFAULT 'ar',
    device TEXT NOT NULL DEFAULT 'desktop',
    browser TEXT NOT NULL DEFAULT 'Other',
    os TEXT NOT NULL DEFAULT 'Other',
    region TEXT NOT NULL DEFAULT 'anonymized',
    session_hash TEXT NOT NULL,
    campaign TEXT DEFAULT '',
    label TEXT DEFAULT '',
    dedup_key TEXT NOT NULL,
    timestamp TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS page_views (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    path TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'ar',
    session_hash TEXT NOT NULL,
    viewed_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES analytics_events(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS conversion_events (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    conversion_type TEXT NOT NULL,
    path TEXT NOT NULL,
    label TEXT DEFAULT '',
    recorded_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES analytics_events(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS daily_aggregates (
    id TEXT PRIMARY KEY,
    day_utc TEXT NOT NULL,
    metric_key TEXT NOT NULL,
    metric_value INTEGER NOT NULL DEFAULT 0,
    UNIQUE(day_utc, metric_key)
  );`,

  `CREATE TABLE IF NOT EXISTS consent_records (
    id TEXT PRIMARY KEY,
    session_hash TEXT NOT NULL,
    essential INTEGER NOT NULL DEFAULT 1,
    analytics INTEGER NOT NULL DEFAULT 0,
    advertising INTEGER NOT NULL DEFAULT 0,
    recorded_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS analytics_integrations (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    settings_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  // =========================================================================
  // J. GOOGLE ADSENSE
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS adsense_accounts (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    publisher_id TEXT NOT NULL DEFAULT '',
    ad_client TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 0,
    approval_status TEXT NOT NULL DEFAULT 'not_configured',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS adsense_publisher_configs (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL UNIQUE,
    config_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (account_id) REFERENCES adsense_accounts(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS ad_units (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    name TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    format TEXT NOT NULL DEFAULT 'auto',
    responsive INTEGER NOT NULL DEFAULT 1,
    enabled INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (account_id) REFERENCES adsense_accounts(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS ad_placements (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    page_type TEXT NOT NULL,
    position TEXT NOT NULL,
    ad_unit_id TEXT NOT NULL,
    devices_json TEXT NOT NULL DEFAULT '["desktop","mobile"]',
    languages_json TEXT NOT NULL DEFAULT '["ar","en"]',
    enabled INTEGER NOT NULL DEFAULT 1,
    requires_consent INTEGER NOT NULL DEFAULT 1,
    max_ads_per_page INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (account_id) REFERENCES adsense_accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (ad_unit_id) REFERENCES ad_units(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS ad_placement_rules (
    id TEXT PRIMARY KEY,
    forbidden_page_types_json TEXT NOT NULL,
    require_cmp_consent INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS ad_performance_metrics (
    id TEXT PRIMARY KEY,
    placement_id TEXT NOT NULL,
    day_utc TEXT NOT NULL,
    impressions INTEGER NOT NULL DEFAULT 0,
    blocked_by_policy INTEGER NOT NULL DEFAULT 0,
    UNIQUE(placement_id, day_utc)
  );`,

  `CREATE TABLE IF NOT EXISTS ads_txt_configs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    content TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS adsense_consent_configs (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    cmp_required INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS adsense_policy_diagnostics (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    issues_json TEXT NOT NULL,
    checked_at TEXT NOT NULL
  );`,

  // =========================================================================
  // K. ERROR & MAINTENANCE MANAGEMENT
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS error_page_configs (
    code TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    http_status INTEGER NOT NULL,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    message_ar TEXT NOT NULL,
    message_en TEXT NOT NULL,
    action_hint_ar TEXT NOT NULL,
    action_hint_en TEXT NOT NULL,
    retryable INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS error_events (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    path TEXT NOT NULL DEFAULT '/',
    correlation_id TEXT DEFAULT '',
    safe_summary TEXT NOT NULL DEFAULT '',
    occurred_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS maintenance_windows (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL UNIQUE,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS maintenance_announcements (
    id TEXT PRIMARY KEY,
    window_id TEXT NOT NULL,
    status TEXT NOT NULL,
    message_ar TEXT NOT NULL,
    message_en TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (window_id) REFERENCES maintenance_windows(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS maintenance_affected_services (
    window_id TEXT NOT NULL,
    service_id TEXT NOT NULL,
    reason_ar TEXT NOT NULL DEFAULT '',
    reason_en TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (window_id, service_id),
    FOREIGN KEY (window_id) REFERENCES maintenance_windows(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS maintenance_history (
    id TEXT PRIMARY KEY,
    variant TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL,
    summary_ar TEXT NOT NULL,
    summary_en TEXT NOT NULL
  );`,

  // =========================================================================
  // L. PERSISTENT PLATFORM SERVICE DATA
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS contact_submissions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    company TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT 'general',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS subscription_billing (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    plan_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    currency TEXT NOT NULL DEFAULT 'USD',
    monthly_amount_cents INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL,
    subscription_id TEXT,
    invoice_number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'paid',
    amount_cents INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'USD',
    issued_at TEXT NOT NULL,
    FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
    FOREIGN KEY (subscription_id) REFERENCES subscription_billing(id) ON DELETE SET NULL
  );`,

  `CREATE TABLE IF NOT EXISTS background_jobs (
    id TEXT PRIMARY KEY,
    queue_name TEXT NOT NULL DEFAULT 'default',
    job_type TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    processed_at TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS database_recovery_logs (
    id TEXT PRIMARY KEY,
    operation TEXT NOT NULL CHECK (operation IN ('backup', 'verify', 'restore', 'checkpoint')),
    backup_file TEXT NOT NULL DEFAULT '',
    checksum TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
    actor_email TEXT NOT NULL DEFAULT 'system',
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // INDEXES FOR QUERY & ANALYTICS PERFORMANCE
  // =========================================================================
  `CREATE INDEX IF NOT EXISTS idx_users_tenant_email ON users(tenant_id, email);`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_area_created ON audit_logs(area, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_services_cat ON services(category_number);`,
  `CREATE INDEX IF NOT EXISTS idx_pages_tenant_status ON pages(tenant_id, status);`,
  `CREATE INDEX IF NOT EXISTS idx_pages_slug ON pages(slug);`,
  `CREATE INDEX IF NOT EXISTS idx_page_components_page ON page_components(page_id, position_order);`,
  `CREATE INDEX IF NOT EXISTS idx_content_items_kind_status ON content_items(kind, status);`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_events_ts ON analytics_events(timestamp DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_analytics_events_type_path ON analytics_events(event_type, path);`,
  `CREATE INDEX IF NOT EXISTS idx_page_views_path ON page_views(path);`,
  `CREATE INDEX IF NOT EXISTS idx_background_jobs_status ON background_jobs(status, created_at);`,
];

export const MIGRATION_001_INITIAL_ENTERPRISE_SCHEMA: MigrationDefinition = {
  version: 1,
  name: '001_initial_enterprise_schema',
  description: 'Creates the complete normalized relational SQLite enterprise schema across domains A–L.',
  statements: MIGRATION_001_STATEMENTS,
};
