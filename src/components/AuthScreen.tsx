import { useState, type FormEvent } from 'react';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { Globe, Lock, Mail, User, ArrowRight } from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';
import { t, type Lang } from '../i18n.ts';

interface AuthScreenProps {
  lang: Lang;
  onToggleLang: () => void;
}

export function AuthScreen({ lang, onToggleLang }: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset' | 'setPassword'>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accountExists, setAccountExists] = useState(false);

  const checkPendingUser = async (targetEmail: string) => {
    const clean = targetEmail.trim().toLowerCase();
    if (!clean || !clean.includes('@')) return false;
    try {
      const resp = await fetch(`/api/auth/check-user?email=${encodeURIComponent(clean)}`);
      if (!resp.ok) return false;
      const data = (await resp.json()) as {
        exists?: boolean;
        mustSetPassword?: boolean;
        displayName?: string;
      };
      if (data.mustSetPassword) {
        if (data.displayName) setDisplayName(data.displayName);
        setMode('setPassword');
        setAccountExists(false);
        setError('');
        setNotice('');
        return true;
      }
    } catch {
      // Non-fatal; continue standard auth flow
    }
    return false;
  };

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendReset = async () => {
    const target = email.trim();
    if (!target) return;
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, target);
      setNotice(t(lang, 'resetSent'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'signin') {
        const needsSetup = await checkPendingUser(email);
        if (needsSetup) {
          setLoading(false);
          return;
        }
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (mode === 'setPassword') {
        if (password !== confirmPassword) {
          setError(t(lang, 'passwordsDoNotMatch'));
          setLoading(false);
          return;
        }
        try {
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
          if (displayName.trim()) {
            await updateProfile(cred.user, { displayName: displayName.trim() });
          }
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === 'auth/email-already-in-use') {
            try {
              await signInWithEmailAndPassword(auth, email.trim(), password);
              return;
            } catch {
              setAccountExists(true);
              setError(t(lang, 'emailAlreadyExists'));
              return;
            }
          }
          throw err;
        }
      } else if (mode === 'signup') {
        try {
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
          if (displayName.trim()) {
            await updateProfile(cred.user, { displayName: displayName.trim() });
          }
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === 'auth/email-already-in-use') {
            setAccountExists(true);
            setError(t(lang, 'emailAlreadyExists'));
            return;
          }
          throw err;
        }
      } else {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice(t(lang, 'resetSent'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] flex flex-col lg:flex-row">
      {/* Brand Side Panel */}
      <div className="hidden lg:flex lg:w-1/2 bg-[#0F766E] text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="flex items-center gap-3 z-10">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center font-semibold text-lg">
            H
          </div>
          <span className="text-xl font-semibold tracking-tight">{t(lang, 'appTitle')}</span>
        </div>

        <div className="max-w-md space-y-5 z-10">
          <h1 className="text-4xl font-semibold leading-tight text-balance">
            {lang === 'ar'
              ? 'بوابة موحدة لإدارة الموارد البشرية والهوية الرقمية'
              : 'One identity hub for your entire HRIS suite.'}
          </h1>
          <p className="text-teal-100 text-base leading-relaxed">
            {lang === 'ar'
              ? 'إدارة مركزية للموظفين والصلاحيات والهيكل التنظيمي مع تسجيل دخول موحد لـ 16 وحدة متخصصة.'
              : 'Centralized employee master data, role-based access control, organization structure, and single sign-on across 16 specialized HR modules.'}
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-teal-100/90 z-10">
          <span>{lang === 'ar' ? 'تسجيل دخول موحد SSO' : 'Single Sign-On'}</span>
          <span aria-hidden="true">·</span>
          <span>{lang === 'ar' ? 'عربي / إنجليزي' : 'Bilingual EN / AR'}</span>
          <span aria-hidden="true">·</span>
          <span>{lang === 'ar' ? 'صلاحيات متعددة المستويات' : 'Role Matrix RBAC'}</span>
        </div>

        <div
          aria-hidden="true"
          className="absolute -bottom-24 -end-24 w-96 h-96 rounded-full bg-white/5 border border-white/10"
        />
        <div
          aria-hidden="true"
          className="absolute top-20 -end-16 w-56 h-56 rounded-full bg-white/5"
        />
      </div>

      {/* Form Panel */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-8 h-8 rounded-lg bg-[#0F766E] text-white flex items-center justify-center font-semibold text-sm">
              H
            </div>
            <span className="font-semibold text-[#0F172A]">{t(lang, 'appTitle')}</span>
          </div>
          <div className="ms-auto">
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-[#0F766E]" />
              {lang === 'en' ? 'العربية' : 'English'}
            </button>
          </div>
        </div>

        <div className="w-full max-w-sm mx-auto my-auto py-8">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold text-[#0F172A] tracking-tight">
                {mode === 'setPassword' ? t(lang, 'setPasswordTitle') : t(lang, 'signInTitle')}
              </h2>
              <p className="text-sm text-[#64748B]">
                {mode === 'setPassword'
                  ? t(lang, 'setPasswordSubtitle')
                  : t(lang, 'signInSubtitle')}
              </p>
            </div>

            {mode !== 'reset' && mode !== 'setPassword' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 bg-white border border-[#E2E8F0] rounded-lg text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors disabled:opacity-60 min-h-[44px]"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{t(lang, 'continueWithGoogle')}</span>
                </button>

                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-[#E2E8F0]" />
                  <span className="shrink mx-3 text-xs text-[#64748B]">{t(lang, 'orDivider')}</span>
                  <div className="flex-grow border-t border-[#E2E8F0]" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#0F172A]">
                    {lang === 'ar' ? 'الاسم الكامل' : 'Full name'}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      className="w-full ps-9 pe-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:border-[#0F766E] min-h-[44px]"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#0F172A]">
                  {t(lang, 'email')}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={(e) => {
                      if (mode === 'signin') void checkPendingUser(e.target.value);
                    }}
                    readOnly={mode === 'setPassword'}
                    required
                    autoComplete="email"
                    className="w-full ps-9 pe-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:border-[#0F766E] min-h-[44px] read-only:bg-[#F8FAFC]"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#0F172A]">
                    {t(lang, 'password')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={mode !== 'signin'}
                      minLength={6}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      className="w-full ps-9 pe-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:border-[#0F766E] min-h-[44px]"
                    />
                  </div>
                </div>
              )}

              {mode === 'setPassword' && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-[#0F172A]">
                    {t(lang, 'confirmPassword')}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      className="w-full ps-9 pe-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg bg-white text-[#0F172A] focus:border-[#0F766E] min-h-[44px]"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div role="alert" className="text-xs text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-3 py-2 space-y-2.5">
                  <p>{error}</p>
                  {accountExists && (
                    <div className="flex flex-col gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={handleGoogle}
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-white border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors disabled:opacity-60"
                      >
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                          />
                        </svg>
                        <span>{t(lang, 'continueWithGoogle')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSendReset}
                        disabled={loading}
                        className="w-full px-3 py-2 bg-white border border-red-200 rounded-lg text-xs font-medium text-[#0F766E] hover:bg-teal-50 transition-colors disabled:opacity-60"
                      >
                        {t(lang, 'sendResetEmail')}
                      </button>
                    </div>
                  )}
                </div>
              )}
              {notice && (
                <div role="status" className="text-xs text-[#115E59] bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] transition-colors disabled:opacity-60 min-h-[44px]"
              >
                <span>
                  {loading
                    ? t(lang, 'loading')
                    : mode === 'setPassword'
                    ? t(lang, 'savePasswordAndSignIn')
                    : mode === 'signin'
                    ? t(lang, 'signIn')
                    : mode === 'signup'
                    ? t(lang, 'createAccount')
                    : t(lang, 'resetPassword')}
                </span>
                {!loading && <ArrowRight className="w-4 h-4 rtl:rotate-180" />}
              </button>
            </form>

            <div className="flex items-center justify-between text-xs text-[#64748B] pt-1">
              {mode === 'signin' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setAccountExists(false);
                      setError('');
                      setNotice('');
                    }}
                    className="hover:text-[#0F766E]"
                  >
                    {t(lang, 'forgotPassword')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setAccountExists(false);
                      setError('');
                      setNotice('');
                    }}
                    className="font-medium text-[#0F766E] hover:underline"
                  >
                    {t(lang, 'createAccount')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setAccountExists(false);
                    setError('');
                    setNotice('');
                    setConfirmPassword('');
                  }}
                  className="font-medium text-[#0F766E] hover:underline mx-auto"
                >
                  {t(lang, 'signIn')}
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-[#64748B]">
          HR Main · {t(lang, 'appSubtitle')}
        </p>
      </div>
    </div>
  );
}
