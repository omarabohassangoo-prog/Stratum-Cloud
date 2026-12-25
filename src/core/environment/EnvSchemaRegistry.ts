import type { EnvValueType, EnvVariableSchema } from './types.ts';
import { EnvSecurityManager } from './EnvSecurityManager.ts';

/**
 * Maintains typed schema metadata for every environment variable across all services.
 * Automatically infers schemas for any newly discovered `.env` keys as well.
 */
export class EnvSchemaRegistry {
  private readonly schemas = new Map<string, EnvVariableSchema>();
  private readonly security: EnvSecurityManager;

  constructor(security: EnvSecurityManager = new EnvSecurityManager()) {
    this.security = security;
  }

  /**
   * Registers or replaces a variable schema.
   */
  public register(schema: EnvVariableSchema): void {
    this.schemas.set(schema.key, schema);
  }

  /**
   * Registers multiple variable schemas in batch.
   */
  public registerMany(schemas: EnvVariableSchema[]): void {
    for (const s of schemas) {
      this.register(s);
    }
  }

  /**
   * Retrieves a variable schema by key if registered.
   */
  public get(key: string): EnvVariableSchema | undefined {
    return this.schemas.get(key);
  }

  /**
   * Retrieves all registered schemas.
   */
  public getAll(): EnvVariableSchema[] {
    return Array.from(this.schemas.values());
  }

  /**
   * Retrieves all schemas belonging to a specific service ID.
   */
  public getByService(serviceId: string): EnvVariableSchema[] {
    return this.getAll().filter((s) => s.serviceId === serviceId);
  }

  /**
   * Infers a safe default schema from key naming conventions and sample value.
   */
  public inferSchema(
    key: string,
    value: string,
    section: string,
    serviceId: string
  ): EnvVariableSchema {
    const existing = this.schemas.get(key);
    if (existing) return existing;

    const sensitive = this.security.isSensitiveKey(key);
    const type = this.inferType(key, value, sensitive);
    const enumValues = this.inferEnum(key);

    const schema: EnvVariableSchema = {
      key,
      section,
      serviceId,
      type,
      required: false,
      sensitive,
      defaultValue: sensitive ? '' : value,
      enumValues,
      min: type === 'number' && /PORT$/.test(key) ? 1 : type === 'number' ? 0 : undefined,
      max: type === 'number' && /PORT$/.test(key) ? 65535 : undefined,
      productionRequired: sensitive && /(APP_SECRET|AUTH_ACCESS_TOKEN_SECRET|AUTH_REFRESH_TOKEN_SECRET|CRYPTO_ENCRYPTION_KEY|DB_PASSWORD)/.test(key),
      restartRequired: !/(DEBUG|LOG_LEVEL|MAINTENANCE|FEATURE_|RATE_LIMIT_MAX)/.test(key),
      description: {
        en: this.humanizeKeyEn(key),
        ar: this.humanizeKeyAr(key),
      },
    };

    this.schemas.set(key, schema);
    return schema;
  }

  private inferType(key: string, value: string, sensitive: boolean): EnvValueType {
    if (sensitive) return 'secret';
    if (this.inferEnum(key)) return 'enum';
    if (value === 'true' || value === 'false' || /(_ENABLED|_SSL|_TLS|_SECURE|_HTTP_ONLY|_AUDIT|_REQUIRED|_UNIQUE|_STRICT_MODE|_COMPRESSION|_ROTATION|_VERSIONING|_AUTO_RUN|_ROLLBACK|_TRACKING|_FUZZY|_HIGHLIGHT|_PDF|_EXCEL|_CSV|_SCHEDULED|_CPU|_MEMORY|_DISK|_DATABASE|_REDIS|_IN_APP|_EMAIL|_SMS|_PUSH|_QUEUE|_ENCRYPTION|_PRORATION|_CANCELLATION|_AUTO_RENEWAL|_AUTO_GENERATE|_INCLUSIVE|_PKCE|_CREDENTIALS|_ALLOWLIST|_BLOCKLIST|_DELETION|_EXPORT|_CONSENT|_ANONYMIZATION|_STREAMING|_FALLBACK_ENABLED|_PURGE_ENABLED|_STATIC_ASSETS|_THUMBNAILS|_METADATA_STRIP|_RECONNECT|_INHERITANCE|_INVITATIONS|_ROLES|_SUBDOMAINS|_CUSTOM_DOMAINS|_DATA_ISOLATION|_SUSPENSION_ENABLED|_PROFILE_ENABLED|_AVATAR_ENABLED|_REGISTRATION|_AUTO_ACTIVATION|_RECOVERY|_DOCUMENTATION|_REQUEST_ID|_CORS|_TRUST_PROXY|_LEADER_ELECTION|_RECONNECTION|_PERSISTENCE|_DEAD_LETTER|_EVENT_VERSIONING|_MAINTENANCE|_DEBUG|_OVERWRITE|_VERBOSE|_CAPTURE_STACKTRACE|_REDACT_SECRETS|_REQUESTS|_RESPONSES|_IMMUTABLE|_USER_ACTIONS|_SYSTEM_ACTIONS|_HEALTH_CHECK|_STICKY_SESSIONS|_FAILOVER_ENABLED|_REPLICATION_ENABLED|_HPA_ENABLED|_INGRESS_ENABLED|_AUTO_APPLY|_TESTS_REQUIRED|_BUILD_REQUIRED|_COMPATIBILITY_MODE|_DEPRECATION_ENABLED|_GEO_BLOCKING|_BOT_PROTECTION|_SUSPICIOUS_REQUESTS|_RENEWAL_ENABLED|_VERIFICATION|_ARCHIVE|_DELETE_EXPIRED|_RTL_ENABLED)$/.test(key)) {
      return 'boolean';
    }
    if (/(_URL|_ENDPOINT|_CALLBACK_URL|_BASE_URL|_DSN)$/.test(key) && !key.includes('PATH')) {
      return 'url';
    }
    if (/(_SCHEDULE|CRON)/.test(key)) {
      return 'cron';
    }
    if (/(_PATH|_DIRECTORY|_DIR|_FILE)$/.test(key)) {
      return 'path';
    }
    if (/(_ORIGINS|_METHODS|_EXTENSIONS|_LANGUAGES|_VERSIONS|_ALLOWLIST|_BLOCKLIST|_ALLOWED_IPS)$/.test(key)) {
      return 'list';
    }
    if (
      /(_PORT|_WORKERS|_MB|_TIMEOUT|_LIMIT|_LENGTH|_ROUNDS|_ATTEMPTS|_DURATION|_TTL|_COUNT|_MIN|_MAX|_DATABASE|_RETRIES|_WIDTH|_HEIGHT|_QUALITY|_SIZE|_INTERVAL|_CONCURRENCY|_BACKOFF|_DAYS|_RATE|_DIMENSIONS|_ROWS|_REQUESTS|_WINDOW_MS|_MINUTES|_REPLICAS|_COOLDOWN|_TARGET|_INSTANCES|_MAX_FILES|_VERSION_CODE|_SAMPLE_RATE|_TEMPERATURE|_TOKENS|_CONTEXT|_PERIOD|_TOLERANCE)$/.test(key) &&
      (value === '' || /^-?\d+(\.\d+)?$/.test(value))
    ) {
      return 'number';
    }
    return 'string';
  }

  private inferEnum(key: string): string[] | undefined {
    if (key === 'APP_ENV' || key === 'NODE_ENV' || key === 'DEPLOYMENT_ENVIRONMENT' || key === 'ERROR_TRACKING_ENVIRONMENT') {
      return ['development', 'testing', 'staging', 'production'];
    }
    if (key === 'LOG_LEVEL') return ['debug', 'info', 'warn', 'error'];
    if (key === 'LOG_FORMAT') return ['json', 'pretty', 'text'];
    if (key === 'LOG_OUTPUT') return ['console', 'file', 'both'];
    if (key === 'SERVER_PROTOCOL') return ['http', 'https'];
    if (key === 'DB_DRIVER') return ['postgres', 'mysql', 'sqlite', 'mssql'];
    if (key === 'CACHE_DRIVER') return ['redis', 'memory', 'hybrid'];
    if (key === 'SESSION_DRIVER') return ['redis', 'memory', 'database'];
    if (key === 'SESSION_SAME_SITE') return ['lax', 'strict', 'none'];
    if (key === 'TENANT_ISOLATION') return ['row', 'schema', 'database'];
    if (key === 'PAYPAL_MODE') return ['sandbox', 'live'];
    if (key === 'STORAGE_DRIVER') return ['local', 's3', 'minio', 'gcs', 'azure'];
    if (key === 'SECRETS_PROVIDER') return ['environment', 'vault', 'aws_secrets', 'gcp_secret_manager', 'azure_keyvault'];
    if (key === 'APP_LOCALE' || key === 'APP_LANGUAGE' || key === 'CONFIG_DEFAULT_LANGUAGE' || key === 'I18N_DEFAULT_LANGUAGE') {
      return ['ar', 'en'];
    }
    if (key === 'TLS_MIN_VERSION') return ['TLSv1.2', 'TLSv1.3'];
    if (key === 'DEPLOYMENT_STRATEGY') return ['rolling', 'blue_green', 'canary', 'recreate'];
    if (key === 'LOAD_BALANCER_ALGORITHM') return ['round_robin', 'least_connections', 'ip_hash'];
    if (key === 'VECTOR_DB_DISTANCE') return ['cosine', 'dot', 'euclid'];
    if (key === 'SCHEDULER_MISFIRE_POLICY') return ['skip', 'fire_once', 'catch_up'];
    if (key === 'CLOUD_REGION_STRATEGY') return ['nearest', 'latency', 'weighted', 'failover'];
    return undefined;
  }

  private humanizeKeyEn(key: string): string {
    return key
      .toLowerCase()
      .split('_')
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
      .join(' ');
  }

  private humanizeKeyAr(key: string): string {
    const map: Record<string, string> = {
      ENABLED: 'تفعيل الخدمة',
      HOST: 'عنوان المضيف',
      PORT: 'رقم المنفذ',
      URL: 'رابط الاتصال',
      SECRET: 'مفتاح سري',
      PASSWORD: 'كلمة المرور',
      USERNAME: 'اسم المستخدم',
      TIMEOUT: 'مهلة الاتصال',
      RETRIES: 'عدد المحاولات',
      TTL: 'مدة الصلاحية',
      DRIVER: 'المشغل البرمجي',
      PROVIDER: 'المزود',
      LANGUAGE: 'اللغة',
      LOCALE: 'الإعدادات الإقليمية',
      PREFIX: 'البادئة',
      PATH: 'المسار',
      DIRECTORY: 'المجلد',
      TOKEN: 'رمز المصادقة',
      KEY: 'مفتاح التشفير أو الربط',
    };
    const parts = key.split('_');
    const last = parts[parts.length - 1];
    const hint = map[last];
    return hint ? `${hint} (${key})` : `إعداد ${key}`;
  }
}
