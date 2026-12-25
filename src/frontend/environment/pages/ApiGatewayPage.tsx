import { useEffect, useMemo, useState } from 'react';
import { Code2, Play, Search } from 'lucide-react';
import type { Locale, OpenApiSpec, ServiceAppSummary, ServiceEndpointDoc } from '../types.ts';
import { emsApi } from '../services/emsApi.ts';

interface ApiGatewayPageProps {
  locale: Locale;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function ApiGatewayPage({ locale, onNotify }: ApiGatewayPageProps) {
  const isAr = locale === 'ar';
  const [services, setServices] = useState<ServiceAppSummary[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedSlug, setSelectedSlug] = useState('cache');
  const [spec, setSpec] = useState<OpenApiSpec | null>(null);
  const [showSpec, setShowSpec] = useState(false);

  const [reqMethod, setReqMethod] = useState<'GET' | 'POST' | 'PUT' | 'DELETE'>('GET');
  const [reqPath, setReqPath] = useState('/api/v1/cache/stats');
  const [reqBody, setReqBody] = useState('');
  const [invoking, setInvoking] = useState(false);
  const [response, setResponse] = useState<{ status: number; correlationId: string; durationMs: number; data: unknown } | null>(null);

  useEffect(() => {
    emsApi
      .getPlatformServices()
      .then((res) => setServices(res.services))
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Failed to load API Gateway.', 'error'));
  }, [onNotify]);

  const selectedApp = useMemo(
    () => services.find((s) => s.slug === selectedSlug) ?? services[0],
    [services, selectedSlug]
  );

  useEffect(() => {
    if (!selectedApp || !showSpec) return;
    emsApi
      .getServiceOpenApi(selectedApp.slug)
      .then(setSpec)
      .catch(() => setSpec(null));
  }, [selectedApp, showSpec]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (statusFilter !== 'all' && s.implementationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.slug.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.nameAr.toLowerCase().includes(q) ||
        s.basePath.toLowerCase().includes(q)
      );
    });
  }, [services, search, statusFilter]);

  const selectEndpoint = (app: ServiceAppSummary, ep: ServiceEndpointDoc) => {
    setSelectedSlug(app.slug);
    const full = ep.path === '/' ? app.basePath : `${app.basePath}${ep.path}`;
    const resolvedMethod = ep.method === 'PATCH' ? 'PUT' : ep.method;
    setReqMethod(resolvedMethod);
    setReqPath(full);
    setReqBody(ep.sampleBody ? JSON.stringify(ep.sampleBody, null, 2) : '');
    setResponse(null);
  };

  const runRequest = async () => {
    setInvoking(true);
    try {
      const res = await emsApi.invokeApi({
        method: reqMethod,
        path: reqPath,
        body: reqMethod !== 'GET' ? reqBody : undefined,
      });
      setResponse(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'API invocation failed.', 'error');
    } finally {
      setInvoking(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {isAr ? 'بوابة API واكتشاف الخدمات المستقلة' : 'API Gateway & Service Discovery'}
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {isAr
            ? 'جميع تطبيقات الخدمات الـ 75 متاحة عبر مسارات /api/v1/<slug> المستقلة مع معرّفات التتبع وقواطع الدائرة وتوثيق OpenAPI 3.1.'
            : 'All 75 independent service applications mounted at /api/v1/<slug> with correlation IDs, circuit breakers, rate limits, and OpenAPI 3.1 specs.'}
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Service list */}
        <div className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col max-h-[75vh]">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'ابحث بالاسم أو المسار...' : 'Search slug or path...'}
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 ps-8 pe-2.5 py-1.5 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            >
              <option value="all">{isAr ? 'الكل' : 'All'} ({services.length})</option>
              <option value="INTEGRATED">INTEGRATED</option>
              <option value="IMPLEMENTED">IMPLEMENTED</option>
              <option value="DESIGNED">DESIGNED</option>
              <option value="BLOCKED">BLOCKED</option>
            </select>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto ems-scroll">
            {filtered.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedSlug(s.slug);
                  setReqMethod('GET');
                  setReqPath(`${s.basePath}/`);
                  setReqBody('');
                  setResponse(null);
                }}
                className={`w-full text-start px-4 py-2.5 transition-colors cursor-pointer ${
                  selectedApp?.slug === s.slug
                    ? 'bg-blue-50 dark:bg-blue-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {String(s.categoryNumber).padStart(2, '0')}. {isAr ? s.nameAr : s.name}
                  </span>
                  <span
                    className={`text-[11px] font-mono shrink-0 ${
                      s.implementationStatus === 'INTEGRATED'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : s.implementationStatus === 'IMPLEMENTED'
                          ? 'text-blue-700 dark:text-blue-400'
                          : s.implementationStatus === 'BLOCKED'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {s.implementationStatus}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums" dir="ltr">
                  <span className="truncate">{s.basePath}</span>
                  <span>·</span>
                  <span>{s.metrics.circuitBreaker.state}</span>
                  <span>·</span>
                  <span>{s.metrics.totalRequests} req</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Selected service endpoints + interactive tester */}
        <div className="xl:col-span-7 space-y-5">
          {selectedApp && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {isAr ? selectedApp.nameAr : selectedApp.name}
                  </h3>
                  <p className="font-mono text-xs text-blue-700 dark:text-blue-400 mt-0.5" dir="ltr">
                    {selectedApp.basePath}/* · {selectedApp.implementationStatus} · Breaker: {selectedApp.metrics.circuitBreaker.state}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSpec((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {showSpec ? (isAr ? 'إخفاء OpenAPI' : 'Hide OpenAPI') : (isAr ? 'عرض OpenAPI 3.1' : 'View OpenAPI 3.1')}
                </button>
              </div>

              {selectedApp.blockerReason && (
                <p className="text-xs text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 rounded-md px-3 py-2">
                  {isAr ? selectedApp.blockerReasonAr : selectedApp.blockerReason}
                </p>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto ems-scroll border-y border-slate-100 dark:border-slate-800">
                {selectedApp.endpoints.map((ep, idx) => (
                  <button
                    key={`${ep.method}-${ep.path}-${idx}`}
                    type="button"
                    onClick={() => selectEndpoint(selectedApp, ep)}
                    className="w-full py-2 px-1 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer text-start"
                  >
                    <span className="flex items-center gap-2 min-w-0 font-mono" dir="ltr">
                      <span className="font-semibold text-blue-700 dark:text-blue-400 w-12 shrink-0">{ep.method}</span>
                      <span className="text-slate-900 dark:text-slate-100 truncate">{ep.path}</span>
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">
                      {isAr ? ep.summaryAr : ep.summary}
                    </span>
                  </button>
                ))}
              </div>

              {showSpec && spec && (
                <pre className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-auto max-h-56 ems-scroll" dir="ltr">
                  {JSON.stringify(spec, null, 2)}
                </pre>
              )}
            </div>
          )}

          {/* Live API Tester */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isAr ? 'مختبر الواجهة البرمجية المباشر' : 'Live API Request Runner'}
            </h3>
            <div className="flex flex-col sm:flex-row gap-2" dir="ltr">
              <select
                value={reqMethod}
                onChange={(e) => setReqMethod(e.target.value as 'GET' | 'POST' | 'PUT' | 'DELETE')}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono font-semibold"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="DELETE">DELETE</option>
              </select>
              <input
                type="text"
                value={reqPath}
                onChange={(e) => setReqPath(e.target.value)}
                className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                disabled={invoking}
                onClick={runRequest}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                {isAr ? 'إرسال' : 'Send'}
              </button>
            </div>

            {reqMethod !== 'GET' && (
              <textarea
                rows={4}
                dir="ltr"
                value={reqBody}
                onChange={(e) => setReqBody(e.target.value)}
                placeholder='{"key":"value"}'
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs font-mono"
              />
            )}

            {response && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums" dir="ltr">
                  <span className={response.status < 400 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-700 dark:text-red-400 font-semibold'}>
                    HTTP {response.status}
                  </span>
                  <span>·</span>
                  <span>{response.durationMs}ms</span>
                  <span>·</span>
                  <span>x-correlation-id: {response.correlationId || '—'}</span>
                </div>
                <pre className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-auto max-h-64 ems-scroll" dir="ltr">
                  {JSON.stringify(response.data, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
