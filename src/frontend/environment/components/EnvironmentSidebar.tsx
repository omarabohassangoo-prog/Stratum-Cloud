import {
  Activity,
  Bell,
  Boxes,
  Container,
  Database,
  FlaskConical,
  Gauge,
  GitBranch,
  Globe,
  History,
  LayoutDashboard,
  Layers,
  Lock,
  Network,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { PageId } from '../types.ts';

interface EnvironmentSidebarProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  openMobile: boolean;
  onCloseMobile: () => void;
  t: Record<string, any>;
  totalServices: number;
  totalVariables: number;
}

const NAV_ITEMS: Array<{ id: PageId; icon: typeof LayoutDashboard }> = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'operations', icon: Gauge },
  { id: 'communications', icon: Bell },
  { id: 'governance', icon: ShieldCheck },
  { id: 'database', icon: Database },
  { id: 'website', icon: Globe },
  { id: 'gateway', icon: Network },
  { id: 'apps', icon: Boxes },
  { id: 'variables', icon: SlidersHorizontal },
  { id: 'services', icon: Layers },
  { id: 'configure', icon: Settings2 },
  { id: 'testing', icon: FlaskConical },
  { id: 'lifecycle', icon: GitBranch },
  { id: 'history', icon: History },
  { id: 'logs', icon: ScrollText },
  { id: 'security', icon: Lock },
  { id: 'deployment', icon: Container },
];

export function EnvironmentSidebar({
  activePage,
  onNavigate,
  openMobile,
  onCloseMobile,
  t,
  totalServices,
  totalVariables,
}: EnvironmentSidebarProps) {
  const navContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-e border-slate-200 dark:border-slate-800">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
            {t.appTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          aria-label={t.common.close}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto ems-scroll px-3 py-4 space-y-1">
        {NAV_ITEMS.map(({ id, icon: Icon }) => {
          const active = activePage === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onNavigate(id);
                onCloseMobile();
              }}
              className={`w-full min-h-[44px] lg:min-h-0 flex items-center justify-between gap-2 px-3 py-2 text-sm rounded-md transition-colors cursor-pointer text-start ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate whitespace-nowrap">{t.nav[id]}</span>
              </span>
              {id === 'services' && (
                <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                  {totalServices}
                </span>
              )}
              {id === 'variables' && (
                <span className="text-xs tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                  {totalVariables}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        {totalServices} {t.auth.categories} · {totalVariables} {t.auth.variables}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>
      {openMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full">{navContent}</div>
          <div className="flex-1 bg-slate-950/40" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
