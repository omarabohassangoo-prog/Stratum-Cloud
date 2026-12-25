import type { EnvironmentManagementSystem } from '../../core/environment/EnvironmentManagementSystem.ts';
import type { PlatformEventBus } from '../../core/platform/PlatformEventBus.ts';
import type { ImplementationStatus } from '../../core/platform/types.ts';
import type { EmsAuthStore } from '../../modules/environment/authStore.ts';
import type { PlatformRepositories } from '../../repositories/index.ts';
import { ServiceApplication } from './ServiceApplication.ts';
import {
  AuthorizationRbacServiceApp,
  BillingServiceApp,
  DatabaseMigrationsServiceApp,
  DatabaseServiceApp,
  TenantsServiceApp,
} from './implementations/DatabaseServiceApps.ts';
import {
  AuthServiceApp,
  AuditServiceApp,
  BackupServiceApp,
  FeatureFlagsServiceApp,
  HealthServiceApp,
  I18nServiceApp,
  LoggingServiceApp,
  RateLimitServiceApp,
  UsersServiceApp,
} from './implementations/GovernanceApps.ts';
import {
  CacheServiceApp,
  CryptoServiceApp,
  EventBusServiceApp,
  MonitoringServiceApp,
  QueueServiceApp,
  StorageServiceApp,
} from './implementations/PlatformRuntimeApps.ts';

const DB_BEARING_SERVICES = new Set([
  'database',
  'database_migrations',
  'users_accounts',
  'organizations_tenants',
  'subscriptions_billing',
  'invoices_tax',
  'audit_logs',
  'activity_logs',
  'analytics',
  'data_retention',
  'gdpr_privacy',
  'vector_database',
]);

const EXTERNAL_BLOCKED_SERVICES = new Map<string, { en: string; ar: string }>([
  ['database', { en: 'External PostgreSQL optional; embedded SQLite Engine active when DB_DRIVER=sqlite.', ar: 'خادم PostgreSQL الخارجي اختياري؛ محرك SQLite المدمج نشط.' }],
  ['redis', { en: 'Requires a reachable Redis daemon.', ar: 'يتطلب خادم Redis فعلي.' }],
  ['email_smtp', { en: 'Requires SMTP host, credentials, and authorized sender domain.', ar: 'يتطلب خادم SMTP وبيانات اعتماد صالحة.' }],
  ['sms', { en: 'Requires SMS provider API key and sender ID.', ar: 'يتطلب مفتاح مزود SMS ومعرف المرسل.' }],
  ['whatsapp', { en: 'Requires WhatsApp Cloud API access token and business ID.', ar: 'يتطلب رمز WhatsApp Cloud API ومعرف الأعمال.' }],
  ['push_notifications', { en: 'Requires VAPID public/private keys.', ar: 'يتطلب مفاتيح VAPID.' }],
  ['payment_gateways', { en: 'Requires Stripe/PayPal sandbox credentials; live charges disabled.', ar: 'يتطلب بيانات اختبار Stripe/PayPal؛ المدفوعات الحقيقية معطلة.' }],
  ['object_storage', { en: 'Requires S3/MinIO bucket endpoint and credentials.', ar: 'يتطلب حاوية وبيانات اعتماد S3/MinIO.' }],
  ['cdn', { en: 'Requires CDN provider API token and zone ID.', ar: 'يتطلب رمز مزود CDN ومعرف النطاق.' }],
  ['antivirus_file_scanning', { en: 'Requires a running ClamAV daemon.', ar: 'يتطلب خادم ClamAV قيد التشغيل.' }],
  ['artificial_intelligence', { en: 'Requires external AI provider API key and model selection.', ar: 'يتطلب مفتاح مزود الذكاء الاصطناعي وتحديد النموذج.' }],
  ['ai_embeddings', { en: 'Requires embeddings provider credentials.', ar: 'يتطلب بيانات مزود التضمينات.' }],
  ['vector_database', { en: 'Requires Qdrant or compatible vector DB endpoint.', ar: 'يتطلب خادم قاعدة بيانات شعاعية Qdrant.' }],
  ['oauth_social_login', { en: 'Requires Google/GitHub OAuth client ID and secret.', ar: 'يتطلب بيانات Google/GitHub OAuth.' }],
  ['error_tracking', { en: 'Requires Sentry DSN.', ar: 'يتطلب رابط Sentry DSN.' }],
  ['distributed_tracing', { en: 'Requires OpenTelemetry OTLP collector endpoint.', ar: 'يتطلب نقطة تصدير OpenTelemetry OTLP.' }],
  ['metrics_prometheus', { en: 'Requires Prometheus server scrape target.', ar: 'يتطلب خادم Prometheus.' }],
  ['cloud_providers', { en: 'Requires AWS, GCP, or Azure credentials.', ar: 'يتطلب بيانات اعتماد AWS أو GCP أو Azure.' }],
  ['kubernetes', { en: 'Requires Kubernetes cluster access and kubeconfig.', ar: 'يتطلب اتصال بعنقود Kubernetes.' }],
  ['docker_containers', { en: 'Requires Docker Engine socket access.', ar: 'يتطلب صلاحية الوصول لمحرك Docker.' }],
  ['infrastructure_management', { en: 'Requires Terraform state backend and cloud credentials.', ar: 'يتطلب خلفية حالة Terraform.' }],
  ['ssl_tls', { en: 'Requires TLS certificate and private key files.', ar: 'يتطلب ملفات شهادة TLS والمفتاح الخاص.' }],
]);

/**
 * Instantiates an independent ServiceApplication for every single one of the
 * 75 registered services in the platform catalog.
 */
export function buildServiceApplications(deps: {
  ems: EnvironmentManagementSystem;
  eventBus: PlatformEventBus;
  authStore: EmsAuthStore;
  workspaceRoot: string;
  repos?: PlatformRepositories;
}): ServiceApplication[] {
  const { ems, eventBus, authStore, workspaceRoot, repos } = deps;

  return ems.registry.getAll().map((definition) => {
    const requiresDatabase = DB_BEARING_SERVICES.has(definition.id);
    const blocked = EXTERNAL_BLOCKED_SERVICES.get(definition.id);

    const baseOpts = {
      definition,
      ems,
      eventBus,
      requiresDatabase,
      hasDedicatedLogic: false,
      implementationStatus: (blocked ? 'BLOCKED' : 'DESIGNED') as ImplementationStatus,
      blockerReason: blocked?.en,
      blockerReasonAr: blocked?.ar,
    };

    switch (definition.id) {
      case 'database':
        return repos
          ? new DatabaseServiceApp(
              { ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED', blockerReason: undefined, blockerReasonAr: undefined },
              repos
            )
          : new ServiceApplication(baseOpts);
      case 'database_migrations':
        return repos
          ? new DatabaseMigrationsServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos)
          : new ServiceApplication(baseOpts);
      case 'organizations_tenants':
        return repos
          ? new TenantsServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos)
          : new ServiceApplication(baseOpts);
      case 'subscriptions_billing':
        return repos
          ? new BillingServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos)
          : new ServiceApplication(baseOpts);
      case 'authorization_rbac':
        return repos
          ? new AuthorizationRbacServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos)
          : new ServiceApplication({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'IMPLEMENTED' });
      case 'authentication':
        return new AuthServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, authStore);
      case 'users_accounts':
        return new UsersServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, authStore);
      case 'cache':
        return new CacheServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'queue_background_jobs':
        return new QueueServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos);
      case 'cryptography':
        return new CryptoServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'file_storage':
        return new StorageServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, workspaceRoot);
      case 'event_bus':
        return new EventBusServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'monitoring':
        return new MonitoringServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'feature_flags':
        return new FeatureFlagsServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos);
      case 'localization_translation':
        return new I18nServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'audit_logs':
        return new AuditServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' }, repos);
      case 'logging':
        return new LoggingServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'backup_restore':
        return new BackupServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'health_checks':
        return new HealthServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'rate_limiting':
        return new RateLimitServiceApp({ ...baseOpts, hasDedicatedLogic: true, implementationStatus: 'INTEGRATED' });
      case 'application':
      case 'runtime':
      case 'environment_configuration':
      case 'http_server':
      case 'api_gateway':
      case 'secrets_management':
      case 'maintenance_diagnostics':
      case 'api_documentation_swagger':
      case 'api_versioning':
        return new ServiceApplication({
          ...baseOpts,
          hasDedicatedLogic: true,
          implementationStatus: 'IMPLEMENTED',
        });
      default:
        return new ServiceApplication(baseOpts);
    }
  });
}
