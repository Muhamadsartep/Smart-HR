import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress,
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import {
  Eye, EyeOff, Mail, ArrowRight,
  CheckCircle, Users, Clock, ShieldCheck, BarChart3,
} from 'lucide-react';
import { motion } from 'motion/react';

const MotionBox = motion.create(Box);

const FEATURES = [
  { icon: Users,       label: 'بەڕێوەبردنی کارمەندان',  sub: 'تەواوی زانیارییەکان لەسەر کارمەندان' },
  { icon: Clock,       label: 'ئامادەبوون',               sub: 'شوێنپێکردنی کاتی ئامادەبوون' },
  { icon: BarChart3,   label: 'مووچە',                   sub: 'پرۆسەیکردنی ئۆتۆماتیکی مووچە' },
  { icon: ShieldCheck, label: 'ئەمنیتی ئەنتەرپرایز',    sub: 'دەستپێگەیشتن بەپێی ڕۆڵ' },
];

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
    if (!email.trim() || !password) { setError('تکایە هەموو خانەکان پڕبکەوە.'); return; }
    setLoading(true); setError('');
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
      bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#fff',
      transition: 'all 0.22s ease',
      '& fieldset': {
        borderColor: focused === name
          ? '#2563EB'
          : isDark ? 'rgba(255,255,255,0.12)' : '#CBD5E1',
        borderWidth: focused === name ? '2px' : '1.5px',
        transition: 'all 0.22s ease',
      },
      '&:hover fieldset': { borderColor: '#93C5FD' },
      '&.Mui-focused': {
        bgcolor: isDark ? 'rgba(255,255,255,0.08)' : '#fff',
        boxShadow: '0 0 0 4px rgba(37,99,235,0.12)',
      },
      '&.Mui-focused fieldset': { borderColor: '#2563EB', borderWidth: '2px' },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.85,
      px: 2,
      fontSize: '1rem',
      color: isDark ? '#F1F5F9' : '#0F172A',
      '&::placeholder': {
        color: isDark ? 'rgba(148,163,184,0.55)' : '#CBD5E1',
        opacity: 1,
      },
    },
    '& .MuiInputAdornment-root svg': {
      color: focused === name ? '#2563EB' : isDark ? '#475569' : '#CBD5E1',
      transition: 'color 0.22s ease',
    },
  });

  return (
    <Box
      dir="ltr"
      sx={{
        minHeight: '100vh',
        display: 'flex',
        overflow: 'hidden',
        fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
      }}
    >

      {/* ═══════════════════════════════════════════════════════════════
          LEFT PANEL — desktop only (md+)
          Full-height photo with layered dark gradient overlay
      ═══════════════════════════════════════════════════════════════ */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          width: '50%',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Photo */}
        <Box
          component="img"
          src="/garmyan-medical-city.jpg"
          alt="Garmyan Medical City"
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center',
          }}
        />

        {/* Dark gradient overlay — bottom-heavy for text legibility */}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(to top, rgba(7,15,40,0.96) 0%, rgba(7,15,40,0.65) 45%, rgba(7,15,40,0.35) 100%)',
          }}
        />

        {/* Subtle blue tint layer */}
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(15,30,80,0.18)',
          }}
        />

        {/* Content sits above overlays */}
        <Box
          sx={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            height: '100%',
            px: { md: 5, lg: 7 },
            py: 5,
          }}
        >
          {/* ── Top: logo ── */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box
              sx={{
                px: 1.5, py: 0.75,
                borderRadius: '12px',
                background: 'rgba(255,255,255,0.12)',
                backdropFilter: 'blur(14px)',
                border: '1px solid rgba(255,255,255,0.25)',
                boxShadow: '0 4px 20px rgba(0,0,0,0.25)',
              }}
            >
              <img
                src="/assist/logo.png"
                alt="High Q Hospitals"
                style={{ height: 40, width: 'auto', objectFit: 'contain', display: 'block' }}
              />
            </Box>
            <Box>
              <Typography sx={{
                fontWeight: 800, fontSize: '0.95rem', color: '#fff',
                letterSpacing: '-0.01em', lineHeight: 1.2,
              }}>
                High Q Hospitals
              </Typography>
              <Typography sx={{
                fontSize: '0.62rem', color: 'rgba(255,255,255,0.6)',
                fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase',
              }}>
                Shahd HR System
              </Typography>
            </Box>
          </Box>

          {/* ── Center: hero text + features ── */}
          <Box>
            <Box sx={{ direction: 'rtl', mb: 5 }}>
              <Typography
                sx={{
                  fontSize: { md: '1.5rem', lg: '1.85rem' },
                  fontWeight: 700,
                  color: 'rgba(255,255,255,0.75)',
                  lineHeight: 1.3,
                  mb: 0.5,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  letterSpacing: '0.01em',
                }}
              >
                بەخێربێیت بۆ
              </Typography>
              <Typography
                sx={{
                  fontSize: { md: '2rem', lg: '2.6rem' },
                  fontWeight: 900,
                  color: '#fff',
                  lineHeight: 1.1,
                  mb: 2.5,
                  letterSpacing: '-0.025em',
                  fontFamily: '"Inter", "Segoe UI", sans-serif',
                  textShadow: '0 2px 24px rgba(0,0,0,0.4)',
                }}
              >
                Shahd HR System
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.95rem',
                  color: 'rgba(255,255,255,0.7)',
                  fontWeight: 400,
                  lineHeight: 1.7,
                  maxWidth: 360,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}
              >
                سیستەمی پیشەسازی بەڕێوەبردنی کارمەند و مووچە — یەکەمین هەنگاوت بۆ خزمەتگوزاریی باشتر.
              </Typography>
            </Box>

            {/* Feature list */}
            <Box sx={{ direction: 'rtl', display: 'flex', flexDirection: 'column', gap: 1.75 }}>
              {FEATURES.map(({ icon: Icon, label, sub }) => (
                <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1.75 }}>
                  <Box
                    sx={{
                      width: 38, height: 38, borderRadius: '10px', flexShrink: 0,
                      background: 'rgba(255,255,255,0.12)',
                      border: '1px solid rgba(255,255,255,0.22)',
                      backdropFilter: 'blur(8px)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <Icon size={17} color="#fff" strokeWidth={2.1} />
                  </Box>
                  <Box>
                    <Typography sx={{
                      fontSize: '0.82rem', fontWeight: 700, color: '#fff', lineHeight: 1.2,
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      {label}
                    </Typography>
                    <Typography sx={{
                      fontSize: '0.68rem', color: 'rgba(255,255,255,0.55)', mt: 0.15,
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      {sub}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>

          {/* ── Bottom bar ── */}
          <Box sx={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            borderTop: '1px solid rgba(255,255,255,0.12)', pt: 2.5,
          }}>
            <Typography sx={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.35)', fontWeight: 500 }}>
              © 2025 Shahd HR System — Muhammad IT
            </Typography>
            <Box sx={{
              display: 'flex', alignItems: 'center', gap: 0.75,
              px: 1.25, py: 0.5, borderRadius: '20px',
              bgcolor: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.18)',
            }}>
              <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#6EE7B7', boxShadow: '0 0 6px #6EE7B7' }} />
              <Typography sx={{ fontSize: '0.62rem', fontWeight: 700, color: '#6EE7B7', letterSpacing: '0.06em' }}>
                ONLINE
              </Typography>
            </Box>
          </Box>
        </Box>
      </Box>

      {/* ═══════════════════════════════════════════════════════════════
          RIGHT PANEL (desktop) / FULL SCREEN (mobile)
          Mobile: photo background + floating glass card
          Desktop: clean white/dark panel with form
      ═══════════════════════════════════════════════════════════════ */}
      <Box
        sx={{
          width: { xs: '100%', md: '50%' },
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
          /* Desktop: plain solid bg */
          background: { md: isDark ? '#0D1117' : '#FFFFFF' },
          p: { xs: 0, md: 5 },
        }}
      >
        {/* ─── Mobile: background image + overlays ─── */}
        <Box sx={{ display: { xs: 'block', md: 'none' } }}>
          <Box
            component="img"
            src="/garmyan-medical-city.jpg"
            alt=""
            sx={{
              position: 'fixed',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              objectPosition: 'center',
              zIndex: 0,
            }}
          />
          {/* Dark overlay on mobile */}
          <Box sx={{
            position: 'fixed', inset: 0, zIndex: 1,
            background: isDark
              ? 'rgba(5,10,30,0.72)'
              : 'rgba(10,20,60,0.55)',
          }} />
        </Box>

        {/* ─── Desktop: subtle decorative gradient bg ─── */}
        <Box sx={{
          display: { xs: 'none', md: 'block' },
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: isDark
            ? 'radial-gradient(ellipse 60% 50% at 80% 20%, rgba(37,99,235,0.06) 0%, transparent 70%)'
            : 'radial-gradient(ellipse 60% 50% at 80% 20%, rgba(219,234,254,0.5) 0%, transparent 70%)',
        }} />

        {/* ─── Animated login card ─── */}
        <MotionBox
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          sx={{
            width: '100%',
            maxWidth: { xs: '100%', sm: 480 },
            px: { xs: 3, sm: 0 },
            zIndex: 2,
            position: 'relative',
          }}
        >
          <Box
            sx={{
              /* Glass on mobile, flat on desktop */
              background: {
                xs: isDark ? 'rgba(8,15,40,0.88)' : 'rgba(255,255,255,0.88)',
                md: isDark ? '#161B27' : '#FFFFFF',
              },
              backdropFilter: { xs: 'blur(24px) saturate(180%)', md: 'none' },
              WebkitBackdropFilter: { xs: 'blur(24px) saturate(180%)', md: 'none' },
              borderRadius: { xs: '28px', md: '24px' },
              border: {
                xs: isDark
                  ? '1px solid rgba(255,255,255,0.1)'
                  : '1px solid rgba(255,255,255,0.65)',
                md: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid #E2E8F0',
              },
              boxShadow: {
                xs: isDark
                  ? '0 32px 80px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.08)'
                  : '0 24px 64px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.9)',
                md: isDark
                  ? '0 8px 40px rgba(0,0,0,0.4)'
                  : '0 4px 32px rgba(0,0,0,0.06)',
              },
              p: { xs: 4, sm: 5 },
            }}
          >
            {/* Logo — always visible inside card */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.75, mb: 4 }}>
              <Box
                sx={{
                  px: 1.25, py: 0.6, borderRadius: '11px', flexShrink: 0,
                  background: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                  border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #E2E8F0',
                }}
              >
                <img
                  src="/assist/logo.png"
                  alt="High Q Hospitals"
                  style={{ height: 44, width: 'auto', objectFit: 'contain', display: 'block' }}
                />
              </Box>
              <Box>
                <Typography sx={{
                  fontWeight: 800, fontSize: '0.95rem', lineHeight: 1.2,
                  color: isDark ? '#F1F5F9' : '#0F172A', letterSpacing: '-0.01em',
                }}>
                  High Q Hospitals
                </Typography>
                <Typography sx={{
                  fontSize: '0.61rem', fontWeight: 600,
                  letterSpacing: '0.08em', textTransform: 'uppercase',
                  color: isDark ? 'rgba(255,255,255,0.38)' : '#2563EB',
                }}>
                  Shahd HR System
                </Typography>
              </Box>
            </Box>

            {/* Heading */}
            <Box sx={{ mb: 3.5, direction: 'rtl' }}>
              <Typography
                sx={{
                  fontSize: { xs: '1.7rem', sm: '1.85rem' },
                  fontWeight: 800,
                  color: isDark ? '#F1F5F9' : '#0F172A',
                  letterSpacing: '-0.025em', lineHeight: 1.15, mb: 0.75,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                }}
              >
                چوونەژوورەوە
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.9rem',
                  color: isDark ? '#64748B' : '#94A3B8',
                  fontWeight: 400, lineHeight: 1.5,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                }}
              >
                تکایە ئیمەیڵ و وشەی نهێنیت بنووسە
              </Typography>
            </Box>

            {/* Error */}
            {error && (
              <MotionBox
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                sx={{
                  mb: 3, px: 2.5, py: 1.75,
                  borderRadius: '12px',
                  bgcolor: isDark ? 'rgba(220,38,38,0.1)' : '#FEF2F2',
                  border: isDark ? '1px solid rgba(239,68,68,0.25)' : '1px solid #FECACA',
                  direction: 'rtl',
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
            <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.75 }}>

              {/* Email */}
              <Box>
                <Typography sx={{
                  fontSize: '0.71rem', fontWeight: 700,
                  color: isDark ? '#94A3B8' : '#64748B',
                  mb: 1, letterSpacing: '0.055em', textTransform: 'uppercase',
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
                  fontSize: '0.71rem', fontWeight: 700,
                  color: isDark ? '#94A3B8' : '#64748B',
                  mb: 1, letterSpacing: '0.055em', textTransform: 'uppercase',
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
                          size="small"
                          onClick={() => setShowPass(v => !v)}
                          tabIndex={-1}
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

              {/* Submit */}
              <Button
                type="submit"
                variant="contained"
                fullWidth
                size="large"
                disabled={loading}
                disableElevation
                endIcon={!loading && <ArrowRight size={19} />}
                sx={{
                  mt: 0.25,
                  py: 2,
                  fontWeight: 700,
                  fontSize: '1rem',
                  borderRadius: '14px',
                  background: loading
                    ? undefined
                    : 'linear-gradient(135deg, #1D4ED8 0%, #2563EB 50%, #0EA5E9 100%)',
                  backgroundSize: '200% auto',
                  color: '#fff',
                  textTransform: 'none',
                  letterSpacing: '0.015em',
                  boxShadow: loading ? 'none' : '0 6px 24px rgba(37,99,235,0.35)',
                  transition: 'all 0.22s ease',
                  '&:hover': {
                    backgroundPosition: 'right center',
                    boxShadow: '0 8px 32px rgba(37,99,235,0.45)',
                    transform: 'translateY(-1px)',
                  },
                  '&:active': { transform: 'translateY(0)' },
                  '&.Mui-disabled': {
                    background: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
                    color: isDark ? 'rgba(255,255,255,0.3)' : '#94A3B8',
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

            {/* Trust badges */}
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
                    fontSize: '0.65rem', fontWeight: 600,
                    color: isDark ? '#34D399' : '#059669',
                    letterSpacing: '0.03em',
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  }}>
                    {badge}
                  </Typography>
                </Box>
              ))}
            </Box>

            {/* Footer */}
            <Typography
              sx={{
                textAlign: 'center', mt: 2.5,
                fontSize: '0.62rem',
                color: isDark ? 'rgba(255,255,255,0.2)' : '#CBD5E1',
                fontWeight: 400,
              }}
            >
              دروست کراوە لەلایەن Muhammad IT
            </Typography>
          </Box>
        </MotionBox>
      </Box>
    </Box>
  );
}
