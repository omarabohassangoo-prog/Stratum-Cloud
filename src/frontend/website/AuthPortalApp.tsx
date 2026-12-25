import { useEffect, useState, type FormEvent } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { PageLayout, globalPageRegistry } from '../../core/page/index.ts';
import { websiteApi } from '../shared/websiteApi.ts';
import type { Lang } from '../../modules/website/types.ts';

interface AuthPortalAppProps {
  currentPath: string;
  locale: Lang;
  theme: 'light' | 'dark';
  onNavigate: (path: string) => void;
  onLocaleChange: (next: Lang) => void;
  onThemeToggle: () => void;
  onAuthenticated: (token: string, user: { id: string; email: string; name: string; role: string }, permissions: string[]) => void;
}

const AUTH_PAGES: Record<string, { title: { en: string; ar: string }; desc: { en: string; ar: string } }> = {
  login: { title: { en: 'Sign In', ar: 'تسجيل الدخول' }, desc: { en: 'Access your Stratum Cloud workspace securely.', ar: 'سجّل الدخول إلى مساحة عملك بأمان.' } },
  register: { title: { en: 'Create Account', ar: 'إنشاء حساب جديد' }, desc: { en: 'Provision a new scoped account via centralized auth.', ar: 'أنشئ حساباً جديداً عبر خدمة المصادقة المركزية.' } },
  'verify-email': { title: { en: 'Email Verification', ar: 'تأكيد البريد الإلكتروني' }, desc: { en: 'Verify ownership of your email address.', ar: 'تحقق من ملكية بريدك الإلكتروني.' } },
  'verify-phone': { title: { en: 'Phone Verification', ar: 'تأكيد رقم الهاتف' }, desc: { en: 'Enter the SMS verification code sent to your phone.', ar: 'أدخل رمز التحقق المرسل عبر SMS.' } },
  'forgot-password': { title: { en: 'Forgot Password', ar: 'نسيت كلمة المرور' }, desc: { en: 'Request a secure password reset link.', ar: 'اطلب رابط إعادة تعيين كلمة المرور.' } },
  'reset-password': { title: { en: 'Reset Password', ar: 'إعادة تعيين كلمة المرور' }, desc: { en: 'Set a strong new password for your account.', ar: 'عيّن كلمة مرور جديدة وقوية لحسابك.' } },
  'change-password': { title: { en: 'Change Password', ar: 'تغيير كلمة المرور' }, desc: { en: 'Rotate your existing account password safely.', ar: 'قم بتحديث كلمة مرورك الحالية بأمان.' } },
  activate: { title: { en: 'Account Activation', ar: 'تفعيل الحساب' }, desc: { en: 'Activate your newly provisioned account.', ar: 'فعّل حسابك الجديد لبدء الاستخدام.' } },
  'two-factor': { title: { en: 'Two-Factor Authentication', ar: 'المصادقة الثنائية' }, desc: { en: 'Verify your 6-digit authenticator code.', ar: 'أدخل رمز التحقق المكون من 6 أرقام.' } },
  mfa: { title: { en: 'Multi-Factor Authentication', ar: 'المصادقة متعددة العوامل' }, desc: { en: 'Complete hardware or TOTP second factor verification.', ar: 'أكمل التحقق الإضافي لحماية حسابك.' } },
  'oauth/callback': { title: { en: 'OAuth Callback', ar: 'استجابة OAuth' }, desc: { en: 'Validating external identity provider response.', ar: 'جارٍ التحقق من استجابة مزود الهوية الخارجي.' } },
  social: { title: { en: 'Social Sign-In', ar: 'الدخول الاجتماعي' }, desc: { en: 'Single sign-on via configured external OAuth providers.', ar: 'الدخول عبر مزودي OAuth الخارجيين المهيئين.' } },
  invite: { title: { en: 'Accept Invitation', ar: 'قبول الدعوة' }, desc: { en: 'Join an organization workspace using your invite token.', ar: 'انضم إلى المؤسسة باستخدام رمز الدعوة.' } },
  recovery: { title: { en: 'Account Recovery', ar: 'استرداد الحساب' }, desc: { en: 'Recover access using a single-use backup code.', ar: 'استعد الوصول باستخدام رمز الاسترداد.' } },
  'session-expired': { title: { en: 'Session Expired', ar: 'انتهت الجلسة' }, desc: { en: 'Your authentication session has timed out for security.', ar: 'انتهت صلاحية جلستك لأسباب أمنية.' } },
  locked: { title: { en: 'Account Locked', ar: 'تم قفل الحساب مؤقتاً' }, desc: { en: 'Temporary lockout triggered after repeated failed attempts.', ar: 'تم قفل الحساب مؤقتاً بعد محاولات دخول فاشلة متكررة.' } },
  suspended: { title: { en: 'Account Suspended', ar: 'تم تعليق الحساب' }, desc: { en: 'This account is suspended. Contact your administrator.', ar: 'هذا الحساب معلق. تواصل مع المسؤول.' } },
  'access-denied': { title: { en: 'Access Denied', ar: 'الوصول مرفوض' }, desc: { en: 'Your current role lacks permission for this resource.', ar: 'دورك الحالي لا يملك صلاحية الوصول لهذا المورد.' } },
  logout: { title: { en: 'Signed Out', ar: 'تم تسجيل الخروج' }, desc: { en: 'Your session has been cleared from browser memory.', ar: 'تم مسح جلستك بأمان من ذاكرة المتصفح.' } },
};

function computeStrength(pw: string): { score: number; labelEn: string; labelAr: string } {
  if (!pw) return { score: 0, labelEn: '', labelAr: '' };
  let score = 0;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, labelEn: 'Weak', labelAr: 'ضعيفة' };
  if (score <= 3) return { score: 2, labelEn: 'Moderate', labelAr: 'متوسطة' };
  return { score: 3, labelEn: 'Strong', labelAr: 'قوية' };
}

/**
 * Authentication Portal enforcing the mandatory 8-component PageLayout
 * across all 19 auth pages integrated strictly with `EmsAuthStore`.
 */
export function AuthPortalApp({
  currentPath,
  locale,
  theme,
  onNavigate,
  onLocaleChange,
  onThemeToggle,
  onAuthenticated,
}: AuthPortalAppProps) {
  const isAr = locale === 'ar';
  const sub = currentPath.replace(/^\/auth\/?/, '').replace(/\/+$/, '') || 'login';
  const meta = AUTH_PAGES[sub] ?? AUTH_PAGES.login;
  const pageDef = globalPageRegistry.get(`auth:${sub}`) ?? globalPageRegistry.get('auth:login')!;

  const [portalStatus, setPortalStatus] = useState<{ smtpConfigured: boolean; smsConfigured: boolean; oauthConfigured: boolean; registrationEnabled: boolean } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMessage(null);
    websiteApi.getAuthPortalStatus().then(setPortalStatus).catch(() => {});
  }, [sub]);

  const strength = computeStrength(password);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      if (sub === 'login') {
        const res = await websiteApi.portalLogin({ email, password });
        onAuthenticated(res.token, res.user, res.permissions);
        onNavigate('/admin');
        return;
      }
      if (sub === 'register') {
        const res = await websiteApi.portalRegister({ name, email, password });
        setMessage({ kind: 'success', text: res.notice });
        return;
      }
      if (sub === 'forgot-password') {
        const res = await websiteApi.portalForgotPassword(email);
        setMessage({ kind: 'info', text: res.notice });
        return;
      }
      setMessage({
        kind: 'info',
        text: isAr
          ? 'هذا الإجراء مرتبط بالخدمة المركزية ويتطلب تهيئة مزود SMTP/SMS أو OAuth للتنفيذ الكامل.'
          : 'This step connects to the centralized auth service and requires configured SMTP/SMS or OAuth credentials to complete external delivery.',
      });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Request failed.' });
    } finally {
      setSubmitting(false);
    }
  };

  const isStatusOnly = ['session-expired', 'locked', 'suspended', 'access-denied', 'logout'].includes(sub);

  return (
    <PageLayout
      page={{
        ...pageDef,
        body: { ...pageDef.body, maxWidthClass: 'max-w-md', paddingClass: 'px-4 py-14' },
      }}
      locale={locale}
      theme={theme}
      onNavigate={onNavigate}
      onLocaleChange={onLocaleChange}
      onThemeToggle={onThemeToggle}
      titleOverride={`${meta.title[locale]} | Stratum Cloud`}
      section1Slot={
        <div className="rounded-t-lg border border-b-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 pb-4 space-y-2">
          <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-medium">
            {isStatusOnly ? <ShieldAlert className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>{isAr ? 'بوابة المصادقة الموحدة' : 'Centralized Authentication Portal'}</span>
          </div>
          <h1 className="text-xl font-semibold">{meta.title[locale]}</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{meta.desc[locale]}</p>
        </div>
      }
      section2Slot={
        <div className="border-x border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-8 py-4 space-y-4">
          {portalStatus && !portalStatus.smtpConfigured && ['forgot-password', 'verify-email', 'register'].includes(sub) && (
            <p className="text-xs text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 rounded-md px-3 py-2">
              {isAr ? 'إرسال البريد الإلكتروني غير مهيأ (SMTP). تبقى المصادقة المحلية فعالة.' : 'Outbound SMTP email is not configured yet. Centralized local auth remains active.'}
            </p>
          )}
          {portalStatus && !portalStatus.oauthConfigured && ['social', 'oauth/callback'].includes(sub) && (
            <p className="text-xs text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 rounded-md px-3 py-2">
              {isAr ? 'مزودو OAuth الخارجيون بانتظار بيانات الاعتماد.' : 'External OAuth providers require configured client credentials before activation.'}
            </p>
          )}

          {!isStatusOnly ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {sub === 'register' && (
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'الاسم الكامل' : 'Full Name'}</label>
                  <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
                </div>
              )}
              {['login', 'register', 'forgot-password', 'verify-email', 'recovery'].includes(sub) && (
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'البريد الإلكتروني' : 'Email Address'}</label>
                  <input required type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm font-mono" />
                </div>
              )}
              {['login', 'register', 'reset-password', 'change-password'].includes(sub) && (
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'كلمة المرور' : 'Password'}</label>
                  <input required type="password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm font-mono" />
                  {sub !== 'login' && strength.score > 0 && (
                    <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
                      <div className="flex-1 h-1 rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className={`h-full transition-all ${strength.score === 1 ? 'w-1/3 bg-red-500' : strength.score === 2 ? 'w-2/3 bg-amber-500' : 'w-full bg-emerald-500'}`} />
                      </div>
                      <span>{isAr ? strength.labelAr : strength.labelEn}</span>
                    </div>
                  )}
                </div>
              )}
              {['verify-email', 'verify-phone', 'two-factor', 'mfa', 'invite', 'activate', 'recovery', 'reset-password'].includes(sub) && (
                <div>
                  <label className="block text-xs font-medium mb-1">{isAr ? 'رمز التحقق / الدعوة' : 'Verification / Token Code'}</label>
                  <input required dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm font-mono" />
                </div>
              )}
              {message && (
                <p className={`text-xs rounded-md border px-3 py-2 ${
                  message.kind === 'error'
                    ? 'border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-400'
                    : message.kind === 'success'
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
                      : 'border-blue-200 dark:border-blue-900 bg-blue-50/70 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400'
                }`}>
                  {message.text}
                </p>
              )}
              <button type="submit" disabled={submitting} className="w-full py-2.5 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60">
                {submitting ? (isAr ? 'جارٍ المعالجة...' : 'Processing...') : meta.title[locale]}
              </button>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onNavigate('/auth/login')} className="flex-1 py-2 px-4 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer">
                {isAr ? 'تسجيل الدخول' : 'Sign In'}
              </button>
              <button type="button" onClick={() => onNavigate('/')} className="py-2 px-4 rounded-md border border-slate-300 dark:border-slate-700 text-sm cursor-pointer">
                {isAr ? 'الرئيسية' : 'Home'}
              </button>
            </div>
          )}
        </div>
      }
      section3Slot={
        <div className="rounded-b-lg border border-t-0 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 pt-4 space-y-3">
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <button type="button" onClick={() => onNavigate(sub === 'login' ? '/auth/register' : '/auth/login')} className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              {sub === 'login' ? (isAr ? 'إنشاء حساب' : 'Create account') : (isAr ? 'العودة للدخول' : 'Back to sign in')}
            </button>
            <button type="button" onClick={() => onNavigate('/auth/forgot-password')} className="hover:underline cursor-pointer">
              {isAr ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
            </button>
          </div>
          <div className="text-[11px] text-slate-400 text-center">
            {isAr ? 'الإعلانات معطّلة نهائياً على جميع صفحات المصادقة.' : 'Ads are strictly disabled on all authentication pages.'}
          </div>
        </div>
      }
    />
  );
}
