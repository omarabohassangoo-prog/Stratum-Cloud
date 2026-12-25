import fs from 'node:fs';
import path from 'node:path';
import type { ServiceAdapter, ServiceDefinition } from '../../core/environment/types.ts';
import { EnvParser } from '../../core/environment/EnvParser.ts';
import {
  createCryptoAdapter,
  createExternalConfigAdapter,
  createLocalStorageAdapter,
  createRuntimeAdapter,
  createTcpProbeAdapter,
} from '../adapters/ServiceAdapters.ts';

interface CategoryMeta {
  num: number;
  id: string;
  name: string;
  nameAr: string;
  category: string;
  categoryAr: string;
  description: string;
  descriptionAr: string;
  enabledKey?: string;
  requiredKeys?: string[];
  dependencies?: string[];
  critical?: boolean;
  sandbox?: boolean;
  hotReload?: boolean;
}

const CATEGORY_METADATA: CategoryMeta[] = [
  { num: 1, id: 'application', name: 'Application Core', nameAr: 'نواة التطبيق', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'Identity, locale, runtime mode, and application secret configuration.', descriptionAr: 'الهوية واللغة ووضع التشغيل والمفتاح السري للتطبيق.', requiredKeys: ['APP_NAME', 'APP_ENV'], critical: true },
  { num: 2, id: 'runtime', name: 'Node.js Runtime', nameAr: 'بيئة التشغيل', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'Worker threads, memory ceiling, request and shutdown timeouts.', descriptionAr: 'العمليات المتوازية وحدود الذاكرة ومهل الطلبات والإغلاق.', dependencies: ['application'], critical: true },
  { num: 3, id: 'environment_configuration', name: 'Environment Configuration', nameAr: 'إعدادات البيئة', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'Config caching, strict validation, masking, and reload policies.', descriptionAr: 'التخزين المؤقت للإعدادات والتحقق الصارم وإخفاء الأسرار.', dependencies: ['application'], critical: true },
  { num: 4, id: 'http_server', name: 'HTTP Server', nameAr: 'خادم HTTP', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'Listening interface, port, body limits, compression, and timeouts.', descriptionAr: 'عنوان الاستماع والمنفذ وحدود الطلبات والضغط.', enabledKey: 'SERVER_ENABLED', dependencies: ['runtime', 'environment_configuration'], critical: true },
  { num: 5, id: 'api_gateway', name: 'API Gateway', nameAr: 'بوابة الواجهات البرمجية', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'API prefix, versioning, request IDs, CORS, and gateway limits.', descriptionAr: 'بادئة API والإصدارات ومعرّفات الطلبات وحجمها.', enabledKey: 'API_GATEWAY_ENABLED', dependencies: ['http_server'] },
  { num: 6, id: 'authentication', name: 'Authentication', nameAr: 'المصادقة', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'Token issuance, password policy, MFA, and login lockout rules.', descriptionAr: 'إصدار الرموز وسياسات كلمات المرور والمصادقة الثنائية.', enabledKey: 'AUTH_ENABLED', dependencies: ['cryptography', 'database'], critical: true },
  { num: 7, id: 'authorization_rbac', name: 'Authorization / RBAC', nameAr: 'الصلاحيات والأدوار', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'Role inheritance, permission caching, strict mode, and auditing.', descriptionAr: 'وراثة الأدوار وتخزين الصلاحيات والتدقيق الصارم.', enabledKey: 'RBAC_ENABLED', dependencies: ['authentication'] },
  { num: 8, id: 'users_accounts', name: 'Users & Accounts', nameAr: 'المستخدمون والحسابات', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'Registration, uniqueness rules, profiles, recovery, and sessions.', descriptionAr: 'التسجيل والملفات الشخصية واستعادة الحسابات.', enabledKey: 'USERS_ENABLED', dependencies: ['authentication', 'database'] },
  { num: 9, id: 'organizations_tenants', name: 'Organizations & Tenants', nameAr: 'المؤسسات والمستأجرون', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'Multi-tenant isolation, subdomains, custom domains, and member limits.', descriptionAr: 'عزل البيانات متعدد المستأجرين والنطاقات المخصصة.', enabledKey: 'TENANT_ENABLED', dependencies: ['users_accounts', 'authorization_rbac'] },
  { num: 10, id: 'database', name: 'Database', nameAr: 'قاعدة البيانات', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'Primary relational database connection, pooling, SSL, and replicas.', descriptionAr: 'اتصال قاعدة البيانات الرئيسية ومجمع الاتصالات والنسخ المتماثل.', enabledKey: 'DB_ENABLED', requiredKeys: ['DB_HOST', 'DB_PORT', 'DB_NAME'], critical: true },
  { num: 11, id: 'database_migrations', name: 'Database Migrations', nameAr: 'ترحيلات قاعدة البيانات', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'Schema migration runner, transactions, backup, and rollback controls.', descriptionAr: 'إدارة ترحيل المخططات والمعاملات والنسخ الاحتياطي قبل التنفيذ.', enabledKey: 'MIGRATIONS_ENABLED', dependencies: ['database'] },
  { num: 12, id: 'redis', name: 'Redis', nameAr: 'خادم Redis', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'In-memory data store for caching, sessions, queues, and pub/sub.', descriptionAr: 'مخزن الذاكرة السريع للتخزين المؤقت والجلسات والطوابير.', enabledKey: 'REDIS_ENABLED', requiredKeys: ['REDIS_HOST', 'REDIS_PORT'] },
  { num: 13, id: 'cache', name: 'Cache', nameAr: 'التخزين المؤقت', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'Memory/Redis hybrid caching driver, TTL, compression, and invalidation.', descriptionAr: 'محرك التخزين المؤقت ومدة الصلاحية والإبطال.', enabledKey: 'CACHE_ENABLED', dependencies: ['redis'], hotReload: true },
  { num: 14, id: 'session_management', name: 'Session Management', nameAr: 'إدارة الجلسات', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'Cookie security, TTL, rotation, and concurrent session limits.', descriptionAr: 'أمان ملفات الارتباط وتدوير الجلسات وحدود التزامن.', enabledKey: 'SESSION_ENABLED', dependencies: ['redis', 'authentication'] },
  { num: 15, id: 'cryptography', name: 'Cryptography & Encryption', nameAr: 'التشفير والحماية', category: 'Security', categoryAr: 'الأمان', description: 'AES-256-GCM encryption, key rotation, hashing, and password algorithms.', descriptionAr: 'تشفير AES-256-GCM وتدوير المفاتيح وخوارزميات التجزئة.', enabledKey: 'CRYPTO_ENABLED', critical: true },
  { num: 16, id: 'secrets_management', name: 'Secrets Management', nameAr: 'إدارة الأسرار', category: 'Security', categoryAr: 'الأمان', description: 'Secret vault provider, rotation cadence, caching, and access audit.', descriptionAr: 'مزود الأسرار والتدوير التلقائي وسجل الوصول.', enabledKey: 'SECRETS_MANAGER_ENABLED', dependencies: ['cryptography'], critical: true },
  { num: 17, id: 'file_storage', name: 'File Storage', nameAr: 'تخزين الملفات', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'Local storage path, upload limits, allowed extensions, and encryption.', descriptionAr: 'مسار التخزين المحلي وحدود الحجم والامتدادات المسموحة.', enabledKey: 'STORAGE_ENABLED', requiredKeys: ['STORAGE_LOCAL_PATH'] },
  { num: 18, id: 'object_storage', name: 'Object Storage (S3/MinIO)', nameAr: 'تخزين الكائنات (S3)', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'S3-compatible buckets, endpoints, regions, and access credentials.', descriptionAr: 'حاويات S3/MinIO ونقاط النهاية وبيانات الوصول.', enabledKey: 'OBJECT_STORAGE_ENABLED', requiredKeys: ['OBJECT_STORAGE_BUCKET', 'OBJECT_STORAGE_REGION'] },
  { num: 19, id: 'cdn', name: 'CDN Delivery', nameAr: 'شبكة توصيل المحتوى', category: 'Data & Storage', categoryAr: 'البيانات والتخزين', description: 'Edge caching, asset delivery, cache TTL, and purge API.', descriptionAr: 'التخزين المؤقت الطرفي وتفريغ الذاكرة وتوزيع الأصول.', enabledKey: 'CDN_ENABLED', requiredKeys: ['CDN_BASE_URL'] },
  { num: 20, id: 'image_processing', name: 'Image Processing', nameAr: 'معالجة الصور', category: 'Media & Files', categoryAr: 'الوسائط والملفات', description: 'Resolution caps, WebP conversion, thumbnails, and metadata stripping.', descriptionAr: 'أبعاد الصور وضغط WebP والصور المصغرة وإزالة البيانات الوصفية.', enabledKey: 'IMAGE_PROCESSING_ENABLED', dependencies: ['file_storage'] },
  { num: 21, id: 'document_processing', name: 'Document Processing', nameAr: 'معالجة المستندات', category: 'Media & Files', categoryAr: 'الوسائط والملفات', description: 'PDF generation, OCR, previews, conversion, and text extraction.', descriptionAr: 'توليد PDF والتعرف الضوئي والمعاينة واستخراج النصوص.', enabledKey: 'DOCUMENT_PROCESSING_ENABLED', dependencies: ['file_storage'] },
  { num: 22, id: 'antivirus_file_scanning', name: 'Antivirus & Scanning', nameAr: 'مكافحة الفيروسات وفحص الملفات', category: 'Security', categoryAr: 'الأمان', description: 'ClamAV daemon connectivity, quarantine policy, and scan enforcement.', descriptionAr: 'اتصال ClamAV وسياسة الحجر الصحي وإلزامية الفحص.', enabledKey: 'ANTIVIRUS_ENABLED', dependencies: ['file_storage'] },
  { num: 23, id: 'queue_background_jobs', name: 'Queue & Background Jobs', nameAr: 'طوابير المهام الخلفية', category: 'Messaging & Jobs', categoryAr: 'المهام والرسائل', description: 'BullMQ job workers, concurrency, retries, backoff, and lock intervals.', descriptionAr: 'عمال BullMQ والتزامن وإعادة المحاولة وتنظيف المهام.', enabledKey: 'QUEUE_ENABLED', dependencies: ['redis'] },
  { num: 24, id: 'scheduler_cron', name: 'Scheduler & Cron', nameAr: 'المجدول والمهام الدورية', category: 'Messaging & Jobs', categoryAr: 'المهام والرسائل', description: 'Cron leader election, lock TTL, concurrency, and misfire policy.', descriptionAr: 'انتخاب القائد للمهام المجدولة وسياسات التأخير والتزامن.', enabledKey: 'SCHEDULER_ENABLED', dependencies: ['queue_background_jobs'] },
  { num: 25, id: 'websocket_realtime', name: 'WebSocket & Realtime', nameAr: 'الاتصال الفوري WebSocket', category: 'Messaging & Jobs', categoryAr: 'المهام والرسائل', description: 'Realtime socket path, Redis adapter, heartbeat, and origin rules.', descriptionAr: 'مسار WebSocket ومحول Redis وفواصل النبض.', enabledKey: 'WEBSOCKET_ENABLED', dependencies: ['http_server', 'redis'] },
  { num: 26, id: 'event_bus', name: 'Event Bus', nameAr: 'ناقل الأحداث', category: 'Messaging & Jobs', categoryAr: 'المهام والرسائل', description: 'Domain event dispatch, persistence, retries, and dead-letter queue.', descriptionAr: 'توزيع الأحداث وحفظها وإعادة المحاولة وطابور الرسائل الميتة.', enabledKey: 'EVENT_BUS_ENABLED', dependencies: ['runtime'] },
  { num: 27, id: 'notifications', name: 'Notifications Hub', nameAr: 'مركز الإشعارات', category: 'Messaging & Jobs', categoryAr: 'المهام والرسائل', description: 'Multi-channel fan-out across in-app, email, SMS, and push.', descriptionAr: 'إرسال الإشعارات عبر التطبيق والبريد والرسائل القصيرة.', enabledKey: 'NOTIFICATIONS_ENABLED', dependencies: ['event_bus', 'queue_background_jobs'] },
  { num: 28, id: 'email_smtp', name: 'Email / SMTP', nameAr: 'البريد الإلكتروني / SMTP', category: 'Communications', categoryAr: 'الاتصالات', description: 'SMTP relay host, TLS port, sender identity, retries, and queueing.', descriptionAr: 'خادم SMTP ومنفذ الأمان وهوية المرسل وإعادة الإرسال.', enabledKey: 'EMAIL_ENABLED', requiredKeys: ['SMTP_HOST', 'SMTP_PORT', 'EMAIL_FROM_ADDRESS'], sandbox: true },
  { num: 29, id: 'sms', name: 'SMS Gateway', nameAr: 'بوابة الرسائل القصيرة SMS', category: 'Communications', categoryAr: 'الاتصالات', description: 'SMS provider credentials, sender ID, country code, and retries.', descriptionAr: 'بيانات مزود الرسائل القصيرة ومعرّف المرسل ورمز الدولة.', enabledKey: 'SMS_ENABLED', requiredKeys: ['SMS_PROVIDER', 'SMS_API_KEY', 'SMS_SENDER_ID'], sandbox: true },
  { num: 30, id: 'whatsapp', name: 'WhatsApp Business API', nameAr: 'واجهة واتساب للأعمال', category: 'Communications', categoryAr: 'الاتصالات', description: 'Cloud API endpoint, business account, phone ID, and webhook tokens.', descriptionAr: 'واجهة WhatsApp Cloud API ورموز التحقق والويب هوك.', enabledKey: 'WHATSAPP_ENABLED', requiredKeys: ['WHATSAPP_API_URL', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'], sandbox: true },
  { num: 31, id: 'push_notifications', name: 'Push Notifications', nameAr: 'الإشعارات الفورية Push', category: 'Communications', categoryAr: 'الاتصالات', description: 'WebPush VAPID keys, subject, TTL, and batch sizing.', descriptionAr: 'مفاتيح VAPID وإرسال الإشعارات الفورية على دفعات.', enabledKey: 'PUSH_ENABLED', requiredKeys: ['PUSH_PUBLIC_KEY', 'PUSH_PRIVATE_KEY'], sandbox: true },
  { num: 32, id: 'payment_gateways', name: 'Payment Gateways', nameAr: 'بوابات الدفع', category: 'Billing & Commerce', categoryAr: 'الفوترة والمدفوعات', description: 'Stripe and PayPal sandbox/live keys, webhook secrets, and idempotency.', descriptionAr: 'بوابات Stripe وPayPal ومفاتيح الويب هوك ومبدأ عدم التكرار.', enabledKey: 'PAYMENTS_ENABLED', requiredKeys: ['PAYMENTS_CURRENCY', 'PAYMENTS_WEBHOOK_SECRET'], sandbox: true },
  { num: 33, id: 'subscriptions_billing', name: 'Subscriptions & Billing', nameAr: 'الاشتراكات والفوترة', category: 'Billing & Commerce', categoryAr: 'الفوترة والمدفوعات', description: 'Default plans, trial days, grace period, renewal, and proration.', descriptionAr: 'الخطط الافتراضية وفترات التجربة والسماح والتجديد التلقائي.', enabledKey: 'BILLING_ENABLED', dependencies: ['database', 'payment_gateways'] },
  { num: 34, id: 'invoices_tax', name: 'Invoices & Tax', nameAr: 'الفواتير والضرائب', category: 'Billing & Commerce', categoryAr: 'الفوترة والمدفوعات', description: 'Invoice numbering, PDF generation, currency, and tax rules.', descriptionAr: 'ترقيم الفواتير وتوليد PDF والعملة وإعدادات الضرائب.', enabledKey: 'INVOICES_ENABLED', dependencies: ['subscriptions_billing'] },
  { num: 35, id: 'search_engine', name: 'Search Engine', nameAr: 'محرك البحث', category: 'Search & AI', categoryAr: 'البحث والذكاء الاصطناعي', description: 'Search provider endpoint, index prefix, result limits, and timeout.', descriptionAr: 'مزود البحث وبادئة الفهارس وحدود النتائج.', enabledKey: 'SEARCH_ENABLED', dependencies: ['database'] },
  { num: 36, id: 'full_text_search', name: 'Full-Text Search', nameAr: 'البحث النصي الكامل', category: 'Search & AI', categoryAr: 'البحث والذكاء الاصطناعي', description: 'Arabic/multilingual indexing, fuzzy matching, and highlighting.', descriptionAr: 'الفهرسة العربية والبحث التقريبي وتظليل النتائج.', enabledKey: 'FULLTEXT_SEARCH_ENABLED', dependencies: ['search_engine'] },
  { num: 37, id: 'artificial_intelligence', name: 'Artificial Intelligence', nameAr: 'الذكاء الاصطناعي', category: 'Search & AI', categoryAr: 'البحث والذكاء الاصطناعي', description: 'AI provider keys, timeout, fallback routing, tokens, and temperature.', descriptionAr: 'مزود الذكاء الاصطناعي والمفاتيح والرموز والحرارة.', enabledKey: 'AI_ENABLED', requiredKeys: ['AI_PROVIDER', 'AI_API_KEY', 'AI_MODEL'] },
  { num: 38, id: 'ai_models', name: 'AI Model Routing', nameAr: 'نماذج الذكاء الاصطناعي', category: 'Search & AI', categoryAr: 'البحث والذكاء الاصطناعي', description: 'Model assignments for chat, reasoning, code, vision, and streaming.', descriptionAr: 'تعيين النماذج للمحادثة والاستدلال والبرمجة والرؤية.', dependencies: ['artificial_intelligence'] },
  { num: 39, id: 'ai_embeddings', name: 'AI Embeddings', nameAr: 'التضمينات الشعاعية', category: 'Search & AI', categoryAr: 'البحث والذكاء الاصطناعي', description: 'Embedding provider, model dimensions, batching, and timeouts.', descriptionAr: 'مزود التضمينات وأبعاد المتجهات وحجم الدفعات.', enabledKey: 'EMBEDDINGS_ENABLED', requiredKeys: ['EMBEDDINGS_PROVIDER', 'EMBEDDINGS_MODEL'], dependencies: ['artificial_intelligence'] },
  { num: 40, id: 'vector_database', name: 'Vector Database', nameAr: 'قاعدة البيانات الشعاعية', category: 'Search & AI', categoryAr: 'البحث والذكاء الاصطناعي', description: 'Qdrant endpoint, collection name, dimensions, and distance metric.', descriptionAr: 'اتصال Qdrant واسم المجموعة والأبعاد ومقياس المسافة.', enabledKey: 'VECTOR_DB_ENABLED', requiredKeys: ['VECTOR_DB_URL', 'VECTOR_DB_COLLECTION'] },
  { num: 41, id: 'analytics', name: 'Analytics', nameAr: 'التحليلات', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Usage tracking, IP anonymization, retention days, and batching.', descriptionAr: 'تتبع الاستخدام وإخفاء عناوين IP ومدة الاحتفاظ.', enabledKey: 'ANALYTICS_ENABLED', dependencies: ['database'] },
  { num: 42, id: 'reporting', name: 'Reporting', nameAr: 'التقارير', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'PDF/Excel/CSV export formats, scheduled reports, and row caps.', descriptionAr: 'تصدير التقارير بصيغ PDF وExcel وCSV والجدولة.', enabledKey: 'REPORTING_ENABLED', dependencies: ['analytics', 'file_storage'] },
  { num: 43, id: 'audit_logs', name: 'Audit Logs', nameAr: 'سجلات التدقيق', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Immutable audit trail, IP/User-Agent capture, and secret masking.', descriptionAr: 'سجل تدقيق غير قابل للتعديل مع إخفاء البيانات الحساسة.', enabledKey: 'AUDIT_ENABLED', dependencies: ['database'], critical: true },
  { num: 44, id: 'activity_logs', name: 'Activity Logs', nameAr: 'سجلات النشاط', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'User and system activity recording with configurable retention.', descriptionAr: 'تسجيل أنشطة المستخدمين والنظام وفترة الاحتفاظ.', enabledKey: 'ACTIVITY_LOG_ENABLED', dependencies: ['database'] },
  { num: 45, id: 'monitoring', name: 'Monitoring', nameAr: 'المراقبة الحية', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'CPU, memory, disk, database, and Redis polling intervals.', descriptionAr: 'مراقبة المعالج والذاكرة والقرص وقاعدة البيانات وRedis.', enabledKey: 'MONITORING_ENABLED', dependencies: ['runtime'] },
  { num: 46, id: 'metrics_prometheus', name: 'Metrics & Prometheus', nameAr: 'المقاييس وPrometheus', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Prometheus scrape endpoint, port, and collection interval.', descriptionAr: 'نقطة جمع المقاييس Prometheus والمنفذ والفاصل الزمني.', enabledKey: 'PROMETHEUS_ENABLED' },
  { num: 47, id: 'distributed_tracing', name: 'Distributed Tracing', nameAr: 'التتبع الموزع', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'OpenTelemetry service name, OTLP endpoint, and sample rate.', descriptionAr: 'إعدادات OpenTelemetry ونقطة تصدير OTLP ومعدل العينة.', enabledKey: 'TRACING_ENABLED', requiredKeys: ['OTEL_EXPORTER_OTLP_ENDPOINT'] },
  { num: 48, id: 'error_tracking', name: 'Error Tracking', nameAr: 'تتبع الأخطاء', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Sentry DSN, environment tagging, and error sample rate.', descriptionAr: 'رابط Sentry DSN وتصنيف البيئة ومعدل أخذ العينات.', enabledKey: 'ERROR_TRACKING_ENABLED', requiredKeys: ['SENTRY_DSN'] },
  { num: 49, id: 'health_checks', name: 'Health Checks', nameAr: 'فحوصات الجاهزية', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Liveness, readiness, and deep dependency health endpoints.', descriptionAr: 'نقاط فحص الحياة والجاهزية والاعتماديات.', enabledKey: 'HEALTH_ENABLED', dependencies: ['http_server'] },
  { num: 50, id: 'rate_limiting', name: 'Rate Limiting', nameAr: 'تحديد معدل الطلبات', category: 'Security', categoryAr: 'الأمان', description: 'Global, auth, API, and upload throttling windows and quotas.', descriptionAr: 'حدود الطلبات للمصادقة والواجهات ورفع الملفات.', enabledKey: 'RATE_LIMIT_ENABLED', dependencies: ['redis'], hotReload: true },
  { num: 51, id: 'firewall_ip_protection', name: 'Firewall & IP Protection', nameAr: 'جدار الحماية وحماية IP', category: 'Security', categoryAr: 'الأمان', description: 'Allowlists, blocklists, geo-blocking, and bot protection.', descriptionAr: 'القوائم البيضاء والسوداء والحظر الجغرافي وحماية الروبوتات.', enabledKey: 'FIREWALL_ENABLED', hotReload: true },
  { num: 52, id: 'cors_csrf', name: 'CORS & CSRF', nameAr: 'سياسات CORS و CSRF', category: 'Security', categoryAr: 'الأمان', description: 'Allowed origins, HTTP methods, credentials, and CSRF token headers.', descriptionAr: 'النطاقات المسموحة والطرق ورؤوس حماية CSRF.', enabledKey: 'CORS_ENABLED', dependencies: ['http_server'] },
  { num: 53, id: 'ssl_tls', name: 'SSL & TLS', nameAr: 'شهادات SSL و TLS', category: 'Security', categoryAr: 'الأمان', description: 'Certificate/key paths, minimum TLS version, and renewal flag.', descriptionAr: 'مسارات الشهادات والمفاتيح والحد الأدنى لإصدار TLS.', enabledKey: 'TLS_ENABLED', requiredKeys: ['TLS_CERT_PATH', 'TLS_KEY_PATH'] },
  { num: 54, id: 'backup_restore', name: 'Backup & Restore', nameAr: 'النسخ الاحتياطي والاستعادة', category: 'Compliance & Continuity', categoryAr: 'الامتثال والاستمرارية', description: 'Scheduled encrypted backups, retention window, and verification.', descriptionAr: 'جدولة النسخ المشفرة ومدة الاحتفاظ والتحقق من الاستعادة.', enabledKey: 'BACKUP_ENABLED', dependencies: ['file_storage', 'cryptography'] },
  { num: 55, id: 'disaster_recovery', name: 'Disaster Recovery', nameAr: 'التعافي من الكوارث', category: 'Compliance & Continuity', categoryAr: 'الامتثال والاستمرارية', description: 'Cross-region replication, RPO/RTO targets, and failover policy.', descriptionAr: 'النسخ المتماثل عبر المناطق وأهداف RPO/RTO والتحويل التلقائي.', enabledKey: 'DR_ENABLED', dependencies: ['backup_restore'] },
  { num: 56, id: 'data_retention', name: 'Data Retention', nameAr: 'الاحتفاظ بالبيانات', category: 'Compliance & Continuity', categoryAr: 'الامتثال والاستمرارية', description: 'Default expiry days, archival policies, and batch cleanup.', descriptionAr: 'فترات الاحتفاظ والأرشفة وحذف البيانات المنتهية.', enabledKey: 'DATA_RETENTION_ENABLED', dependencies: ['database'] },
  { num: 57, id: 'gdpr_privacy', name: 'GDPR & Privacy', nameAr: 'الخصوصية والامتثال GDPR', category: 'Compliance & Continuity', categoryAr: 'الامتثال والاستمرارية', description: 'Consent tracking, data export/deletion rights, and anonymization.', descriptionAr: 'الموافقة وحقوق تصدير وحذف البيانات وإخفاء الهوية.', enabledKey: 'GDPR_ENABLED', dependencies: ['users_accounts'] },
  { num: 58, id: 'localization_translation', name: 'Localization & Translation', nameAr: 'التوطين والترجمة', category: 'Platform Experience', categoryAr: 'تجربة المنصة', description: 'Default Arabic/English locale, RTL toggle, date/number formats.', descriptionAr: 'اللغة الافتراضية ودعم RTL وتنسيق التواريخ والأرقام.', enabledKey: 'I18N_ENABLED', hotReload: true },
  { num: 59, id: 'feature_flags', name: 'Feature Flags', nameAr: 'رايات الميزات', category: 'Platform Experience', categoryAr: 'تجربة المنصة', description: 'Dynamic toggles for registration, billing, AI, realtime, and teams.', descriptionAr: 'مفاتيح تفعيل الميزات ديناميكياً دون إعادة نشر.', enabledKey: 'FEATURE_FLAGS_ENABLED', hotReload: true },
  { num: 60, id: 'ab_testing', name: 'A/B Testing', nameAr: 'اختبارات A/B', category: 'Platform Experience', categoryAr: 'تجربة المنصة', description: 'Experiment provider, cookie identifier, and default control variant.', descriptionAr: 'مزود التجارب وملف التعريف والمتغير الافتراضي.', enabledKey: 'AB_TESTING_ENABLED' },
  { num: 61, id: 'oauth_social_login', name: 'OAuth & Social Login', nameAr: 'تسجيل الدخول الاجتماعي OAuth', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'PKCE, state TTL, Google and GitHub OAuth credentials and callbacks.', descriptionAr: 'إعدادات Google وGitHub OAuth وحماية PKCE.', enabledKey: 'OAUTH_ENABLED', dependencies: ['authentication'] },
  { num: 62, id: 'webhooks', name: 'Webhooks', nameAr: 'الويب هوك Webhooks', category: 'Integrations', categoryAr: 'التكاملات', description: 'HMAC-SHA256 signing secret, retries, backoff, and response caps.', descriptionAr: 'التوقيع الرقمي وإعادة المحاولة وحدود الاستجابة.', enabledKey: 'WEBHOOK_ENABLED', dependencies: ['queue_background_jobs'] },
  { num: 63, id: 'api_keys_management', name: 'API Keys Management', nameAr: 'إدارة مفاتيح API', category: 'Identity & Access', categoryAr: 'الهوية والصلاحيات', description: 'Hashing algorithm, key prefix, expiration days, rotation, and audit.', descriptionAr: 'تجزئة المفاتيح والبادئة والصلاحية والتدوير والتدقيق.', enabledKey: 'API_KEYS_ENABLED', dependencies: ['cryptography', 'audit_logs'] },
  { num: 64, id: 'api_versioning', name: 'API Versioning', nameAr: 'إصدارات الواجهات البرمجية', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'Default API version, supported versions, and deprecation rules.', descriptionAr: 'الإصدار الافتراضي والمدعوم وسياسة إيقاف الإصدارات القديمة.', enabledKey: 'API_VERSIONING_ENABLED', dependencies: ['api_gateway'] },
  { num: 65, id: 'api_documentation_swagger', name: 'API Documentation & Swagger', nameAr: 'توثيق الواجهات Swagger', category: 'Core Platform', categoryAr: 'النواة الأساسية', description: 'OpenAPI route path, title, version, and authentication gate.', descriptionAr: 'مسار OpenAPI والعنوان والإصدار وحماية الوصول.', enabledKey: 'SWAGGER_ENABLED', dependencies: ['api_gateway'] },
  { num: 66, id: 'multi_region', name: 'Multi-Region', nameAr: 'تعدد المناطق', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Primary/secondary regions, routing strategy, and failover.', descriptionAr: 'المناطق الرئيسية والاحتياطية واستراتيجية التوجيه.', enabledKey: 'MULTI_REGION_ENABLED' },
  { num: 67, id: 'load_balancing', name: 'Load Balancing', nameAr: 'توزيع الأحمال', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Balancing algorithm, health checks, sticky sessions, and timeouts.', descriptionAr: 'خوارزمية التوزيع وفحوصات الحالة والجلسات الثابتة.', enabledKey: 'LOAD_BALANCER_ENABLED' },
  { num: 68, id: 'auto_scaling', name: 'Auto Scaling', nameAr: 'التوسع التلقائي', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Min/max replicas, CPU/memory thresholds, and cooldown timers.', descriptionAr: 'الحد الأدنى والأقصى للنسخ وعتبات المعالج والذاكرة.', enabledKey: 'AUTOSCALING_ENABLED' },
  { num: 69, id: 'docker_containers', name: 'Docker & Containers', nameAr: 'الحاويات Docker', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Image, tag, registry, network, CPU/memory limits, and restart policy.', descriptionAr: 'صورة Docker والمستودع والشبكة وحدود الموارد.', enabledKey: 'DOCKER_ENABLED' },
  { num: 70, id: 'kubernetes', name: 'Kubernetes', nameAr: 'منصة Kubernetes', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Namespace, deployment, replicas, HPA, and ingress configuration.', descriptionAr: 'نطاق الأسماء والنشر وعدد النسخ وHPA وIngress.', enabledKey: 'KUBERNETES_ENABLED' },
  { num: 71, id: 'cloud_providers', name: 'Cloud Providers', nameAr: 'مزودو السحابة', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'AWS, GCP, and Azure accounts, regions, and credential paths.', descriptionAr: 'حسابات ومناطق وبيانات اعتماد AWS وGCP وAzure.', requiredKeys: ['CLOUD_PROVIDER'] },
  { num: 72, id: 'deployment_ci_cd', name: 'Deployment & CI/CD', nameAr: 'النشر والتكامل المستمر', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Deployment strategy, rollback, CI branch, and required checks.', descriptionAr: 'استراتيجية النشر والتراجع والاختبارات المطلوبة.', dependencies: ['health_checks'] },
  { num: 73, id: 'infrastructure_management', name: 'Infrastructure Management', nameAr: 'إدارة البنية التحتية', category: 'Infrastructure', categoryAr: 'البنية التحتية', description: 'Terraform workspace, state backend, and auto-apply safety.', descriptionAr: 'مساحة عمل Terraform وملف الحالة وإعدادات التطبيق.', enabledKey: 'INFRASTRUCTURE_ENABLED' },
  { num: 74, id: 'maintenance_diagnostics', name: 'Maintenance & Diagnostics', nameAr: 'الصيانة والتشخيص', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Maintenance mode, allowed IPs, verbose diagnostics, and stack traces.', descriptionAr: 'وضع الصيانة والعناوين المسموحة وتقارير التشخيص.', hotReload: true },
  { num: 75, id: 'logging', name: 'Logging', nameAr: 'السجلات Logging', category: 'Observability & Audit', categoryAr: 'المراقبة والتدقيق', description: 'Log level, JSON format, rotation, redaction, and request logging.', descriptionAr: 'مستوى السجلات وصيغة JSON والتدوير وحجب الأسرار.', enabledKey: 'LOG_ENABLED', hotReload: true, critical: true },
];

function selectAdapterForCategory(meta: CategoryMeta, workspaceRoot: string): ServiceAdapter {
  // Real runtime adapters
  if (['application', 'runtime', 'environment_configuration', 'http_server', 'api_gateway', 'logging', 'health_checks', 'event_bus', 'localization_translation', 'feature_flags', 'maintenance_diagnostics'].includes(meta.id)) {
    return createRuntimeAdapter(meta.id, meta.enabledKey);
  }
  if (meta.id === 'cryptography') {
    return createCryptoAdapter(meta.enabledKey);
  }
  if (meta.id === 'file_storage') {
    return createLocalStorageAdapter(workspaceRoot, 'STORAGE_LOCAL_PATH', meta.enabledKey);
  }

  // Real TCP socket probe adapters
  if (meta.id === 'database') {
    return createTcpProbeAdapter({
      enabledKey: meta.enabledKey,
      hostKey: 'DB_HOST',
      portKey: 'DB_PORT',
      defaultPort: 5432,
      requiredKeys: ['DB_USERNAME'],
      label: 'PostgreSQL Database',
      labelAr: 'قاعدة بيانات PostgreSQL',
    });
  }
  if (meta.id === 'redis') {
    return createTcpProbeAdapter({
      enabledKey: meta.enabledKey,
      hostKey: 'REDIS_HOST',
      portKey: 'REDIS_PORT',
      defaultPort: 6379,
      label: 'Redis',
      labelAr: 'Redis',
    });
  }
  if (meta.id === 'email_smtp') {
    return createTcpProbeAdapter({
      enabledKey: meta.enabledKey,
      hostKey: 'SMTP_HOST',
      portKey: 'SMTP_PORT',
      defaultPort: 587,
      requiredKeys: ['SMTP_USERNAME', 'EMAIL_FROM_ADDRESS'],
      label: 'SMTP Mail Server',
      labelAr: 'خادم البريد SMTP',
    });
  }
  if (meta.id === 'antivirus_file_scanning') {
    return createTcpProbeAdapter({
      enabledKey: meta.enabledKey,
      hostKey: 'ANTIVIRUS_HOST',
      portKey: 'ANTIVIRUS_PORT',
      defaultPort: 3310,
      label: 'ClamAV Scanner',
      labelAr: 'فاحص الفيروسات ClamAV',
    });
  }
  if (meta.id === 'metrics_prometheus') {
    return createTcpProbeAdapter({
      enabledKey: meta.enabledKey,
      hostKey: 'SERVER_HOST',
      portKey: 'PROMETHEUS_PORT',
      defaultPort: 9090,
      label: 'Prometheus Endpoint',
      labelAr: 'خادم Prometheus',
    });
  }

  // Safe config validation adapters for external providers / higher-level modules
  return createExternalConfigAdapter({
    enabledKey: meta.enabledKey,
    requiredKeys: meta.requiredKeys ?? [],
    label: meta.name,
    labelAr: meta.nameAr,
    sandboxNote: Boolean(meta.sandbox),
  });
}

/**
 * Dynamically constructs all 75 service definitions from the project's canonical `.env`
 * template so every single environment variable is owned by its exact service category.
 */
export function buildServiceCatalog(workspaceRoot: string, templatePath: string): ServiceDefinition[] {
  const parser = new EnvParser();
  const keysBySectionNumber = new Map<number, { sectionTitle: string; keys: string[] }>();

  const resolvedTemplate = path.resolve(workspaceRoot, templatePath);
  if (fs.existsSync(resolvedTemplate)) {
    const parsed = parser.parse(fs.readFileSync(resolvedTemplate, 'utf8'));
    for (const line of parsed.lines) {
      if (line.kind !== 'entry' || !line.key) continue;
      const sectionTitle = line.section ?? '01. APPLICATION';
      const match = sectionTitle.match(/^(\d{2})\./);
      const num = match ? Number(match[1]) : 1;
      const bucket = keysBySectionNumber.get(num) ?? { sectionTitle, keys: [] };
      if (!bucket.keys.includes(line.key)) {
        bucket.keys.push(line.key);
      }
      keysBySectionNumber.set(num, bucket);
    }
  }

  return CATEGORY_METADATA.map((meta) => {
    const bucket = keysBySectionNumber.get(meta.num);
    const allKeys = bucket ? [...bucket.keys] : [...(meta.requiredKeys ?? [])];
    if (meta.enabledKey && !allKeys.includes(meta.enabledKey)) {
      allKeys.unshift(meta.enabledKey);
    }
    const reqSet = new Set(meta.requiredKeys ?? []);
    const requiredKeys = allKeys.filter((k) => reqSet.has(k));
    const optionalKeys = allKeys.filter((k) => !reqSet.has(k));

    return {
      id: meta.id,
      categoryNumber: meta.num,
      section: bucket?.sectionTitle ?? `${String(meta.num).padStart(2, '0')}. ${meta.name.toUpperCase()}`,
      name: meta.name,
      nameAr: meta.nameAr,
      category: meta.category,
      categoryAr: meta.categoryAr,
      description: meta.description,
      descriptionAr: meta.descriptionAr,
      version: '1.0.0',
      enabledKey: meta.enabledKey,
      requiredKeys,
      optionalKeys,
      allKeys,
      dependencies: meta.dependencies ?? [],
      supportsHotReload: Boolean(meta.hotReload),
      sandboxRequiredForTest: Boolean(meta.sandbox),
      critical: Boolean(meta.critical),
      adapter: selectAdapterForCategory(meta, workspaceRoot),
    };
  });
}
