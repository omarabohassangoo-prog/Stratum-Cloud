import type { MigrationDefinition } from '../types.ts';

export const MIGRATION_002_STATEMENTS: string[] = [
  // =========================================================================
  // M. SERVICE GOVERNANCE, POLICIES & ERROR HISTORY
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS service_policies (
    service_id TEXT PRIMARY KEY,
    api_base_url TEXT NOT NULL DEFAULT '',
    maintenance_mode INTEGER NOT NULL DEFAULT 0,
    maintenance_message_en TEXT NOT NULL DEFAULT '',
    maintenance_message_ar TEXT NOT NULL DEFAULT '',
    auto_recover INTEGER NOT NULL DEFAULT 1,
    max_recovery_attempts INTEGER NOT NULL DEFAULT 3,
    failure_threshold INTEGER NOT NULL DEFAULT 3,
    recovery_attempts INTEGER NOT NULL DEFAULT 0,
    access_roles_json TEXT NOT NULL DEFAULT '["super_admin","admin","operator","auditor","viewer"]',
    sla_target_percent REAL NOT NULL DEFAULT 99.9,
    availability_percent REAL NOT NULL DEFAULT 100.0,
    p95_latency_ms REAL NOT NULL DEFAULT 0.0,
    error_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS service_errors (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL,
    error_code TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'medium',
    message_redacted TEXT NOT NULL,
    occurrence_count INTEGER NOT NULL DEFAULT 1,
    resolved INTEGER NOT NULL DEFAULT 0,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );`,

  // =========================================================================
  // N. ENTERPRISE EMAIL ENGINE & 20 BILINGUAL TEMPLATES
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS email_providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    provider_type TEXT NOT NULL DEFAULT 'smtp',
    host TEXT NOT NULL DEFAULT '',
    port INTEGER NOT NULL DEFAULT 587,
    secure INTEGER NOT NULL DEFAULT 1,
    env_username_key TEXT NOT NULL DEFAULT 'SMTP_USER',
    env_password_key TEXT NOT NULL DEFAULT 'SMTP_PASS',
    status TEXT NOT NULL DEFAULT 'configured' CHECK (status IN ('configured', 'unconfigured', 'degraded', 'disabled')),
    rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
    is_default INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS email_accounts (
    id TEXT PRIMARY KEY,
    provider_id TEXT NOT NULL,
    label TEXT NOT NULL,
    from_name_en TEXT NOT NULL,
    from_name_ar TEXT NOT NULL,
    from_email TEXT NOT NULL,
    reply_to TEXT DEFAULT '',
    purpose TEXT NOT NULL DEFAULT 'transactional',
    active INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (provider_id) REFERENCES email_providers(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS email_templates (
    id TEXT PRIMARY KEY,
    template_key TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL DEFAULT 'general',
    name_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    subject_en TEXT NOT NULL,
    subject_ar TEXT NOT NULL,
    html_en TEXT NOT NULL,
    html_ar TEXT NOT NULL,
    text_en TEXT NOT NULL,
    text_ar TEXT NOT NULL,
    variables_json TEXT NOT NULL DEFAULT '[]',
    branding_json TEXT NOT NULL DEFAULT '{}',
    version INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1,
    updated_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS email_template_versions (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    subject_en TEXT NOT NULL,
    subject_ar TEXT NOT NULL,
    html_en TEXT NOT NULL,
    html_ar TEXT NOT NULL,
    text_en TEXT NOT NULL,
    text_ar TEXT NOT NULL,
    edited_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL,
    FOREIGN KEY (template_id) REFERENCES email_templates(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS email_queue (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    account_id TEXT,
    template_key TEXT,
    recipient_email TEXT NOT NULL,
    locale TEXT NOT NULL DEFAULT 'ar',
    subject TEXT NOT NULL,
    html_body TEXT NOT NULL,
    text_body TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'queued_no_smtp', 'failed', 'suppressed', 'retrying')),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    next_retry_at TEXT,
    last_error TEXT DEFAULT '',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    sent_at TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS email_delivery_logs (
    id TEXT PRIMARY KEY,
    queue_id TEXT,
    recipient_email TEXT NOT NULL,
    template_key TEXT DEFAULT '',
    provider_id TEXT DEFAULT '',
    transport_mode TEXT NOT NULL DEFAULT 'smtp',
    status TEXT NOT NULL,
    smtp_response TEXT DEFAULT '',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS email_suppression_list (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    reason TEXT NOT NULL CHECK (reason IN ('hard_bounce', 'complaint', 'unsubscribed', 'manual')),
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS email_bounces_complaints (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (event_type IN ('bounce', 'complaint')),
    sub_type TEXT DEFAULT '',
    diagnostic_code TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // O. CENTRALIZED NOTIFICATIONS & 10 DELIVERY CHANNELS
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL,
    dedupe_key TEXT DEFAULT '',
    group_key TEXT DEFAULT '',
    tenant_id TEXT NOT NULL DEFAULT 'default',
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'low', 'medium', 'high', 'critical')),
    priority INTEGER NOT NULL DEFAULT 50,
    title_en TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    description_en TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    source_service TEXT NOT NULL DEFAULT 'platform',
    related_user_id TEXT DEFAULT '',
    related_resource TEXT DEFAULT '',
    operation_id TEXT DEFAULT '',
    read_status INTEGER NOT NULL DEFAULT 0,
    read_at TEXT,
    delivery_status TEXT NOT NULL DEFAULT 'delivered',
    actions_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    expires_at TEXT,
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS notification_channels (
    id TEXT PRIMARY KEY,
    channel_key TEXT NOT NULL UNIQUE,
    name_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    config_status TEXT NOT NULL DEFAULT 'active' CHECK (config_status IN ('active', 'unconfigured', 'degraded', 'disabled')),
    rate_limit_per_min INTEGER NOT NULL DEFAULT 120,
    retry_attempts INTEGER NOT NULL DEFAULT 3,
    mandatory_security INTEGER NOT NULL DEFAULT 0,
    config_json TEXT NOT NULL DEFAULT '{}',
    last_tested_at TEXT,
    last_test_ok INTEGER DEFAULT 1,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS notification_channel_logs (
    id TEXT PRIMARY KEY,
    notification_id TEXT,
    channel_key TEXT NOT NULL,
    recipient TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('sent', 'queued', 'unconfigured', 'suppressed', 'failed')),
    detail TEXT NOT NULL DEFAULT '',
    latency_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS notification_preferences (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    channel_key TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    consent_granted INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, category, channel_key)
  );`,

  // =========================================================================
  // P. CENTRALIZED ERROR MANAGEMENT & SEPARATE WARNING SYSTEM
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS platform_errors (
    id TEXT PRIMARY KEY,
    error_code TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    title TEXT NOT NULL,
    safe_message_en TEXT NOT NULL,
    safe_message_ar TEXT NOT NULL,
    technical_detail TEXT NOT NULL DEFAULT '',
    service_name TEXT NOT NULL DEFAULT 'platform',
    module_name TEXT NOT NULL DEFAULT '',
    file_path TEXT NOT NULL DEFAULT '',
    function_name TEXT NOT NULL DEFAULT '',
    line_num INTEGER DEFAULT 0,
    col_num INTEGER DEFAULT 0,
    stack_trace_protected TEXT NOT NULL DEFAULT '',
    request_id TEXT DEFAULT '',
    correlation_id TEXT DEFAULT '',
    trace_id TEXT DEFAULT '',
    user_id TEXT DEFAULT '',
    tenant_id TEXT NOT NULL DEFAULT 'default',
    endpoint TEXT DEFAULT '',
    http_status INTEGER DEFAULT 500,
    environment TEXT NOT NULL DEFAULT 'development',
    dedupe_hash TEXT NOT NULL,
    occurrence_count INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'investigating', 'resolved', 'ignored')),
    assigned_to TEXT DEFAULT '',
    resolution_notes TEXT DEFAULT '',
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    resolved_at TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS platform_warnings (
    id TEXT PRIMARY KEY,
    warning_code TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    source_service TEXT NOT NULL DEFAULT 'platform',
    title_en TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    description_en TEXT NOT NULL,
    description_ar TEXT NOT NULL,
    affected_resource TEXT DEFAULT '',
    recommended_action_en TEXT NOT NULL DEFAULT '',
    recommended_action_ar TEXT NOT NULL DEFAULT '',
    acknowledged INTEGER NOT NULL DEFAULT 0,
    acknowledged_by TEXT DEFAULT '',
    acknowledged_at TEXT,
    escalated INTEGER NOT NULL DEFAULT 0,
    escalated_to TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved', 'suppressed')),
    tenant_id TEXT NOT NULL DEFAULT 'default',
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );`,

  // =========================================================================
  // Q. SYSTEM STATUS & 14 OPERATIONAL MODES
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS system_status_state (
    id TEXT PRIMARY KEY,
    current_mode TEXT NOT NULL DEFAULT 'READY',
    environment_badge TEXT NOT NULL DEFAULT 'development',
    read_only INTEGER NOT NULL DEFAULT 0,
    allowed_roles_json TEXT NOT NULL DEFAULT '["super_admin","admin","operator","auditor","viewer"]',
    custom_banner_en TEXT NOT NULL DEFAULT '',
    custom_banner_ar TEXT NOT NULL DEFAULT '',
    reason_en TEXT NOT NULL DEFAULT 'Platform operational and ready',
    reason_ar TEXT NOT NULL DEFAULT 'المنصة جاهزة وتعمل بشكل طبيعي',
    timezone TEXT NOT NULL DEFAULT 'UTC',
    starts_at TEXT,
    ends_at TEXT,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS system_status_schedules (
    id TEXT PRIMARY KEY,
    title_en TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    mode TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    allowed_roles_json TEXT NOT NULL DEFAULT '["super_admin"]',
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS system_status_history (
    id TEXT PRIMARY KEY,
    previous_mode TEXT NOT NULL,
    new_mode TEXT NOT NULL,
    read_only INTEGER NOT NULL DEFAULT 0,
    actor_email TEXT NOT NULL DEFAULT 'system',
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // R. SESSIONS, DEVICES, MFA, DASHBOARD ROUTES & FINE-GRAINED RBAC
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS user_devices (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    device_name TEXT NOT NULL,
    browser_family TEXT NOT NULL DEFAULT 'Browser',
    os_family TEXT NOT NULL DEFAULT 'OS',
    device_type TEXT NOT NULL DEFAULT 'desktop',
    fingerprint_hash TEXT NOT NULL,
    consent_granted INTEGER NOT NULL DEFAULT 1,
    trusted INTEGER NOT NULL DEFAULT 0,
    revoked INTEGER NOT NULL DEFAULT 0,
    last_ip_masked TEXT DEFAULT '',
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    used_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS dashboard_routes (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL UNIQUE,
    route_path TEXT NOT NULL,
    panel_key TEXT NOT NULL,
    label_en TEXT NOT NULL,
    label_ar TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 50,
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS rbac_policies (
    id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL,
    resource TEXT NOT NULL,
    action TEXT NOT NULL,
    effect TEXT NOT NULL DEFAULT 'allow' CHECK (effect IN ('allow', 'deny')),
    conditions_json TEXT NOT NULL DEFAULT '{}',
    allowed_fields_json TEXT NOT NULL DEFAULT '["*"]',
    denied_fields_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS unauthorized_access_events (
    id TEXT PRIMARY KEY,
    user_id TEXT DEFAULT '',
    actor_email TEXT DEFAULT '',
    role_id TEXT DEFAULT '',
    permission_or_resource TEXT NOT NULL,
    endpoint TEXT DEFAULT '',
    method TEXT DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // S. INVOICE TEMPLATES & REPORT TEMPLATES ENGINE
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS invoice_templates (
    id TEXT PRIMARY KEY,
    template_key TEXT NOT NULL UNIQUE,
    name_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    company_name_en TEXT NOT NULL DEFAULT 'Stratum Cloud Inc.',
    company_name_ar TEXT NOT NULL DEFAULT 'شركة ستراتوم كلاود',
    tax_number TEXT NOT NULL DEFAULT '300012345600003',
    default_tax_rate REAL NOT NULL DEFAULT 15.0,
    primary_color TEXT NOT NULL DEFAULT '#1d4ed8',
    layout_variant TEXT NOT NULL DEFAULT 'modern' CHECK (layout_variant IN ('modern', 'classic', 'compact')),
    include_qr INTEGER NOT NULL DEFAULT 1,
    footer_notes_en TEXT NOT NULL DEFAULT 'Thank you for choosing Stratum Cloud.',
    footer_notes_ar TEXT NOT NULL DEFAULT 'شكراً لاختياركم منصة ستراتوم كلاود.',
    version INTEGER NOT NULL DEFAULT 1,
    is_default INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS invoice_line_items (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL,
    description_en TEXT NOT NULL,
    description_ar TEXT NOT NULL DEFAULT '',
    quantity REAL NOT NULL DEFAULT 1,
    unit_price_cents INTEGER NOT NULL DEFAULT 0,
    discount_cents INTEGER NOT NULL DEFAULT 0,
    tax_rate REAL NOT NULL DEFAULT 15.0,
    tax_cents INTEGER NOT NULL DEFAULT 0,
    total_cents INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
  );`,

  `CREATE TABLE IF NOT EXISTS report_templates (
    id TEXT PRIMARY KEY,
    template_key TEXT NOT NULL UNIQUE,
    data_source TEXT NOT NULL,
    name_en TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    description_en TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    columns_json TEXT NOT NULL DEFAULT '[]',
    default_filters_json TEXT NOT NULL DEFAULT '{}',
    permitted_roles_json TEXT NOT NULL DEFAULT '["super_admin","admin","auditor"]',
    schedule_cron TEXT DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS report_executions (
    id TEXT PRIMARY KEY,
    template_id TEXT NOT NULL,
    data_source TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('json', 'csv', 'excel_xls', 'html_pdf')),
    row_count INTEGER NOT NULL DEFAULT 0,
    actor_email TEXT NOT NULL,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    filters_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'completed',
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (template_id) REFERENCES report_templates(id) ON DELETE CASCADE
  );`,

  // =========================================================================
  // T. GDPR & PRIVACY COMPLIANCE MANAGEMENT
  // =========================================================================
  `CREATE TABLE IF NOT EXISTS gdpr_data_inventory (
    id TEXT PRIMARY KEY,
    data_category TEXT NOT NULL,
    table_name TEXT NOT NULL,
    fields_json TEXT NOT NULL DEFAULT '[]',
    lawful_basis TEXT NOT NULL,
    purpose_en TEXT NOT NULL,
    purpose_ar TEXT NOT NULL,
    retention_days INTEGER NOT NULL DEFAULT 365,
    encrypted_at_rest INTEGER NOT NULL DEFAULT 0,
    cross_border INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS gdpr_processing_records (
    id TEXT PRIMARY KEY,
    activity_name_en TEXT NOT NULL,
    activity_name_ar TEXT NOT NULL,
    controller_name TEXT NOT NULL DEFAULT 'Stratum Cloud',
    lawful_basis TEXT NOT NULL,
    data_subjects TEXT NOT NULL,
    categories_json TEXT NOT NULL DEFAULT '[]',
    security_measures_en TEXT NOT NULL,
    security_measures_ar TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS gdpr_retention_policies (
    id TEXT PRIMARY KEY,
    resource_type TEXT NOT NULL UNIQUE,
    retention_days INTEGER NOT NULL,
    action_on_expiry TEXT NOT NULL CHECK (action_on_expiry IN ('anonymize', 'delete', 'archive')),
    auto_enforce INTEGER NOT NULL DEFAULT 0,
    last_executed_at TEXT,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS gdpr_subject_requests (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL DEFAULT 'default',
    user_id TEXT DEFAULT '',
    subject_email TEXT NOT NULL,
    request_type TEXT NOT NULL CHECK (request_type IN ('access', 'rectification', 'erasure', 'restriction', 'portability', 'objection')),
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'verifying', 'processing', 'completed', 'rejected')),
    notes TEXT DEFAULT '',
    resolution_summary TEXT DEFAULT '',
    handled_by TEXT DEFAULT '',
    due_at TEXT NOT NULL,
    completed_at TEXT,
    created_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS gdpr_breach_incidents (
    id TEXT PRIMARY KEY,
    title_en TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    affected_records_estimate INTEGER NOT NULL DEFAULT 0,
    affected_categories_json TEXT NOT NULL DEFAULT '[]',
    containment_status TEXT NOT NULL DEFAULT 'investigating' CHECK (containment_status IN ('investigating', 'contained', 'remediated', 'closed')),
    authority_notification_required INTEGER NOT NULL DEFAULT 0,
    authority_notified_at TEXT,
    subjects_notified_at TEXT,
    reported_by TEXT NOT NULL DEFAULT 'system',
    detected_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,

  // =========================================================================
  // INDEXES FOR NEW ENTERPRISE TABLES
  // =========================================================================
  `CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC, read_status);`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(dedupe_key, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_notification_logs_ch ON notification_channel_logs(channel_key, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_email_queue_status ON email_queue(status, created_at);`,
  `CREATE INDEX IF NOT EXISTS idx_platform_errors_status ON platform_errors(status, severity, last_seen_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_platform_errors_dedupe ON platform_errors(dedupe_hash);`,
  `CREATE INDEX IF NOT EXISTS idx_platform_warnings_status ON platform_warnings(status, severity, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_user_devices_user ON user_devices(user_id, revoked);`,
  `CREATE INDEX IF NOT EXISTS idx_rbac_policies_role ON rbac_policies(role_id, resource);`,
  `CREATE INDEX IF NOT EXISTS idx_gdpr_dsr_status ON gdpr_subject_requests(status, request_type);`,
];

export const MIGRATION_002_ENTERPRISE_ENHANCEMENTS: MigrationDefinition = {
  version: 2,
  name: '002_enterprise_enhancements',
  description:
    'Adds service policies, email engine & 20 templates, multi-channel notifications, centralized error/warning separation, 14 operational modes, device/MFA/dashboard routing, RBAC policies, invoice/report engines, and GDPR governance tables.',
  statements: MIGRATION_002_STATEMENTS,
};
