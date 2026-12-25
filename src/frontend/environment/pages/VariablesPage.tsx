import { useMemo, useState, type FormEvent } from 'react';
import { Download, Lock, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { EnvVariableRecord, Locale } from '../types.ts';
import { ConfirmationDialog } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface VariablesPageProps {
  variables: EnvVariableRecord[];
  locale: Locale;
  t: Record<string, any>;
  onRefresh: () => Promise<void>;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

export function VariablesPage({ variables, locale, t, onRefresh, onNotify }: VariablesPageProps) {
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'sensitive' | 'issues' | 'empty'>('all');

  const [editing, setEditing] = useState<EnvVariableRecord | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editRestart, setEditRestart] = useState(false);

  const [adding, setAdding] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newSection, setNewSection] = useState('01. APPLICATION');
  const [newReason, setNewReason] = useState('');

  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [importFormat, setImportFormat] = useState<'json' | 'env'>('env');
  const [importText, setImportText] = useState('');

  const sections = useMemo(
    () => Array.from(new Set(variables.map((v) => v.section))).sort(),
    [variables]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variables.filter((v) => {
      if (sectionFilter !== 'all' && v.section !== sectionFilter) return false;
      if (modeFilter === 'sensitive' && !v.isSensitive) return false;
      if (modeFilter === 'issues' && v.validationStatus === 'valid') return false;
      if (modeFilter === 'empty' && !v.isEmpty) return false;
      if (!q) return true;
      return (
        v.key.toLowerCase().includes(q) ||
        v.section.toLowerCase().includes(q) ||
        v.description.en.toLowerCase().includes(q) ||
        v.description.ar.toLowerCase().includes(q)
      );
    });
  }, [variables, search, sectionFilter, modeFilter]);

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (editing.isSensitive && editValue.trim() === '') {
      setEditing(null);
      return;
    }
    try {
      const res = await emsApi.updateVariable(editing.key, {
        value: editValue,
        reason: editReason || 'Updated from Variables Manager',
        restartService: editRestart,
      });
      if (!res.success) {
        onNotify(res.error || 'Update failed.', 'error');
        return;
      }
      onNotify(`${editing.key} updated.`);
      setEditing(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await emsApi.addVariable({
        key: newKey.trim().toUpperCase(),
        value: newValue,
        section: newSection,
        reason: newReason || 'Added from Variables Manager',
      });
      if (!res.success) {
        onNotify(res.error || 'Create failed.', 'error');
        return;
      }
      onNotify(`${newKey.trim().toUpperCase()} added.`);
      setAdding(false);
      setNewKey('');
      setNewValue('');
      setNewReason('');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Create failed.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingKey) return;
    try {
      const res = await emsApi.deleteVariable(deletingKey, 'Deleted from Variables Manager');
      if (!res.success) {
        onNotify(res.error || 'Delete failed.', 'error');
      } else {
        onNotify(`${deletingKey} deleted.`);
        await onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingKey(null);
    }
  };

  const handleExportJson = async () => {
    try {
      const bundle = await emsApi.exportJson();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ems-config-bundle.json';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Exported redacted JSON bundle.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleExportEnv = async () => {
    try {
      const text = await emsApi.exportEnv();
      const blob = new Blob([text], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = '.env.example';
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Exported redacted .env.example.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await emsApi.importConfig({
        content: importText,
        format: importFormat,
        reason: 'Bulk import via UI',
      });
      if (!res.success) {
        onNotify(res.error || 'Import failed.', 'error');
        return;
      }
      onNotify(`Imported ${res.data?.importedCount ?? 0} variables.`);
      setImporting(false);
      setImportText('');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.variables.title}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.variables.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.exportJson}
          </button>
          <button
            type="button"
            onClick={handleExportEnv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.exportEnv}
          </button>
          <button
            type="button"
            onClick={() => setImporting(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.import}
          </button>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            {t.common.add}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.variables.searchPlaceholder}
            className="w-full rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ps-9 pe-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 outline-none"
          />
        </div>

        <select
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value)}
          className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-200 max-w-xs"
        >
          <option value="all">{t.common.all} ({sections.length})</option>
          {sections.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-0.5 overflow-x-auto">
          {(
            [
              ['all', t.variables.filterAll],
              ['sensitive', t.variables.filterSensitive],
              ['issues', t.variables.filterIssues],
              ['empty', t.variables.filterEmpty],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setModeFilter(id)}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                modeFilter === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {filtered.length} / {variables.length}
        </div>
        <div className="overflow-x-auto ems-scroll max-h-[60vh]">
          <table className="w-full text-start border-collapse">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.key}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.value}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.type}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.section}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.validation}</th>
                <th className="py-2.5 px-4 text-end font-medium">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    {t.common.noResults}
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr key={v.key} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap" dir="ltr">
                      <span className="inline-flex items-center gap-1.5">
                        {v.isSensitive && <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />}
                        {v.key}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300 max-w-[240px] truncate" dir="ltr">
                      {v.isEmpty ? (
                        <span className="text-slate-400 italic">empty</span>
                      ) : (
                        v.maskedValue
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">{v.type}</td>
                    <td className="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap max-w-[200px] truncate">
                      {v.section}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={
                          v.validationStatus === 'valid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : v.validationStatus === 'warning'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                        }
                        title={v.validationMessage}
                      >
                        {v.validationStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(v);
                            setEditValue(v.isSensitive ? '' : v.value);
                            setEditReason('');
                            setEditRestart(false);
                          }}
                          className="p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title={t.common.edit}
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingKey(v.key)}
                          className="p-1.5 rounded text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          title={t.common.delete}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.variables.editModalTitle}</h3>
            <div>
              <p className="font-mono text-sm font-semibold text-blue-700 dark:text-blue-400" dir="ltr">{editing.key}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {locale === 'ar' ? editing.description.ar : editing.description.en} · {editing.type}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.variables.value}
              </label>
              {editing.type === 'boolean' ? (
                <select
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : editing.enumValues ? (
                <select
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {editing.enumValues.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={editing.isSensitive ? 'password' : 'text'}
                  dir="ltr"
                  value={editValue}
                  placeholder={editing.isSensitive ? t.variables.secretPlaceholder : ''}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {t.common.reason}
              </label>
              <input
                type="text"
                value={editReason}
                placeholder={t.common.reasonPlaceholder}
                onChange={(e) => setEditReason(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editRestart}
                onChange={(e) => setEditRestart(e.target.checked)}
                className="rounded border-slate-300"
              />
              {t.common.restartAfterSave}
            </label>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Modal */}
      {adding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleAdd}
            className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.variables.addModalTitle}</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.variables.key}</label>
              <input
                type="text"
                required
                dir="ltr"
                placeholder="CUSTOM_FEATURE_TIMEOUT"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.variables.value}</label>
              <input
                type="text"
                dir="ltr"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.variables.section}</label>
              <select
                value={newSection}
                onChange={(e) => setNewSection(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                {sections.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.common.reason}</label>
              <input
                type="text"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdding(false)} className="px-4 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">
                {t.common.cancel}
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer">
                {t.common.add}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import Modal */}
      {importing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={handleImport}
            className="w-full max-w-xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.variables.importTitle}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t.variables.importHint}</p>
            <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-0.5">
              {(['env', 'json'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setImportFormat(fmt)}
                  className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                    importFormat === fmt ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100' : 'text-slate-500'
                  }`}
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
            <textarea
              required
              dir="ltr"
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={importFormat === 'env' ? 'APP_DEBUG=false\nLOG_LEVEL=info' : '{"APP_DEBUG":"false"}'}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setImporting(false)} className="px-4 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">
                {t.common.cancel}
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer">
                {t.common.import}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(deletingKey)}
        title={`${t.variables.deleteConfirmTitle}: ${deletingKey ?? ''}`}
        description={t.variables.deleteConfirmBody}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingKey(null)}
      />
    </div>
  );
}
