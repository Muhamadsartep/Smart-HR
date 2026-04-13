import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress,
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { Eye, EyeOff, Mail, ArrowRight, CheckCircle } from 'lucide-react';
import { motion } from 'motion/react';

const MotionBox = motion.create(Box);

export default function Login() {
  const { login }  = useAuth();
  const { t }      = useLanguage();
  const { mode }   = useThemeMode();
  const isDark     = mode === 'dark';

  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [focused,  setFocused]  = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('تکایە هەموو خانەکان پڕبکەوە.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err.message || 'چوونەژوورەوە سەرکەوتوو نەبوو. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setLoading(false);
    }
  };

  const fieldSx = (name: string) => ({
    '& .MuiOutlinedInput-root': {
      borderRadius: '14px',
      bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.9)',
      transition: 'all 0.2s ease',
      '& fieldset': {
        borderColor: focused === name ? '#2563EB' : isDark ? 'rgba(255,255,255,0.14)' : '#CBD5E1',
        borderWidth: focused === name ? '2px' : '1.5px',
        transition: 'all 0.2s ease',
      },
      '&:hover fieldset': { borderColor: '#93C5FD' },
      '&.Mui-focused': {
        bgcolor: isDark ? 'rgba(255,255,255,0.09)' : '#fff',
        boxShadow: '0 0 0 4px rgba(37,99,235,0.12)',
      },
      '&.Mui-focused fieldset': { borderColor: '#2563EB', borderWidth: '2px' },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.9, px: 2,
      fontSize: '1rem',
      color: isDark ? '#F1F5F9' : '#0F172A',
      '&::placeholder': {
        color: isDark ? 'rgba(148,163,184,0.5)' : '#94A3B8',
        opacity: 1,
      },
    },
    '& .MuiInputAdornment-root svg': {
      color: focused === name ? '#2563EB' : isDark ? '#475569' : '#CBD5E1',
      transition: 'color 0.2s ease',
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
          {/* Crest logo — h-28 ≈ 112px */}
          <Box
            component="img"
            src="/assist/logo.png"
            alt="High Q Hospitals"
            sx={{
              height: 112,
              width: 'auto',
              objectFit: 'contain',
              display: 'block',
              mx: 'auto',
              mb: 4,
              filter: 'drop-shadow(0 8px 32px rgba(0,0,0,0.5))',
            }}
          />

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
            {['HIPAA', 'شفرەکراو', 'ئەمن'].map(badge => (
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
          /* Desktop: solid bg. Mobile: transparent so photo shows through */
          background: { xs: 'transparent', md: isDark ? '#0D1117' : '#FFFFFF' },
          p: { xs: 3, sm: 4, md: 5 },
        }}
      >
        {/* Subtle desktop tint */}
        <Box sx={{
          display: { xs: 'none', md: 'block' },
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: isDark
            ? 'radial-gradient(ellipse 70% 55% at 70% 15%, rgba(37,99,235,0.05) 0%, transparent 70%)'
            : 'radial-gradient(ellipse 70% 55% at 70% 15%, rgba(219,234,254,0.45) 0%, transparent 70%)',
        }} />

        {/* ── Animated card ── */}
        <MotionBox
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          sx={{
            width: '100%',
            maxWidth: 460,
            position: 'relative',
            zIndex: 2,
          }}
        >
          <Box
            sx={{
              /*
                Mobile: bg-white/80 backdrop-blur-md rounded-3xl p-6 shadow-2xl
                Desktop: clean flat card — white or dark
              */
              background: {
                xs: isDark ? 'rgba(8,14,40,0.85)' : 'rgba(255,255,255,0.82)',
                md: isDark ? '#161B27' : '#FFFFFF',
              },
              backdropFilter: { xs: 'blur(20px) saturate(160%)', md: 'none' },
              WebkitBackdropFilter: { xs: 'blur(20px) saturate(160%)', md: 'none' },
              borderRadius: { xs: '28px', md: '22px' },
              border: {
                xs: isDark
                  ? '1px solid rgba(255,255,255,0.1)'
                  : '1px solid rgba(255,255,255,0.7)',
                md: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid #E2E8F0',
              },
              boxShadow: {
                xs: '0 32px 80px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.12)',
                md: isDark ? '0 8px 40px rgba(0,0,0,0.4)' : '0 4px 32px rgba(0,0,0,0.06)',
              },
              p: { xs: 4, sm: 5 },
            }}
          >
            {/* ── Heading (RTL) ── */}
            <Box sx={{ mb: 4, direction: 'rtl' }}>
              <Typography
                sx={{
                  fontSize: { xs: '1.75rem', sm: '1.9rem' },
                  fontWeight: 800,
                  color: isDark ? '#F1F5F9' : '#0F172A',
                  letterSpacing: '-0.025em',
                  lineHeight: 1.15,
                  mb: 0.75,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                }}
              >
                چوونەژوورەوە
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.88rem',
                  color: isDark ? '#64748B' : '#94A3B8',
                  fontWeight: 400,
                  lineHeight: 1.5,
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
                  bgcolor: isDark ? 'rgba(220,38,38,0.1)' : '#FEF2F2',
                  border: isDark ? '1px solid rgba(239,68,68,0.25)' : '1px solid #FECACA',
                }}
              >
                <Typography sx={{
                  color: isDark ? '#F87171' : '#DC2626',
                  fontSize: '0.84rem', fontWeight: 600,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}>
                  {error}
                </Typography>
              </MotionBox>
            )}

            {/* ── Form ── */}
            <Box
              component="form"
              onSubmit={handleSubmit}
              sx={{ display: 'flex', flexDirection: 'column', gap: 2.75 }}
            >
              {/* Email */}
              <Box>
                <Typography sx={{
                  fontSize: '0.7rem', fontWeight: 700, mb: 1,
                  letterSpacing: '0.06em', textTransform: 'uppercase',
                  color: isDark ? '#94A3B8' : '#64748B',
                }}>
                  Email Address
                </Typography>
                <TextField
                  placeholder="you@organisation.com"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  fullWidth required autoComplete="email"
                  inputProps={{ dir: 'ltr' }}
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
                  fontSize: '0.7rem', fontWeight: 700, mb: 1,
                  letterSpacing: '0.06em', textTransform: 'uppercase',
                  color: isDark ? '#94A3B8' : '#64748B',
                }}>
                  Password
                </Typography>
                <TextField
                  placeholder="••••••••••"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  fullWidth required autoComplete="current-password"
                  inputProps={{ dir: 'ltr' }}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          size="small" tabIndex={-1}
                          onClick={() => setShowPass(v => !v)}
                          sx={{
                            color: focused === 'password' ? '#2563EB' : isDark ? '#475569' : '#CBD5E1',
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

              {/* Submit button */}
              <Button
                type="submit"
                variant="contained"
                fullWidth size="large"
                disabled={loading}
                disableElevation
                endIcon={!loading && <ArrowRight size={19} />}
                sx={{
                  mt: 0.5, py: 2,
                  fontWeight: 700, fontSize: '1rem',
                  borderRadius: '14px',
                  textTransform: 'none',
                  letterSpacing: '0.015em',
                  background: loading
                    ? undefined
                    : 'linear-gradient(135deg, #1D4ED8 0%, #2563EB 55%, #0EA5E9 100%)',
                  color: '#fff',
                  boxShadow: loading ? 'none' : '0 6px 24px rgba(37,99,235,0.38)',
                  transition: 'all 0.22s ease',
                  '&:hover': {
                    boxShadow: '0 10px 32px rgba(37,99,235,0.48)',
                    transform: 'translateY(-1px)',
                  },
                  '&:active': { transform: 'translateY(0)' },
                  '&.Mui-disabled': {
                    background: isDark ? 'rgba(255,255,255,0.07)' : '#E2E8F0',
                    color: isDark ? 'rgba(255,255,255,0.25)' : '#94A3B8',
                    boxShadow: 'none',
                  },
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                }}
              >
                {loading
                  ? <CircularProgress size={21} thickness={3} sx={{ color: 'inherit' }} />
                  : 'چوونەژوورەوە'
                }
              </Button>
            </Box>

            {/* Trust row */}
            <Box
              sx={{
                mt: 3.5, pt: 3,
                borderTop: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid #F1F5F9',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2.5,
              }}
            >
              {['HIPAA', 'شفرەکراو', 'ئەمن'].map(badge => (
                <Box key={badge} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                  <CheckCircle size={12} color={isDark ? '#34D399' : '#10B981'} strokeWidth={2.5} />
                  <Typography sx={{
                    fontSize: '0.64rem', fontWeight: 600,
                    color: isDark ? '#34D399' : '#059669',
                    letterSpacing: '0.03em',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  }}>
                    {badge}
                  </Typography>
                </Box>
              ))}
            </Box>

            <Typography sx={{
              textAlign: 'center', mt: 2.5,
              fontSize: '0.6rem',
              color: isDark ? 'rgba(255,255,255,0.18)' : '#CBD5E1',
            }}>
              دروست کراوە لەلایەن Muhammad IT
            </Typography>
          </Box>
        </MotionBox>
      </Box>
    </Box>
  );
}
