import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Cpu, Database, Flag, HardDrive, KeyRound, Play, Plus, Radio, Trash2 } from 'lucide-react';
import type { Locale } from '../types.ts';
import { emsApi } from '../services/emsApi.ts';

interface ServiceAppsPageProps {
  locale: Locale;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

type AppTab = 'cache' | 'flags' | 'queue' | 'events' | 'storage' | 'crypto' | 'monitoring';

export function ServiceAppsPage({ locale, onNotify }: ServiceAppsPageProps) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<AppTab>('cache');

  // Cache state
  const [cacheEntries, setCacheEntries] = useState<Array<{ key: string; value: string; expiresInSeconds: number }>>([]);
  const [cacheKey, setCacheKey] = useState('demo:greeting');
  const [cacheVal, setCacheVal] = useState('hello-platform');

  // Feature flags
  const [flags, setFlags] = useState<Array<{ key: string; label: string; enabled: boolean }>>([]);

  // Queue
  const [jobs, setJobs] = useState<Array<{ id: string; type: string; status: string; createdAt: string }>>([]);
  const [jobType, setJobType] = useState('audit.summary_digest');

  // Event bus
  const [events, setEvents] = useState<Array<{ id: string; topic: string; sourceServiceId: string; status: string; timestamp: string }>>([]);
  const [dlqCount, setDlqCount] = useState(0);
  const [eventTopic, setEventTopic] = useState('platform.custom.heartbeat');

  // Storage
  const [files, setFiles] = useState<Array<{ name: string; sizeBytes: number; modifiedAt: string }>>([]);

  // Crypto
  const [hashInput, setHashInput] = useState('enterprise-cloud-platform');
  const [hashOutput, setHashOutput] = useState('');
  const [genToken, setGenToken] = useState('');

  // Monitoring
  const [sysInfo, setSysInfo] = useState<Record<string, any> | null>(null);

  const loadTab = useCallback(async (target: AppTab) => {
    try {
      if (target === 'cache') {
        const res = await emsApi.invokeApi({ method: 'GET', path: '/api/v1/cache/entries' });
        setCacheEntries(((res.data as any)?.entries ?? []));
      } else if (target === 'flags') {
        const res = await emsApi.invokeApi({ method: 'GET', path: '/api/v1/feature-flags/flags' });
        setFlags((res.data as any)?.flags ?? []);
      } else if (target === 'queue') {
        const res = await emsApi.invokeApi({ method: 'GET', path: '/api/v1/queue/jobs' });
        setJobs((res.data as any)?.jobs ?? []);
      } else if (target === 'events') {
        const [ev, dlq] = await Promise.all([
          emsApi.invokeApi({ method: 'GET', path: '/api/v1/event-bus/topics' }),
          emsApi.invokeApi({ method: 'GET', path: '/api/v1/event-bus/dlq' }),
        ]);
        setEvents((ev.data as any)?.recentEvents ?? []);
        setDlqCount(((dlq.data as any)?.deadLetters ?? []).length);
      } else if (target === 'storage') {
        const res = await emsApi.invokeApi({ method: 'GET', path: '/api/v1/storage/files' });
        setFiles((res.data as any)?.files ?? []);
      } else if (target === 'monitoring') {
        const res = await emsApi.invokeApi({ method: 'GET', path: '/api/v1/monitoring/system' });
        setSysInfo(res.data as Record<string, any>);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed loading app data.', 'error');
    }
  }, [onNotify]);

  useEffect(() => {
    loadTab(tab);
  }, [tab, loadTab]);

  const handleSetCache = async (e: FormEvent) => {
    e.preventDefault();
    await emsApi.invokeApi({ method: 'POST', path: '/api/v1/cache/entries', body: JSON.stringify({ key: cacheKey, value: cacheVal, ttlSeconds: 300 }) });
    onNotify(`Cached "${cacheKey}".`);
    loadTab('cache');
  };

  const handleToggleFlag = async (key: string, enabled: boolean) => {
    await emsApi.invokeApi({ method: 'POST', path: `/api/v1/feature-flags/flags/${key}/toggle`, body: JSON.stringify({ enabled: !enabled }) });
    onNotify(`${key} → ${!enabled}`);
    loadTab('flags');
  };

  const handleEnqueueJob = async (e: FormEvent) => {
    e.preventDefault();
    await emsApi.invokeApi({ method: 'POST', path: '/api/v1/queue/jobs', body: JSON.stringify({ type: jobType, payload: { initiatedBy: 'console' } }) });
    onNotify(`Enqueued job "${jobType}".`);
    loadTab('queue');
  };

  const handleProcessJobs = async () => {
    const res = await emsApi.invokeApi({ method: 'POST', path: '/api/v1/queue/jobs/process' });
    onNotify(`Processed ${(res.data as any)?.processed ?? 0} pending job(s).`);
    loadTab('queue');
  };

  const handlePublishEvent = async (e: FormEvent) => {
    e.preventDefault();
    await emsApi.invokeApi({ method: 'POST', path: '/api/v1/event-bus/publish', body: JSON.stringify({ topic: eventTopic, payload: { source: 'admin-ui' } }) });
    onNotify(`Published event "${eventTopic}".`);
    loadTab('events');
  };

  const handleProbeStorage = async () => {
    const res = await emsApi.invokeApi({ method: 'POST', path: '/api/v1/storage/probe' });
    onNotify((res.data as any)?.ok ? 'Storage write/read probe succeeded.' : 'Probe failed.', (res.data as any)?.ok ? 'success' : 'error');
    loadTab('storage');
  };

  const handleHash = async () => {
    const res = await emsApi.invokeApi({ method: 'POST', path: '/api/v1/cryptography/hash', body: JSON.stringify({ input: hashInput }) });
    setHashOutput((res.data as any)?.digest ?? '');
  };

  const handleGenerateToken = async () => {
    const res = await emsApi.invokeApi({ method: 'POST', path: '/api/v1/cryptography/generate-token', body: JSON.stringify({ bytes: 32 }) });
    setGenToken((res.data as any)?.token ?? '');
  };

  const tabs: Array<{ id: AppTab; label: string; icon: typeof Database }> = [
    { id: 'cache', label: isAr ? 'التخزين المؤقت' : 'Cache', icon: Database },
    { id: 'flags', label: isAr ? 'رايات الميزات' : 'Feature Flags', icon: Flag },
    { id: 'queue', label: isAr ? 'الطابور' : 'Queue', icon: Play },
    { id: 'events', label: isAr ? 'ناقل الأحداث' : 'Event Bus', icon: Radio },
    { id: 'storage', label: isAr ? 'التخزين المحلي' : 'Storage', icon: HardDrive },
    { id: 'crypto', label: isAr ? 'التشفير' : 'Cryptography', icon: KeyRound },
    { id: 'monitoring', label: isAr ? 'المراقبة الحية' : 'Monitoring', icon: Cpu },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {isAr ? 'وحدات التحكم في تطبيقات الخدمات المستقلة' : 'Dedicated Service Application Consoles'}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {isAr
            ? 'تتصل كل واجهة مباشرة بالواجهة البرمجية المخصصة للخدمة (/api/v1/<slug>/*) دون الوصول المباشر إلى الكلاسات الداخلية.'
            : 'Each management console consumes its corresponding service application strictly over its versioned /api/v1/<slug>/* API.'}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === id
                ? 'bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'cache' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <form onSubmit={handleSetCache} className="flex flex-col sm:flex-row gap-2">
            <input type="text" dir="ltr" required value={cacheKey} onChange={(e) => setCacheKey(e.target.value)} placeholder="cache:key" className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono flex-1" />
            <input type="text" dir="ltr" required value={cacheVal} onChange={(e) => setCacheVal(e.target.value)} placeholder="value" className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono flex-1" />
            <button type="submit" className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer"><Plus className="w-3.5 h-3.5" />{isAr ? 'حفظ' : 'Set'}</button>
            <button type="button" onClick={async () => { await emsApi.invokeApi({ method: 'POST', path: '/api/v1/cache/flush' }); loadTab('cache'); }} className="px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer">{isAr ? 'تفريغ' : 'Flush'}</button>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
            {cacheEntries.length === 0 ? (
              <p className="py-6 text-center text-slate-500 font-sans">{isAr ? 'لا توجد عناصر في الذاكرة المؤقتة.' : 'Cache is currently empty.'}</p>
            ) : (
              cacheEntries.map((item) => (
                <div key={item.key} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0 truncate" dir="ltr">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{item.key}</span>
                    <span className="text-slate-400"> = </span>
                    <span className="text-slate-600 dark:text-slate-300">{item.value}</span>
                    <span className="text-slate-400"> · TTL {item.expiresInSeconds}s</span>
                  </div>
                  <button type="button" onClick={async () => { await emsApi.invokeApi({ method: 'DELETE', path: `/api/v1/cache/entries/${encodeURIComponent(item.key)}` }); loadTab('cache'); }} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'flags' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {flags.map((f) => (
            <div key={f.key} className="px-5 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 capitalize">{f.label.toLowerCase()}</p>
                <p className="font-mono text-xs text-slate-500" dir="ltr">{f.key}</p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleFlag(f.key, f.enabled)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer min-w-[84px] ${
                  f.enabled
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                {f.enabled ? (isAr ? 'مفعّل' : 'Enabled') : (isAr ? 'معطّل' : 'Disabled')}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'queue' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <form onSubmit={handleEnqueueJob} className="flex flex-col sm:flex-row gap-2">
            <input type="text" dir="ltr" required value={jobType} onChange={(e) => setJobType(e.target.value)} className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono" />
            <button type="submit" className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer">{isAr ? 'إضافة مهمة' : 'Enqueue'}</button>
            <button type="button" onClick={handleProcessJobs} className="px-4 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer">{isAr ? 'معالجة المعلق' : 'Process Pending'}</button>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
            {jobs.length === 0 ? (
              <p className="py-6 text-center text-slate-500 font-sans">{isAr ? 'لا توجد مهام في الطابور.' : 'No jobs enqueued yet.'}</p>
            ) : (
              jobs.map((j) => (
                <div key={j.id} className="py-2.5 flex items-center justify-between">
                  <span dir="ltr">{j.id} · {j.type}</span>
                  <span className={j.status === 'completed' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>{j.status}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'events' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <form onSubmit={handlePublishEvent} className="flex flex-col sm:flex-row gap-2">
            <input type="text" dir="ltr" required value={eventTopic} onChange={(e) => setEventTopic(e.target.value)} className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono" />
            <button type="submit" className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer">{isAr ? 'نشر حدث' : 'Publish Event'}</button>
            <span className="self-center text-xs text-slate-500 tabular-nums">DLQ: {dlqCount}</span>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
            {events.map((ev) => (
              <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                <span className="truncate" dir="ltr">{ev.topic} · {ev.sourceServiceId}</span>
                <span className="text-slate-500 tabular-nums shrink-0">{ev.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'storage' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-slate-500">./storage (workspace confined)</span>
            <button type="button" onClick={handleProbeStorage} className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer">{isAr ? 'فحص القراءة والكتابة' : 'Run I/O Probe'}</button>
          </div>
          {files.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">{isAr ? 'مجلد التخزين المحلي فارغ وجاهز.' : 'Local storage directory is empty and verified ready.'}</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono">
              {files.map((f) => (
                <div key={f.name} className="py-2 flex items-center justify-between">
                  <span>{f.name}</span>
                  <span className="text-slate-500 tabular-nums">{f.sizeBytes} bytes</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'crypto' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">SHA-256 Digest</label>
            <div className="flex gap-2">
              <input type="text" dir="ltr" value={hashInput} onChange={(e) => setHashInput(e.target.value)} className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono" />
              <button type="button" onClick={handleHash} className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white cursor-pointer">{isAr ? 'حساب' : 'Hash'}</button>
            </div>
            {hashOutput && <p className="font-mono text-xs text-emerald-700 dark:text-emerald-400 break-all" dir="ltr">{hashOutput}</p>}
          </div>
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <button type="button" onClick={handleGenerateToken} className="px-4 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer">{isAr ? 'توليد مفتاح عشوائي 32 بايت' : 'Generate 32-Byte CSPRNG Token'}</button>
            {genToken && <p className="font-mono text-xs text-slate-700 dark:text-slate-300 break-all" dir="ltr">{genToken}</p>}
          </div>
        </div>
      )}

      {tab === 'monitoring' && sysInfo && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Node.js', value: sysInfo.nodeVersion },
            { label: 'Heap Used', value: `${sysInfo.memory?.heapUsedMb} MB` },
            { label: 'RSS Memory', value: `${sysInfo.memory?.rssMb} MB` },
            { label: 'Uptime', value: `${sysInfo.uptimeSeconds}s` },
            { label: 'CPUs', value: sysInfo.cpus },
            { label: 'Platform', value: `${sysInfo.platform}/${sysInfo.arch}` },
            { label: 'Host Free RAM', value: `${sysInfo.memory?.hostFreeMb} MB` },
            { label: 'Host Total RAM', value: `${sysInfo.memory?.hostTotalMb} MB` },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="text-xs text-slate-500">{k.label}</p>
              <p className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">{k.value}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
