import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { ConfigHistoryEntry, Locale } from '../types.ts';
import { ConfirmationDialog } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface HistoryPageProps {
  history: ConfigHistoryEntry[];
  locale: Locale;
  t: Record<string, any>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function HistoryPage({ history, locale, t, onRefresh, onNotify }: HistoryPageProps) {
  const [rollbackTarget, setRollbackTarget] = useState<string | null>(null);

  const handleRollback = async () => {
    if (!rollbackTarget) return;
    try {
      const res = await emsApi.rollbackBackup(rollbackTarget, `Rollback triggered from history (${rollbackTarget})`);
      if (!res.success) {
        onNotify(res.error || 'Rollback failed.', 'error');
      } else {
        onNotify(`Configuration restored from backup ${rollbackTarget}.`);
        await onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rollback failed.', 'error');
    } finally {
      setRollbackTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.history.title}</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.history.subtitle}</p>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {history.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">{t.history.empty}</div>
        ) : (
          <div className="overflow-x-auto ems-scroll">
            <table className="w-full text-start border-collapse text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="py-2.5 px-4 text-start font-medium">{t.history.timestamp}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.history.action}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.variables.key}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.history.previous}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.history.new}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.history.actor}</th>
                  <th className="py-2.5 px-4 text-start font-medium">{t.history.reason}</th>
                  <th className="py-2.5 px-4 text-end font-medium">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(h.timestamp).toLocaleString(locale === 'ar' ? 'ar' : 'en')}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">{h.action}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap" dir="ltr">{h.key}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500 max-w-[140px] truncate" dir="ltr">{h.previousValueMasked || '—'}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100 max-w-[140px] truncate" dir="ltr">{h.newValueMasked || '—'}</td>
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{h.actor}</td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-[200px] truncate">{h.reason}</td>
                    <td className="py-2.5 px-4 text-end whitespace-nowrap">
                      {h.rollbackAvailable && h.backupId ? (
                        <button
                          type="button"
                          onClick={() => setRollbackTarget(h.backupId!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          {t.history.rollback}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmationDialog
        open={Boolean(rollbackTarget)}
        title={t.history.rollbackConfirmTitle}
        description={t.history.rollbackConfirmBody}
        confirmLabel={t.history.rollback}
        cancelLabel={t.common.cancel}
        destructive
        onConfirm={handleRollback}
        onCancel={() => setRollbackTarget(null)}
      />
    </div>
  );
}
