import { useEffect, useState } from 'react';
import { ArrowRight, Play, RotateCw, Square } from 'lucide-react';
import type { LifecycleEvent, Locale, ServiceRuntimeStatus } from '../types.ts';
import { ServiceStatusBadge } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface LifecyclePageProps {
  services: ServiceRuntimeStatus[];
  locale: Locale;
  t: Record<string, any>;
  onAction: (action: 'open' | 'close' | 'restart', serviceId: string) => Promise<void>;
}

export function LifecyclePage({ services, locale, t, onAction }: LifecyclePageProps) {
  const [startupOrder, setStartupOrder] = useState<string[]>([]);
  const [shutdownOrder, setShutdownOrder] = useState<string[]>([]);
  const [edges, setEdges] = useState<Array<{ from: string; to: string }>>([]);
  const [cycles, setCycles] = useState<string[][]>([]);
  const [events, setEvents] = useState<LifecycleEvent[]>([]);

  const load = async () => {
    const [depRes, evtRes] = await Promise.all([emsApi.getDependencies(), emsApi.getLifecycleEvents()]);
    setStartupOrder(depRes.startupOrder);
    setShutdownOrder(depRes.shutdownOrder);
    setEdges(depRes.graph.edges);
    setCycles(depRes.cycles);
    setEvents(evtRes.events);
  };

  useEffect(() => {
    load().catch(() => {});
  }, [services]);

  const svcMap = new Map(services.map((s) => [s.id, s]));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.lifecycle.title}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.lifecycle.subtitle}</p>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3 text-xs flex items-center justify-between">
        <span className="font-medium text-slate-800 dark:text-slate-200">{t.lifecycle.cyclesDetected}</span>
        <span className={cycles.length === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
          {cycles.length === 0 ? t.lifecycle.noCycles : `${cycles.length} cycle(s) detected`}
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Startup Order + direct controls */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.lifecycle.startupOrder}</h3>
            <span className="text-xs text-slate-500 tabular-nums">{startupOrder.length}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto ems-scroll">
            {startupOrder.map((id, idx) => {
              const s = svcMap.get(id);
              if (!s) return null;
              return (
                <div key={id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-slate-400 w-6 tabular-nums">{idx + 1}.</span>
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {locale === 'ar' ? s.nameAr : s.name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 truncate">{id}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ServiceStatusBadge status={s.state} label={t.statuses[s.state] ?? s.state} />
                    <button type="button" onClick={() => onAction('open', id)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title={t.common.open}>
                      <Play className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                    </button>
                    <button type="button" onClick={() => onAction('close', id)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title={t.common.close}>
                      <Square className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                    </button>
                    <button type="button" onClick={() => onAction('restart', id)} className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title={t.common.restart}>
                      <RotateCw className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Dependency Graph edges & shutdown preview */}
        <div className="space-y-6">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.lifecycle.dependencyGraph}</h3>
              <span className="text-xs text-slate-500 tabular-nums">{edges.length} edges</span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto ems-scroll">
              {edges.map((edge, i) => (
                <div key={`${edge.from}-${edge.to}-${i}`} className="px-4 py-2 flex items-center gap-2 text-xs font-mono text-slate-700 dark:text-slate-300" dir="ltr">
                  <span className="text-slate-900 dark:text-slate-100">{edge.from}</span>
                  <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="text-blue-700 dark:text-blue-400">{edge.to}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">{t.lifecycle.shutdownOrder}</h3>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 leading-relaxed max-h-24 overflow-y-auto ems-scroll" dir="ltr">
              {shutdownOrder.slice(0, 24).join(' → ')}
              {shutdownOrder.length > 24 ? ` → … (+${shutdownOrder.length - 24})` : ''}
            </p>
          </div>
        </div>
      </div>

      {/* Lifecycle events */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.lifecycle.eventsTitle}</h3>
        </div>
        <div className="overflow-x-auto ems-scroll max-h-72">
          <table className="w-full text-start border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2 px-4 text-start font-medium">{t.history.timestamp}</th>
                <th className="py-2 px-4 text-start font-medium">Service</th>
                <th className="py-2 px-4 text-start font-medium">{t.history.action}</th>
                <th className="py-2 px-4 text-start font-medium">Transition</th>
                <th className="py-2 px-4 text-start font-medium">{t.history.actor}</th>
                <th className="py-2 px-4 text-end font-medium">{t.testing.duration}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {events.map((evt) => (
                <tr key={evt.id}>
                  <td className="py-2 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(evt.timestamp).toLocaleTimeString(locale === 'ar' ? 'ar' : 'en')}
                  </td>
                  <td className="py-2 px-4 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">{evt.serviceId}</td>
                  <td className="py-2 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">{evt.action}</td>
                  <td className="py-2 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                    {evt.previousState} → {evt.nextState}
                  </td>
                  <td className="py-2 px-4 text-slate-500 whitespace-nowrap">{evt.actor}</td>
                  <td className="py-2 px-4 text-end font-mono tabular-nums text-slate-500">{evt.durationMs}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
