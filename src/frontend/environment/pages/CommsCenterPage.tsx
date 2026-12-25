import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bell, CheckCheck, Mail, Radio, RefreshCw, Send } from 'lucide-react';
import type { Locale } from '../types.ts';
import { enterpriseApi } from '../services/enterpriseApi.ts';

interface CommsCenterPageProps {
  locale: Locale;
  wsConnected: boolean;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
  liveNotificationTrigger?: number;
}

export function CommsCenterPage({ locale, wsConnected, onNotify, liveNotificationTrigger = 0 }: CommsCenterPageProps) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<'notifications' | 'email'>('notifications');
  const [loading, setLoading] = useState(true);

  // Notifications & 10 Channels
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [channels, setChannels] = useState<Array<Record<string, unknown>>>([]);
  const [channelLogs, setChannelLogs] = useState<Array<Record<string, unknown>>>([]);
  const [ntfTitleEn, setNtfTitleEn] = useState('');
  const [ntfTitleAr, setNtfTitleAr] = useState('');
  const [ntfSeverity, setNtfSeverity] = useState<'info' | 'medium' | 'high' | 'critical'>('info');

  // Email Engine & 20 Templates
  const [emailOverview, setEmailOverview] = useState<Awaited<ReturnType<typeof enterpriseApi.getEmailOverview>> | null>(null);
  const [templates, setTemplates] = useState<Array<Record<string, unknown>>>([]);
  const [selectedTplKey, setSelectedTplKey] = useState('welcome');
  const [preview, setPreview] = useState<{ subject: string; html: string; text: string } | null>(null);
  const [editSubjectEn, setEditSubjectEn] = useState('');
  const [editSubjectAr, setEditSubjectAr] = useState('');
  const [editTextEn, setEditTextEn] = useState('');
  const [editTextAr, setEditTextAr] = useState('');
  const [testRecipient, setTestRecipient] = useState('ops@stratum.local');
  const [suppressEmail, setSuppressEmail] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [nf, ch, emOv, emTpl] = await Promise.all([
        enterpriseApi.listNotifications({ limit: 40 }).catch(() => ({ items: [], total: 0, unreadCount: 0 })),
        enterpriseApi.getNotificationChannels().catch(() => ({ channels: [], logs: [], preferences: [] })),
        enterpriseApi.getEmailOverview().catch(() => null),
        enterpriseApi.getEmailTemplates().catch(() => ({ templates: [] })),
      ]);
      setNotifications(nf.items);
      setUnreadCount(nf.unreadCount);
      setChannels(ch.channels);
      setChannelLogs(ch.logs);
      setEmailOverview(emOv);
      setTemplates(emTpl.templates);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load communications center.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, liveNotificationTrigger]);

  useEffect(() => {
    const active = templates.find((t) => String(t.template_key) === selectedTplKey);
    if (active) {
      setEditSubjectEn(String(active.subject_en || ''));
      setEditSubjectAr(String(active.subject_ar || ''));
      setEditTextEn(String(active.text_en || ''));
      setEditTextAr(String(active.text_ar || ''));
    }
    enterpriseApi
      .previewEmailTemplate(selectedTplKey, locale)
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [selectedTplKey, locale, templates]);

  const handleDispatchNotification = async (e: FormEvent) => {
    e.preventDefault();
    if (!ntfTitleEn.trim()) return;
    try {
      const res = await enterpriseApi.dispatchNotification({
        category: 'admin',
        severity: ntfSeverity,
        titleEn: ntfTitleEn.trim(),
        titleAr: ntfTitleAr.trim() || ntfTitleEn.trim(),
        channels: ['in_app', 'websocket', 'admin_alerts'],
      });
      setNtfTitleEn('');
      setNtfTitleAr('');
      onNotify(res.deduplicated ? 'Deduplicated notification.' : 'Notification dispatched via WebSocket.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Dispatch failed.', 'error');
    }
  };

  const handleToggleChannel = async (chKey: string, enabled: boolean) => {
    try {
      await enterpriseApi.updateNotificationChannel(chKey, { enabled: !enabled });
      onNotify(`${chKey} ${!enabled ? 'enabled' : 'disabled'}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Channel update failed.', 'error');
    }
  };

  const handleTestChannel = async (chKey: string) => {
    try {
      const res = await enterpriseApi.testNotificationChannel(chKey);
      onNotify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Channel test failed.', 'error');
    }
  };

  const handleSaveTemplate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await enterpriseApi.updateEmailTemplate(selectedTplKey, {
        subject_en: editSubjectEn,
        subject_ar: editSubjectAr,
        text_en: editTextEn,
        text_ar: editTextAr,
      });
      onNotify(isAr ? 'تم حفظ نسخة القالب الجديدة.' : `Saved new template version for ${selectedTplKey}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Template update failed.', 'error');
    }
  };

  const handleTestSend = async () => {
    try {
      const res = await enterpriseApi.sendTemplatedEmail({
        templateKey: selectedTplKey,
        recipientEmail: testRecipient,
        locale,
        variables: { brandName: 'Stratum Cloud', userName: 'Administrator', code: '482910' },
      });
      onNotify(`${res.status}: ${res.transportDetail}`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Email queue failed.', 'error');
    }
  };

  const handleAddSuppression = async (e: FormEvent) => {
    e.preventDefault();
    if (!suppressEmail.trim()) return;
    try {
      await enterpriseApi.addEmailSuppression({ email: suppressEmail.trim(), reason: 'manual' });
      setSuppressEmail('');
      onNotify(isAr ? 'تمت إضافة البريد إلى قائمة الحظر.' : 'Email added to suppression list.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Suppression failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {isAr ? 'مركز الإشعارات والبريد الإلكتروني' : 'Operation Notifications & Email Engine'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? `10 قنوات إشعار مع WebSocket مباشر (${wsConnected ? 'متصل' : 'غير متصل'}) و20 قالب بريد ثنائي اللغة.`
              : `10 notification channels with live WebSocket (${wsConnected ? 'connected' : 'standby'}) and 20 bilingual email templates.`}
          </p>
        </div>

        <button type="button" onClick={() => void loadAll()} className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('notifications')}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'notifications' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>{isAr ? `الإشعارات والقنوات (${unreadCount} غير مقروء)` : `Notifications & 10 Channels (${unreadCount} unread)`}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('email')}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'email' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>{isAr ? `محرك البريد والقوالب (${templates.length})` : `Email Engine & 20 Templates (${templates.length})`}</span>
        </button>
      </div>

      {/* NOTIFICATIONS & 10 CHANNELS */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-4">
            <form onSubmit={handleDispatchNotification} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input value={ntfTitleEn} onChange={(e) => setNtfTitleEn(e.target.value)} placeholder={isAr ? 'عنوان الإشعار (EN)' : 'Dispatch announcement (EN)'} className="sm:col-span-2 min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs" />
              <select value={ntfSeverity} onChange={(e) => setNtfSeverity(e.target.value as typeof ntfSeverity)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs">
                <option value="info">info</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
                <option value="critical">critical</option>
              </select>
              <button type="submit" className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
                <Send className="w-3.5 h-3.5" />
                <span>{isAr ? 'إرسال' : 'Dispatch'}</span>
              </button>
            </form>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{isAr ? 'صندوق الإشعارات الحية' : 'Live Operation Notification Feed'}</h3>
                <button
                  type="button"
                  onClick={() => void enterpriseApi.markAllNotificationsRead().then(loadAll)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تعليم الكل كمقروء' : 'Mark All Read'}</span>
                </button>
              </div>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={String(n.id)}
                    className={`rounded-md border p-3 text-xs flex items-start justify-between gap-3 ${
                      Number(n.read_status) === 0
                        ? 'border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {isAr ? String(n.title_ar || n.title_en) : String(n.title_en)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {String(n.source_service)} · {String(n.severity)} · {String(n.created_at)}
                      </p>
                    </div>
                    {Number(n.read_status) === 0 && (
                      <button
                        type="button"
                        onClick={() => void enterpriseApi.markNotificationRead(String(n.id)).then(loadAll)}
                        className="shrink-0 min-h-[36px] px-2.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        {isAr ? 'قرأت' : 'Read'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 10 Channels Panel */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold">{isAr ? 'قنوات الإشعار العشر (10)' : '10 Delivery Channels'}</h3>
            </div>
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {channels.map((ch) => {
                const key = String(ch.channel_key);
                const enabled = Boolean(ch.enabled);
                return (
                  <div key={key} className="rounded border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{isAr ? String(ch.name_ar) : String(ch.name_en)}</span>
                      <span className="font-mono text-[11px] text-slate-500">{String(ch.config_status)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleChannel(key, enabled)}
                        className={`min-h-[36px] flex-1 rounded border text-xs cursor-pointer ${
                          enabled ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300' : 'border-slate-300 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        {enabled ? (isAr ? 'مفعّلة' : 'Enabled') : (isAr ? 'معطلة' : 'Disabled')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTestChannel(key)}
                        className="min-h-[36px] px-3 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isAr ? 'فحص' : 'Test'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {channelLogs.length > 0 && (
              <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums">
                {isAr ? `سجل تسليم القنوات الأخير: ${channelLogs.length} سجل` : `Recent channel delivery audits: ${channelLogs.length}`}
              </p>
            )}
          </div>
        </div>
      )}

      {/* EMAIL ENGINE & 20 BILINGUAL TEMPLATES */}
      {tab === 'email' && (
        <div className="space-y-6">
          {emailOverview && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {emailOverview.transport.configured
                    ? `SMTP Ready (${emailOverview.transport.host}:${emailOverview.transport.port})`
                    : (isAr ? 'وضع الانتظار الصادق: خادم SMTP غير مهيأ بعد (queued_no_smtp)' : `Honest Transport Gate: ${emailOverview.transport.reason}`)}
                </span>
                <p className="text-slate-500 mt-0.5 tabular-nums">
                  {isAr
                    ? `قوالب: ${emailOverview.templateCount} · طابور البريد: ${emailOverview.queue.length} · قائمة الحظر: ${emailOverview.suppression.length}`
                    : `Templates: ${emailOverview.templateCount} · Queued: ${emailOverview.queue.length} · Suppressed: ${emailOverview.suppression.length}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void enterpriseApi.testEmailProvider().then((r) => onNotify(r.message, r.ok ? 'success' : 'error'))}
                className="min-h-[44px] px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium cursor-pointer"
              >
                {isAr ? 'فحص اتصال SMTP' : 'Test SMTP Connectivity'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 max-h-[540px] overflow-y-auto">
              <h3 className="text-xs font-semibold text-slate-500 uppercase px-2 pb-1">
                {isAr ? 'القوالب الثنائية (20)' : '20 Bilingual Templates'}
              </h3>
              {templates.map((tpl) => {
                const k = String(tpl.template_key);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelectedTplKey(k)}
                    className={`w-full min-h-[44px] text-start px-3 py-2 rounded-md text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      selectedTplKey === k
                        ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="truncate">{isAr ? String(tpl.name_ar) : String(tpl.name_en)}</span>
                    <span className="font-mono text-[10px] text-slate-400">v{String(tpl.version)}</span>
                  </button>
                );
              })}
            </div>

            <div className="xl:col-span-2 space-y-4">
              <form onSubmit={handleSaveTemplate} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Subject (EN)</label>
                    <input value={editSubjectEn} onChange={(e) => setEditSubjectEn(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Subject (AR)</label>
                    <input dir="rtl" value={editSubjectAr} onChange={(e) => setEditSubjectAr(e.target.value)} className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Body Text (EN)</label>
                    <textarea rows={3} value={editTextEn} onChange={(e) => setEditTextEn(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Body Text (AR)</label>
                    <textarea rows={3} dir="rtl" value={editTextAr} onChange={(e) => setEditTextAr(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 text-xs" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button type="submit" className="min-h-[44px] px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer">
                    {isAr ? 'حفظ نسخة جديدة' : 'Save Template Version'}
                  </button>
                  <input value={testRecipient} onChange={(e) => setTestRecipient(e.target.value)} className="min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-mono" />
                  <button type="button" onClick={() => void handleTestSend()} className="min-h-[44px] px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer">
                    {isAr ? 'إرسال تجريبي عبر الطابور' : 'Queue Test Send'}
                  </button>
                </div>
              </form>

              {preview && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {isAr ? `معاينة حية (${locale.toUpperCase()})` : `Live HTML Preview (${locale.toUpperCase()})`}: {preview.subject}
                  </p>
                  <iframe
                    title="Email Template Preview"
                    sandbox=""
                    srcDoc={preview.html}
                    className="w-full h-56 rounded border border-slate-200 dark:border-slate-800 bg-white"
                  />
                </div>
              )}

              <form onSubmit={handleAddSuppression} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={suppressEmail}
                  onChange={(e) => setSuppressEmail(e.target.value)}
                  placeholder={isAr ? 'أضف بريداً لقائمة منع الإرسال (Suppression)...' : 'Add recipient to suppression list...'}
                  className="flex-1 min-w-[200px] min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-mono"
                />
                <button type="submit" className="min-h-[44px] px-4 py-2 rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs font-medium cursor-pointer">
                  {isAr ? 'منع الإرسال' : 'Suppress Address'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
