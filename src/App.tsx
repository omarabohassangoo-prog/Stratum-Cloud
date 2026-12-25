import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import en from './frontend/environment/locales/en.json';
import ar from './frontend/environment/locales/ar.json';
import type {
  AuthStatusResponse,
  AuthUser,
  BackupMetadata,
  ConfigHistoryEntry,
  EnvironmentProfile,
  EnvVariableRecord,
  Locale,
  PageId,
  Permission,
  SecretAuditEntry,
  ServiceRuntimeStatus,
  ServiceTestResult,
  SystemOverviewMetrics,
  Theme,
  ValidationReport,
} from './frontend/environment/types.ts';
import { emsApi } from './frontend/environment/services/emsApi.ts';
import { enterpriseApi, type SystemStatusPayload } from './frontend/environment/services/enterpriseApi.ts';
import { useRealtimeNotifications } from './frontend/environment/hooks/useRealtimeNotifications.ts';
import { websiteApi } from './frontend/shared/websiteApi.ts';
import { AuthGate } from './frontend/environment/components/AuthGate.tsx';
import { EnvironmentHeader } from './frontend/environment/components/EnvironmentHeader.tsx';
import { EnvironmentSidebar } from './frontend/environment/components/EnvironmentSidebar.tsx';
import { OverviewPage } from './frontend/environment/pages/OverviewPage.tsx';
import { VariablesPage } from './frontend/environment/pages/VariablesPage.tsx';
import { ServicesPage } from './frontend/environment/pages/ServicesPage.tsx';
import { ServiceConfigPage } from './frontend/environment/pages/ServiceConfigPage.tsx';
import { TestingCenterPage } from './frontend/environment/pages/TestingCenterPage.tsx';
import { LifecyclePage } from './frontend/environment/pages/LifecyclePage.tsx';
import { HistoryPage } from './frontend/environment/pages/HistoryPage.tsx';
import { LogsPage } from './frontend/environment/pages/LogsPage.tsx';
import { SecurityPage } from './frontend/environment/pages/SecurityPage.tsx';
import { ApiGatewayPage } from './frontend/environment/pages/ApiGatewayPage.tsx';
import { ServiceAppsPage } from './frontend/environment/pages/ServiceAppsPage.tsx';
import { DeploymentPage } from './frontend/environment/pages/DeploymentPage.tsx';
import { WebsiteAdminPage } from './frontend/environment/pages/WebsiteAdminPage.tsx';
import { DatabasePage } from './frontend/environment/pages/DatabasePage.tsx';
import { PublicWebsiteApp } from './frontend/website/PublicWebsiteApp.tsx';
import { AuthPortalApp } from './frontend/website/AuthPortalApp.tsx';
import { ErrorPagesApp } from './frontend/website/ErrorPagesApp.tsx';
import { MaintenancePagesApp } from './frontend/website/MaintenancePagesApp.tsx';
import { PageLayout } from './core/page/PageLayout.tsx';
import { globalPageRegistry } from './core/page/registerAllPages.ts';

const OperationsCenterPage = lazy(() =>
  import('./frontend/environment/pages/OperationsCenterPage.tsx').then((m) => ({ default: m.OperationsCenterPage }))
);
const CommsCenterPage = lazy(() =>
  import('./frontend/environment/pages/CommsCenterPage.tsx').then((m) => ({ default: m.CommsCenterPage }))
);
const GovernanceCenterPage = lazy(() =>
  import('./frontend/environment/pages/GovernanceCenterPage.tsx').then((m) => ({ default: m.GovernanceCenterPage }))
);

export default function App() {
  const [routePath, setRoutePath] = useState<string>(() => window.location.pathname || '/');
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [globalMaintenance, setGlobalMaintenance] = useState<{ active: boolean; allowAdminBypass: boolean; variant: string }>({
    active: false,
    allowAdminBypass: true,
    variant: 'scheduled',
  });

  const [locale, setLocale] = useState<Locale>(() => {
    const param = new URLSearchParams(window.location.search).get('lang');
    return param === 'en' ? 'en' : 'ar';
  });
  const [theme, setTheme] = useState<Theme>('light');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [, setPermissions] = useState<Permission[]>([]);

  const [activePage, setActivePage] = useState<PageId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState('database');
  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [overview, setOverview] = useState<SystemOverviewMetrics | null>(null);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [snapshots, setSnapshots] = useState<Array<{ id: string; version: number; environment: string; createdAt: string; reason: string; checksum: string; variableCount: number }>>([]);
  const [variables, setVariables] = useState<EnvVariableRecord[]>([]);
  const [services, setServices] = useState<ServiceRuntimeStatus[]>([]);
  const [testHistory, setTestHistory] = useState<ServiceTestResult[]>([]);
  const [history, setHistory] = useState<ConfigHistoryEntry[]>([]);
  const [secrets, setSecrets] = useState<SecretAuditEntry[]>([]);
  const [roleMatrix, setRoleMatrix] = useState<Record<string, string[]>>({});
  const [backups, setBackups] = useState<BackupMetadata[]>([]);
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' } | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusPayload | null>(null);
  const [liveNotificationTick, setLiveNotificationTick] = useState(0);

  const t = locale === 'ar' ? ar : en;

  // Sync HTML lang, dir, query parameter, and Tailwind dark class
  useEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dir = locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    const onPop = () => {
      setNotFoundCode(null);
      setRoutePath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    setNotFoundCode(null);
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname !== clean) {
      window.history.pushState({}, '', clean);
    }
    setRoutePath(clean);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleLocaleChange = useCallback((next: Locale) => {
    setLocale(next);
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  }, []);

  const notify = useCallback((message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind });
    window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Load auth status and live global maintenance + operational mode
  useEffect(() => {
    emsApi
      .getAuthStatus()
      .then((status) => setAuthStatus(status))
      .catch(() => {});
    websiteApi
      .getMaintenance()
      .then((m) =>
        setGlobalMaintenance({
          active: Boolean(m.globalActive || m.emergencyActive),
          allowAdminBypass: m.allowAdminBypass !== false,
          variant: m.emergencyActive ? 'emergency' : m.variant,
        })
      )
      .catch(() => {});
    enterpriseApi
      .getSystemStatus()
      .then((res) => setSystemStatus(res.status))
      .catch(() => {});
  }, [routePath]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      const [ov, vr, sv, th] = await Promise.all([
        emsApi.getOverview(),
        emsApi.getVariables(),
        emsApi.getServices(),
        emsApi.getTestHistory(),
      ]);
      setOverview(ov.overview);
      setValidation(ov.validation);
      setSnapshots(ov.snapshots);
      setVariables(vr.variables);
      setServices(sv.services);
      setTestHistory(th.history);

      emsApi.getHistory().then((r) => setHistory(r.history)).catch(() => setHistory([]));
      emsApi
        .getSecrets()
        .then((r) => {
          setSecrets(r.secrets);
          setRoleMatrix(r.roleMatrix);
        })
        .catch(() => {});
      emsApi.getBackups().then((r) => setBackups(r.backups)).catch(() => setBackups([]));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load workspace data.', 'error');
    } finally {
      setRefreshing(false);
    }
  }, [user, notify]);

  const isConsoleRoute =
    routePath === '/admin' ||
    routePath.startsWith('/admin/') ||
    routePath.startsWith('/panel/');

  useEffect(() => {
    if (user && isConsoleRoute) {
      void loadWorkspaceData();
    }
  }, [user, isConsoleRoute, loadWorkspaceData]);

  const handleSignOut = useCallback(() => {
    const token = emsApi.getToken();
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      }).catch(() => {});
    }
    emsApi.setToken(null);
    setUser(null);
    setOverview(null);
    emsApi.getAuthStatus().then(setAuthStatus).catch(() => {});
    navigate('/auth/logout');
  }, [navigate]);

  const { connected: wsConnected } = useRealtimeNotifications({
    enabled: Boolean(user),
    onNotification: (item) => {
      setLiveNotificationTick((n) => n + 1);
      notify(locale === 'ar' ? item.titleAr || item.titleEn : item.titleEn);
    },
    onSystemStatus: (st) => {
      setSystemStatus(st);
    },
    onSessionRevoked: () => {
      notify(locale === 'ar' ? 'تم إنهاء جلستك عن بُعد.' : 'Your session was revoked remotely.', 'error');
      handleSignOut();
    },
  });

  const handleAuthenticated = (token: string, nextUser: AuthUser, nextPerms: Permission[], redirectPath?: string) => {
    emsApi.setToken(token);
    setUser(nextUser);
    setPermissions(nextPerms);
    if (redirectPath && redirectPath.startsWith('/') && !redirectPath.startsWith('//')) {
      navigate(redirectPath);
    }
  };

  const handleSwitchProfile = async (profile: EnvironmentProfile) => {
    try {
      await emsApi.switchProfile(profile);
      notify(`Switched environment profile to ${profile}.`);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Profile switch failed.', 'error');
    }
  };

  const handleReload = async () => {
    try {
      const res = await emsApi.reloadConfig();
      notify(`Reloaded immutable snapshot v${res.snapshotVersion}.`);
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reload failed.', 'error');
    }
  };

  const handleServiceAction = async (action: 'open' | 'close' | 'restart' | 'test', serviceId: string) => {
    setBusyServiceId(serviceId);
    try {
      if (action === 'test') {
        const res = await emsApi.testService(serviceId);
        notify(`Executed ${res.results.length} checks for ${serviceId}.`);
      } else {
        const res =
          action === 'open'
            ? await emsApi.openService(serviceId)
            : action === 'close'
              ? await emsApi.closeService(serviceId)
              : await emsApi.restartService(serviceId);
        notify(locale === 'ar' ? res.messageAr : res.message, res.success ? 'success' : 'error');
      }
      await loadWorkspaceData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Operation failed.', 'error');
    } finally {
      setBusyServiceId(null);
    }
  };

  const handleNotFound = useCallback(() => {
    setNotFoundCode('404');
  }, []);

  // ===== 1. Dedicated Error Pages (/error/:code or unresolved 404) =====
  if (notFoundCode || routePath.startsWith('/error/')) {
    const code = notFoundCode || routePath.slice('/error/'.length) || '404';
    return (
      <ErrorPagesApp
        code={code}
        locale={locale}
        onNavigate={navigate}
        onLocaleChange={handleLocaleChange}
      />
    );
  }

  // ===== 2. Dedicated Maintenance Pages (/maintenance or /maintenance/:variant) =====
  if (routePath === '/maintenance' || routePath.startsWith('/maintenance/')) {
    const variant = routePath.startsWith('/maintenance/') ? routePath.slice('/maintenance/'.length) : undefined;
    return (
      <MaintenancePagesApp
        variantOverride={variant}
        locale={locale}
        onNavigate={navigate}
        onLocaleChange={handleLocaleChange}
      />
    );
  }

  // ===== 3. Dedicated Authentication Portal (/auth/*) =====
  if (routePath === '/auth' || routePath.startsWith('/auth/')) {
    return (
      <AuthPortalApp
        currentPath={routePath}
        locale={locale}
        theme={theme}
        onNavigate={navigate}
        onLocaleChange={handleLocaleChange}
        onThemeToggle={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onAuthenticated={(token, nextUser, perms) =>
          handleAuthenticated(
            token,
            { ...nextUser, role: nextUser.role as AuthUser['role'] },
            perms as Permission[]
          )
        }
      />
    );
  }

  // ===== 4. Global Maintenance Gate (preserves admin bypass) =====
  const isAdminRoute = isConsoleRoute;
  if (globalMaintenance.active && !isAdminRoute) {
    return (
      <MaintenancePagesApp
        variantOverride={globalMaintenance.variant}
        locale={locale}
        onNavigate={navigate}
        onLocaleChange={handleLocaleChange}
      />
    );
  }

  // ===== 5. Enterprise Admin & Role Panel Consoles (/admin & /panel/*) =====
  if (isAdminRoute) {
    if (!authStatus) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
          {t.common.loading}
        </div>
      );
    }

    if (!user) {
      return (
        <AuthGate
          status={authStatus}
          locale={locale}
          theme={theme}
          t={t}
          onLocaleChange={handleLocaleChange}
          onThemeToggle={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          onAuthenticated={handleAuthenticated}
        />
      );
    }

    const panelKey = routePath.startsWith('/panel/')
      ? `panel:${routePath.slice('/panel/'.length).split('/')[0] || 'user'}`
      : `admin:${activePage}`;
    const adminPageDef =
      globalPageRegistry.get(panelKey) ??
      globalPageRegistry.get(`admin:${activePage}`) ??
      globalPageRegistry.get('admin:overview')!;

    return (
      <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <EnvironmentSidebar
          activePage={activePage}
          onNavigate={(nextPage) => {
            setActivePage(nextPage);
            if (routePath.startsWith('/panel/')) {
              navigate('/admin');
            }
          }}
          openMobile={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          t={t}
          totalServices={services.length}
          totalVariables={variables.length}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <PageLayout
            page={adminPageDef}
            locale={locale}
            theme={theme}
            userRole={user.role}
            userEmail={user.email}
            onNavigate={navigate}
            onLocaleChange={handleLocaleChange}
            onThemeToggle={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            headrSlot={
              <EnvironmentHeader
                activePage={activePage}
                user={user}
                environment={overview?.environment ?? authStatus.summary.environment}
                locale={locale}
                theme={theme}
                t={t}
                refreshing={refreshing}
                onOpenMobileMenu={() => setMobileMenuOpen(true)}
                onLocaleChange={handleLocaleChange}
                onThemeToggle={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                onRefresh={loadWorkspaceData}
                onSignOut={handleSignOut}
              />
            }
            section1Slot={
              <div className="px-4 sm:px-6 pt-4 max-w-[1440px] w-full mx-auto space-y-2">
                {systemStatus && (systemStatus.readOnly || systemStatus.currentMode !== 'READY') && (
                  <div className="rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium font-mono">
                      MODE: {systemStatus.currentMode}{systemStatus.readOnly ? ' · READ_ONLY' : ''}
                    </span>
                    <span>
                      {(locale === 'ar' ? systemStatus.customBannerAr || systemStatus.reasonAr : systemStatus.customBannerEn || systemStatus.reasonEn)}
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {adminPageDef.head.title[locale]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono uppercase">{overview?.environment ?? authStatus.summary.environment}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{wsConnected ? 'WS:LIVE' : 'WS:POLL'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer shrink-0"
                  >
                    {locale === 'ar' ? 'عرض الموقع العام' : 'View Public Website'}
                  </button>
                </div>
              </div>
            }
            section2Slot={
              <div className="p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
                <Suspense
                  fallback={
                    <div className="space-y-3 py-8">
                      <div className="h-10 rounded-md bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
                      <div className="h-44 rounded-md bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
                    </div>
                  }
                >
                {activePage === 'operations' ? (
                  <OperationsCenterPage
                    locale={locale}
                    services={services}
                    onRefreshWorkspace={loadWorkspaceData}
                    onNotify={notify}
                  />
                ) : activePage === 'communications' ? (
                  <CommsCenterPage
                    locale={locale}
                    wsConnected={wsConnected}
                    onNotify={notify}
                    liveNotificationTrigger={liveNotificationTick}
                  />
                ) : activePage === 'governance' ? (
                  <GovernanceCenterPage
                    locale={locale}
                    onNotify={notify}
                    onSignedOutAll={handleSignOut}
                  />
                ) : activePage === 'website' ? (
                  <WebsiteAdminPage locale={locale} onNotify={notify} onOpenPublicPath={navigate} />
                ) : activePage === 'database' ? (
                  <DatabasePage locale={locale} onNotify={notify} />
                ) : !overview || !validation ? (
                  <div className="py-16 text-center text-sm text-slate-500">{t.common.loading}</div>
                ) : (
                  <>
                    {activePage === 'overview' && (
                      <OverviewPage
                        overview={overview}
                        validation={validation}
                        snapshots={snapshots}
                        locale={locale}
                        t={t}
                        onSwitchProfile={handleSwitchProfile}
                        onReload={handleReload}
                        onNavigate={setActivePage}
                      />
                    )}
                    {activePage === 'variables' && (
                      <VariablesPage
                        variables={variables}
                        locale={locale}
                        t={t}
                        onRefresh={loadWorkspaceData}
                        onNotify={notify}
                      />
                    )}
                    {activePage === 'services' && (
                      <ServicesPage
                        services={services}
                        locale={locale}
                        t={t}
                        busyServiceId={busyServiceId}
                        onOpen={(id) => handleServiceAction('open', id)}
                        onClose={(id) => handleServiceAction('close', id)}
                        onRestart={(id) => handleServiceAction('restart', id)}
                        onTest={(id) => handleServiceAction('test', id)}
                        onConfigure={(id) => {
                          setSelectedServiceId(id);
                          setActivePage('configure');
                        }}
                        onDiagnose={(id) => {
                          setSelectedServiceId(id);
                          setActivePage('logs');
                        }}
                        onViewLogs={(id) => {
                          setSelectedServiceId(id);
                          setActivePage('logs');
                        }}
                      />
                    )}
                    {activePage === 'configure' && (
                      <ServiceConfigPage
                        services={services}
                        selectedServiceId={selectedServiceId}
                        onSelectService={setSelectedServiceId}
                        locale={locale}
                        t={t}
                        onRefresh={loadWorkspaceData}
                        onNotify={notify}
                        onOpenLifecycle={handleServiceAction}
                      />
                    )}
                    {activePage === 'testing' && (
                      <TestingCenterPage
                        services={services}
                        testHistory={testHistory}
                        locale={locale}
                        t={t}
                        onRefresh={loadWorkspaceData}
                        onNotify={notify}
                      />
                    )}
                    {activePage === 'lifecycle' && (
                      <LifecyclePage
                        services={services}
                        locale={locale}
                        t={t}
                        onAction={(action, id) => handleServiceAction(action, id)}
                      />
                    )}
                    {activePage === 'history' && (
                      <HistoryPage
                        history={history}
                        locale={locale}
                        t={t}
                        onRefresh={loadWorkspaceData}
                        onNotify={notify}
                      />
                    )}
                    {activePage === 'logs' && (
                      <LogsPage
                        services={services}
                        initialServiceId={selectedServiceId}
                        locale={locale}
                        t={t}
                      />
                    )}
                    {activePage === 'security' && (
                      <SecurityPage
                        secrets={secrets}
                        backups={backups}
                        roleMatrix={roleMatrix}
                        locale={locale}
                        t={t}
                        onRefresh={loadWorkspaceData}
                        onNotify={notify}
                      />
                    )}
                    {activePage === 'gateway' && (
                      <ApiGatewayPage locale={locale} onNotify={notify} />
                    )}
                    {activePage === 'apps' && (
                      <ServiceAppsPage locale={locale} onNotify={notify} />
                    )}
                    {activePage === 'deployment' && (
                      <DeploymentPage locale={locale} onNotify={notify} />
                    )}
                  </>
                )}
                </Suspense>
              </div>
            }
            section3Slot={
              <div className="px-4 sm:px-6 pb-4 max-w-[1440px] w-full mx-auto flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                <button type="button" onClick={() => setActivePage('gateway')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
                  {locale === 'ar' ? 'بوابة API' : 'API Gateway'}
                </button>
                <button type="button" onClick={() => navigate('/status')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
                  {locale === 'ar' ? 'حالة النظام العامة' : 'Public Status'}
                </button>
                <button type="button" onClick={() => navigate('/maintenance')} className="hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer">
                  {locale === 'ar' ? 'صفحة الصيانة' : 'Maintenance View'}
                </button>
              </div>
            }
          />
        </div>

        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 end-5 z-50 rounded-md border px-4 py-2.5 text-xs font-medium shadow-lg ${
              toast.kind === 'error'
                ? 'bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                : 'bg-slate-900 dark:bg-slate-100 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  // ===== 6. Enterprise Public Website (/) and all dynamic public routes =====
  return (
    <PublicWebsiteApp
      currentPath={routePath}
      locale={locale}
      theme={theme}
      onNavigate={navigate}
      onLocaleChange={handleLocaleChange}
      onThemeToggle={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      onNotFound={handleNotFound}
    />
  );
}
