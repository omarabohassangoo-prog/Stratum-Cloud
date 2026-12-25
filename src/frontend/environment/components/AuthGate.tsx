import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { PageLayout, globalPageRegistry } from '../../../core/page/index.ts';
import type { AuthStatusResponse, AuthUser, Locale, Permission, Theme } from '../types.ts';
import { emsApi } from '../services/emsApi.ts';
import { enterpriseApi } from '../services/enterpriseApi.ts';

interface AuthGateProps {
  status: AuthStatusResponse;
  locale: Locale;
  theme: Theme;
  t: Record<string, any>;
  onLocaleChange: (locale: Locale) => void;
  onThemeToggle: () => void;
  onAuthenticated: (token: string, user: AuthUser, permissions: Permission[], redirectPath?: string) => void;
}

/**
 * Admin Authentication Gate enforcing the mandatory 8-component PageLayout.
 */
export function AuthGate({
  status,
  locale,
  theme,
  t,
  onLocaleChange,
  onThemeToggle,
  onAuthenticated,
}: AuthGateProps) {
  const isSetup = status.setupRequired;
  const [email, setEmail] = useState('admin@cloud-platform.local');
  const [name, setName] = useState('Platform Administrator');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pageDef = globalPageRegistry.get('admin:auth-gate')!;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.length < 8) {
        setError(t.auth.passwordShort);
        return;
      }
      if (password !== confirmPassword) {
        setError(t.auth.passwordMismatch);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSetup) {
        const res = await emsApi.setupAdmin({ email, name, password });
        onAuthenticated(res.token, res.user, res.permissions, '/admin');
      } else {
        const res = await enterpriseApi.loginWithMfa({
          email,
          password,
          mfaCode: mfaCode.trim() || undefined,
        });
        onAuthenticated(res.token, res.user as AuthUser, res.permissions as Permission[], res.redirectPath);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageLayout
      page={{
        ...pageDef,
        body: { ...pageDef.body, maxWidthClass: 'max-w-md', paddingClass: 'px-4 py-14' },
      }}
      locale={locale}
      theme={theme}
      onLocaleChange={onLocaleChange}
      onThemeToggle={onThemeToggle}
      section1Slot={
        <div className="rounded-t-lg border border-b-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 pb-4">
          <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 mb-3">
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span className="text-xs font-medium">{t.appSubtitle}</span>
          </div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            {isSetup ? t.auth.setupTitle : t.auth.loginTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {isSetup ? t.auth.setupSubtitle : t.auth.loginSubtitle}
          </p>
        </div>
      }
      section2Slot={
        <div className="border-x border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 py-4">
          {status.envPasscodeConfigured && !isSetup && (
            <p className="mb-4 text-xs text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 rounded-md px-3 py-2">
              {t.auth.envPasscodeHint}
            </p>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            {isSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.auth.name}</label>
                <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.auth.email}</label>
              <input type="email" required dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.auth.password}</label>
              <input type="password" required dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono" />
            </div>
            {isSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">{t.auth.confirmPassword}</label>
                <input type="password" required dir="ltr" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono" />
              </div>
            )}
            {!isSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {locale === 'ar' ? 'رمز المصادقة الثنائية TOTP (إن وُجد)' : 'TOTP MFA Code (if enabled)'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={12}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="6-digit or backup code"
                  className="w-full min-h-[44px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 font-mono"
                />
              </div>
            )}
            {error && (
              <p className="text-xs text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 rounded-md px-3 py-2">{error}</p>
            )}
            <button type="submit" disabled={submitting} className="w-full min-h-[44px] py-2.5 px-4 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer">
              {isSetup ? t.auth.createAdmin : t.auth.signIn}
            </button>
          </form>
        </div>
      }
      section3Slot={
        <div className="rounded-b-lg border border-t-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 py-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums flex items-center gap-2 flex-wrap">
          <span>{t.auth.summaryLabel}:</span>
          <span className="font-medium text-slate-900 dark:text-slate-200">{status.summary.totalServices} {t.auth.categories}</span>
          <span aria-hidden="true">·</span>
          <span className="font-medium text-slate-900 dark:text-slate-200">{status.summary.totalVariables} {t.auth.variables}</span>
          <span aria-hidden="true">·</span>
          <span>{status.summary.environment}</span>
        </div>
      }
    />
  );
}
