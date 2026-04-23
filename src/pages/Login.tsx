import React, { useState } from 'react';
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
      const result = await changeInitialPassword(tempToken, newPassword);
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
      borderRadius: 0,
      bgcolor: 'transparent !important',
      transition: 'all 0.25s ease',
      '& fieldset': { border: 'none' },
      '&:hover fieldset': { border: 'none' },
      '&.Mui-focused fieldset': { border: 'none' },
      '&.Mui-focused': { bgcolor: 'transparent !important' },
      '&:hover': { bgcolor: 'transparent !important' },
      borderBottom: focused === name
        ? '2px solid #818CF8'
        : '1px solid rgba(148,163,184,0.28)',
    },
    '& .MuiOutlinedInput-input': {
      py: 1.7, px: 0.5,
      fontSize: '1.05rem',
      color: '#F1F5F9 !important',
      bgcolor: 'transparent !important',
      caretColor: '#818CF8',
      '&::placeholder': {
        color: 'rgba(148,163,184,0.45)',
        opacity: 1,
      },
      /* Kill the dreaded yellow/white Chrome autofill background */
      '&:-webkit-autofill, &:-webkit-autofill:hover, &:-webkit-autofill:focus, &:-webkit-autofill:active': {
        WebkitBoxShadow: '0 0 0 1000px transparent inset !important',
        boxShadow: '0 0 0 1000px transparent inset !important',
        WebkitTextFillColor: '#F1F5F9 !important',
        caretColor: '#818CF8',
        transition: 'background-color 5000s ease-in-out 0s, color 5000s ease-in-out 0s',
        backgroundColor: 'transparent !important',
        backgroundClip: 'content-box !important',
      },
    },
    '& .MuiInputAdornment-root svg': {
      color: focused === name ? '#818CF8' : 'rgba(148,163,184,0.55)',
      transition: 'color 0.25s ease',
    },
  });

  return (
    <Box
      dir="ltr"
      sx={{
        width: '100vw',
        height: '100vh',
        display: 'flex',
        overflow: 'hidden',
        position: 'relative',
        fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
      }}
    >

      {/* ════════════════════════════════════════════════════════════
          MOBILE-ONLY: full-viewport background image + overlay
          (the right panel becomes transparent on mobile so this
          shows through behind the floating glass card)
      ════════════════════════════════════════════════════════════ */}
      <Box sx={{ display: { xs: 'block', md: 'none' } }}>
        {/* Background image */}
        <Box
          sx={{
            position: 'fixed',
            inset: 0,
            backgroundImage: "url('/garmyan-medical-city.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            zIndex: 0,
          }}
        />
        {/* Deep blue overlay  — Tailwind bg-blue-950/80 = rgba(23,37,84,0.80) */}
        <Box
          sx={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(23,37,84,0.80)',
            zIndex: 1,
          }}
        />
      </Box>

      {/* ════════════════════════════════════════════════════════════
          LEFT PANEL — desktop only (md+)
          bg-cover photo + deep-blue overlay + centered logo/text
      ════════════════════════════════════════════════════════════ */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: '50%',
          flexShrink: 0,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Photo layer */}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundImage: "url('/garmyan-medical-city.jpg')",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        {/* Deep-blue overlay — bg-blue-950/80 */}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(23,37,84,0.82)',
          }}
        />

        {/* Centered content on top of photo */}
        <Box
          sx={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            px: { md: 5, lg: 8 },
          }}
        >
          {/* Hero title */}
          <Typography
            sx={{
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
              fontWeight: 800,
              fontSize: { md: '1.55rem', lg: '1.9rem' },
              color: '#fff',
              lineHeight: 1.35,
              letterSpacing: '-0.01em',
              mb: 1.5,
              direction: 'rtl',
            }}
          >
            بەخێربێیت بۆ
          </Typography>
          <Typography
            sx={{
              fontFamily: '"Inter", "Segoe UI", sans-serif',
              fontWeight: 900,
              fontSize: { md: '1.85rem', lg: '2.3rem' },
              color: '#fff',
              lineHeight: 1.15,
              letterSpacing: '-0.025em',
              mb: 2.5,
              textShadow: '0 2px 20px rgba(0,0,0,0.4)',
            }}
          >
            Shahd HR System
          </Typography>
          <Typography
            sx={{
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
              fontSize: '0.95rem',
              color: 'rgba(255,255,255,0.68)',
              fontWeight: 400,
              lineHeight: 1.7,
              maxWidth: 340,
              direction: 'rtl',
            }}
          >
            سیستەمی پیشەسازی بەڕێوەبردنی کارمەند و مووچە — یەکەمین هەنگاوت بۆ خزمەتگوزاریی باشتر.
          </Typography>

          {/* Divider */}
          <Box
            sx={{
              mt: 4, mb: 4,
              width: 64, height: 2,
              borderRadius: 1,
              background: 'rgba(255,255,255,0.2)',
            }}
          />

          {/* Trust badges */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            {['متمانەپێکراو', 'خێرا', 'بەهێز'].map(badge => (
              <Box key={badge} sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}>
                <CheckCircle size={13} color="#6EE7B7" strokeWidth={2.5} />
                <Typography sx={{
                  fontSize: '0.68rem', fontWeight: 600, color: '#6EE7B7',
                  letterSpacing: '0.04em',
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}>
                  {badge}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>

        {/* Bottom copyright */}
        <Box
          sx={{
            position: 'absolute', bottom: 0, left: 0, right: 0,
            px: { md: 4, lg: 6 }, py: 2.5,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            zIndex: 2,
          }}
        >
          <Typography sx={{ fontSize: '0.63rem', color: 'rgba(255,255,255,0.3)', fontWeight: 400 }}>
            © 2025 Shahd HR System — Muhammad IT
          </Typography>
          <Box sx={{
            display: 'flex', alignItems: 'center', gap: 0.65,
            px: 1.25, py: 0.45, borderRadius: '20px',
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.15)',
          }}>
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#6EE7B7', boxShadow: '0 0 6px #6EE7B7' }} />
            <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, color: '#6EE7B7', letterSpacing: '0.07em' }}>
              ONLINE
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* ════════════════════════════════════════════════════════════
          RIGHT PANEL
          Desktop: clean solid white/dark section (50% width)
          Mobile:  transparent full-screen (glass card floats above)
      ════════════════════════════════════════════════════════════ */}
      <Box
        sx={{
          width: { xs: '100%', md: '50%' },
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          zIndex: 2,
          background: { xs: 'transparent', md: '#020617' },
          p: { xs: 3, sm: 4, md: 5 },
          overflow: 'hidden',
        }}
      >
        {/* Premium dark ambient glow (desktop) */}
        <Box sx={{
          display: { xs: 'none', md: 'block' },
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: `
            radial-gradient(ellipse 60% 50% at 80% 10%, rgba(99,102,241,0.18) 0%, transparent 60%),
            radial-gradient(ellipse 55% 45% at 15% 95%, rgba(139,92,246,0.14) 0%, transparent 60%),
            radial-gradient(ellipse 100% 100% at 50% 50%, rgba(2,6,23,0) 0%, rgba(2,6,23,0.6) 100%)
          `,
        }} />
        {/* Subtle noise / grain via fine grid */}
        <Box sx={{
          display: { xs: 'none', md: 'block' },
          position: 'absolute', inset: 0, pointerEvents: 'none',
          backgroundImage: `linear-gradient(rgba(148,163,184,0.04) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(148,163,184,0.04) 1px, transparent 1px)`,
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 70% 60% at 50% 50%, #000 30%, transparent 80%)',
        }} />

        {/* ── Animated card (RTL container) ── */}
        <MotionBox
          dir="rtl"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          sx={{
            width: '100%',
            maxWidth: 480,
            position: 'relative',
            zIndex: 2,
          }}
        >
          <Box
            sx={{
              /*
                Mobile: floating dark glass card above background photo
                Desktop: NO card — form breathes directly on dark panel
              */
              background: {
                xs: 'rgba(15,23,42,0.78)',
                md: 'transparent',
              },
              backdropFilter: { xs: 'blur(24px) saturate(160%)', md: 'none' },
              WebkitBackdropFilter: { xs: 'blur(24px) saturate(160%)', md: 'none' },
              borderRadius: { xs: '28px', md: 0 },
              border: {
                xs: '1px solid rgba(255,255,255,0.08)',
                md: 'none',
              },
              boxShadow: {
                xs: '0 32px 80px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.06)',
                md: 'none',
              },
              p: { xs: 4, sm: 5, md: 0 },
            }}
          >
            {/* ── Heading (RTL, right-anchored) ── */}
            <Box sx={{ mb: 5, textAlign: 'right' }}>
              <Typography
                sx={{
                  fontSize: { xs: '2.25rem', sm: '2.6rem' },
                  fontWeight: 800,
                  color: '#F8FAFC',
                  letterSpacing: '-0.03em',
                  lineHeight: 1.1,
                  mb: 1.25,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                  background: 'linear-gradient(135deg, #F8FAFC 0%, #C7D2FE 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                چوونەژوورەوە
              </Typography>
              <Typography
                sx={{
                  fontSize: '1.05rem',
                  color: 'rgba(203,213,225,0.7)',
                  fontWeight: 400,
                  lineHeight: 1.6,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}
              >
                تکایە ئیمەیڵ و وشەی نهێنیت بنووسە
              </Typography>
            </Box>

            {/* ── Error ── */}
            {error && (
              <MotionBox
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                sx={{
                  mb: 3, px: 2.5, py: 1.75, borderRadius: '12px', direction: 'rtl',
                  bgcolor: 'rgba(239,68,68,0.08)',
                  border: '1px solid rgba(239,68,68,0.22)',
                  backdropFilter: 'blur(12px)',
                }}
              >
                <Typography sx={{
                  color: '#FCA5A5',
                  fontSize: '0.84rem', fontWeight: 600,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}>
                  {error}
                </Typography>
              </MotionBox>
            )}

            {/* ── Form (Step 1: credentials) ── */}
            {step === 'credentials' && (
            <Box
              component="form"
              onSubmit={handleSubmit}
              sx={{ display: 'flex', flexDirection: 'column', gap: 3.25, direction: 'rtl' }}
            >
              {/* Email */}
              <Box>
                <Typography sx={{
                  fontSize: '1.05rem', fontWeight: 600, mb: 1,
                  letterSpacing: '0.01em',
                  color: '#E2E8F0',
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  textAlign: 'right',
                }}>
                  ئیمەیڵی کار
                </Typography>
                <TextField
                  placeholder="you@organisation.com"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  fullWidth required autoComplete="email"
                  variant="outlined"
                  inputProps={{ dir: 'ltr', style: { textAlign: 'left' } }}
                  onFocus={() => setFocused('email')}
                  onBlur={() => setFocused(null)}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <Mail size={18} />
                      </InputAdornment>
                    ),
                  }}
                  sx={fieldSx('email')}
                />
              </Box>

              {/* Password */}
              <Box>
                <Typography sx={{
                  fontSize: '1.05rem', fontWeight: 600, mb: 1,
                  letterSpacing: '0.01em',
                  color: '#E2E8F0',
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  textAlign: 'right',
                }}>
                  وشەی نهێنی
                </Typography>
                <TextField
                  placeholder="••••••••••"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  fullWidth required autoComplete="current-password"
                  variant="outlined"
                  inputProps={{ dir: 'ltr', style: { textAlign: 'left' } }}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          size="small" tabIndex={-1}
                          onClick={() => setShowPass(v => !v)}
                          sx={{
                            color: focused === 'password' ? '#818CF8' : 'rgba(148,163,184,0.55)',
                            transition: 'color 0.2s',
                          }}
                        >
                          {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                  sx={fieldSx('password')}
                />
              </Box>

              {/* Submit button — premium gradient with glow */}
              <Button
                type="submit"
                variant="contained"
                fullWidth size="large"
                disabled={loading}
                disableElevation
                endIcon={!loading && <ArrowRight size={19} style={{ transform: 'scaleX(-1)' }} />}
                sx={{
                  mt: 1.5, py: 1.85,
                  fontWeight: 700, fontSize: '1rem',
                  borderRadius: '14px',
                  textTransform: 'none',
                  letterSpacing: '0.015em',
                  position: 'relative',
                  overflow: 'hidden',
                  background: loading
                    ? 'rgba(99,102,241,0.25)'
                    : 'linear-gradient(135deg, #4F46E5 0%, #6366F1 50%, #8B5CF6 100%)',
                  color: '#fff',
                  boxShadow: loading
                    ? 'none'
                    : '0 8px 24px rgba(79,70,229,0.35), 0 0 0 1px rgba(255,255,255,0.06) inset',
                  transition: 'all 0.28s cubic-bezier(0.22,1,0.36,1)',
                  '&::before': {
                    content: '""',
                    position: 'absolute', inset: 0,
                    background: 'linear-gradient(135deg, rgba(255,255,255,0.18) 0%, transparent 50%)',
                    opacity: 0,
                    transition: 'opacity 0.28s ease',
                  },
                  '&:hover': {
                    boxShadow: '0 0 28px rgba(99,102,241,0.55), 0 12px 36px rgba(79,70,229,0.5), 0 0 0 1px rgba(255,255,255,0.1) inset',
                    transform: 'translateY(-1px)',
                    background: 'linear-gradient(135deg, #4338CA 0%, #6366F1 50%, #7C3AED 100%)',
                  },
                  '&:hover::before': { opacity: 1 },
                  '&:active': { transform: 'translateY(0)' },
                  '&.Mui-disabled': {
                    background: 'rgba(99,102,241,0.18)',
                    color: 'rgba(255,255,255,0.5)',
                    boxShadow: 'none',
                  },
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                  '& .MuiButton-endIcon': { ml: 1, mr: 0 },
                }}
              >
                {loading
                  ? <CircularProgress size={21} thickness={3} sx={{ color: 'inherit' }} />
                  : 'چوونەژوورەوە'
                }
              </Button>
            </Box>
            )}

            {/* ── Form (Step 2: forced password change) ── */}
            {step === 'password-change' && (
              <Box
                component="form"
                onSubmit={handleChangeInitialPassword}
                sx={{ display: 'flex', flexDirection: 'column', gap: 3, direction: 'rtl' }}
              >
                {/* Heading row with key icon */}
                <Box sx={{
                  display: 'flex', alignItems: 'center', gap: 1.5,
                  px: 2, py: 1.75, borderRadius: '14px',
                  bgcolor: 'rgba(99,102,241,0.10)',
                  border: '1px solid rgba(99,102,241,0.28)',
                }}>
                  <KeyRound size={22} color="#A5B4FC" />
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{
                      fontSize: '1rem', fontWeight: 700, color: '#E0E7FF',
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      گۆڕینی تێپەڕەوشە
                    </Typography>
                    <Typography sx={{
                      fontSize: '0.78rem', color: 'rgba(199,210,254,0.7)', mt: 0.25,
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      تکایە تێپەڕەوشەیەکی نوێ بۆ هەژمارەکەت دابنێ
                    </Typography>
                  </Box>
                </Box>

                {/* New password */}
                <Box>
                  <Typography sx={{
                    fontSize: '1.05rem', fontWeight: 600, mb: 1,
                    color: '#E2E8F0',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    textAlign: 'right',
                  }}>
                    تێپەڕەوشەی نوێ
                  </Typography>
                  <TextField
                    placeholder="••••••••••"
                    type={showNewPass ? 'text' : 'password'}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    fullWidth required autoFocus
                    autoComplete="new-password"
                    variant="outlined"
                    inputProps={{ dir: 'ltr', style: { textAlign: 'left' } }}
                    onFocus={() => setFocused('newPassword')}
                    onBlur={() => setFocused(null)}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small" tabIndex={-1}
                            onClick={() => setShowNewPass(v => !v)}
                            sx={{
                              color: focused === 'newPassword' ? '#818CF8' : 'rgba(148,163,184,0.55)',
                              transition: 'color 0.2s',
                            }}
                          >
                            {showNewPass ? <EyeOff size={17} /> : <Eye size={17} />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    sx={fieldSx('newPassword')}
                  />
                </Box>

                {/* Confirm password */}
                <Box>
                  <Typography sx={{
                    fontSize: '1.05rem', fontWeight: 600, mb: 1,
                    color: '#E2E8F0',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    textAlign: 'right',
                  }}>
                    دووپاتکردنەوەی تێپەڕەوشە
                  </Typography>
                  <TextField
                    placeholder="••••••••••"
                    type={showConfirmPass ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={e => setConfirmNewPassword(e.target.value)}
                    fullWidth required
                    autoComplete="new-password"
                    variant="outlined"
                    inputProps={{ dir: 'ltr', style: { textAlign: 'left' } }}
                    onFocus={() => setFocused('confirmNewPassword')}
                    onBlur={() => setFocused(null)}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <IconButton
                            size="small" tabIndex={-1}
                            onClick={() => setShowConfirmPass(v => !v)}
                            sx={{
                              color: focused === 'confirmNewPassword' ? '#818CF8' : 'rgba(148,163,184,0.55)',
                              transition: 'color 0.2s',
                            }}
                          >
                            {showConfirmPass ? <EyeOff size={17} /> : <Eye size={17} />}
                          </IconButton>
                        </InputAdornment>
                      ),
                    }}
                    sx={fieldSx('confirmNewPassword')}
                  />
                </Box>

                {/* Submit */}
                <Button
                  type="submit"
                  variant="contained"
                  fullWidth size="large"
                  disabled={loading}
                  disableElevation
                  endIcon={!loading && <ArrowRight size={19} style={{ transform: 'scaleX(-1)' }} />}
                  sx={{
                    mt: 0.5, py: 1.85,
                    fontWeight: 700, fontSize: '1rem',
                    borderRadius: '14px',
                    textTransform: 'none',
                    background: loading
                      ? 'rgba(99,102,241,0.25)'
                      : 'linear-gradient(135deg, #4F46E5 0%, #6366F1 50%, #8B5CF6 100%)',
                    color: '#fff',
                    boxShadow: loading
                      ? 'none'
                      : '0 8px 24px rgba(79,70,229,0.35), 0 0 0 1px rgba(255,255,255,0.06) inset',
                    '&:hover': {
                      boxShadow: '0 0 28px rgba(99,102,241,0.55), 0 12px 36px rgba(79,70,229,0.5)',
                      background: 'linear-gradient(135deg, #4338CA 0%, #6366F1 50%, #7C3AED 100%)',
                    },
                    '&.Mui-disabled': {
                      background: 'rgba(99,102,241,0.18)',
                      color: 'rgba(255,255,255,0.5)',
                      boxShadow: 'none',
                    },
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                    '& .MuiButton-endIcon': { ml: 1, mr: 0 },
                  }}
                >
                  {loading
                    ? <CircularProgress size={21} thickness={3} sx={{ color: 'inherit' }} />
                    : 'گۆڕین و چوونەژوورەوە'
                  }
                </Button>

                <Button
                  type="button"
                  onClick={resetToCredentials}
                  disabled={loading}
                  startIcon={<ArrowLeft size={16} />}
                  sx={{
                    color: 'rgba(203,213,225,0.7)',
                    textTransform: 'none',
                    fontSize: '0.85rem',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    '&:hover': { color: '#C7D2FE', bgcolor: 'transparent' },
                    '& .MuiButton-startIcon': { mr: 0, ml: 1 },
                  }}
                >
                  گەڕانەوە بۆ چوونەژوورەوە
                </Button>
              </Box>
            )}

            {/* ── Form (Step 2: TOTP) ── */}
            {step === 'totp' && (
              <Box
                component="form"
                onSubmit={handleVerify2Fa}
                sx={{ display: 'flex', flexDirection: 'column', gap: 3, direction: 'rtl' }}
              >
                {/* Heading row with shield icon */}
                <Box sx={{
                  display: 'flex', alignItems: 'center', gap: 1.5,
                  px: 2, py: 1.75, borderRadius: '14px',
                  bgcolor: 'rgba(99,102,241,0.10)',
                  border: '1px solid rgba(99,102,241,0.28)',
                }}>
                  <ShieldCheck size={22} color="#A5B4FC" />
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{
                      fontSize: '0.95rem', fontWeight: 700, color: '#E0E7FF',
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      پشتڕاستکردنەوەی دوو هەنگاوی
                    </Typography>
                    <Typography sx={{
                      fontSize: '0.78rem', color: 'rgba(199,210,254,0.7)', mt: 0.25,
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      کۆدی ٦ ژمارەیی لە ئەپی Authenticator خۆتدا بنووسە
                    </Typography>
                  </Box>
                </Box>

                <Box>
                  <Typography sx={{
                    fontSize: '1rem', fontWeight: 600, mb: 1,
                    color: '#E2E8F0',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    textAlign: 'right',
                  }}>
                    کۆدی پشتڕاستکردنەوە
                  </Typography>
                  <TextField
                    placeholder="000000"
                    value={totpCode}
                    onChange={e => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    fullWidth required autoFocus
                    autoComplete="one-time-code"
                    inputProps={{
                      inputMode: 'numeric',
                      pattern: '[0-9]*',
                      maxLength: 6,
                      dir: 'ltr',
                      style: {
                        textAlign: 'center',
                        letterSpacing: '0.6em',
                        fontSize: '1.5rem',
                        fontWeight: 700,
                        fontFamily: '"JetBrains Mono", "SF Mono", monospace',
                      },
                    }}
                    onFocus={() => setFocused('totp')}
                    onBlur={() => setFocused(null)}
                    sx={fieldSx('totp')}
                  />
                </Box>

                <Button
                  type="submit"
                  variant="contained"
                  fullWidth size="large"
                  disabled={loading || totpCode.length !== 6}
                  disableElevation
                  sx={{
                    mt: 0.5, py: 1.85,
                    fontWeight: 700, fontSize: '1rem',
                    borderRadius: '14px',
                    textTransform: 'none',
                    background: loading
                      ? 'rgba(99,102,241,0.25)'
                      : 'linear-gradient(135deg, #4F46E5 0%, #6366F1 50%, #8B5CF6 100%)',
                    color: '#fff',
                    boxShadow: loading
                      ? 'none'
                      : '0 8px 24px rgba(79,70,229,0.35), 0 0 0 1px rgba(255,255,255,0.06) inset',
                    '&:hover': {
                      boxShadow: '0 0 28px rgba(99,102,241,0.55), 0 12px 36px rgba(79,70,229,0.5)',
                      background: 'linear-gradient(135deg, #4338CA 0%, #6366F1 50%, #7C3AED 100%)',
                    },
                    '&.Mui-disabled': {
                      background: 'rgba(99,102,241,0.18)',
                      color: 'rgba(255,255,255,0.5)',
                      boxShadow: 'none',
                    },
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                  }}
                >
                  {loading
                    ? <CircularProgress size={21} thickness={3} sx={{ color: 'inherit' }} />
                    : 'پشتڕاستکردنەوە'
                  }
                </Button>

                <Button
                  type="button"
                  onClick={resetToCredentials}
                  disabled={loading}
                  startIcon={<ArrowLeft size={16} />}
                  sx={{
                    color: 'rgba(203,213,225,0.7)',
                    textTransform: 'none',
                    fontSize: '0.85rem',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    '&:hover': { color: '#C7D2FE', bgcolor: 'transparent' },
                    '& .MuiButton-startIcon': { mr: 0, ml: 1 },
                  }}
                >
                  گەڕانەوە بۆ چوونەژوورەوە
                </Button>
              </Box>
            )}

            {/* Trust row */}
            <Box
              sx={{
                mt: 4.5, pt: 3,
                borderTop: '1px solid rgba(148,163,184,0.12)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2.5,
                direction: 'rtl',
              }}
            >
              {['متمانەپێکراو', 'خێرا', 'بەهێز'].map(badge => (
                <Box key={badge} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                  <CheckCircle size={12} color="#34D399" strokeWidth={2.5} />
                  <Typography sx={{
                    fontSize: '0.66rem', fontWeight: 600,
                    color: '#6EE7B7',
                    letterSpacing: '0.03em',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  }}>
                    {badge}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Typography sx={{
              textAlign: 'center', mt: 3,
              fontSize: '0.95rem',
              color: 'rgba(203,213,225,0.55)',
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
              direction: 'rtl',
              fontWeight: 400,
            }}>
              دروستکراوە لەلایەن{' '}
              <Box component="span" sx={{
                fontWeight: 800,
                color: '#C7D2FE',
                letterSpacing: '0.02em',
                fontFamily: '"Inter", sans-serif',
              }}>
                Muhammad IT
              </Box>
            </Typography>
          </Box>
        </MotionBox>
      </Box>
    </Box>
  );
}
