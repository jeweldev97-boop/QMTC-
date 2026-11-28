import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Loader2,
  LogOut,
  Mail,
  Moon,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import firebaseConfig from '../../firebase-applet-config.json';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppBranding, Language } from '../types/mtc';

interface LoginViewProps {
  lang: Language;
  onToggleLanguage: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  appBranding: AppBranding;
}

const HERO_IMAGE_PATH = '/assets/aistudio/IMG-20261127-WA0004_45be567a.jpg';

export function LoginView({
  lang,
  onToggleLanguage,
  darkMode,
  onToggleDarkMode,
  appBranding,
}: LoginViewProps) {
  const {
    firebaseUser,
    authStatus,
    authError,
    accessRequest,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshVerificationStatus,
    requestAccess,
    logout,
    clearAuthError,
  } = useAuth();

  const [emailMode, setEmailMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [requestNote, setRequestNote] = useState('');
  const [requestSentMsg, setRequestSentMsg] = useState('');
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [resetSentMsg, setResetSentMsg] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);

  const currentHost =
    typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '';
  const isUnauthorizedDomainError = authError.includes('unauthorized-domain');
  const authorizedDomainsConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const handleCopyHost = () => {
    if (!currentHost || !navigator.clipboard) return;
    void navigator.clipboard.writeText(currentHost).then(() => {
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    });
  };

  const brandTitle = appBranding.appName.trim() || 'GPH Ispat QC';
  const darkLogo = appBranding.appLogoDark;
  const lightLogo = appBranding.appLogo;

  const switchMode = (nextMode: 'signin' | 'signup' | 'reset') => {
    setEmailMode(nextMode);
    clearAuthError();
    setResetSentMsg('');
  };

  const handleGoogleLogin = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch {
      // handled in authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    if (emailMode !== 'reset' && !password) return;

    setSubmitting(true);
    setResetSentMsg('');
    try {
      if (emailMode === 'signin') {
        await signInWithEmail(email, password);
      } else if (emailMode === 'signup') {
        await signUpWithEmail(email, password, displayName);
      } else {
        await sendPasswordReset(email);
        setResetSentMsg(
          lang === 'en'
            ? 'Password reset link sent. Please check your email inbox or spam folder.'
            : 'পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। আপনার ইমেইলের ইনবক্স বা স্প্যাম ফোল্ডার চেক করুন।'
        );
      }
    } catch {
      // handled in authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendAccessRequest = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setRequestSentMsg('');
    try {
      await requestAccess(requestNote);
      setRequestSentMsg(
        lang === 'en'
          ? 'Access request sent to Admin. Once approved, this page will unlock automatically.'
          : 'এডমিনের কাছে এক্সেস রিকোয়েস্ট পাঠানো হয়েছে। এডমিন অ্যাপ্রুভ করলেই স্বয়ংক্রিয়ভাবে প্রবেশ করতে পারবেন।'
      );
    } catch {
      // handled in authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerify = async () => {
    setSubmitting(true);
    setVerifyFeedback('');
    try {
      await resendVerificationEmail();
      setVerifyFeedback(
        lang === 'en'
          ? 'Verification link sent. Please check your inbox or spam folder.'
          : 'ভেরিফিকেশন লিংক পাঠানো হয়েছে। ইমেইলের ইনবক্স বা স্প্যাম ফোল্ডার চেক করুন।'
      );
    } catch {
      // handled in authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshVerify = async () => {
    setSubmitting(true);
    setVerifyFeedback('');
    try {
      await refreshVerificationStatus();
      if (firebaseUser && !firebaseUser.emailVerified) {
        setVerifyFeedback(
          lang === 'en'
            ? 'Email is not verified yet. Please click the link inside your email first.'
            : 'ইমেইল এখনো ভেরিফাই হয়নি। অনুগ্রহ করে ইমেইলে পাঠানো লিংকে আগে ক্লিক করুন।'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderBrandLockup = () => {
    if (darkLogo) {
      return (
        <img
          src={darkLogo}
          alt={brandTitle}
          referrerPolicy="no-referrer"
          className="h-11 sm:h-12 w-auto max-w-[210px] object-contain"
        />
      );
    }
    if (lightLogo) {
      return (
        <div className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-xl bg-white/95 shadow-sm">
          <img
            src={lightLogo}
            alt={brandTitle}
            referrerPolicy="no-referrer"
            className="h-9 sm:h-10 w-auto max-w-[190px] object-contain"
          />
        </div>
      );
    }
    return (
      <div className="flex items-center justify-center gap-2.5">
        <img
          src="/app-icon.png"
          alt={brandTitle}
          className="w-10 h-10 object-contain shrink-0"
        />
        <span className="text-xl font-bold tracking-tight text-white">{brandTitle}</span>
      </div>
    );
  };

  const getHeaderCopy = () => {
    if (emailMode === 'signup') {
      return {
        title: lang === 'en' ? 'Create Account' : 'নতুন অ্যাকাউন্ট তৈরি',
        subtitle:
          lang === 'en'
            ? 'Set a password for your approved email'
            : 'অনুমোদিত ইমেইলের জন্য পাসওয়ার্ড সেট করুন',
      };
    }
    if (emailMode === 'reset') {
      return {
        title: lang === 'en' ? 'Reset Password' : 'পাসওয়ার্ড রিসেট',
        subtitle:
          lang === 'en'
            ? 'Enter your email to receive a reset link'
            : 'রিসেট লিংক পেতে আপনার ইমেইল দিন',
      };
    }
    return {
      title: lang === 'en' ? 'Welcome' : 'স্বাগতম',
      subtitle:
        lang === 'en'
          ? 'Sign in to Authorized QC & MTC Portal'
          : 'আপনার অনুমোদিত অ্যাকাউন্টে লগইন করুন',
    };
  };

  const headerCopy = getHeaderCopy();

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-slate-950 text-white flex flex-col">
      {/* Full-Bleed Steel Rebar & Certified Quality Backdrop */}
      <div className="fixed inset-0 pointer-events-none select-none overflow-hidden bg-slate-950">
        {!heroImgFailed ? (
          <>
            {/* Mobile ambient blurred continuation below the crisp top rebar showcase */}
            <img
              src={HERO_IMAGE_PATH}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="lg:hidden absolute inset-0 w-full h-full object-cover object-center scale-110 blur-2xl opacity-55"
            />
            <div
              className="lg:hidden absolute inset-0 bg-gradient-to-b from-slate-950/15 via-slate-950/65 to-slate-950/92"
              aria-hidden="true"
            />

            {/* Mobile Option 1: Crisp upper ~25-30% showcase preserving all rebar heads & CERTIFIED QUALITY seal */}
            <div className="lg:hidden relative w-full aspect-video max-h-[34vh] overflow-hidden">
              <img
                src={HERO_IMAGE_PATH}
                alt="GPH Ispat Certified Quality Steel Rebars 6mm to 50mm"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover object-center"
              />
              <div
                className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-transparent"
                aria-hidden="true"
              />
            </div>

            {/* Desktop: Full-bleed edge-to-edge rebar showcase with soft left contrast vignette */}
            <img
              src={HERO_IMAGE_PATH}
              alt="GPH Ispat Certified Quality Steel Rebars 6mm to 50mm"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="hidden lg:block w-full h-full object-cover object-center"
            />
            <div
              className="hidden lg:block absolute inset-0 bg-gradient-to-r from-slate-950/70 via-slate-950/20 to-transparent"
              aria-hidden="true"
            />
            <div
              className="hidden lg:block absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/70 to-transparent"
              aria-hidden="true"
            />
          </>
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-blue-950 to-slate-950" />
        )}
      </div>

      {/* Top-Left Utility Controls (keeps Top-Right CERTIFIED QUALITY seal 100% clear) */}
      <div className="relative z-20 flex items-center justify-between px-4 pt-3.5 sm:px-6 sm:pt-5 lg:px-14 xl:px-20">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-white/20 bg-slate-950/45 hover:bg-slate-950/70 backdrop-blur-md text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-xl border border-white/20 bg-slate-950/45 hover:bg-slate-950/70 backdrop-blur-md text-white transition-colors shrink-0"
            aria-label={darkMode ? 'Light mode' : 'Dark mode'}
            title={
              darkMode
                ? lang === 'en'
                  ? 'Switch app to Light theme'
                  : 'অ্যাপে লাইট থিম চালু করুন'
                : lang === 'en'
                ? 'Switch app to Dark theme'
                : 'অ্যাপে ডার্ক থিম চালু করুন'
            }
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <PWAInstallButton lang={lang} variant="header" />
        </div>
      </div>

      {/* Main Content Area: Option 1 on Mobile (starts below ~25-30% photo focal area), Left Glass Box on Desktop */}
      <main className="relative z-10 flex-1 flex flex-col justify-start lg:justify-center px-4 sm:px-6 lg:px-14 xl:px-20 pt-[18vh] sm:pt-[22vh] lg:pt-4 pb-8">
        <div className="w-full max-w-[410px] mx-auto lg:mx-0">
          {/* Frosted Glass Card */}
          <div className="rounded-2xl border border-white/22 bg-slate-950/58 backdrop-blur-xl shadow-[0_24px_64px_rgba(2,6,23,0.75)] ring-1 ring-inset ring-white/10 p-6 sm:p-7 space-y-5">
            {/* Brand Lockup + Welcome Header */}
            <div className="flex flex-col items-center text-center space-y-2.5">
              {renderBrandLockup()}

              {authStatus === 'signed_out' || authStatus === 'error' ? (
                <div className="space-y-0.5">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    {headerCopy.title}
                  </h1>
                  <p className="text-xs text-slate-200/85">{headerCopy.subtitle}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-200/80">
                  {lang === 'en'
                    ? 'Authorized QC & MTC Portal'
                    : 'অনুমোদিত কোয়ালিটি কন্ট্রোল ও এমটিসি পোর্টাল'}
                </p>
              )}
            </div>

            {/* Loading / Checking State */}
            {(authStatus === 'loading' || authStatus === 'checking') && (
              <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
                <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
                <p className="text-sm font-medium text-slate-100">
                  {lang === 'en'
                    ? 'Verifying account authorization...'
                    : 'অ্যাকাউন্ট অনুমোদন যাচাই করা হচ্ছে...'}
                </p>
              </div>
            )}

            {/* Signed Out — Glass Login Controls */}
            {(authStatus === 'signed_out' || authStatus === 'error') && (
              <div className="space-y-4">
                {authError && (
                  <div className="p-3 rounded-xl border border-red-400/40 bg-red-500/15 text-xs text-red-100 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-300" />
                      <span className="leading-relaxed">{authError}</span>
                    </div>
                    {isUnauthorizedDomainError && currentHost && (
                      <div className="pt-2 border-t border-red-400/25 space-y-2 text-[11px] text-red-50/90">
                        <p className="leading-relaxed">
                          {lang === 'en'
                            ? 'Copy this domain and add it in Firebase Console → Authentication → Settings → Authorized domains:'
                            : 'নিচের ডোমেইনটি কপি করে Firebase Console → Authentication → Settings → Authorized domains-এ Add করুন:'}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <code className="flex-1 min-w-0 truncate px-2 py-1 rounded-lg bg-slate-950/60 border border-white/15 font-mono-num text-[11px] text-sky-200">
                            {currentHost}
                          </code>
                          <button
                            type="button"
                            onClick={handleCopyHost}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-medium transition-colors"
                          >
                            {copiedHost ? (
                              <Check className="w-3 h-3 text-emerald-300" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedHost ? (lang === 'en' ? 'Copied' : 'কপি হয়েছে') : (lang === 'en' ? 'Copy' : 'কপি')}</span>
                          </button>
                        </div>
                        <a
                          href={authorizedDomainsConsoleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 underline underline-offset-2 font-medium"
                        >
                          <span>
                            {lang === 'en'
                              ? 'Open Firebase Authorized Domains'
                              : 'Firebase Authorized Domains খুলুন'}
                          </span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {resetSentMsg && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-xs text-emerald-100">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
                    <span className="leading-relaxed">{resetSentMsg}</span>
                  </div>
                )}

                {emailMode === 'signin' && (
                  <>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleGoogleLogin()}
                      className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-white/95 hover:bg-white text-sm font-semibold text-slate-900 shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin text-slate-700" />
                      ) : (
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                          />
                        </svg>
                      )}
                      <span>
                        {lang === 'en' ? 'Continue with Google' : 'Google দিয়ে লগইন করুন'}
                      </span>
                    </button>

                    <div className="relative flex items-center py-0.5">
                      <div className="flex-grow border-t border-white/15" />
                      <span className="px-3 text-[11px] font-medium text-slate-300/75 whitespace-nowrap">
                        {lang === 'en' ? 'or sign in with email' : 'অথবা ইমেইল দিয়ে লগইন'}
                      </span>
                      <div className="flex-grow border-t border-white/15" />
                    </div>
                  </>
                )}

                <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                  {emailMode === 'signup' && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-slate-200">
                        {lang === 'en' ? 'Full Name' : 'আপনার নাম'}
                      </span>
                      <div className="relative">
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder={
                            lang === 'en' ? 'e.g. Md. Rahim (QC)' : 'যেমন: মোঃ রহিম (QC)'
                          }
                          className="w-full min-h-[44px] pl-3.5 pr-10 py-2 text-sm rounded-xl border border-white/25 bg-white/10 text-white placeholder:text-slate-300/60 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25 transition-colors"
                        />
                        <UserIcon className="w-4 h-4 text-slate-300/75 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </label>
                  )}

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-200">
                      {lang === 'en' ? 'Authorized Email' : 'অনুমোদিত ইমেইল'}
                    </span>
                    <div className="relative">
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full min-h-[44px] pl-3.5 pr-10 py-2 text-sm rounded-xl border border-cyan-400/45 bg-white/10 text-white placeholder:text-slate-300/60 focus:outline-none focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/30 transition-colors"
                      />
                      <Mail className="w-4 h-4 text-slate-300/80 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </label>

                  {emailMode !== 'reset' && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-slate-200">
                        {lang === 'en' ? 'Password' : 'পাসওয়ার্ড'}
                      </span>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete={
                            emailMode === 'signin' ? 'current-password' : 'new-password'
                          }
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••"
                          className="w-full min-h-[44px] pl-3.5 pr-11 py-2 text-sm rounded-xl border border-amber-300/40 bg-white/10 text-white placeholder:text-slate-300/60 focus:outline-none focus:border-amber-300 focus:ring-2 focus:ring-amber-300/25 transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-300/80 hover:text-white transition-colors"
                          aria-label="Toggle password visibility"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <KeyRound className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-blue-700 hover:from-sky-400 hover:via-blue-500 hover:to-blue-600 disabled:opacity-60 text-white shadow-lg shadow-blue-950/50 transition-all active:scale-[0.99] whitespace-nowrap"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    <span>
                      {emailMode === 'signin'
                        ? lang === 'en'
                          ? 'Sign In'
                          : 'লগইন করুন'
                        : emailMode === 'signup'
                        ? lang === 'en'
                          ? 'Create Account & Verify'
                          : 'অ্যাকাউন্ট তৈরি ও ভেরিফাই'
                        : lang === 'en'
                        ? 'Send Reset Link'
                        : 'রিসেট লিংক পাঠান'}
                    </span>
                  </button>
                </form>

                {/* Clean Text Action Links (matching reference glass mockup) */}
                <div className="pt-1 flex flex-col items-center gap-1.5 text-center">
                  {emailMode === 'signin' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="min-h-[36px] px-2 text-xs text-slate-200/85 hover:text-white underline-offset-4 hover:underline transition-colors"
                      >
                        {lang === 'en' ? 'Forgot Password?' : 'পাসওয়ার্ড ভুলে গেছেন?'}
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="min-h-[36px] px-2 text-xs font-medium text-sky-300 hover:text-sky-200 underline-offset-4 hover:underline transition-colors"
                      >
                        {lang === 'en'
                          ? 'First-Time Login? Create Account'
                          : 'প্রথমবার লগইন? নতুন অ্যাকাউন্ট তৈরি করুন'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-medium text-sky-300 hover:text-sky-200 transition-colors"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'en' ? 'Back to Sign In' : 'লগইন পেইজে ফিরে যান'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Email Verification Pending */}
            {authStatus === 'email_unverified' && firebaseUser && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-3.5 rounded-xl border border-amber-400/40 bg-amber-500/15">
                  <Mail className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-sm font-bold text-white">
                      {lang === 'en' ? 'Verify Your Email Address' : 'ইমেইল ভেরিফাই করুন'}
                    </h2>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {lang === 'en'
                        ? 'A verification link has been sent to:'
                        : 'নিচের ইমেইলে একটি ভেরিফিকেশন লিংক পাঠানো হয়েছে:'}
                    </p>
                    <p className="text-xs font-mono-num font-semibold text-amber-200 truncate">
                      {firebaseUser.email}
                    </p>
                  </div>
                </div>

                {(verifyFeedback || authError) && (
                  <p className="text-xs text-sky-100 bg-sky-500/15 border border-sky-400/40 rounded-xl px-3 py-2">
                    {verifyFeedback || authError}
                  </p>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRefreshVerify()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-gradient-to-r from-sky-500 to-blue-700 hover:from-sky-400 hover:to-blue-600 text-white shadow-lg shadow-blue-950/40 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>
                      {lang === 'en' ? "I've Verified — Continue" : 'ভেরিফাই করেছি — প্রবেশ করুন'}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleResendVerify()}
                      className="min-h-[40px] px-3 py-2 text-xs font-medium rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors whitespace-nowrap"
                    >
                      {lang === 'en' ? 'Resend Link' : 'লিংক পুনরায় পাঠান'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{lang === 'en' ? 'Sign Out' : 'সাইন আউট'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Access Denied — Not in Admin Allowlist or Disabled */}
            {(authStatus === 'unauthorized' || authStatus === 'disabled') && firebaseUser && (
              <div className="space-y-4">
                <div className="flex items-start gap-3 p-4 rounded-xl border border-red-400/40 bg-red-500/15">
                  <ShieldAlert className="w-5 h-5 text-red-300 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-sm font-bold text-white">
                      {authStatus === 'disabled'
                        ? lang === 'en'
                          ? 'Account Access Disabled'
                          : 'আপনার এক্সেস বন্ধ করা হয়েছে'
                        : lang === 'en'
                        ? 'Access Denied — Admin Approval Required'
                        : 'প্রবেশ নিষেধ — এডমিনের অনুমতি নেই'}
                    </h2>
                    <p className="text-xs text-red-100/90 leading-relaxed">
                      {authStatus === 'disabled'
                        ? lang === 'en'
                          ? 'Your account is currently disabled by the Administrator. Please contact QC Admin to restore access.'
                          : 'আপনার অ্যাকাউন্টের এক্সেস বর্তমানে এডমিন কর্তৃক বন্ধ রাখা হয়েছে। পুনরায় চালুর জন্য এডমিনের সাথে যোগাযোগ করুন।'
                        : lang === 'en'
                        ? 'Only accounts approved by the Administrator can access this MTC portal.'
                        : 'শুধুমাত্র এডমিনের অনুমোদিত অ্যাকাউন্ট ছাড়া বাইরের কেউ এই অ্যাপে প্রবেশ করতে পারবে না।'}
                    </p>
                    <div className="pt-1 text-xs font-mono-num font-semibold text-white truncate">
                      {firebaseUser.email}
                    </div>
                  </div>
                </div>

                {authStatus === 'unauthorized' && (
                  <>
                    {accessRequest ? (
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-sky-400/40 bg-sky-500/15 text-xs text-sky-100">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-sky-300" />
                        <div>
                          <div className="font-semibold">
                            {accessRequest.status === 'rejected'
                              ? lang === 'en'
                                ? 'Previous request was declined by Admin'
                                : 'আপনার রিকোয়েস্টটি এডমিন বাতিল করেছেন'
                              : lang === 'en'
                              ? 'Access Request Pending Admin Approval'
                              : 'এক্সেস রিকোয়েস্ট পাঠানো আছে (অপেক্ষমাণ)'}
                          </div>
                          {accessRequest.status === 'pending' && (
                            <p className="mt-0.5 text-[11px] opacity-85">
                              {lang === 'en'
                                ? 'Once Admin approves your email in Settings, this screen will unlock automatically.'
                                : 'এডমিন Settings থেকে আপনার ইমেইল অ্যাপ্রুভ করলে স্বয়ংক্রিয়ভাবে প্রবেশ করতে পারবেন।'}
                            </p>
                          )}
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleSendAccessRequest} className="space-y-2.5">
                        <label className="block space-y-1.5">
                          <span className="text-xs font-medium text-slate-200">
                            {lang === 'en'
                              ? 'Department / Note for Admin (optional)'
                              : 'পরিচয় বা প্ল্যান্ট নোট (ঐচ্ছিক)'}
                          </span>
                          <input
                            type="text"
                            maxLength={200}
                            value={requestNote}
                            onChange={(e) => setRequestNote(e.target.value)}
                            placeholder={
                              lang === 'en'
                                ? 'e.g. Plant-1 Shift B QC Operator'
                                : 'যেমন: Plant-1 QC ল্যাব অপারেটর'
                            }
                            className="w-full min-h-[42px] px-3.5 py-2 text-xs rounded-xl border border-white/25 bg-white/10 text-white placeholder:text-slate-300/60 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25"
                          />
                        </label>

                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-sky-500 to-blue-700 hover:from-sky-400 hover:to-blue-600 disabled:opacity-60 text-white shadow-lg shadow-blue-950/40 transition-colors"
                        >
                          {submitting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {lang === 'en'
                              ? 'Request Access from Admin'
                              : 'এডমিনের কাছে এক্সেস রিকোয়েস্ট পাঠান'}
                          </span>
                        </button>
                      </form>
                    )}

                    {requestSentMsg && (
                      <p className="text-xs text-emerald-300">{requestSentMsg}</p>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void logout()}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>
                    {lang === 'en' ? 'Switch Account / Sign Out' : 'অন্য অ্যাকাউন্ট দিয়ে চেষ্টা করুন'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Quiet Bottom Metadata Strip */}
      <footer className="relative z-10 px-4 sm:px-6 lg:px-14 xl:px-20 pb-4 text-center lg:text-left text-[11px] text-slate-300/75">
        <span>BDS ISO 6935-2:2021</span>
        <span className="mx-2" aria-hidden="true">
          ·
        </span>
        <span>
          {lang === 'en'
            ? 'Protected by Firebase Authentication & Admin Allowlist'
            : 'Firebase অথেনটিকেশন ও এডমিন অনুমোদন দ্বারা সুরক্ষিত'}
        </span>
      </footer>
    </div>
  );
}
