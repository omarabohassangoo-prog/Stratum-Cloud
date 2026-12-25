import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Megaphone,
  Plus,
  Search,
  Settings,
  Trash2,
  Wrench,
} from 'lucide-react';
import { websiteApi } from '../../shared/websiteApi.ts';
import type { Locale } from '../types.ts';
import type {
  AdSenseSettings,
  ContentStatus,
  MaintenanceState,
  MaintenanceVariant,
  PageRecord,
  RedirectRule,
  SeoAuditReport,
  WebsiteSettings,
} from '../../../modules/website/types.ts';

interface WebsiteAdminPageProps {
  locale: Locale;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
  onOpenPublicPath: (path: string) => void;
}

type AdminTab = 'overview' | 'pages' | 'seo' | 'analytics' | 'adsense' | 'maintenance' | 'settings';

export function WebsiteAdminPage({ locale, onNotify, onOpenPublicPath }: WebsiteAdminPageProps) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<Record<string, number | boolean | string>>({});
  const [pages, setPages] = useState<PageRecord[]>([]);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [seo, setSeo] = useState<Record<string, any> | null>(null);
  const [redirects, setRedirects] = useState<RedirectRule[]>([]);
  const [seoAudit, setSeoAudit] = useState<SeoAuditReport | null>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [adsense, setAdsense] = useState<AdSenseSettings | null>(null);
  const [adsDiag, setAdsDiag] = useState<any>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceState | null>(null);
  const [auditLog, setAuditLog] = useState<Array<{ id: string; timestamp: string; actor: string; area: string; action: string; target: string; summary: string }>>([]);
  const [contacts, setContacts] = useState<Array<{ id: string; name: string; email: string; company: string; topic: string; message: string; createdAt: string }>>([]);

  // Quick forms
  const [newPage, setNewPage] = useState({ slug: '', titleEn: '', titleAr: '', descEn: '', descAr: '', allowAds: false });
  const [newRedirect, setNewRedirect] = useState({ fromPath: '', toPath: '', statusCode: 301 as 301 | 302 });
  const [maintUpdate, setMaintUpdate] = useState({ status: 'in_progress' as 'investigating' | 'in_progress' | 'monitoring' | 'resolved', en: '', ar: '' });
  const [pageSearch, setPageSearch] = useState('');
  const [inspectSlug, setInspectSlug] = useState<string | null>(null);
  const [pageComponents, setPageComponents] = useState<
    Array<{
      id: string;
      page_id: string;
      component_name: 'Head' | 'Headr' | 'Body' | 'Spider' | 'Section1' | 'Section2' | 'Section3' | 'Footer';
      position_order: number;
      enabled: number;
      config_json: string;
      content_json: string;
      updated_at: string;
    }>
  >([]);
  const [editingComponent, setEditingComponent] = useState<{
    componentName: 'Head' | 'Headr' | 'Body' | 'Spider' | 'Section1' | 'Section2' | 'Section3' | 'Footer';
    enabled: boolean;
    configText: string;
    contentText: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, pg, seoRes, adRes] = await Promise.all([
        websiteApi.adminOverview(),
        websiteApi.adminGetPages(),
        websiteApi.adminGetSeo(),
        websiteApi.adminGetAdSense(),
      ]);
      setSummary(ov.summary);
      setSettings(ov.settings);
      setSeoAudit(ov.seoAudit);
      setAnalytics(ov.analytics);
      setMaintenance(ov.maintenance);
      setAuditLog(ov.auditLog);
      setContacts(ov.contactSubmissions);
      setPages(pg.pages);
      setSeo(seoRes.seo);
      setRedirects(seoRes.redirects);
      setAdsense(adRes.adsense);
      setAdsDiag(adRes.diagnostics);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed loading website administration.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreatePage = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await websiteApi.adminSavePage({
        slug: newPage.slug,
        title: { en: newPage.titleEn || newPage.slug, ar: newPage.titleAr || newPage.slug },
        description: { en: newPage.descEn, ar: newPage.descAr },
        status: 'published',
        category: 'custom',
        template: 'custom',
        allowAds: newPage.allowAds,
      });
      setNewPage({ slug: '', titleEn: '', titleAr: '', descEn: '', descAr: '', allowAds: false });
      onNotify(isAr ? 'تم إنشاء الصفحة الديناميكية.' : 'Dynamic page created.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed creating page.', 'error');
    }
  };

  const handleWorkflow = async (slug: string, status: ContentStatus) => {
    try {
      await websiteApi.adminSetWorkflow(slug, status);
      onNotify(isAr ? `تم تحديث حالة ${slug}` : `Updated ${slug} -> ${status}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Workflow update failed.', 'error');
    }
  };

  const handleDeletePage = async (slug: string) => {
    try {
      await websiteApi.adminDeletePage(slug);
      onNotify(isAr ? `تم حذف ${slug}` : `Deleted ${slug}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleInspectComponents = async (slug: string) => {
    try {
      const res = await websiteApi.adminGetPageComponents(slug);
      setInspectSlug(slug);
      setPageComponents(res.components);
      setEditingComponent(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed loading 8-component structure.', 'error');
    }
  };

  const handleSaveComponent = async (e: FormEvent) => {
    e.preventDefault();
    if (!inspectSlug || !editingComponent) return;
    try {
      const parsedConfig = JSON.parse(editingComponent.configText || '{}') as Record<string, unknown>;
      const parsedContent = JSON.parse(editingComponent.contentText || '{}') as Record<string, unknown>;
      const res = await websiteApi.adminUpdatePageComponent(inspectSlug, editingComponent.componentName, {
        enabled: editingComponent.enabled,
        config: parsedConfig,
        content: parsedContent,
      });
      setPageComponents(res.components);
      setEditingComponent(null);
      onNotify(isAr ? `تم حفظ المكون ${editingComponent.componentName} في SQLite.` : `Saved ${editingComponent.componentName} to SQLite.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Component save failed.', 'error');
    }
  };

  const handleAddRedirect = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await websiteApi.adminAddRedirect(newRedirect);
      setNewRedirect({ fromPath: '', toPath: '', statusCode: 301 });
      onNotify(isAr ? 'تمت إضافة قاعدة التحويل.' : 'Redirect rule saved.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Invalid redirect.', 'error');
    }
  };

  const handleSaveAdSense = async (e: FormEvent) => {
    e.preventDefault();
    if (!adsense) return;
    try {
      await websiteApi.adminUpdateAdSense({
        enabled: adsense.enabled,
        autoAdsEnabled: adsense.autoAdsEnabled,
        publisherId: adsense.publisherId,
        adClient: adsense.adClient,
        adsTxtContent: adsense.adsTxtContent,
        requireCmpConsent: adsense.requireCmpConsent,
      });
      onNotify(isAr ? 'تم حفظ إعدادات AdSense.' : 'AdSense settings updated.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed saving AdSense.', 'error');
    }
  };

  const handleSaveMaintenance = async () => {
    if (!maintenance) return;
    try {
      await websiteApi.adminUpdateMaintenance({
        globalActive: maintenance.globalActive,
        emergencyActive: maintenance.emergencyActive,
        variant: maintenance.variant,
        progressPercent: maintenance.progressPercent,
        allowAdminBypass: maintenance.allowAdminBypass,
        title: maintenance.title,
        message: maintenance.message,
      });
      onNotify(isAr ? 'تم تحديث وضع الصيانة.' : 'Maintenance settings saved.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Maintenance update failed.', 'error');
    }
  };

  const handlePushMaintUpdate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await websiteApi.adminAddMaintenanceUpdate({
        status: maintUpdate.status,
        message: { en: maintUpdate.en, ar: maintUpdate.ar || maintUpdate.en },
      });
      setMaintUpdate({ status: 'in_progress', en: '', ar: '' });
      onNotify(isAr ? 'تم نشر تحديث الحالة.' : 'Status update published.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed posting update.', 'error');
    }
  };

  const tabs: Array<{ id: AdminTab; icon: typeof Globe; en: string; ar: string }> = [
    { id: 'overview', icon: Globe, en: 'Overview', ar: 'نظرة عامة' },
    { id: 'pages', icon: FileText, en: 'Pages & CMS', ar: 'الصفحات والمحتوى' },
    { id: 'seo', icon: Search, en: 'SEO & Redirects', ar: 'SEO والتحويلات' },
    { id: 'analytics', icon: BarChart3, en: 'Analytics & Consent', ar: 'التحليلات والموافقة' },
    { id: 'adsense', icon: Megaphone, en: 'Google AdSense', ar: 'إعلانات AdSense' },
    { id: 'maintenance', icon: Wrench, en: 'Maintenance', ar: 'الصيانة' },
    { id: 'settings', icon: Settings, en: 'Settings & Audit', ar: 'الإعدادات والتدقيق' },
  ];

  const filteredPages = pages.filter((p) => {
    const q = pageSearch.trim().toLowerCase();
    return !q || p.slug.includes(q) || p.title.en.toLowerCase().includes(q) || p.title.ar.includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {isAr ? 'إدارة الموقع العام وتجربة المستخدم' : 'Website & Experience Administration'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isAr
              ? 'التحكم المركزي بالصفحات الديناميكية، SEO، التحليلات، Google AdSense، الأخطاء، ووضع الصيانة.'
              : 'Manage dynamic CMS pages, SEO metadata, privacy analytics, AdSense policies, error templates, and maintenance.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenPublicPath('/')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{isAr ? 'عرض الموقع العام' : 'View Public Website'}</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {tabs.map(({ id, icon: Icon, en, ar }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              tab === id
                ? 'border-blue-600 text-blue-700 dark:text-blue-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{isAr ? ar : en}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">{isAr ? 'جارٍ التحميل...' : 'Loading...'}</div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: isAr ? 'إجمالي الصفحات' : 'CMS Pages', value: summary.totalPages },
                  { label: isAr ? 'الصفحات المنشورة' : 'Published', value: summary.publishedPages },
                  { label: isAr ? 'قوالب الأخطاء' : 'Error Templates', value: summary.errorTemplatesCount },
                  { label: isAr ? 'رسائل التواصل' : 'Inquiries', value: summary.contactSubmissionsCount },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                    <div className="text-xs text-slate-500">{kpi.label}</div>
                    <div className="text-2xl font-bold tabular-nums mt-1">{String(kpi.value ?? 0)}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">{isAr ? 'روابط المعاينة السريعة' : 'Quick Experience Preview'}</h3>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {['/', '/pricing', '/services', '/status', '/auth/login', '/auth/register', '/error/404', '/error/503', '/maintenance'].map((p) => (
                      <button key={p} type="button" onClick={() => onOpenPublicPath(p)} className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 font-mono hover:border-blue-600 cursor-pointer" dir="ltr">
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <h3 className="text-sm font-semibold">{isAr ? 'أحدث رسائل التواصل' : 'Recent Contact Submissions'}</h3>
                  {contacts.length === 0 ? (
                    <p className="text-xs text-slate-500">{isAr ? 'لا توجد رسائل بعد.' : 'No inquiries received yet.'}</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {contacts.slice(0, 5).map((c) => (
                        <div key={c.id} className="pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                          <span className="font-medium">{c.name}</span> · <span className="text-slate-500">{c.email}</span> · {c.topic}
                          <p className="text-slate-600 dark:text-slate-400 truncate mt-0.5">{c.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'pages' && (
            <div className="space-y-6">
              <form onSubmit={handleCreatePage} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Plus className="w-4 h-4 text-blue-600" />
                  <span>{isAr ? 'إنشاء صفحة ديناميكية جديدة (بدون كود)' : 'Create Dynamic Page (No Code)'}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <input required placeholder="slug (e.g. cloud-launch)" value={newPage.slug} onChange={(e) => setNewPage({ ...newPage, slug: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" dir="ltr" />
                  <input required placeholder="English Title" value={newPage.titleEn} onChange={(e) => setNewPage({ ...newPage, titleEn: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
                  <input required placeholder="العنوان بالعربية" value={newPage.titleAr} onChange={(e) => setNewPage({ ...newPage, titleAr: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={newPage.allowAds} onChange={(e) => setNewPage({ ...newPage, allowAds: e.target.checked })} className="accent-blue-600" />
                    <span>{isAr ? 'السماح بالإعلانات (وفق سياسة AdSense)' : 'Allow AdSense placements (policy-checked)'}</span>
                  </label>
                  <button type="submit" className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
                    {isAr ? 'إنشاء ونشر' : 'Create & Publish'}
                  </button>
                </div>
              </form>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                  <input type="search" value={pageSearch} onChange={(e) => setPageSearch(e.target.value)} placeholder={isAr ? 'بحث في الصفحات...' : 'Search pages...'} className="w-full max-w-sm rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5 text-xs" />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'المسار' : 'Path'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'العنوان' : 'Title'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الحالة' : 'Workflow'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'الإصدار' : 'Ver'}</th>
                        <th className="px-4 py-2.5 text-start font-medium">{isAr ? 'إجراءات' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredPages.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-2 font-mono" dir="ltr">{p.path}</td>
                          <td className="px-4 py-2 font-medium">{p.title[locale]}</td>
                          <td className="px-4 py-2">
                            <select value={p.status} onChange={(e) => handleWorkflow(p.slug, e.target.value as ContentStatus)} className="rounded border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-[11px]">
                              {['draft', 'review', 'approved', 'published', 'scheduled', 'archived'].map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-2 tabular-nums">v{p.version}</td>
                          <td className="px-4 py-2 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleInspectComponents(p.slug)}
                              className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-blue-600 cursor-pointer"
                            >
                              <Layers className="w-3.5 h-3.5" />
                              <span>{isAr ? 'الهيكل (8)' : '8-Structure'}</span>
                            </button>
                            <button type="button" onClick={() => onOpenPublicPath(p.path)} className="text-blue-600 hover:underline cursor-pointer">{isAr ? 'فتح' : 'View'}</button>
                            {p.slug !== 'home' && (
                              <button type="button" onClick={() => handleDeletePage(p.slug)} className="text-red-600 hover:underline cursor-pointer" aria-label={`Delete ${p.slug}`}>
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {inspectSlug && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold">
                        {isAr ? `مكونات البنية الإلزامية الثمانية للصفحة:` : `Mandatory 8-Component SQLite Structure:`}{' '}
                        <span className="font-mono text-blue-600" dir="ltr">/{inspectSlug}</span>
                      </h3>
                      <p className="text-slate-500 mt-0.5">
                        {isAr
                          ? 'الترتيب الإلزامي المحفوظ في SQLite: Head → Headr → Body → Spider → Section1 → Section2 → Section3 → Footer'
                          : 'Persisted order in page_components: Head → Headr → Body → Spider → Section1 → Section2 → Section3 → Footer'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setInspectSlug(null);
                        setEditingComponent(null);
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                    >
                      {isAr ? 'إغلاق' : 'Close'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                    {pageComponents.map((comp) => (
                      <div key={comp.id} className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold" dir="ltr">
                            {comp.position_order}. {comp.component_name}
                          </span>
                          <span className={`font-mono text-[11px] ${comp.enabled ? 'text-emerald-600' : 'text-red-600'}`}>
                            {comp.enabled ? 'ENABLED' : 'DISABLED'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate font-mono" dir="ltr">
                          {comp.content_json}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingComponent({
                              componentName: comp.component_name,
                              enabled: comp.enabled === 1,
                              configText: JSON.stringify(JSON.parse(comp.config_json || '{}'), null, 2),
                              contentText: JSON.stringify(JSON.parse(comp.content_json || '{}'), null, 2),
                            })
                          }
                          className="text-blue-600 hover:underline cursor-pointer"
                        >
                          {isAr ? 'تعديل المكون' : 'Edit Component'}
                        </button>
                      </div>
                    ))}
                  </div>

                  {editingComponent && (
                    <form onSubmit={handleSaveComponent} className="rounded-md border border-blue-200 dark:border-blue-900 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold" dir="ltr">
                          Editing {inspectSlug} :: {editingComponent.componentName}
                        </span>
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={editingComponent.enabled}
                            onChange={(e) => setEditingComponent({ ...editingComponent, enabled: e.target.checked })}
                            className="accent-blue-600"
                          />
                          <span>{isAr ? 'مفعّل' : 'Enabled'}</span>
                        </label>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div>
                          <label className="block mb-1 font-medium">config_json</label>
                          <textarea
                            rows={5}
                            dir="ltr"
                            value={editingComponent.configText}
                            onChange={(e) => setEditingComponent({ ...editingComponent, configText: e.target.value })}
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block mb-1 font-medium">content_json</label>
                          <textarea
                            rows={5}
                            dir="ltr"
                            value={editingComponent.contentText}
                            onChange={(e) => setEditingComponent({ ...editingComponent, contentText: e.target.value })}
                            className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 font-mono"
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="submit" className="px-3.5 py-1.5 rounded bg-blue-600 text-white font-medium cursor-pointer">
                          {isAr ? 'حفظ في قاعدة البيانات' : 'Save to SQLite'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingComponent(null)}
                          className="px-3.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                        >
                          {isAr ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'seo' && seo && (
            <div className="space-y-6">
              {seoAudit && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{isAr ? 'تقرير تدقيق SEO التقني' : 'Technical SEO Audit'}</h3>
                    <div className="flex gap-3 text-xs font-mono" dir="ltr">
                      <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">/sitemap.xml</a>
                      <a href="/sitemap-index.xml" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">/sitemap-index.xml</a>
                      <a href="/robots.txt" target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">/robots.txt</a>
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {seoAudit.totalPages} pages · {seoAudit.indexablePages} indexable · {seoAudit.issues.length} findings · {seoAudit.brokenLinks.length} broken internal links
                  </div>
                  <p className="text-[11px] text-slate-500">{seoAudit.disclaimer}</p>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold">robots.txt</h3>
                <textarea rows={7} dir="ltr" value={seo.robotsTxt} onChange={(e) => setSeo({ ...seo, robotsTxt: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-xs font-mono" />
                <button
                  type="button"
                  onClick={async () => {
                    await websiteApi.adminUpdateSeo({ robotsTxt: seo.robotsTxt });
                    onNotify(isAr ? 'تم حفظ robots.txt' : 'Saved robots.txt');
                  }}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white text-xs font-medium cursor-pointer"
                >
                  {isAr ? 'حفظ robots.txt' : 'Save robots.txt'}
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h3 className="text-sm font-semibold">{isAr ? 'إدارة التحويلات (301 / 302)' : 'Redirect Rules (301 / 302)'}</h3>
                <form onSubmit={handleAddRedirect} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <input required placeholder="/old-path" dir="ltr" value={newRedirect.fromPath} onChange={(e) => setNewRedirect({ ...newRedirect, fromPath: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" />
                  <input required placeholder="/new-path" dir="ltr" value={newRedirect.toPath} onChange={(e) => setNewRedirect({ ...newRedirect, toPath: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" />
                  <select value={newRedirect.statusCode} onChange={(e) => setNewRedirect({ ...newRedirect, statusCode: Number(e.target.value) as 301 | 302 })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                    <option value={301}>301 Permanent</option>
                    <option value={302}>302 Temporary</option>
                  </select>
                  <button type="submit" className="px-4 py-2 rounded-md bg-blue-600 text-white font-medium cursor-pointer">{isAr ? 'إضافة تحويل' : 'Add Redirect'}</button>
                </form>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {redirects.map((r) => (
                    <div key={r.id} className="py-2 flex items-center justify-between gap-2 font-mono" dir="ltr">
                      <span>{r.statusCode} · {r.fromPath} → {r.toPath} ({r.hits} hits)</span>
                      <button type="button" onClick={async () => { await websiteApi.adminDeleteRedirect(r.id); await loadAll(); }} className="text-red-600 hover:underline cursor-pointer">Delete</button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'analytics' && analytics && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Page Views</div><div className="text-2xl font-bold tabular-nums mt-1">{analytics.totals.pageViews}</div></div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Unique Visitors</div><div className="text-2xl font-bold tabular-nums mt-1">{analytics.totals.uniqueVisitors}</div></div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Pages / Session</div><div className="text-2xl font-bold tabular-nums mt-1">{analytics.totals.pagesPerSession}</div></div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"><div className="text-xs text-slate-500">Total Events</div><div className="text-2xl font-bold tabular-nums mt-1">{analytics.totals.totalEvents}</div></div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2 text-xs">
                <div className="font-semibold text-sm">{isAr ? 'حالة التكاملات الخارجية للتحليلات' : 'External Analytics Integrations (Honest Status)'}</div>
                <div className="text-slate-600 dark:text-slate-400">
                  First-Party Analytics: Active (DNT & IP Anonymization enabled) · GA4: {analytics.settings.ga4Connected ? 'Configured' : 'Not Connected (credentials required)'} · GTM: {analytics.settings.gtmConnected ? 'Configured' : 'Not Connected'} · Search Console: {analytics.settings.searchConsoleConnected ? 'Connected' : 'Not Connected'}
                </div>
              </div>
            </div>
          )}

          {tab === 'adsense' && adsense && (
            <form onSubmit={handleSaveAdSense} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Google AdSense Compliance & Configuration</h3>
                <span className="font-mono text-slate-500">Approval Status: {adsense.accountApprovalStatus}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block mb-1 font-medium">Publisher ID (pub-...)</label>
                  <input dir="ltr" value={adsense.publisherId} onChange={(e) => setAdsense({ ...adsense, publisherId: e.target.value })} placeholder="pub-1234567890123456" className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">Ad Client (ca-pub-...)</label>
                  <input dir="ltr" value={adsense.adClient} onChange={(e) => setAdsense({ ...adsense, adClient: e.target.value })} placeholder="ca-pub-1234567890123456" className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" />
                </div>
              </div>
              <div className="flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={adsense.enabled} onChange={(e) => setAdsense({ ...adsense, enabled: e.target.checked })} className="accent-blue-600" /> Enable AdSense engine</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={adsense.autoAdsEnabled} onChange={(e) => setAdsense({ ...adsense, autoAdsEnabled: e.target.checked })} className="accent-blue-600" /> Auto Ads</label>
                <label className="inline-flex items-center gap-2"><input type="checkbox" checked={adsense.requireCmpConsent} onChange={(e) => setAdsense({ ...adsense, requireCmpConsent: e.target.checked })} className="accent-blue-600" /> Require explicit consent</label>
              </div>
              <div>
                <label className="block mb-1 font-medium">ads.txt</label>
                <textarea rows={4} dir="ltr" value={adsense.adsTxtContent} onChange={(e) => setAdsense({ ...adsense, adsTxtContent: e.target.value })} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent p-3 font-mono" />
              </div>
              <div className="text-slate-500">
                Protected Ad-Free Page Types: <span className="font-mono">{adsense.forbiddenPageTypes.join(', ')}</span>
              </div>
              {adsDiag?.issues?.length > 0 && (
                <ul className="text-amber-700 dark:text-amber-400 space-y-1 list-disc ps-5">
                  {adsDiag.issues.map((iss: string, idx: number) => <li key={idx}>{iss}</li>)}
                </ul>
              )}
              <button type="submit" className="px-4 py-2 rounded-md bg-blue-600 text-white font-medium cursor-pointer">
                {isAr ? 'حفظ إعدادات AdSense' : 'Save AdSense Settings'}
              </button>
            </form>
          )}

          {tab === 'maintenance' && maintenance && (
            <div className="space-y-6 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap gap-5">
                  <label className="inline-flex items-center gap-2 font-medium"><input type="checkbox" checked={maintenance.globalActive} onChange={(e) => setMaintenance({ ...maintenance, globalActive: e.target.checked })} className="accent-blue-600" /> {isAr ? 'تفعيل وضع الصيانة العام' : 'Global Maintenance Mode'}</label>
                  <label className="inline-flex items-center gap-2 font-medium text-red-700 dark:text-red-400"><input type="checkbox" checked={maintenance.emergencyActive} onChange={(e) => setMaintenance({ ...maintenance, emergencyActive: e.target.checked })} className="accent-red-600" /> {isAr ? 'صيانة طارئة' : 'Emergency Mode'}</label>
                  <label className="inline-flex items-center gap-2"><input type="checkbox" checked={maintenance.allowAdminBypass} onChange={(e) => setMaintenance({ ...maintenance, allowAdminBypass: e.target.checked })} className="accent-blue-600" /> {isAr ? 'السماح للمسؤولين بالدخول' : 'Allow Admin Bypass'}</label>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <select value={maintenance.variant} onChange={(e) => setMaintenance({ ...maintenance, variant: e.target.value as MaintenanceVariant })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                    {['scheduled', 'emergency', 'temporary_unavailable', 'system_upgrade', 'database_maintenance', 'platform_migration', 'service_specific', 'countdown', 'completed', 'status'].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                  <div className="flex items-center gap-3">
                    <span>{isAr ? 'الإنجاز:' : 'Progress:'}</span>
                    <input type="range" min={0} max={100} value={maintenance.progressPercent} onChange={(e) => setMaintenance({ ...maintenance, progressPercent: Number(e.target.value) })} className="flex-1 accent-blue-600" />
                    <span className="font-mono tabular-nums">{maintenance.progressPercent}%</span>
                  </div>
                </div>
                <button type="button" onClick={handleSaveMaintenance} className="px-4 py-2 rounded-md bg-blue-600 text-white font-medium cursor-pointer">
                  {isAr ? 'حفظ حالة الصيانة' : 'Save Maintenance State'}
                </button>
              </div>

              <form onSubmit={handlePushMaintUpdate} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold">{isAr ? 'نشر تحديث حالة الصيانة' : 'Publish Maintenance Update'}</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select value={maintUpdate.status} onChange={(e) => setMaintUpdate({ ...maintUpdate, status: e.target.value as any })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                    <option value="investigating">investigating</option>
                    <option value="in_progress">in_progress</option>
                    <option value="monitoring">monitoring</option>
                    <option value="resolved">resolved</option>
                  </select>
                  <input required placeholder="English status message" value={maintUpdate.en} onChange={(e) => setMaintUpdate({ ...maintUpdate, en: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
                  <input placeholder="رسالة الحالة بالعربية" value={maintUpdate.ar} onChange={(e) => setMaintUpdate({ ...maintUpdate, ar: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" />
                </div>
                <button type="submit" className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 font-medium cursor-pointer">{isAr ? 'نشر التحديث' : 'Post Update'}</button>
              </form>
            </div>
          )}

          {tab === 'settings' && settings && (
            <div className="space-y-6 text-xs">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <h3 className="text-sm font-semibold">{isAr ? 'الإعدادات العامة للموقع' : 'Global Website Configuration'}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input value={settings.siteName.en} onChange={(e) => setSettings({ ...settings, siteName: { ...settings.siteName, en: e.target.value } })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" placeholder="Site Name (EN)" />
                  <input value={settings.siteName.ar} onChange={(e) => setSettings({ ...settings, siteName: { ...settings.siteName, ar: e.target.value } })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2" placeholder="اسم الموقع (AR)" />
                  <input dir="ltr" value={settings.contactEmail} onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" placeholder="Contact Email" />
                  <input dir="ltr" value={settings.siteBaseUrl} onChange={(e) => setSettings({ ...settings, siteBaseUrl: e.target.value })} className="rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 font-mono" placeholder="Base URL" />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await websiteApi.adminUpdateSettings(settings);
                    onNotify(isAr ? 'تم حفظ الإعدادات العامة.' : 'Saved website settings.');
                  }}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-medium cursor-pointer"
                >
                  {isAr ? 'حفظ الإعدادات' : 'Save Settings'}
                </button>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2">
                <h3 className="text-sm font-semibold">{isAr ? 'سجل تدقيق إدارة الموقع' : 'Website Audit History'}</h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {auditLog.slice(0, 20).map((entry) => (
                    <div key={entry.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span><span className="font-mono text-blue-600">{entry.action}</span> · {entry.target} — {entry.summary}</span>
                      <span className="font-mono text-slate-400 shrink-0">{entry.actor} · {entry.timestamp.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
