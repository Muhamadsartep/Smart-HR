import React, { useState } from 'react';
import bgImageVariable from '/garmyan-medical-city.jpg';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress,
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { Eye, EyeOff, Mail, ArrowRight, CheckCircle, ShieldCheck, ArrowLeft, KeyRound } from 'lucide-react';
import { motion } from 'motion/react';
import { loadingStore } from '../services/loadingStore';
import { toast } from '../lib/toast';

const MotionBox = motion.create(Box);

export default function Login() {
  const { login, verify2Fa, changeInitialPassword } = useAuth();
  const { t }      = useLanguage();
  const { mode }   = useThemeMode();
  const isDark     = mode === 'dark';

  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [focused,  setFocused]  = useState<string | null>(null);

  // ── 2FA step state ───────────────────────────────────────────────────────
  // When step1 returns requires2Fa we stash the tempToken and switch the
  // form into a 6-digit code entry view. `back` returns to the password step.
  const [step,        setStep]      = useState<'credentials' | 'totp' | 'password-change'>('credentials');
  const [tempToken,   setTempToken] = useState<string>('');
  const [totpCode,    setTotpCode]  = useState<string>('');

  // ── Forced password change step state ───────────────────────────────────
  const [newPassword,        setNewPassword]        = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPass,        setShowNewPass]        = useState(false);
  const [showConfirmPass,    setShowConfirmPass]    = useState(false);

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
    if (!email.trim() || !password) {
      setError('تکایە هەموو خانەکان پڕبکەوە.');
      return;
    }
    setLoading(true);
    setError('');
    loadingStore.show();
    try {
      const result: any = await login(email.trim(), password);
      if (!result.ok && result.requirePasswordChange) {
        setTempToken(result.tempToken);
        setStep('password-change');
      } else if (!result.ok && result.requires2Fa) {
        setTempToken(result.tempToken);
        setStep('totp');
      }
      // else: fully signed in — auth context will navigate via app router.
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
      // If the account also has 2FA enabled, the server returned a fresh
      // 2fa-pending token instead of issuing the session. Route the user
      // to the TOTP step.
      if (!result.ok && result.requires2Fa) {
        setTempToken(result.tempToken);
        setNewPassword('');
        setConfirmNewPassword('');
        setStep('totp');
        return;
      }
      // Success — auth context now has the user; the app router will
      // redirect to the dashboard automatically.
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

  const fieldSx = (name: string) => ({
    '& .MuiOutlinedInput-root': {
      borderRadius: '12px',
      bgcolor: '#F8FAFC !important',
      transition: 'all 0.2s ease-in-out',
      border: '1px solid #E2E8F0',
      '& fieldset': { border: 'none' },
      '&:hover fieldset': { border: 'none' },
      '&.Mui-focused fieldset': { border: 'none' },
      '&.Mui-focused': {
        bgcolor: '#FFFFFF !important',
        borderColor: '#2563EB',
        boxShadow: '0 0 0 4px rgba(37, 99, 235, 0.1)',
      },
      '&:hover': {
        bgcolor: '#F1F5F9 !important',
        borderColor: '#CBD5E1',
      },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.6, px: 2,
      fontSize: '1rem',
      color: '#0F172A !important',
      bgcolor: 'transparent !important',
      caretColor: '#2563EB',
      textAlign: 'right',
      '&::placeholder': {
        color: '#94A3B8',
        opacity: 1,
        textAlign: 'right',
      },
      /* Kill the dreaded yellow/white Chrome autofill background */
      '&:-webkit-autofill, &:-webkit-autofill:hover, &:-webkit-autofill:focus, &:-webkit-autofill:active': {
        WebkitBoxShadow: '0 0 0 1000px #FFFFFF inset !important',
        boxShadow: '0 0 0 1000px #FFFFFF inset !important',
        WebkitTextFillColor: '#0F172A !important',
        caretColor: '#2563EB',
        transition: 'background-color 5000s ease-in-out 0s, color 5000s ease-in-out 0s',
        backgroundColor: 'transparent !important',
        backgroundClip: 'content-box !important',
      },
    },
    '& .MuiInputAdornment-root svg': {
      color: focused === name ? '#2563EB' : '#94A3B8',
      transition: 'color 0.25s ease',
    },
  });

  return (
    <div className="flex min-h-screen w-full bg-white lg:bg-slate-50">
      {/* LEFT SIDE (IMAGE) */}
      <div className="hidden lg:block lg:w-1/2 relative h-screen sticky top-0">
        <img src={bgImageVariable} alt="GMC Hospital" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-blue-900/60 flex flex-col items-center justify-center text-center p-8 z-10">
          <h1 className="text-white text-3xl font-extrabold mb-4 font-sans tracking-wide">بەخێربێیت بۆ</h1>
          <h2 className="text-white text-5xl font-black mb-8 tracking-wider">AL-Shahd HR</h2>
          
          <div className="w-16 h-1 bg-white/20 rounded mb-8"></div>
          
          <div className="flex items-center gap-6">
            {['متمانەپێکراو', 'خێرا', 'بەهێز'].map(badge => (
              <div key={badge} className="flex items-center gap-2">
                <CheckCircle size={14} className="text-emerald-400" strokeWidth={2.5} />
                <span className="text-emerald-400 text-xs font-semibold">{badge}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT SIDE (WHITE FORM CONTAINER) */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 md:p-20 bg-white" dir="rtl">
        <div className="w-full max-w-md flex flex-col justify-between h-full max-h-[600px] py-8">
          {/* Header section */}
          <div className="mb-10 text-right">
            <h2 className="text-3xl font-extrabold text-gray-900 tracking-tight mb-2">جووڵانەوە و چوونەژوورەوە</h2>
            <p className="text-sm text-gray-500">بەخێربێیتەوە، تکایە زانیارییەکانت داخڵ بکە</p>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm mb-6 text-right">
              {error}
            </div>
          )}

          {/* Form Content area */}
          <div className="flex-grow">
            {/* Form (Step 1: credentials) */}
            {step === 'credentials' && (
              <form onSubmit={handleSubmit} className="flex flex-col gap-6">
                <div className="space-y-5">
                  {/* Email */}
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-gray-700 text-right">
                      ئیمەیڵ
                    </label>
                    <div className="relative w-full">
                      <input
                        type="email"
                        placeholder="you@organisation.com"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                        className="w-full bg-gray-50/50 border border-gray-200/80 rounded-2xl p-4 text-right text-sm tracking-wide focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all pr-4 pl-10"
                      />
                      <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-gray-400">
                        <Mail size={18} />
                      </div>
                    </div>
                  </div>

                  {/* Password */}
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-gray-700 text-right">
                      وشەی نهێنی
                    </label>
                    <div className="relative w-full">
                      <input
                        type={showPass ? 'text' : 'password'}
                        placeholder="••••••••••"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        required
                        autoComplete="current-password"
                        className="w-full bg-gray-50/50 border border-gray-200/80 rounded-2xl p-4 text-right text-sm tracking-wide focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all pr-4 pl-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(v => !v)}
                        className="absolute inset-y-0 left-4 flex items-center text-gray-400 hover:text-blue-600 transition-colors"
                      >
                        {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-semibold py-4 px-6 rounded-2xl shadow-lg shadow-blue-600/10 hover:shadow-blue-600/20 transition-all duration-300 mt-8 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <>
                      <span>چوونەژوورەوە</span>
                      <ArrowRight size={18} className="transform rotate-180" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Form (Step 2: password-change) */}
            {step === 'password-change' && (
              <form onSubmit={handleChangeInitialPassword} className="flex flex-col gap-6">
                <div className="space-y-5">
                  {/* Heading Notification */}
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-blue-50 border border-blue-100">
                    <KeyRound size={22} className="text-blue-600 flex-shrink-0" />
                    <div className="text-right">
                      <div className="font-semibold text-blue-900 text-sm">گۆڕینی تێپەڕەوشە</div>
                      <div className="text-xs text-blue-700">تکایە تێپەڕەوشەیەکی نوێ بۆ هەژمارەکەت دابنێ</div>
                    </div>
                  </div>

                  {/* New Password */}
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-gray-700 text-right">
                      تێپەڕەوشەی نوێ
                    </label>
                    <div className="relative w-full">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        placeholder="••••••••••"
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        className="w-full bg-gray-50/50 border border-gray-200/80 rounded-2xl p-4 text-right text-sm tracking-wide focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all pr-4 pl-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass(v => !v)}
                        className="absolute inset-y-0 left-4 flex items-center text-gray-400 hover:text-blue-600 transition-colors"
                      >
                        {showNewPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password */}
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-gray-700 text-right">
                      دووپاتکردنەوەی تێپەڕەوشە
                    </label>
                    <div className="relative w-full">
                      <input
                        type={showConfirmPass ? 'text' : 'password'}
                        placeholder="••••••••••"
                        value={confirmNewPassword}
                        onChange={e => setConfirmNewPassword(e.target.value)}
                        required
                        autoComplete="new-password"
                        className="w-full bg-gray-50/50 border border-gray-200/80 rounded-2xl p-4 text-right text-sm tracking-wide focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all pr-4 pl-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPass(v => !v)}
                        className="absolute inset-y-0 left-4 flex items-center text-gray-400 hover:text-blue-600 transition-colors"
                      >
                        {showConfirmPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-semibold py-4 px-6 rounded-2xl shadow-lg shadow-blue-600/10 hover:shadow-blue-600/20 transition-all duration-300 mt-8 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <>
                      <span>گۆڕین و چوونەژوورەوە</span>
                      <ArrowRight size={18} className="transform rotate-180" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={resetToCredentials}
                  disabled={loading}
                  className="text-gray-500 hover:text-blue-600 text-sm font-semibold transition-colors mt-4 text-center w-full"
                >
                  گەڕانەوە بۆ چوونەژوورەوە
                </button>
              </form>
            )}

            {/* Form (Step 2: TOTP) */}
            {step === 'totp' && (
              <form onSubmit={handleVerify2Fa} className="flex flex-col gap-6">
                <div className="space-y-5">
                  {/* Heading Notification */}
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-blue-50 border border-blue-100">
                    <ShieldCheck size={22} className="text-blue-600 flex-shrink-0" />
                    <div className="text-right">
                      <div className="font-semibold text-blue-900 text-sm">پشتڕاستکردنەوەی دوو هەنگاوی</div>
                      <div className="text-xs text-blue-700">کۆدی ٦ ژمارەیی لە ئەپی Authenticator خۆتدا بنووسە</div>
                    </div>
                  </div>

                  {/* Code Input */}
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-medium text-gray-700 text-right">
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
                      className="w-full bg-gray-50/50 border border-gray-200/80 rounded-2xl p-4 text-center text-2xl tracking-[0.5em] font-mono font-bold focus:bg-white focus:ring-2 focus:ring-blue-600 focus:border-transparent transition-all"
                    />
                  </div>
                </div>

                {/* Submit */}
                <button
                  type="submit"
                  disabled={loading || totpCode.length !== 6}
                  className="w-full bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-semibold py-4 px-6 rounded-2xl shadow-lg shadow-blue-600/10 hover:shadow-blue-600/20 transition-all duration-300 mt-8 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  ) : (
                    <span>پشتڕاستکردنەوە</span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={resetToCredentials}
                  disabled={loading}
                  className="text-gray-500 hover:text-blue-600 text-sm font-semibold transition-colors mt-4 text-center w-full"
                >
                  گەڕانەوە بۆ چوونەژوورەوە
                </button>
              </form>
            )}
          </div>

          {/* Footer info */}
          <div className="text-center text-xs text-gray-400 mt-12 border-t border-gray-100 pt-6">
            پەرەپێدراوە لەلایەن بەشی تەکنەلۆجیای زانیاری - GMC
          </div>
        </div>
      </div>
    </div>
  );
}
