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

// ── Left panel feature list ───────────────────────────────────────────────────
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

  // ── Input styling ─────────────────────────────────────────────────────────
  const fieldSx = (name: string) => ({
    '& .MuiOutlinedInput-root': {
      borderRadius: '14px',
      bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#fff',
      transition: 'all 0.22s ease',
      '& fieldset': {
        borderColor: focused === name
          ? '#3B82F6'
          : isDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0',
        borderWidth: focused === name ? '2px' : '1.5px',
        transition: 'all 0.22s ease',
      },
      '&:hover fieldset': { borderColor: '#93C5FD' },
      '&.Mui-focused': {
        bgcolor: isDark ? 'rgba(255,255,255,0.08)' : '#fff',
        boxShadow: '0 0 0 4px rgba(59,130,246,0.13)',
      },
      '&.Mui-focused fieldset': { borderColor: '#3B82F6', borderWidth: '2px' },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.9,
      px: 2,
      fontSize: '1rem',
      color: isDark ? '#F1F5F9' : '#0F172A',
      '&::placeholder': {
        color: isDark ? 'rgba(148,163,184,0.65)' : '#CBD5E1',
        opacity: 1,
      },
    },
    '& .MuiInputAdornment-root svg': {
      color: focused === name ? '#3B82F6' : isDark ? '#475569' : '#CBD5E1',
      transition: 'color 0.22s ease',
    },
  });

  return (
    <Box dir="ltr" sx={{
      minHeight: '100vh',
      display: 'flex',
      overflow: 'hidden',
      fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    }}>

      {/* ══════════════════════════════════════════════════════════════
          LEFT PANEL — visible only on desktop (md+)
          Vivid gradient: indigo-600 → blue-500 → cyan-400
      ══════════════════════════════════════════════════════════════ */}
      <Box sx={{
        display: { xs: 'none', md: 'flex' },
        flexDirection: 'column',
        justifyContent: 'center',
        width: '50%',
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(140deg, #4F46E5 0%, #3B82F6 50%, #06B6D4 100%)',
      }}>
        {/* Decorative circles */}
        <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          {/* Large circle — top right */}
          <Box sx={{
            position: 'absolute', top: '-18%', right: '-12%',
            width: '55%', height: '55%',
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.08)',
            animation: 'float1 14s ease-in-out infinite',
          }} />
          {/* Medium circle — bottom left */}
          <Box sx={{
            position: 'absolute', bottom: '-15%', left: '-10%',
            width: '48%', height: '48%',
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.07)',
            animation: 'float2 18s ease-in-out infinite',
          }} />
          {/* Small accent */}
          <Box sx={{
            position: 'absolute', top: '42%', left: '8%',
            width: '22%', height: '22%',
            borderRadius: '50%',
            background: 'rgba(255,255,255,0.05)',
            animation: 'float3 11s ease-in-out infinite',
          }} />
          {/* Dot grid */}
          <Box sx={{
            position: 'absolute', inset: 0,
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.18) 1px, transparent 1px)',
            backgroundSize: '30px 30px',
            opacity: 0.45,
          }} />
        </Box>

        {/* Content */}
        <Box sx={{ position: 'relative', zIndex: 2, px: { md: 5, lg: 7 }, py: 6 }}>

          {/* Logo */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 7 }}>
            <Box sx={{
              height: 56, display: 'flex', alignItems: 'center',
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(12px)',
              borderRadius: '14px',
              border: '1px solid rgba(255,255,255,0.3)',
              px: 1.5, py: 0.75,
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            }}>
              <img
                src="/logo.png"
                alt="High Q Hospitals"
                style={{ height: 40, width: 'auto', objectFit: 'contain', display: 'block' }}
              />
            </Box>
            <Box>
              <Typography sx={{
                fontWeight: 800, fontSize: '1.05rem', color: '#fff',
                letterSpacing: '-0.02em', lineHeight: 1.15,
              }}>
                High Q Hospitals
              </Typography>
              <Typography sx={{
                fontSize: '0.63rem', color: 'rgba(255,255,255,0.65)',
                fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase',
              }}>
                Shahd HR System
              </Typography>
            </Box>
          </Box>

          {/* Kurdish hero text */}
          <Box sx={{ direction: 'rtl', mb: 5 }}>
            <Typography sx={{
              fontSize: { md: '2rem', lg: '2.5rem' },
              fontWeight: 900,
              color: '#fff',
              lineHeight: 1.2,
              letterSpacing: '-0.02em',
              mb: 1.5,
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
            }}>
              بەخێربێیت بۆ
            </Typography>
            <Typography sx={{
              fontSize: { md: '1.7rem', lg: '2.1rem' },
              fontWeight: 900,
              color: 'rgba(255,255,255,0.9)',
              lineHeight: 1.2,
              letterSpacing: '-0.02em',
              mb: 2,
              fontFamily: '"Inter", "Segoe UI", sans-serif',
            }}>
              Shahd HR System
            </Typography>
            <Typography sx={{
              fontSize: '1rem',
              color: 'rgba(255,255,255,0.75)',
              fontWeight: 500,
              lineHeight: 1.6,
              fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
            }}>
              سیستەمی پیشەسازی بەڕێوەبردنی کارمەند و مووچە — یەکەمین هەنگاوت بۆ خزمەتگوزاریی باشتر.
            </Typography>
          </Box>

          {/* Feature checklist */}
          <Box sx={{ direction: 'rtl', display: 'flex', flexDirection: 'column', gap: 2, mb: 6 }}>
            {FEATURES.map(({ icon: Icon, label, sub }) => (
              <Box key={label} sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Box sx={{
                  width: 40, height: 40, borderRadius: '11px', flexShrink: 0,
                  background: 'rgba(255,255,255,0.15)',
                  border: '1px solid rgba(255,255,255,0.25)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon size={18} color="#fff" strokeWidth={2.1} />
                </Box>
                <Box>
                  <Typography sx={{
                    fontSize: '0.85rem', fontWeight: 700, color: '#fff', lineHeight: 1.2,
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  }}>
                    {label}
                  </Typography>
                  <Typography sx={{
                    fontSize: '0.7rem', color: 'rgba(255,255,255,0.6)', mt: 0.2,
                    fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                  }}>
                    {sub}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>

          {/* Stats row */}
          <Box sx={{ display: 'flex', gap: 4, direction: 'ltr' }}>
            {[
              { value: '10k+',  label: 'Employees' },
              { value: '99.9%', label: 'Uptime'    },
              { value: '50+',   label: 'Orgs'       },
            ].map(stat => (
              <Box key={stat.label}>
                <Typography sx={{ fontSize: '1.4rem', fontWeight: 900, color: '#fff', lineHeight: 1 }}>
                  {stat.value}
                </Typography>
                <Typography sx={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.55)', mt: 0.4, fontWeight: 500, letterSpacing: '0.04em' }}>
                  {stat.label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>

        {/* Bottom bar */}
        <Box sx={{
          position: 'absolute', bottom: 0, left: 0, right: 0,
          px: { md: 5, lg: 7 }, py: 2.5,
          borderTop: '1px solid rgba(255,255,255,0.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <Typography sx={{ fontSize: '0.67rem', color: 'rgba(255,255,255,0.35)', fontWeight: 500 }}>
            © 2025 Shahd HR System — Muhammad IT
          </Typography>
          <Box sx={{
            display: 'flex', alignItems: 'center', gap: 0.75,
            px: 1.25, py: 0.5, borderRadius: '20px',
            bgcolor: 'rgba(255,255,255,0.12)',
            border: '1px solid rgba(255,255,255,0.2)',
          }}>
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#6EE7B7', boxShadow: '0 0 5px #6EE7B7' }} />
            <Typography sx={{ fontSize: '0.64rem', fontWeight: 700, color: '#6EE7B7', letterSpacing: '0.05em' }}>
              ONLINE
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* ══════════════════════════════════════════════════════════════
          RIGHT PANEL — form area
          Desktop: clean white / dark bg
          Mobile:  full viewport, soft gradient + floating glass card
      ══════════════════════════════════════════════════════════════ */}
      <Box sx={{
        width: { xs: '100%', md: '50%' },
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
        /* Mobile: vibrant-but-soft gradient; Desktop: plain white / dark */
        background: {
          xs: isDark
            ? 'linear-gradient(145deg, #0F172A 0%, #1E3A5F 50%, #0F172A 100%)'
            : 'linear-gradient(145deg, #EFF6FF 0%, #E0F2FE 50%, #F0FDF4 100%)',
          md: isDark ? '#0D1117' : '#FFFFFF',
        },
        p: { xs: 3, sm: 4, md: 5 },
      }}>

        {/* Mobile blobs */}
        <Box sx={{ display: { xs: 'block', md: 'none' }, position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          <Box sx={{
            position: 'absolute', top: '-8%', right: '-12%',
            width: '55%', height: '45%',
            background: isDark
              ? 'radial-gradient(ellipse, rgba(59,130,246,0.3) 0%, transparent 65%)'
              : 'radial-gradient(ellipse, rgba(59,130,246,0.2) 0%, transparent 65%)',
          }} />
          <Box sx={{
            position: 'absolute', bottom: '-10%', left: '-12%',
            width: '55%', height: '45%',
            background: isDark
              ? 'radial-gradient(ellipse, rgba(6,182,212,0.25) 0%, transparent 65%)'
              : 'radial-gradient(ellipse, rgba(6,182,212,0.15) 0%, transparent 65%)',
          }} />
        </Box>

        {/* Mobile logo */}
        <Box sx={{
          display: { xs: 'flex', md: 'none' },
          flexDirection: 'column', alignItems: 'center', gap: 1.25, mb: 5, zIndex: 2,
        }}>
          <Box sx={{
            px: 2, py: 1,
            borderRadius: '16px',
            background: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.75)',
            backdropFilter: 'blur(12px)',
            border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(59,130,246,0.15)',
            boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
          }}>
            <img
              src="/logo.png"
              alt="High Q Hospitals"
              style={{ height: 56, width: 'auto', objectFit: 'contain', display: 'block' }}
            />
          </Box>
          <Box sx={{ textAlign: 'center' }}>
            <Typography sx={{
              fontWeight: 800, fontSize: '1rem', lineHeight: 1.2,
              color: isDark ? '#F1F5F9' : '#1E3A5F', letterSpacing: '-0.02em',
            }}>
              High Q Hospitals
            </Typography>
            <Typography sx={{
              fontSize: '0.62rem', fontWeight: 600, letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: isDark ? 'rgba(255,255,255,0.45)' : '#3B82F6',
            }}>
              Shahd HR System
            </Typography>
          </Box>
        </Box>

        {/* ── Login card ── */}
        <MotionBox
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          sx={{ width: '100%', maxWidth: 460, zIndex: 2 }}
        >
          {/* Card shell — glass on mobile, flat on desktop */}
          <Box sx={{
            background: {
              xs: isDark ? 'rgba(15,23,42,0.9)' : 'rgba(255,255,255,0.92)',
              md: isDark ? '#161B27' : '#FFFFFF',
            },
            backdropFilter: { xs: 'blur(20px) saturate(160%)', md: 'none' },
            WebkitBackdropFilter: { xs: 'blur(20px) saturate(160%)', md: 'none' },
            borderRadius: { xs: '28px', md: '24px' },
            border: {
              xs: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(226,232,240,0.7)',
              md: isDark ? '1px solid rgba(255,255,255,0.07)' : '1px solid #E2E8F0',
            },
            boxShadow: {
              xs: isDark
                ? '0 32px 72px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.08)'
                : '0 20px 60px rgba(59,130,246,0.12), 0 4px 16px rgba(0,0,0,0.04)',
              md: isDark
                ? '0 4px 32px rgba(0,0,0,0.35)'
                : '0 4px 24px rgba(0,0,0,0.04)',
            },
            p: { xs: 3.5, sm: 4.5 },
          }}>

            {/* Desktop logo inside card */}
            <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: 1.75, mb: 4 }}>
              <Box sx={{
                px: 1.5, py: 0.75, borderRadius: '12px', flexShrink: 0,
                background: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid #E2E8F0',
              }}>
                <img
                  src="/logo.png"
                  alt="High Q Hospitals"
                  style={{ height: 48, width: 'auto', objectFit: 'contain', display: 'block' }}
                />
              </Box>
              <Box>
                <Typography sx={{
                  fontWeight: 800, fontSize: '1rem', lineHeight: 1.2,
                  color: isDark ? '#F1F5F9' : '#0F172A', letterSpacing: '-0.02em',
                }}>
                  High Q Hospitals
                </Typography>
                <Typography sx={{
                  fontSize: '0.62rem', fontWeight: 600, letterSpacing: '0.07em',
                  textTransform: 'uppercase', color: '#3B82F6',
                }}>
                  Shahd HR System
                </Typography>
              </Box>
            </Box>

            {/* Heading */}
            <Box sx={{ mb: 3.5, direction: 'rtl' }}>
              <Typography sx={{
                fontSize: { xs: '1.55rem', sm: '1.75rem' },
                fontWeight: 800,
                color: isDark ? '#F1F5F9' : '#0F172A',
                letterSpacing: '-0.02em', lineHeight: 1.2, mb: 0.75,
                fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
              }}>
                چوونەژوورەوە
              </Typography>
              <Typography sx={{
                fontSize: '0.88rem',
                color: isDark ? '#64748B' : '#94A3B8',
                fontWeight: 400,
                fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
              }}>
                تکایە ئیمەیڵ و وشەی نهێنیت بنووسە
              </Typography>
            </Box>

            {/* Error box */}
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
                  fontSize: '0.83rem', fontWeight: 600,
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                }}>
                  {error}
                </Typography>
              </MotionBox>
            )}

            {/* Form */}
            <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>

              {/* Email */}
              <Box>
                <Typography sx={{
                  fontSize: '0.72rem', fontWeight: 700,
                  color: isDark ? '#94A3B8' : '#64748B',
                  mb: 1, letterSpacing: '0.05em', textTransform: 'uppercase',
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
                  fontSize: '0.72rem', fontWeight: 700,
                  color: isDark ? '#94A3B8' : '#64748B',
                  mb: 1, letterSpacing: '0.05em', textTransform: 'uppercase',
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
                            color: focused === 'password' ? '#3B82F6' : isDark ? '#475569' : '#CBD5E1',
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
                  mt: 0.5,
                  py: 1.9,
                  fontWeight: 700,
                  fontSize: '1rem',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #4F46E5 0%, #3B82F6 60%, #06B6D4 100%)',
                  backgroundSize: '200% auto',
                  color: '#fff',
                  textTransform: 'none',
                  letterSpacing: '0.01em',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 6px 24px rgba(59,130,246,0.4)',
                  fontFamily: '"Vazirmatn", "Noto Sans Arabic", "Inter", sans-serif',
                  '&:hover': {
                    backgroundPosition: 'right center',
                    boxShadow: '0 10px 32px rgba(59,130,246,0.55)',
                    transform: 'translateY(-2px)',
                  },
                  '&:active': { transform: 'translateY(0) scale(0.985)', boxShadow: '0 4px 14px rgba(59,130,246,0.3)' },
                  '&.Mui-disabled': {
                    background: 'linear-gradient(135deg, #4F46E5, #3B82F6)',
                    color: 'rgba(255,255,255,0.6)',
                    boxShadow: 'none', transform: 'none',
                  },
                }}
              >
                {loading
                  ? <CircularProgress size={22} sx={{ color: 'rgba(255,255,255,0.9)' }} />
                  : 'چوونەژوورەوە'}
              </Button>

              {/* Trust badges */}
              <Box sx={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2,
                pt: 0.5,
              }}>
                {['ئەمن', 'شفرەکراو', 'HIPAA'].map(badge => (
                  <Box key={badge} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <CheckCircle size={12} color={isDark ? '#4ADE80' : '#22C55E'} />
                    <Typography sx={{
                      fontSize: '0.68rem', fontWeight: 600,
                      color: isDark ? '#4ADE80' : '#16A34A',
                      fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                    }}>
                      {badge}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>

            {/* Footer divider */}
            <Box sx={{
              mt: 4, pt: 3,
              borderTop: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : '#F1F5F9'}`,
              textAlign: 'center',
            }}>
              <Typography sx={{
                fontSize: '0.7rem',
                color: isDark ? '#334155' : '#CBD5E1',
                fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                fontWeight: 500,
              }}>
                دروست کراوە لەلایەن Muhammad IT
              </Typography>
            </Box>
          </Box>
        </MotionBox>
      </Box>

      {/* Keyframe animations */}
      <style>{`
        @keyframes float1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          40%       { transform: translate(-4%, 6%) scale(1.06); }
          70%       { transform: translate(5%, -4%) scale(0.95); }
        }
        @keyframes float2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33%       { transform: translate(6%, -5%) scale(1.08); }
          66%       { transform: translate(-5%, 7%) scale(0.93); }
        }
        @keyframes float3 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50%       { transform: translate(8%, -10%) scale(1.12); }
        }
      `}</style>
    </Box>
  );
}
