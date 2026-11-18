import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { Eye, EyeOff, ArrowRight, ShieldCheck, KeyRound, Mail } from 'lucide-react';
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

  const [rememberMe, setRememberMe] = useState(false);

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
      const result: any = await login(identifier.trim(), password, rememberMe);
      if (!result.ok && result.requirePasswordChange) {
        setTempToken(result.tempToken);
        setStep('password-change');
      } else if (!result.ok && result.requires2Fa) {
        setTempToken(result.tempToken);
        setStep('totp');
      }
    } catch (err: any) {
      const msg = err.message || 'چوونەژوورەوە سەرکەوتوو نەبوو. تکایە دووبارە هەوڵبدەرەوە.';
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
  const pillInput = [
    'w-full rounded-full',
    'px-6 py-4 text-sm text-right',
    'bg-white border border-gray-300',
    'text-gray-900 placeholder:text-gray-400',
    'outline-none transition-all duration-200',
    'focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500',
    'hover:border-gray-400',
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
    <div className="flex min-h-screen w-full bg-[#2d2a26]">
      {/* ── LEFT PANEL ─────────────────────────────────────────────────────── */}
      <div className="hidden lg:flex w-1/2 flex-col justify-center items-center p-12 text-white">
        <img 
          src="/mobile-preview.png" 
          alt="Mobile Preview" 
          className="w-[85%] max-w-lg h-auto object-contain mx-auto drop-shadow-2xl" 
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      </div>

      {/* ── RIGHT PANEL ────────────────────────────────────────────────────── */}
      <div className="w-full lg:w-1/2 bg-white rounded-l-[3rem] flex items-center justify-center p-6 sm:p-10 relative z-10" dir="rtl">
        <div className="w-full max-w-md">
          {/* Logo */}
          <div className="flex justify-center mb-12">
            <img src="/icon-512.png" alt="Logo" className="h-32 w-auto object-contain" />
          </div>

          {/* Header */}
          <div className="mb-12 text-center">
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight mb-2">
              چوونەژوورەوە
            </h2>
            <p className="text-sm text-slate-500">
              {step === 'credentials' ? 'بەخێربێیتەوە، تکایە زانیارییەکانت داخڵ بکە' :
                step === 'password-change' ? 'تێپەڕەوشەیەکی نوێ بۆ هەژمارەکەت دابنێ' :
                  'کۆدی ٦ ژمارەیی لە ئەپی Authenticator بنووسە'}
            </p>
          </div>

          {/* Error banner */}
          {error && (
            <div className="flex items-start gap-3 bg-red-50 border border-red-100 text-red-700 px-4 py-3 rounded-2xl text-sm mb-6 text-right">
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* ── Step: credentials ─────────────────────────────────── */}
          {step === 'credentials' && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-8">
              {/* Email */}
              <div className="flex flex-col gap-2">
                <div className="relative group">
                  <Mail className="absolute right-4 top-4 h-5 w-5 text-slate-400 group-focus-within:text-orange-500 transition-colors pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-4 text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                    placeholder="Email"
                    dir="rtl"
                    style={{ paddingRight: '3rem' }}
                  />
                </div>
              </div>

              {/* Password */}
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    placeholder="Password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-4 text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                    style={{ paddingLeft: '3rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(v => !v)}
                    className="absolute inset-y-0 left-4 flex items-center text-slate-400 hover:text-orange-500 transition-colors"
                  >
                    {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center justify-between px-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-orange-500 focus:ring-orange-500/30 cursor-pointer accent-orange-500"
                  />
                  <span className="text-sm font-medium text-slate-700">بیرمهێنەرەوە</span>
                </label>
              </div>

              {/* Submit */}
              <div className="pt-2">
                <button type="submit" disabled={loading} className="w-full bg-gradient-to-r from-orange-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 text-white font-bold rounded-full py-4 px-6 flex items-center justify-center gap-2 shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-px disabled:opacity-50 disabled:cursor-not-allowed">
                  {loading
                    ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <>
                      <span>چوونەژوورەوە</span>
                      <ArrowRight size={18} className="rotate-180" />
                    </>
                  }
                </button>
              </div>
            </form>
          )}

          {/* ── Step: password-change ──────────────────────────────── */}
          {step === 'password-change' && (
            <form onSubmit={handleChangeInitialPassword} className="flex flex-col gap-8">
              {/* Info notice */}
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-orange-50 border border-orange-100">
                <KeyRound size={20} className="text-orange-500 flex-shrink-0" />
                <div className="text-right">
                  <div className="font-semibold text-orange-900 text-sm">گۆڕینی تێپەڕەوشە</div>
                  <div className="text-xs text-orange-600 mt-0.5">تکایە تێپەڕەوشەیەکی نوێ بۆ هەژمارەکەت دابنێ</div>
                </div>
              </div>

              {/* New password */}
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    placeholder="New Password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-4 text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                    style={{ paddingLeft: '3rem' }}
                  />
                  <button type="button" onClick={() => setShowNewPass(v => !v)}
                    className="absolute inset-y-0 left-4 flex items-center text-slate-400 hover:text-orange-500 transition-colors">
                    {showNewPass ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Confirm password */}
              <div className="flex flex-col gap-2">
                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    placeholder="Confirm Password"
                    value={confirmNewPassword}
                    onChange={e => setConfirmNewPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-4 text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                    style={{ paddingLeft: '3rem' }}
                  />
                  <button type="button" onClick={() => setShowConfirmPass(v => !v)}
                    className="absolute inset-y-0 left-4 flex items-center text-slate-400 hover:text-orange-500 transition-colors">
                    {showConfirmPass ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="pt-4 flex flex-col gap-3">
                <button type="submit" disabled={loading} className="w-full bg-gradient-to-r from-orange-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 text-white font-bold rounded-full py-4 px-6 flex items-center justify-center gap-2 shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-px disabled:opacity-50 disabled:cursor-not-allowed">
                  {loading
                    ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <>
                      <span>چوونەژوورەوە</span>
                      <ArrowRight size={18} className="rotate-180" />
                    </>
                  }
                </button>
                <button type="button" onClick={resetToCredentials} disabled={loading}
                  className="text-slate-500 hover:text-orange-500 text-sm font-semibold transition-colors text-center w-full py-1">
                  گەڕانەوە بۆ چوونەژوورەوە
                </button>
              </div>
            </form>
          )}

          {/* ── Step: TOTP ─────────────────────────────────────────── */}
          {step === 'totp' && (
            <form onSubmit={handleVerify2Fa} className="flex flex-col gap-8">
              {/* Info notice */}
              <div className="flex items-center gap-3 p-4 rounded-2xl bg-orange-50 border border-orange-100">
                <ShieldCheck size={20} className="text-orange-500 flex-shrink-0" />
                <div className="text-right">
                  <div className="font-semibold text-orange-900 text-sm">پشتڕاستکردنەوەی دوو هەنگاوی</div>
                  <div className="text-xs text-orange-600 mt-0.5">کۆدی ٦ ژمارەیی لە ئەپی Authenticator خۆتدا بنووسە</div>
                </div>
              </div>

              {/* Code input */}
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  placeholder="000000"
                  value={totpCode}
                  onChange={e => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  className="w-full bg-slate-50 border border-slate-200 rounded-full px-5 py-4 text-center text-2xl tracking-[0.5em] font-mono font-bold text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
                />
              </div>

              <div className="pt-4 flex flex-col gap-3">
                <button type="submit" disabled={loading || totpCode.length !== 6} className="w-full bg-gradient-to-r from-orange-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 text-white font-bold rounded-full py-4 px-6 flex items-center justify-center gap-2 shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-px disabled:opacity-50 disabled:cursor-not-allowed">
                  {loading
                    ? <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    : <span>پشتڕاستکردنەوە</span>
                  }
                </button>
                <button type="button" onClick={resetToCredentials} disabled={loading}
                  className="text-slate-500 hover:text-orange-500 text-sm font-semibold transition-colors text-center w-full py-1">
                  گەڕانەوە بۆ چوونەژوورەوە
                </button>
              </div>
            </form>
          )}

          {/* Footer */}
          <p className="text-center text-2xl font-bold tracking-wider text-slate-400 mt-16 pt-8 pb-6 border-t border-slate-100">
            AL-Shahd
          </p>
        </div>
      </div>
    </div>
  );
}
