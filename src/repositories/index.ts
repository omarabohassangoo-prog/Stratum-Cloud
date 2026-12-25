import type { DatabaseEngine } from '../core/database/index.ts';
import { AuthSecurityRepository } from './AuthSecurityRepositories.ts';
import { ContentRepository, SettingsRepository, TranslationRepository } from './ContentRepositories.ts';
import { MaintenanceRepository } from './MaintenanceErrorRepositories.ts';
import {
  ApiKeyRepository,
  AuditLogRepository,
  OrganizationRepository,
  PermissionRepository,
  RoleRepository,
  SessionRepository,
  TenantRepository,
  UserRepository,
} from './PlatformCoreRepositories.ts';
import {
  BackgroundJobRepository,
  BillingRepository,
  ContactSubmissionRepository,
  FeatureFlagRepository,
} from './PlatformDomainRepositories.ts';
import {
  AdSenseRepository,
  AnalyticsRepository,
  ConsentRepository,
  SEORepository,
} from './SeoAnalyticsAdsenseRepositories.ts';
import { ServiceHealthRepository, ServiceRepository } from './ServiceManagementRepositories.ts';
import {
  MediaRepository,
  NavigationRepository,
  PageComponentRepository,
  PageRepository,
} from './WebsiteRepositories.ts';

export * from './PlatformCoreRepositories.ts';
export * from './ServiceManagementRepositories.ts';
export * from './WebsiteRepositories.ts';
export * from './ContentRepositories.ts';
export * from './AuthSecurityRepositories.ts';
export * from './SeoAnalyticsAdsenseRepositories.ts';
export * from './MaintenanceErrorRepositories.ts';
export * from './PlatformDomainRepositories.ts';

export interface PlatformRepositories {
  engine: DatabaseEngine;
  tenants: TenantRepository;
  organizations: OrganizationRepository;
  users: UserRepository;
  roles: RoleRepository;
  permissions: PermissionRepository;
  sessions: SessionRepository;
  apiKeys: ApiKeyRepository;
  auditLogs: AuditLogRepository;
  authSecurity: AuthSecurityRepository;
  services: ServiceRepository;
  serviceHealth: ServiceHealthRepository;
  pageComponents: PageComponentRepository;
  pages: PageRepository;
  navigation: NavigationRepository;
  media: MediaRepository;
  content: ContentRepository;
  translations: TranslationRepository;
  settings: SettingsRepository;
  seo: SEORepository;
  analytics: AnalyticsRepository;
  consent: ConsentRepository;
  adsense: AdSenseRepository;
  maintenance: MaintenanceRepository;
  featureFlags: FeatureFlagRepository;
  backgroundJobs: BackgroundJobRepository;
  billing: BillingRepository;
  contacts: ContactSubmissionRepository;
}

export function createRepositories(engine: DatabaseEngine): PlatformRepositories {
  const pageComponents = new PageComponentRepository(engine);
  const repos: PlatformRepositories = {
    engine,
    tenants: new TenantRepository(engine),
    organizations: new OrganizationRepository(engine),
    users: new UserRepository(engine),
    roles: new RoleRepository(engine),
    permissions: new PermissionRepository(engine),
    sessions: new SessionRepository(engine),
    apiKeys: new ApiKeyRepository(engine),
    auditLogs: new AuditLogRepository(engine),
    authSecurity: new AuthSecurityRepository(engine),
    services: new ServiceRepository(engine),
    serviceHealth: new ServiceHealthRepository(engine),
    pageComponents,
    pages: new PageRepository(engine, pageComponents),
    navigation: new NavigationRepository(engine),
    media: new MediaRepository(engine),
    content: new ContentRepository(engine),
    translations: new TranslationRepository(engine),
    settings: new SettingsRepository(engine),
    seo: new SEORepository(engine),
    analytics: new AnalyticsRepository(engine),
    consent: new ConsentRepository(engine),
    adsense: new AdSenseRepository(engine),
    maintenance: new MaintenanceRepository(engine),
    featureFlags: new FeatureFlagRepository(engine),
    backgroundJobs: new BackgroundJobRepository(engine),
    billing: new BillingRepository(engine),
    contacts: new ContactSubmissionRepository(engine),
  };

  for (const val of Object.values(repos)) {
    if (val && typeof val === 'object' && 'invalidateCache' in val && typeof val.invalidateCache === 'function') {
      engine.registerCacheHook(() => (val as { invalidateCache: () => void }).invalidateCache());
    }
  }
  return repos;
}
