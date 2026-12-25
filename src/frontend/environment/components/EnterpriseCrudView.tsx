import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react';
import type { Locale } from '../types.ts';
import { enterpriseApi, type CrudListPayload } from '../services/enterpriseApi.ts';

export type CrudResourceName =
  | 'users'
  | 'tenants'
  | 'notifications'
  | 'warnings'
  | 'gdpr_requests'
  | 'report_templates'
  | 'invoice_templates';

interface EnterpriseCrudViewProps {
  resource: CrudResourceName;
  locale: Locale;
  editableFields: Array<{ key: string; labelEn: string; labelAr: string; type?: 'text' | 'select'; options?: string[] }>;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function EnterpriseCrudView({ resource, locale, editableFields, onNotify }: EnterpriseCrudViewProps) {
  const isAr = locale === 'ar';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CrudListPayload | null>(null);
  const [selectedRow, setSelectedRow] = useState<Record<string, unknown> | null>(null);
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const [editDraft, setEditDraft] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await enterpriseApi.crudList(resource, { page, pageSize, search: search.trim() || undefined });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load records.');
    } finally {
      setLoading(false);
    }
  }, [resource, page, pageSize, search]);

  useEffect(() => {
    setPage(1);
  }, [resource, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = result?.data ?? [];
  const columns = rows.length > 0 ? Object.keys(rows[0]).slice(0, 6) : [];
  const pag = result?.pagination;

  const openEdit = (row: Record<string, unknown>) => {
    const initial: Record<string, string> = {};
    for (const f of editableFields) {
      initial[f.key] = String(row[f.key] ?? '');
    }
    setEditDraft(initial);
    setEditingRow(row);
  };

  const handleSaveEdit = async () => {
    if (!editingRow) return;
    const id = String(editingRow.id);
    setBusyId(id);
    try {
      await enterpriseApi.crudPatchById(resource, id, editDraft);
      onNotify(isAr ? 'تم تحديث السجل بنجاح.' : 'Record updated in SQLite.');
      setEditingRow(null);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await enterpriseApi.crudDeleteById(resource, id);
      onNotify(isAr ? 'تم حذف السجل بنجاح.' : 'Record removed.');
      setConfirmDeleteId(null);
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder={isAr ? 'بحث في قاعدة البيانات...' : 'Search database records...'}
            className="w-full min-h-[44px] ps-9 pe-3 py-2 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="min-h-[44px] px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
            aria-label={isAr ? 'عدد النتائج' : 'Page size'}
          >
            <option value={10}>10 / {isAr ? 'صفحة' : 'page'}</option>
            <option value={25}>25 / {isAr ? 'صفحة' : 'page'}</option>
            <option value={50}>50 / {isAr ? 'صفحة' : 'page'}</option>
          </select>

          <button
            type="button"
            onClick={() => void load()}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isAr ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-12 rounded-md bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
          {isAr ? 'لا توجد سجلات مطابقة في هذا الجدول.' : 'No matching records found in this table.'}
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {rows.map((row) => {
              const id = String(row.id);
              return (
                <div key={id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
                  {columns.map((col) => (
                    <div key={col} className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 font-mono">{col}</span>
                      <span className="text-slate-900 dark:text-slate-100 truncate max-w-[60%] tabular-nums">{String(row[col] ?? '—')}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedRow(row)}
                      className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تفاصيل' : 'Inspect'}</span>
                    </button>
                    {editableFields.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(id)}
                      className="min-h-[44px] px-3 inline-flex items-center justify-center rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 text-xs cursor-pointer"
                      aria-label={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Data Table */}
          <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  {columns.map((col) => (
                    <th key={col} className="px-4 py-3 font-medium font-mono text-start whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                  <th className="px-4 py-3 font-medium text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {rows.map((row) => {
                  const id = String(row.id);
                  return (
                    <tr key={id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      {columns.map((col) => (
                        <td key={col} className="px-4 py-3 text-slate-800 dark:text-slate-200 max-w-[210px] truncate tabular-nums">
                          {String(row[col] ?? '—')}
                        </td>
                      ))}
                      <td className="px-4 py-3 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedRow(row)}
                            className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title={isAr ? 'عرض' : 'View'}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {editableFields.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              title={isAr ? 'تعديل' : 'Edit'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyId === id}
                            onClick={() => setConfirmDeleteId(id)}
                            className="px-2.5 py-1.5 rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            title={isAr ? 'حذف' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pag && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span>
            {isAr
              ? `صفحة ${pag.page} من ${pag.totalPages} · إجمالي السجلات: ${pag.total}`
              : `Page ${pag.page} of ${pag.totalPages} · Total records: ${pag.total}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!pag.hasPreviousPage}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[44px] inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
              <span>{isAr ? 'السابق' : 'Prev'}</span>
            </button>
            <button
              type="button"
              disabled={!pag.hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="min-h-[44px] inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <span>{isAr ? 'التالي' : 'Next'}</span>
              <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
            </button>
          </div>
        </div>
      )}

      {/* Detail Drawer / Modal */}
      {selectedRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{isAr ? 'تفاصيل السجل' : 'Record Detail'}</h3>
              <button type="button" onClick={() => setSelectedRow(null)} className="p-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {Object.entries(selectedRow).map(([k, v]) => (
                <div key={k} className="py-2 flex items-start justify-between gap-4">
                  <span className="font-mono text-slate-500">{k}</span>
                  <span className="text-end break-all text-slate-900 dark:text-slate-100">{String(v ?? 'null')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{isAr ? 'تعديل السجل' : 'Update Record'}</h3>
              <button type="button" onClick={() => setEditingRow(null)} className="p-2 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              {editableFields.map((f) => (
                <div key={f.key}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {isAr ? f.labelAr : f.labelEn}
                  </label>
                  {f.type === 'select' && f.options ? (
                    <select
                      value={editDraft[f.key] ?? ''}
                      onChange={(e) => setEditDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                      className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    >
                      {f.options.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={editDraft[f.key] ?? ''}
                      onChange={(e) => setEditDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                      className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingRow(null)} className="min-h-[44px] px-4 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="button" onClick={() => void handleSaveEdit()} className="min-h-[44px] px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer">
                {isAr ? 'حفظ' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="max-w-sm w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
              {isAr ? 'تأكيد حذف السجل' : 'Confirm Record Deletion'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isAr
                ? 'سيتم تنفيذ الحذف عبر واجهة SQLite المحمية وتسجيل العملية.'
                : 'This record will be removed or archived via the protected SQLite CRUD layer.'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteId(null)} className="min-h-[44px] px-4 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer">
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="button" onClick={() => void handleDelete(confirmDeleteId)} className="min-h-[44px] px-4 py-2 text-xs font-medium rounded-md bg-red-600 hover:bg-red-700 text-white cursor-pointer">
                {isAr ? 'تأكيد الحذف' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
