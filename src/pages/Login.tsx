import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { Eye, EyeOff, Mail, ArrowRight, CheckCircle, ShieldCheck, KeyRound } from 'lucide-react';
import { loadingStore } from '../services/loadingStore';
import { toast } from '../lib/toast';

export default function Login() {
  const { login, verify2Fa, changeInitialPassword } = useAuth();
  const { t } = useLanguage();
  const { mode } = useThemeMode();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // ── 2FA step state ───────────────────────────────────────────────────────
  const [step, setStep] = useState<'credentials' | 'totp' | 'password-change'>('credentials');
  const [tempToken, setTempToken] = useState<string>('');
  const [totpCode, setTotpCode] = useState<string>('');

  // ── Forced password change step state ───────────────────────────────────
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  const resetToCredentials = () => {
    setStep('credentials');
    setTempToken('');
    setTotpCode('');
    setNewPassword('');
    setConfirmNewPassword('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError('تکایە هەموو خانەکان پڕبکەوە.');
      return;
    }

    // Purge any bloated legacy cookies that might cause Header Overflow on the Vite proxy
    document.cookie.split(";").forEach((c) => {
      document.cookie = c.replace(/^ +/, "").replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
    });

    setLoading(true);
    setError('');
    loadingStore.show();
    try {
      const result: any = await login(identifier.trim(), password);
      if (!result.ok && result.requirePasswordChange) {
        setTempToken(result.tempToken);
        setStep('password-change');
      } else if (!result.ok && result.requires2Fa) {
        setTempToken(result.tempToken);
        setStep('totp');
      }
    } catch (err: any) {
      const msg = err.message || 'چوونەژوورەوە سەرکەوتوو نەبوو. تکایە دووبارە هەوڵبدەرەوە.';
      const debugDetails = `Error: ${err.message || JSON.stringify(err)}\nURL: http://10.0.1.134:5000/api/auth/login`;
      alert(debugDetails);
      setError(msg);
      toast.show('error', msg, 'Login failed');
    } finally {
      setLoading(false);
      loadingStore.hide();
    }
  };

  const handleChangeInitialPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || !confirmNewPassword) {
      setError('تکایە هەموو خانەکان پڕبکەوە.');
      return;
    }
    if (newPassword.length < 8) {
      setError('وشەی نهێنی دەبێت لانیکەم ٨ پیت بێت.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('وشە نهێنییەکان یەکسان نین.');
      return;
    }
    setLoading(true);
    setError('');
    loadingStore.show();
    try {
      const result: any = await changeInitialPassword(tempToken, newPassword);
      if (!result.ok && result.requires2Fa) {
        setTempToken(result.tempToken);
        setNewPassword('');
        setConfirmNewPassword('');
        setStep('totp');
        return;
      }
    } catch (err: any) {
      const msg = err.message || 'گۆڕینی وشەی نهێنی سەرکەوتوو نەبوو.';
      setError(msg);
      toast.show('error', msg, 'Password change failed');
    } finally {
      setLoading(false);
      loadingStore.hide();
    }
  };

  const handleVerify2Fa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(totpCode)) {
      setError('کۆدی ٦ ژمارەیی پێویستە.');
      return;
    }
    setLoading(true);
    setError('');
    loadingStore.show();
    try {
      await verify2Fa(tempToken, totpCode);
    } catch (err: any) {
      const msg = err.message || 'کۆدەکە هەڵەیە. تکایە دووبارە هەوڵبدەرەوە.';
      setError(msg);
      toast.show('error', msg, 'Invalid 2FA code');
    } finally {
      setLoading(false);
      loadingStore.hide();
    }
  };

  // ── Shared pill input ─────────────────────────────────────────────────────
  // bg/border/text all have dark: counterparts
  const pillInput = [
    'w-full rounded-full',
    'px-5 py-3.5 text-sm text-right',
    'bg-slate-50 dark:bg-slate-900/70 dark:bg-white/5',
    'border border-slate-200 dark:border-slate-700/70 dark:border-white/10',
    'text-slate-900 dark:text-slate-100',
    'placeholder:text-slate-400 dark:placeholder:text-slate-500 dark:text-slate-400',
    'outline-none transition-all duration-200',
    'focus:bg-white dark:bg-gray-800 dark:focus:bg-white/10',
    'focus:ring-2 focus:ring-blue-600/20 dark:focus:ring-blue-500/30',
    'focus:border-blue-500 dark:focus:border-blue-500',
    'hover:bg-white/80 dark:hover:bg-white/8 hover:border-slate-300 dark:border-slate-600 dark:hover:border-white/20',
  ].join(' ');

  // ── Shared primary pill button ───────────────────────────────────────────
  const pillBtn = [
    'w-full flex items-center justify-center gap-2',
    'rounded-full py-3.5 px-6',
    'bg-gradient-to-br from-slate-800 to-slate-900',
    'dark:from-indigo-600 dark:to-indigo-700',
    'hover:from-slate-700 hover:to-slate-800',
    'dark:hover:from-indigo-500 dark:hover:to-indigo-600',
    'text-white font-semibold text-sm',
    'shadow-[0_8px_20px_rgba(2,6,23,0.18)] dark:shadow-[0_8px_20px_rgba(99,102,241,0.30)]',
    'hover:shadow-[0_10px_28px_rgba(2,6,23,0.22)] dark:hover:shadow-[0_10px_28px_rgba(99,102,241,0.40)]',
    'transition-all duration-200 hover:-translate-y-px active:translate-y-0',
    'disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none',
  ].join(' ');

  // ── TOTP code input ───────────────────────────────────────────────────────
  const totpInputClass = [
    'w-full bg-slate-50 dark:bg-slate-900/70 dark:bg-white/5',
    'border border-slate-200 dark:border-slate-700/70 dark:border-white/10',
    'rounded-full px-5 py-3.5',
    'text-center text-2xl tracking-[0.5em] font-mono font-bold',
    'text-slate-900 dark:text-slate-100',
    'outline-none transition-all duration-200',
    'focus:bg-white dark:bg-gray-800 dark:focus:bg-white/10',
    'focus:ring-2 focus:ring-blue-600/20 dark:focus:ring-blue-500/30',
    'focus:border-blue-500 dark:focus:border-blue-500',
    'hover:bg-white/80 dark:hover:bg-white/8 hover:border-slate-300 dark:border-slate-600 dark:hover:border-white/20',
  ].join(' ');

  return (
    <div className="flex min-h-screen w-full">
      {/* ── LEFT PANEL ─────────────────────────────────────────────────────── */}
      <div
        className="hidden lg:flex lg:w-1/2 relative h-screen sticky top-0 overflow-hidden"
        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 45%, #0f2744 100%)' }}
      >
        {/* Geometric grid */}
        <svg className="absolute inset-0 w-full h-full opacity-10" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
              <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#93c5fd" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>

        {/* Diagonal accent bars */}
        <div className="absolute -left-16 top-0 w-48 h-full opacity-20"
          style={{ background: 'linear-gradient(180deg, #f59e0b, transparent)', transform: 'skewX(-8deg)' }} />
        <div className="absolute -left-4 top-0 w-12 h-full opacity-30"
          style={{ background: 'linear-gradient(180deg, #f59e0b, transparent)', transform: 'skewX(-8deg)' }} />

        {/* Glowing orb */}
        <div className="absolute bottom-0 right-0 w-96 h-96 rounded-full opacity-20 translate-x-24 translate-y-24"
          style={{ background: 'radial-gradient(circle, #3b82f6 0%, transparent 70%)' }} />

        {/* Hard hat icon */}
        <div className="absolute top-12 right-10 opacity-15">
          <svg width="120" height="120" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">
            <ellipse cx="60" cy="72" rx="44" ry="8" fill="white" />
            <path d="M16 72 Q16 36 60 28 Q104 36 104 72 Z" fill="white" />
            <rect x="10" y="70" width="100" height="10" rx="5" fill="white" />
            <rect x="14" y="66" width="92" height="4" rx="2" fill="white" opacity="0.6" />
          </svg>
        </div>

        {/* Bar decoration */}
        <div className="absolute top-16 left-10 flex flex-col gap-3 opacity-25">
          {[80, 56, 68].map((w, i) => (
            <div key={i} className="h-2 rounded-full bg-blue-300" style={{ width: w }} />
          ))}
        </div>

        {/* Main content */}
        <div className="relative z-10 flex flex-col items-center justify-center w-full h-full text-center px-10">
          {/* Logo mark */}
          <div className="mb-8 w-16 h-16 rounded-2xl flex items-center justify-center shadow-2xl"
            style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)' }}>
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M4 26L12 10L20 18L26 8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="26" cy="8" r="2.5" fill="white" />
              <rect x="4" y="24" width="24" height="3" rx="1.5" fill="white" opacity="0.6" />
            </svg>
          </div>

          <p className="text-blue-300 text-sm font-semibold tracking-[0.2em] uppercase mb-3">بەخێربێیت بۆ</p>
          <h2 className="text-white text-5xl font-black mb-3 tracking-tight leading-tight">AL-Shahd</h2>
          <h3 className="text-amber-400 text-2xl font-bold mb-8 tracking-wide">Field Service</h3>

          <div className="w-12 h-0.5 bg-white/20 rounded mb-8" />

          <div className="flex items-center gap-6">
            {['متمانەپێکراو', 'خێرا', 'بەهێز'].map(badge => (
              <div key={badge} className="flex items-center gap-2">
                <CheckCircle size={14} className="text-emerald-400" strokeWidth={2.5} />
                <span className="text-emerald-400 text-xs font-semibold">{badge}</span>
              </div>
            ))}
          </div>

          {/* Bottom metric strip */}
          <div className="absolute bottom-10 left-10 right-10 flex gap-4">
            {[
              { label: 'بەکارهێنەر', value: '500+' },
              { label: 'پرۆژە', value: '120+' },
              { label: 'بەردەوامی', value: '99.9%' },
            ].map(m => (
              <div key={m.label} className="flex-1 bg-white/5 border border-white/10 rounded-xl p-3 text-center backdrop-blur-sm">
                <div className="text-white font-bold text-lg">{m.value}</div>
                <div className="text-blue-300 text-xs mt-0.5">{m.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL ────────────────────────────────────────────────────── */}
      {/* app-canvas switches to the dark canvas in dark mode automatically */}
      <div className="app-canvas w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-10" dir="rtl">

        {/* surface-raised switches to dark surface in dark mode automatically */}
        <div className="surface-raised w-full max-w-md p-8 sm:p-10">

          {/* Header */}
          <div className="mb-8 text-right">
            {/* Mobile logo mark */}
            <div className="lg:hidden mb-6 w-12 h-12 rounded-xl flex items-center justify-center shadow-lg mx-auto"
              style={{ background: 'linear-gradient(135deg, #f59e0b, #d97706)' }}>
              <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
                <path d="M4 26L12 10L20 18L26 8" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="26" cy="8" r="2.5" fill="white" />
                <rect x="4" y="24" width="24" height="3" rx="1.5" fill="white" opacity="0.6" />
              </svg>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-slate-50 tracking-tight mb-1.5">
              {step === 'credentials' ? '  چوونەژوورەوە' :
                step === 'password-change' ? 'گۆڕینی تێپەڕەوشە' :
                  'پشتڕاستکردنەوەی دوو هەنگاوی'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {step === 'credentials' ? 'بەخێربێیتەوە، تکایە زانیارییەکانت داخڵ بکە' :
                step === 'password-change' ? 'تێپەڕەوشەیەکی نوێ بۆ هەژمارەکەت دابنێ' :
                  'کۆدی ٦ ژمارەیی لە ئەپی Authenticator بنووسە'}
            </p>
          </div>

          {/* Error banner */}
          {error && (
            <div className="flex items-start gap-3 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 text-red-700 dark:text-red-400 px-4 py-3 rounded-2xl text-sm mb-6 text-right">
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* ── Step: credentials ─────────────────────────────────── */}
          {step === 'credentials' && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
              {/* Email */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide text-right">
                  ئیمەیڵ یان ژمارەی مۆبایل
                </label>
                <div className="relative group">
                  <Mail className="absolute right-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-blue-500 transition-colors pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className={pillInput}
                    placeholder="ئیمەیڵ یان ژمارەی مۆبایل"
                    dir="rtl"
                    style={{ paddingRight: '2.75rem' }}
                  />
                </div>
              </div>

              {/* Password */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide text-right">
                  وشەی نهێنی
                </label>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    placeholder="••••••••••"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className={pillInput}
                    style={{ paddingLeft: '2.75rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(v => !v)}
                    className="absolute inset-y-0 left-3.5 flex items-center text-slate-400 dark:text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                  >
                    {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <div className="pt-2">
                <button type="submit" disabled={loading} className={pillBtn}>
                  {loading
                    ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <>
                      <span>چوونەژوورەوە</span>
                      <ArrowRight size={17} className="rotate-180" />
                    </>
                  }
                </button>
              </div>
            </form>
          )}

          {/* ── Step: password-change ──────────────────────────────── */}
          {step === 'password-change' && (
            <form onSubmit={handleChangeInitialPassword} className="flex flex-col gap-5">
              {/* Info notice */}
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20">
                <KeyRound size={20} className="text-blue-600 dark:text-blue-400 flex-shrink-0" />
                <div className="text-right">
                  <div className="font-semibold text-blue-900 dark:text-blue-200 text-sm">گۆڕینی تێپەڕەوشە</div>
                  <div className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">تکایە تێپەڕەوشەیەکی نوێ بۆ هەژمارەکەت دابنێ</div>
                </div>
              </div>

              {/* New password */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide text-right">
                  تێپەڕەوشەی نوێ
                </label>
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    placeholder="••••••••••"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    className={pillInput}
                    style={{ paddingLeft: '2.75rem' }}
                  />
                  <button type="button" onClick={() => setShowNewPass(v => !v)}
                    className="absolute inset-y-0 left-3.5 flex items-center text-slate-400 dark:text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                    {showNewPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {/* Confirm password */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide text-right">
                  دووپاتکردنەوەی تێپەڕەوشە
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    placeholder="••••••••••"
                    value={confirmNewPassword}
                    onChange={e => setConfirmNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    className={pillInput}
                    style={{ paddingLeft: '2.75rem' }}
                  />
                  <button type="button" onClick={() => setShowConfirmPass(v => !v)}
                    className="absolute inset-y-0 left-3.5 flex items-center text-slate-400 dark:text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                    {showConfirmPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex flex-col gap-3">
                <button type="submit" disabled={loading} className={pillBtn}>
                  {loading
                    ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <>
                      <span>گۆڕین و چوونەژوورەوە</span>
                      <ArrowRight size={17} className="rotate-180" />
                    </>
                  }
                </button>
                <button type="button" onClick={resetToCredentials} disabled={loading}
                  className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 text-sm font-semibold transition-colors text-center w-full py-1">
                  گەڕانەوە بۆ چوونەژوورەوە
                </button>
              </div>
            </form>
          )}

          {/* ── Step: TOTP ─────────────────────────────────────────── */}
          {step === 'totp' && (
            <form onSubmit={handleVerify2Fa} className="flex flex-col gap-5">
              {/* Info notice */}
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20">
                <ShieldCheck size={20} className="text-blue-600 dark:text-blue-400 flex-shrink-0" />
                <div className="text-right">
                  <div className="font-semibold text-blue-900 dark:text-blue-200 text-sm">پشتڕاستکردنەوەی دوو هەنگاوی</div>
                  <div className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">کۆدی ٦ ژمارەیی لە ئەپی Authenticator خۆتدا بنووسە</div>
                </div>
              </div>

              {/* Code input */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide text-right">
                  کۆدی پشتڕاستکردنەوە
                </label>
                <input
                  type="text"
                  placeholder="000000"
                  value={totpCode}
                  onChange={e => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  className={totpInputClass}
                />
              </div>

              <div className="pt-2 flex flex-col gap-3">
                <button type="submit" disabled={loading || totpCode.length !== 6} className={pillBtn}>
                  {loading
                    ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <span>پشتڕاستکردنەوە</span>
                  }
                </button>
                <button type="button" onClick={resetToCredentials} disabled={loading}
                  className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 text-sm font-semibold transition-colors text-center w-full py-1">
                  گەڕانەوە بۆ چوونەژوورەوە
                </button>
              </div>
            </form>
          )}

          {/* Footer */}
          <p className="text-center text-xs text-slate-400 dark:text-slate-500 dark:text-slate-400 mt-8 pt-6 border-t border-slate-100 dark:border-white/8">
            پەرەپێدراوە لەلایەن بەشی تەکنەلۆجیای زانیاری · AL-Shahd Field Service
          </p>
        </div>
      </div>
    </div>
  );
}
