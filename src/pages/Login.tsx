import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress,
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { Eye, EyeOff, KeyRound, Mail, Building2, ArrowRight, Shield, Users, Clock, BarChart3 } from 'lucide-react';
import { motion } from 'motion/react';

const MotionBox = motion.create(Box);

export default function Login() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [focused, setFocused]   = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Please fill in all fields.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your details and try again.');
    } finally {
      setLoading(false);
    }
  };

  const fieldSx = (name: string) => ({
    '& .MuiOutlinedInput-root': {
      borderRadius: '16px',
      bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.9)',
      backdropFilter: 'blur(8px)',
      transition: 'all 0.25s ease',
      '& fieldset': {
        borderColor: focused === name
          ? 'rgba(99,102,241,0.7)'
          : isDark ? 'rgba(255,255,255,0.12)' : 'rgba(203,213,225,0.9)',
        borderWidth: focused === name ? '2px' : '1.5px',
        transition: 'all 0.25s ease',
      },
      '&:hover fieldset': {
        borderColor: 'rgba(99,102,241,0.5)',
      },
      '&.Mui-focused': {
        bgcolor: isDark ? 'rgba(255,255,255,0.08)' : '#fff',
        boxShadow: '0 0 0 4px rgba(99,102,241,0.12)',
      },
      '&.Mui-focused fieldset': {
        borderColor: '#6366f1',
        borderWidth: '2px',
      },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.85,
      px: 2,
      fontSize: '1rem',
      color: isDark ? '#F1F5F9' : '#0F172A',
      '&::placeholder': {
        color: isDark ? 'rgba(148,163,184,0.7)' : 'rgba(100,116,139,0.6)',
        opacity: 1,
      },
    },
    '& .MuiInputAdornment-root svg': {
      transition: 'color 0.25s ease',
      color: focused === name ? '#6366f1' : isDark ? '#64748B' : '#94A3B8',
    },
  });

  const labelSx = {
    fontSize: '0.72rem',
    fontWeight: 700,
    color: isDark ? '#94A3B8' : '#475569',
    mb: 1,
    letterSpacing: '0.06em',
    textTransform: 'uppercase' as const,
  };

  const features = [
    { icon: Users,    label: 'HR Management',   sub: 'Full workforce control'    },
    { icon: Clock,    label: 'Attendance',       sub: 'Real-time tracking'        },
    { icon: BarChart3,label: 'Payroll',          sub: 'Automated processing'      },
    { icon: Shield,   label: 'Role-based Access',sub: 'Enterprise security'       },
  ];

  return (
    <Box dir="ltr" sx={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'row',
      overflow: 'hidden',
      fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    }}>

      {/* ── LEFT PANEL (desktop only) ────────────────────────── */}
      <Box sx={{
        display: { xs: 'none', md: 'flex' },
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '50%',
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(145deg, #0F172A 0%, #1E1B4B 35%, #312E81 65%, #1E1B4B 100%)',
      }}>
        {/* Animated background orbs */}
        <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          <Box sx={{
            position: 'absolute', top: '-20%', left: '-15%',
            width: '75%', height: '75%',
            background: 'radial-gradient(ellipse, rgba(99,102,241,0.4) 0%, transparent 65%)',
            animation: 'orb1 14s ease-in-out infinite',
          }} />
          <Box sx={{
            position: 'absolute', bottom: '-25%', right: '-15%',
            width: '70%', height: '70%',
            background: 'radial-gradient(ellipse, rgba(79,70,229,0.3) 0%, transparent 65%)',
            animation: 'orb2 18s ease-in-out infinite',
          }} />
          <Box sx={{
            position: 'absolute', top: '35%', right: '10%',
            width: '45%', height: '45%',
            background: 'radial-gradient(ellipse, rgba(139,92,246,0.2) 0%, transparent 65%)',
            animation: 'orb3 11s ease-in-out infinite',
          }} />
          {/* Subtle grid */}
          <Box sx={{
            position: 'absolute', inset: 0,
            backgroundImage: `
              linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)
            `,
            backgroundSize: '56px 56px',
          }} />
        </Box>

        {/* Top logo */}
        <Box sx={{ position: 'relative', zIndex: 2, p: 5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box sx={{
              width: 46, height: 46, borderRadius: '13px',
              background: 'linear-gradient(135deg, #6366f1, #8B5CF6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 32px rgba(99,102,241,0.45)',
            }}>
              <Building2 size={22} color="#fff" strokeWidth={2.2} />
            </Box>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '1.15rem', color: '#fff', letterSpacing: '-0.02em', lineHeight: 1.1 }}>
                Shahd HR System
              </Typography>
              <Typography sx={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', fontWeight: 500, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                Enterprise Suite
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* Center content */}
        <Box sx={{ position: 'relative', zIndex: 2, px: 5, pb: 2 }}>
          <Typography sx={{
            fontSize: { md: '2.4rem', lg: '3rem' },
            fontWeight: 900,
            color: '#fff',
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            mb: 2,
          }}>
            Smarter HR,{' '}
            <Box component="span" sx={{
              background: 'linear-gradient(90deg, #818CF8, #A78BFA, #C4B5FD)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              Simpler Work.
            </Box>
          </Typography>

          <Typography sx={{
            fontSize: '1.2rem', fontWeight: 700,
            color: 'rgba(255,255,255,0.8)', lineHeight: 1.5,
            mb: 1, direction: 'rtl', textAlign: 'right',
            fontFamily: '"Noto Sans Arabic", "Segoe UI", sans-serif',
          }}>
            سیستەمی بەڕێوەبردنی کارمەندان
          </Typography>
          <Typography sx={{ fontSize: '0.9rem', color: 'rgba(255,255,255,0.4)', fontWeight: 400, mb: 5 }}>
            Streamline every aspect of your workforce.
          </Typography>

          {/* Feature cards */}
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            {features.map(({ icon: Icon, label, sub }) => (
              <Box key={label} sx={{
                p: 2,
                borderRadius: '16px',
                bgcolor: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.08)',
                backdropFilter: 'blur(12px)',
                display: 'flex', alignItems: 'flex-start', gap: 1.5,
                transition: 'all 0.2s',
                '&:hover': { bgcolor: 'rgba(255,255,255,0.09)', borderColor: 'rgba(99,102,241,0.3)' },
              }}>
                <Box sx={{
                  width: 32, height: 32, borderRadius: '9px', flexShrink: 0,
                  background: 'linear-gradient(135deg, rgba(99,102,241,0.3), rgba(139,92,246,0.3))',
                  border: '1px solid rgba(99,102,241,0.3)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon size={15} color="#A78BFA" strokeWidth={2.2} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#fff', lineHeight: 1.2 }}>
                    {label}
                  </Typography>
                  <Typography sx={{ fontSize: '0.65rem', color: 'rgba(255,255,255,0.4)', mt: 0.3 }}>
                    {sub}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>

          {/* Stats */}
          <Box sx={{ display: 'flex', gap: 4, mt: 4 }}>
            {[
              { value: '10k+', label: 'Employees managed' },
              { value: '99.9%', label: 'Uptime SLA' },
              { value: '50+', label: 'Organisations' },
            ].map((stat) => (
              <Box key={stat.label}>
                <Typography sx={{ fontSize: '1.3rem', fontWeight: 900, color: '#fff', lineHeight: 1 }}>
                  {stat.value}
                </Typography>
                <Typography sx={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.4)', mt: 0.5, fontWeight: 500 }}>
                  {stat.label}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>

        {/* Bottom bar */}
        <Box sx={{
          position: 'relative', zIndex: 2,
          px: 5, py: 3,
          borderTop: '1px solid rgba(255,255,255,0.06)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <Typography sx={{ fontSize: '0.68rem', color: 'rgba(255,255,255,0.25)', fontWeight: 500 }}>
            © 2025 Shahd HR System — Muhammad IT
          </Typography>
          <Box sx={{
            px: 1.5, py: 0.5, borderRadius: '20px',
            bgcolor: 'rgba(16,185,129,0.12)',
            border: '1px solid rgba(16,185,129,0.25)',
            display: 'flex', alignItems: 'center', gap: 0.75,
          }}>
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: '#34D399', boxShadow: '0 0 6px #34D399' }} />
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#34D399', letterSpacing: '0.06em' }}>
              SYSTEM ONLINE
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* ── RIGHT PANEL / Mobile full page ──────────────────── */}
      <Box sx={{
        width: { xs: '100%', md: '50%' },
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
        minHeight: '100vh',
        /* Light gradient on mobile, plain bg on desktop */
        background: {
          xs: isDark
            ? 'linear-gradient(145deg, #0F172A 0%, #1E1B4B 100%)'
            : 'linear-gradient(145deg, #EFF6FF 0%, #EEF2FF 50%, #F5F3FF 100%)',
          md: isDark ? '#0F172A' : '#F8FAFC',
        },
        p: { xs: 2.5, sm: 4 },
      }}>
        {/* Decorative blobs — mobile only */}
        <Box sx={{ display: { xs: 'block', md: 'none' }, position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          <Box sx={{
            position: 'absolute', top: '-10%', right: '-15%',
            width: '60%', height: '50%',
            background: isDark
              ? 'radial-gradient(ellipse, rgba(99,102,241,0.35) 0%, transparent 70%)'
              : 'radial-gradient(ellipse, rgba(99,102,241,0.18) 0%, transparent 70%)',
          }} />
          <Box sx={{
            position: 'absolute', bottom: '-10%', left: '-15%',
            width: '60%', height: '50%',
            background: isDark
              ? 'radial-gradient(ellipse, rgba(139,92,246,0.25) 0%, transparent 70%)'
              : 'radial-gradient(ellipse, rgba(139,92,246,0.12) 0%, transparent 70%)',
          }} />
        </Box>

        {/* Mobile logo */}
        <Box sx={{
          display: { xs: 'flex', md: 'none' },
          alignItems: 'center', gap: 1.5,
          mb: 5, position: 'relative', zIndex: 2,
        }}>
          <Box sx={{
            width: 44, height: 44, borderRadius: '12px',
            background: 'linear-gradient(135deg, #6366f1, #8B5CF6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 8px 24px rgba(99,102,241,0.4)',
          }}>
            <Building2 size={21} color="#fff" strokeWidth={2.2} />
          </Box>
          <Box>
            <Typography sx={{
              fontWeight: 800, fontSize: '1.1rem', lineHeight: 1.1,
              color: isDark ? '#fff' : '#1E1B4B',
              letterSpacing: '-0.02em',
            }}>
              Shahd HR System
            </Typography>
            <Typography sx={{
              fontSize: '0.62rem', letterSpacing: '0.07em', textTransform: 'uppercase',
              color: isDark ? 'rgba(255,255,255,0.4)' : '#6366f1', fontWeight: 600,
            }}>
              Enterprise Suite
            </Typography>
          </Box>
        </Box>

        {/* ── Login card ── */}
        <MotionBox
          initial={{ opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          sx={{ width: '100%', maxWidth: 440, position: 'relative', zIndex: 2 }}
        >
          <Box sx={{
            background: isDark
              ? 'rgba(15,23,42,0.85)'
              : 'rgba(255,255,255,0.82)',
            backdropFilter: 'blur(20px) saturate(180%)',
            WebkitBackdropFilter: 'blur(20px) saturate(180%)',
            borderRadius: '28px',
            border: isDark
              ? '1px solid rgba(255,255,255,0.09)'
              : '1px solid rgba(203,213,225,0.6)',
            boxShadow: isDark
              ? '0 32px 80px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.07)'
              : '0 8px 40px rgba(99,102,241,0.10), 0 1px 3px rgba(15,23,42,0.05)',
            p: { xs: 3.5, sm: 4.5 },
          }}>

            {/* Desktop logo inside card */}
            <Box sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: 1.5, mb: 3.5 }}>
              <Box sx={{
                width: 44, height: 44, borderRadius: '12px',
                background: 'linear-gradient(135deg, #6366f1, #8B5CF6)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 6px 20px rgba(99,102,241,0.38)',
              }}>
                <Building2 size={20} color="#fff" strokeWidth={2.3} />
              </Box>
              <Box>
                <Typography sx={{
                  fontWeight: 800, fontSize: '1.05rem', lineHeight: 1.1,
                  color: isDark ? '#F1F5F9' : '#0F172A', letterSpacing: '-0.02em',
                }}>
                  Shahd HR System
                </Typography>
                <Typography sx={{
                  fontSize: '0.62rem', letterSpacing: '0.07em', textTransform: 'uppercase',
                  color: '#6366f1', fontWeight: 600,
                }}>
                  Enterprise Suite
                </Typography>
              </Box>
            </Box>

            {/* Heading */}
            <Box sx={{ mb: 3.5 }}>
              <Typography sx={{
                fontSize: { xs: '1.6rem', sm: '1.8rem' },
                fontWeight: 800,
                color: isDark ? '#F1F5F9' : '#0F172A',
                letterSpacing: '-0.03em', lineHeight: 1.15, mb: 0.75,
              }}>
                Welcome back
              </Typography>
              <Typography sx={{
                fontSize: '0.88rem',
                color: isDark ? '#64748B' : '#94A3B8',
                fontWeight: 400,
              }}>
                Sign in to your organisation portal
              </Typography>
            </Box>

            {/* Error */}
            {error && (
              <MotionBox
                initial={{ opacity: 0, y: -8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                sx={{
                  mb: 3, px: 3, py: 1.75,
                  borderRadius: '14px',
                  bgcolor: isDark ? 'rgba(220,38,38,0.1)' : 'rgba(254,226,226,0.8)',
                  border: isDark ? '1px solid rgba(220,38,38,0.25)' : '1px solid rgba(252,165,165,0.6)',
                }}
              >
                <Typography sx={{ color: isDark ? '#F87171' : '#DC2626', fontSize: '0.83rem', fontWeight: 500, textAlign: 'center' }}>
                  {error}
                </Typography>
              </MotionBox>
            )}

            {/* Form */}
            <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>

              {/* Email field */}
              <Box>
                <Typography sx={labelSx}>Email Address</Typography>
                <TextField
                  placeholder="you@organisation.com"
                  type="text"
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

              {/* Password field */}
              <Box>
                <Typography sx={labelSx}>Password</Typography>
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
                      <InputAdornment position="end" sx={{ gap: 0.5 }}>
                        <IconButton
                          size="small"
                          onClick={() => setShowPass(v => !v)}
                          tabIndex={-1}
                          sx={{ color: focused === 'password' ? '#6366f1' : isDark ? '#475569' : '#94A3B8', transition: 'color 0.2s' }}
                        >
                          {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                        </IconButton>
                        <KeyRound size={17} style={{ color: focused === 'password' ? '#6366f1' : isDark ? '#475569' : '#94A3B8', transition: 'color 0.25s' }} />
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
                  py: 1.85,
                  fontWeight: 700,
                  fontSize: '0.98rem',
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, #4F46E5 0%, #6366f1 50%, #7C3AED 100%)',
                  backgroundSize: '200% auto',
                  color: '#FFFFFF',
                  textTransform: 'none',
                  letterSpacing: '0.01em',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 6px 24px rgba(99,102,241,0.38)',
                  '&:hover': {
                    backgroundPosition: 'right center',
                    boxShadow: '0 10px 32px rgba(99,102,241,0.5)',
                    transform: 'translateY(-2px)',
                  },
                  '&:active': { transform: 'translateY(0) scale(0.98)', boxShadow: '0 4px 16px rgba(99,102,241,0.3)' },
                  '&.Mui-disabled': {
                    background: 'linear-gradient(135deg, #4F46E5, #6366f1)',
                    color: 'rgba(255,255,255,0.65)',
                    boxShadow: 'none',
                    transform: 'none',
                  },
                }}
              >
                {loading
                  ? <CircularProgress size={22} sx={{ color: 'rgba(255,255,255,0.9)' }} />
                  : t('logInBtn')}
              </Button>
            </Box>

            {/* Footer */}
            <Box sx={{
              mt: 4, pt: 3,
              borderTop: '1px solid',
              borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(226,232,240,0.8)',
              textAlign: 'center',
            }}>
              <Typography sx={{
                fontSize: '0.7rem',
                color: isDark ? '#334155' : '#CBD5E1',
                direction: 'rtl',
                fontFamily: '"Noto Sans Arabic", "Segoe UI", sans-serif',
                fontWeight: 500,
              }}>
                دروست کراوە لەلایەن Muhammad IT
              </Typography>
            </Box>
          </Box>

          {/* Below-card hint */}
          <Typography sx={{
            display: 'block', textAlign: 'center', mt: 2.5,
            color: isDark ? '#1E293B' : '#CBD5E1',
            fontSize: '0.67rem', fontWeight: 500,
            letterSpacing: '0.07em', textTransform: 'uppercase',
          }}>
            Shahd HR — Multi-Tenant Payroll & HR SaaS
          </Typography>
        </MotionBox>
      </Box>

      {/* ── Keyframe animations ───────────────────────────────── */}
      <style>{`
        @keyframes orb1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33%       { transform: translate(5%, 9%) scale(1.08); }
          66%       { transform: translate(-4%, 4%) scale(0.94); }
        }
        @keyframes orb2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          40%       { transform: translate(-6%, -5%) scale(1.1); }
          70%       { transform: translate(4%, -8%) scale(0.91); }
        }
        @keyframes orb3 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50%       { transform: translate(-8%, 10%) scale(1.15); }
        }
      `}</style>
    </Box>
  );
}
