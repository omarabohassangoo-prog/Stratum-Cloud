import path from 'node:path';
import { EnvironmentManagementSystem } from '../core/environment/index.ts';
import { PlatformEventBus } from '../core/platform/index.ts';
import type { EmsAuthStore } from '../modules/environment/authStore.ts';
import type { PlatformRepositories } from '../repositories/index.ts';
import { buildServiceCatalog } from '../services/definitions/serviceCatalog.ts';
import { buildServiceApplications } from '../services/apps/ServiceAppsFactory.ts';

export function buildServiceApps(opts: {
  tmpDir: string;
  envTemplate: string;
  authStore: EmsAuthStore;
  repos: PlatformRepositories;
  workspaceRoot: string;
}) {
  const services = buildServiceCatalog(opts.tmpDir, path.basename(opts.envTemplate));
  const ems = new EnvironmentManagementSystem({
    baseDir: opts.tmpDir,
    envFileName: '.env.sqlite.test',
    templateFilePath: path.basename(opts.envTemplate),
    dataDir: path.join(opts.tmpDir, '.ems-data'),
    services,
    masterKey: 'sqlite-e2e-test-master-key-123',
  });
  const eventBus = new PlatformEventBus({ maxEvents: 100, security: ems.security });
  const serviceApps = buildServiceApplications({
    ems,
    eventBus,
    authStore: opts.authStore,
    workspaceRoot: opts.workspaceRoot,
    repos: opts.repos,
  });
  return { ems, serviceApps };
}
