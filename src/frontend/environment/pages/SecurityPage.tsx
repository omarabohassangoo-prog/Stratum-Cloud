import { useEffect, useState, type FormEvent } from 'react';
import { ArchiveRestore, KeyRound, Plus, RotateCw, Shield } from 'lucide-react';
import type { BackupMetadata, Locale, SecretAuditEntry } from '../types.ts';
import { ConfirmationDialog } from '../components/SharedWidgets.tsx';
import { emsApi } from '../services/emsApi.ts';

interface SecurityPageProps {
  secrets: SecretAuditEntry[];
  backups: BackupMetadata[];
  roleMatrix: Record<string, string[]>;
  locale: Locale;
  t: Record<string, any>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, kind?: 'success' | 'error') => void;
}

export function SecurityPage({
  secrets,
  backups,
  roleMatrix,
  locale,
  t,
  onRefresh,
  onNotify,
}: SecurityPageProps) {
  const [rotateKey, setRotateKey] = useState<string | null>(null);
  const [restoreBackupId, setRestoreBackupId] = useState<string | null>(null);
  const [users, setUsers] = useState<Array<{ id: string; email: string; name: string; role: string; createdAt: string }>>([]);
  const [showAddUser, setShowAddUser] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [userRole, setUserRole] = useState('operator');
  const [userPassword, setUserPassword] = useState('');

  useEffect(() => {
    emsApi.getUsers().then((r) => setUsers(r.users)).catch(() => {});
  }, []);

  const handleRotate = async () => {
    if (!rotateKey) return;
    try {
      const res = await emsApi.rotateSecret(rotateKey);
      if (!res.success) onNotify(res.error || 'Rotation failed.', 'error');
      else {
        onNotify(`Rotated ${rotateKey} safely.`);
        await onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rotation failed.', 'error');
    } finally {
      setRotateKey(null);
    }
  };

  const handleCreateBackup = async () => {
    try {
      await emsApi.createBackup('Manual security console backup');
      onNotify('Created encrypted backup.');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup failed.', 'error');
    }
  };

  const handleRestore = async () => {
    if (!restoreBackupId) return;
    try {
      const res = await emsApi.rollbackBackup(restoreBackupId, `Manual restore of ${restoreBackupId}`);
      if (!res.success) onNotify(res.error || 'Restore failed.', 'error');
      else {
        onNotify(`Restored backup ${restoreBackupId}.`);
        await onRefresh();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setRestoreBackupId(null);
    }
  };

  const handleAddUser = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await emsApi.createUser({ email: userEmail, name: userName, role: userRole, password: userPassword });
      onNotify(`Created account ${userEmail} (${userRole}).`);
      setShowAddUser(false);
      setUserEmail('');
      setUserName('');
      setUserPassword('');
      const updated = await emsApi.getUsers();
      setUsers(updated.users);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create account.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t.security.title}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{t.security.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={handleCreateBackup}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shrink-0"
        >
          <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
          {t.header.backup}
        </button>
      </div>

      {/* Secrets inventory */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <KeyRound className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>{t.security.title}</span>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{secrets.length} keys</span>
        </div>
        <div className="overflow-x-auto ems-scroll max-h-80">
          <table className="w-full text-start border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.key}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.variables.value}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.security.strength}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.security.expiration}</th>
                <th className="py-2.5 px-4 text-start font-medium">{t.security.exposure}</th>
                <th className="py-2.5 px-4 text-end font-medium">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {secrets.map((s) => (
                <tr key={s.key}>
                  <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap" dir="ltr">{s.key}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap" dir="ltr">{s.isSet ? s.maskedValue : 'unset'}</td>
                  <td className={`py-2.5 px-4 whitespace-nowrap ${
                    s.strength === 'strong'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : s.strength === 'weak'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-slate-500'
                  }`}>
                    {s.strength}
                  </td>
                  <td className="py-2.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                    {s.isSet ? `${s.expiresInDays}d` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                    {s.exposureFindings.length > 0 ? (
                      <span className="text-red-700 dark:text-red-400">{s.exposureFindings.join('; ')}</span>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-400">{t.security.clean}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-end whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setRotateKey(s.key)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" aria-hidden="true" />
                      {t.security.rotate}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Backups & Accounts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.security.backupsTitle}</h3>
            <span className="text-xs text-slate-500 tabular-nums">{backups.length}</span>
          </div>
          {backups.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 text-center">{t.common.noResults}</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto ems-scroll">
              {backups.map((b) => (
                <div key={b.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">{b.id}</p>
                    <p className="text-slate-500 truncate">
                      {new Date(b.createdAt).toLocaleString(locale === 'ar' ? 'ar' : 'en')} · {b.reason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRestoreBackupId(b.id)}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    {t.security.restore}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.security.usersTitle}</h3>
            <button
              type="button"
              onClick={() => setShowAddUser(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              {t.security.addUser}
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">Authenticated via EMS_ADMIN_PASSCODE override</div>
            ) : (
              users.map((u) => (
                <div key={u.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{u.name}</p>
                    <p className="font-mono text-slate-500">{u.email}</p>
                  </div>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{u.role}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* RBAC Matrix */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <Shield className="w-4 h-4 text-slate-500" aria-hidden="true" />
          <span>{t.security.rbacTitle}</span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {Object.entries(roleMatrix).map(([role, perms]) => (
            <div key={role} className="px-5 py-3 flex flex-col sm:flex-row sm:items-start gap-2">
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-36 shrink-0">{role}</span>
              <span className="font-mono text-slate-500 dark:text-slate-400 leading-relaxed" dir="ltr">
                {perms.join(' · ')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Add User Modal */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleAddUser} className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{t.security.addUser}</h3>
            <input type="text" required placeholder={t.auth.name} value={userName} onChange={(e) => setUserName(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            <input type="email" required dir="ltr" placeholder={t.auth.email} value={userEmail} onChange={(e) => setUserEmail(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            <select value={userRole} onChange={(e) => setUserRole(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="admin">admin</option>
              <option value="operator">operator</option>
              <option value="auditor">auditor</option>
              <option value="viewer">viewer</option>
            </select>
            <input type="password" required minLength={8} dir="ltr" placeholder={t.auth.password} value={userPassword} onChange={(e) => setUserPassword(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddUser(false)} className="px-4 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer">{t.common.cancel}</button>
              <button type="submit" className="px-4 py-2 text-xs rounded-md bg-blue-600 text-white cursor-pointer">{t.common.save}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(rotateKey)}
        title={`${t.security.rotateConfirmTitle}: ${rotateKey ?? ''}`}
        description={t.security.rotateConfirmBody}
        confirmLabel={t.security.rotate}
        cancelLabel={t.common.cancel}
        onConfirm={handleRotate}
        onCancel={() => setRotateKey(null)}
      />

      <ConfirmationDialog
        open={Boolean(restoreBackupId)}
        title={t.history.rollbackConfirmTitle}
        description={t.history.rollbackConfirmBody}
        confirmLabel={t.security.restore}
        cancelLabel={t.common.cancel}
        destructive
        onConfirm={handleRestore}
        onCancel={() => setRestoreBackupId(null)}
      />
    </div>
  );
}
