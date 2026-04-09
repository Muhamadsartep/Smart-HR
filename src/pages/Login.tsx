import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress,
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Eye, EyeOff, KeyRound, Mail, Building2, ArrowRight, Zap } from 'lucide-react';
import { motion } from 'motion/react';

const MotionBox = motion.create(Box);

export default function Login() {
  const { login } = useAuth();
  const { t } = useLanguage();

  const [slug, setSlug]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [focused, setFocused]   = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug.trim() || !email.trim() || !password) {
      setError('Please fill in all fields.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password, slug.trim().toLowerCase());
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your details and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGodMode = async () => {
    setLoading(true);
    setError('');
    try {
      await login('admin@gmc.com', 'password123', 'gmc');
    } catch (err: any) {
      setError(err.message || 'God Mode login failed.');
    } finally {
      setLoading(false);
    }
  };

  const fieldSx = (name: string) => ({
    '& .MuiOutlinedInput-root': {
      borderRadius: '14px',
      bgcolor: 'rgba(255,255,255,0.07)',
      backdropFilter: 'blur(8px)',
      transition: 'all 0.25s ease',
      '& fieldset': {
        borderColor: focused === name
          ? 'rgba(99,102,241,0.8)'
          : 'rgba(255,255,255,0.15)',
        borderWidth: focused === name ? '1.5px' : '1px',
        transition: 'all 0.25s ease',
      },
      '&:hover fieldset': {
        borderColor: 'rgba(99,102,241,0.5)',
      },
      '&.Mui-focused': {
        bgcolor: 'rgba(255,255,255,0.12)',
        boxShadow: '0 0 0 3px rgba(99,102,241,0.15)',
      },
      '&.Mui-focused fieldset': {
        borderColor: '#6366f1',
        borderWidth: '1.5px',
      },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.6,
      fontSize: '0.9rem',
      color: '#0F172A',
      '&::placeholder': { color: 'rgba(100,116,139,0.7)', opacity: 1 },
    },
    '& .MuiInputAdornment-root svg': {
      transition: 'color 0.25s ease',
      color: focused === name ? '#6366f1' : '#94A3B8',
    },
  });

  const labelSx = {
    fontSize: '0.75rem',
    fontWeight: 700,
    color: '#475569',
    mb: 0.75,
    letterSpacing: '0.04em',
    textTransform: 'uppercase' as const,
  };

  return (
    <Box dir="ltr" sx={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'row',
      overflow: 'hidden',
      fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    }}>

      {/* ── LEFT PANEL ──────────────────────────────────────────── */}
      <Box sx={{
        display: { xs: 'none', md: 'flex' },
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '60%',
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(135deg, #0F172A 0%, #1E1B4B 30%, #312E81 60%, #0F172A 100%)',
      }}>
        {/* Animated orbs */}
        <Box sx={{
          position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none',
        }}>
          <Box sx={{
            position: 'absolute',
            top: '-15%', left: '-10%',
            width: '70%', height: '70%',
            background: 'radial-gradient(ellipse at center, rgba(99,102,241,0.35) 0%, transparent 65%)',
            animation: 'orb1 12s ease-in-out infinite',
          }} />
          <Box sx={{
            position: 'absolute',
            bottom: '-20%', right: '-10%',
            width: '65%', height: '65%',
            background: 'radial-gradient(ellipse at center, rgba(16,185,129,0.25) 0%, transparent 65%)',
            animation: 'orb2 15s ease-in-out infinite',
          }} />
          <Box sx={{
            position: 'absolute',
            top: '40%', right: '15%',
            width: '40%', height: '40%',
            background: 'radial-gradient(ellipse at center, rgba(139,92,246,0.2) 0%, transparent 65%)',
            animation: 'orb3 10s ease-in-out infinite',
          }} />

          {/* Grid overlay */}
          <Box sx={{
            position: 'absolute', inset: 0,
            backgroundImage: `
              linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)
            `,
            backgroundSize: '60px 60px',
          }} />
        </Box>

        {/* Top logo mark */}
        <Box sx={{ position: 'relative', zIndex: 2, p: 5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Box sx={{
              width: 44, height: 44,
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #6366f1, #8B5CF6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 32px rgba(99,102,241,0.4)',
            }}>
              <Building2 size={22} color="#fff" strokeWidth={2.2} />
            </Box>
            <Typography sx={{
              fontWeight: 800, fontSize: '1.2rem', color: '#fff',
              letterSpacing: '-0.02em',
            }}>
              Kalar HR
            </Typography>
          </Box>
        </Box>

        {/* Center hero text */}
        <Box sx={{ position: 'relative', zIndex: 2, px: 5, pb: 4 }}>
          {/* Floating feature badges */}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 5 }}>
            {[
              { label: 'HR Management', color: 'rgba(99,102,241,0.3)', border: 'rgba(99,102,241,0.5)' },
              { label: 'Payroll', color: 'rgba(16,185,129,0.2)', border: 'rgba(16,185,129,0.4)' },
              { label: 'Attendance', color: 'rgba(245,158,11,0.2)', border: 'rgba(245,158,11,0.4)' },
              { label: 'Leave Tracking', color: 'rgba(139,92,246,0.2)', border: 'rgba(139,92,246,0.4)' },
            ].map((badge) => (
              <Box key={badge.label} sx={{
                px: 1.5, py: 0.6,
                borderRadius: '20px',
                bgcolor: badge.color,
                border: `1px solid ${badge.border}`,
                backdropFilter: 'blur(8px)',
              }}>
                <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: 'rgba(255,255,255,0.9)', letterSpacing: '0.02em' }}>
                  {badge.label}
                </Typography>
              </Box>
            ))}
          </Box>

          <Typography sx={{
            fontSize: { md: '2.6rem', lg: '3.2rem' },
            fontWeight: 900,
            color: '#fff',
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            mb: 3,
          }}>
            The Future of{' '}
            <Box component="span" sx={{
              background: 'linear-gradient(90deg, #818CF8, #A78BFA, #34D399)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}>
              Enterprise HR
            </Box>
          </Typography>

          <Typography sx={{
            fontSize: '1.35rem',
            fontWeight: 700,
            color: 'rgba(255,255,255,0.85)',
            lineHeight: 1.5,
            mb: 1.5,
            direction: 'rtl',
            textAlign: 'right',
            fontFamily: '"Noto Sans Arabic", "Segoe UI", sans-serif',
          }}>
            سیستەمی بەڕێوەبردنی پێشکەوتوو
          </Typography>
          <Typography sx={{
            fontSize: '0.95rem',
            color: 'rgba(255,255,255,0.45)',
            fontWeight: 400,
          }}>
            Streamline every aspect of your workforce
          </Typography>

          {/* Stats row */}
          <Box sx={{ display: 'flex', gap: 4, mt: 5 }}>
            {[
              { value: '10k+', label: 'Employees managed' },
              { value: '99.9%', label: 'Uptime SLA' },
              { value: '50+', label: 'Organisations' },
            ].map((stat) => (
              <Box key={stat.label}>
                <Typography sx={{ fontSize: '1.4rem', fontWeight: 900, color: '#fff', lineHeight: 1 }}>
                  {stat.value}
                </Typography>
                <Typography sx={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.45)', mt: 0.5, fontWeight: 500 }}>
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
          borderTop: '1px solid rgba(255,255,255,0.07)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <Typography sx={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.3)', fontWeight: 500 }}>
            © 2025 Kalar HR — Muhammad IT
          </Typography>
          <Box sx={{
            px: 1.5, py: 0.5,
            borderRadius: '20px',
            bgcolor: 'rgba(16,185,129,0.15)',
            border: '1px solid rgba(16,185,129,0.3)',
          }}>
            <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#34D399', letterSpacing: '0.05em' }}>
              ● SYSTEM ONLINE
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* ── RIGHT PANEL ─────────────────────────────────────────── */}
      <Box sx={{
        width: { xs: '100%', md: '40%' },
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        overflow: 'hidden',
        background: { xs: 'linear-gradient(135deg, #0F172A, #1E1B4B)', md: '#F8FAFC' },
        p: { xs: 2, sm: 4 },
      }}>
        {/* Mobile-only gradient orb */}
        <Box sx={{
          display: { xs: 'block', md: 'none' },
          position: 'absolute', top: '-20%', left: '50%',
          transform: 'translateX(-50%)',
          width: '120%', height: '60%',
          background: 'radial-gradient(ellipse, rgba(99,102,241,0.4) 0%, transparent 70%)',
          pointerEvents: 'none',
        }} />

        {/* Mobile logo */}
        <Box sx={{
          display: { xs: 'flex', md: 'none' },
          alignItems: 'center', gap: 1.5,
          mb: 4, position: 'relative', zIndex: 2,
        }}>
          <Box sx={{
            width: 40, height: 40,
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #6366f1, #8B5CF6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Building2 size={20} color="#fff" />
          </Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.1rem', color: '#fff' }}>
            Kalar HR
          </Typography>
        </Box>

        {/* Login card */}
        <MotionBox
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          sx={{
            width: '100%',
            maxWidth: 420,
            position: 'relative',
            zIndex: 2,
          }}
        >
          {/* Glassmorphism card */}
          <Box sx={{
            background: { xs: 'rgba(255,255,255,0.07)', md: '#ffffff' },
            backdropFilter: { xs: 'blur(20px)', md: 'none' },
            borderRadius: '24px',
            border: {
              xs: '1px solid rgba(255,255,255,0.12)',
              md: '1px solid rgba(226,232,240,0.8)',
            },
            boxShadow: {
              xs: '0 25px 80px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.1)',
              md: '0 4px 24px rgba(15,23,42,0.06), 0 1px 2px rgba(15,23,42,0.04)',
            },
            p: { xs: 3.5, sm: 4.5 },
          }}>

            {/* Header */}
            <Box sx={{ mb: 4 }}>
              <Box sx={{
                display: { xs: 'none', md: 'flex' },
                alignItems: 'center', gap: 1.5, mb: 3,
              }}>
                <Box sx={{
                  width: 42, height: 42,
                  borderRadius: '11px',
                  background: 'linear-gradient(135deg, #6366f1, #8B5CF6)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 4px 16px rgba(99,102,241,0.35)',
                }}>
                  <Building2 size={20} color="#fff" strokeWidth={2.3} />
                </Box>
                <Typography sx={{
                  fontWeight: 800, fontSize: '1.1rem',
                  color: '#0F172A', letterSpacing: '-0.02em',
                }}>
                  Kalar HR
                </Typography>
              </Box>

              <Typography sx={{
                fontSize: { xs: '1.55rem', sm: '1.75rem' },
                fontWeight: 800,
                color: { xs: '#fff', md: '#0F172A' },
                letterSpacing: '-0.03em',
                lineHeight: 1.2,
                mb: 0.75,
              }}>
                Welcome back
              </Typography>
              <Typography sx={{
                fontSize: '0.875rem',
                color: { xs: 'rgba(255,255,255,0.5)', md: '#64748B' },
                fontWeight: 400,
              }}>
                Sign in to your organisation portal
              </Typography>
            </Box>

            {/* Error message */}
            {error && (
              <MotionBox
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                sx={{
                  mb: 3, px: 3, py: 1.5,
                  borderRadius: '12px',
                  bgcolor: 'rgba(220,38,38,0.08)',
                  border: '1px solid rgba(220,38,38,0.2)',
                }}
              >
                <Typography sx={{ color: '#EF4444', fontSize: '0.82rem', fontWeight: 500, textAlign: 'center' }}>
                  {error}
                </Typography>
              </MotionBox>
            )}

            {/* Form */}
            <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>

              {/* Organisation slug */}
              <Box>
                <Typography sx={labelSx}>Organisation</Typography>
                <TextField
                  placeholder="e.g. gmc or shyaw"
                  type="text"
                  value={slug}
                  onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  fullWidth required autoFocus autoComplete="off"
                  inputProps={{ dir: 'ltr' }}
                  onFocus={() => setFocused('slug')}
                  onBlur={() => setFocused(null)}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <Building2 size={17} />
                      </InputAdornment>
                    ),
                  }}
                  sx={fieldSx('slug')}
                />
              </Box>

              {/* Email */}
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
                        <Mail size={17} />
                      </InputAdornment>
                    ),
                  }}
                  sx={fieldSx('email')}
                />
              </Box>

              {/* Password */}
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
                        <IconButton size="small" onClick={() => setShowPass(v => !v)} tabIndex={-1}
                          sx={{ color: focused === 'password' ? '#6366f1' : '#94A3B8', transition: 'color 0.2s' }}>
                          {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                        </IconButton>
                        <KeyRound size={16} style={{ color: focused === 'password' ? '#6366f1' : '#94A3B8', transition: 'color 0.25s' }} />
                      </InputAdornment>
                    ),
                  }}
                  sx={fieldSx('password')}
                />
              </Box>

              {/* Primary CTA */}
              <Button
                type="submit"
                variant="contained"
                fullWidth
                size="large"
                disabled={loading}
                disableElevation
                endIcon={!loading && <ArrowRight size={18} />}
                sx={{
                  mt: 0.5,
                  py: 1.7,
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #4F46E5 0%, #6366f1 50%, #7C3AED 100%)',
                  backgroundSize: '200% auto',
                  color: '#FFFFFF',
                  textTransform: 'none',
                  letterSpacing: '0.01em',
                  transition: 'all 0.3s ease',
                  boxShadow: '0 4px 20px rgba(99,102,241,0.35)',
                  '&:hover': {
                    backgroundPosition: 'right center',
                    boxShadow: '0 8px 28px rgba(99,102,241,0.5)',
                    transform: 'translateY(-2px)',
                  },
                  '&:active': { transform: 'translateY(0) scale(0.98)' },
                  '&:disabled': {
                    background: 'linear-gradient(135deg, #4F46E5, #6366f1)',
                    color: 'rgba(255,255,255,0.7)',
                    boxShadow: 'none',
                    transform: 'none',
                  },
                }}
              >
                {loading
                  ? <CircularProgress size={20} sx={{ color: 'rgba(255,255,255,0.9)' }} />
                  : t('logInBtn')}
              </Button>

              {/* Divider */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, my: -0.5 }}>
                <Box sx={{ flex: 1, height: '1px', bgcolor: { xs: 'rgba(255,255,255,0.1)', md: '#E2E8F0' } }} />
                <Typography sx={{ fontSize: '0.7rem', color: { xs: 'rgba(255,255,255,0.3)', md: '#CBD5E1' }, fontWeight: 600, letterSpacing: '0.05em' }}>
                  DEV
                </Typography>
                <Box sx={{ flex: 1, height: '1px', bgcolor: { xs: 'rgba(255,255,255,0.1)', md: '#E2E8F0' } }} />
              </Box>

              {/* God Mode button */}
              <Button
                type="button"
                variant="contained"
                fullWidth
                size="large"
                disableElevation
                disabled={loading}
                onClick={handleGodMode}
                startIcon={<Zap size={17} />}
                sx={{
                  py: 1.5,
                  fontWeight: 800,
                  fontSize: '0.85rem',
                  borderRadius: '14px',
                  background: 'linear-gradient(135deg, #DC2626 0%, #B91C1C 100%)',
                  color: '#FFFFFF',
                  textTransform: 'none',
                  letterSpacing: '0.01em',
                  border: '1.5px solid rgba(220,38,38,0.5)',
                  boxShadow: '0 0 20px rgba(220,38,38,0.3)',
                  transition: 'all 0.25s ease',
                  '&:hover': {
                    background: 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
                    boxShadow: '0 0 30px rgba(220,38,38,0.55)',
                    transform: 'translateY(-2px)',
                  },
                  '&:active': { transform: 'translateY(0) scale(0.98)' },
                  '&:disabled': { opacity: 0.55, transform: 'none' },
                }}
              >
                God Mode — Super Admin
              </Button>
            </Box>

            {/* Footer inside card */}
            <Box sx={{ mt: 4, pt: 3, borderTop: '1px solid', borderColor: { xs: 'rgba(255,255,255,0.07)', md: '#F1F5F9' }, textAlign: 'center' }}>
              <Typography sx={{
                fontSize: '0.7rem',
                color: { xs: 'rgba(255,255,255,0.25)', md: '#94A3B8' },
                direction: 'rtl',
                fontFamily: '"Noto Sans Arabic", "Segoe UI", sans-serif',
                fontWeight: 500,
              }}>
                دروست کراوە لەلایەن Muhammad IT
              </Typography>
            </Box>
          </Box>

          {/* Below-card label */}
          <Typography sx={{
            display: 'block',
            textAlign: 'center',
            mt: 2.5,
            color: { xs: 'rgba(255,255,255,0.2)', md: '#CBD5E1' },
            fontSize: '0.68rem',
            fontWeight: 500,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
          }}>
            Multi-Tenant HR & Payroll SaaS
          </Typography>
        </MotionBox>
      </Box>

      {/* ── Global keyframe animations ───────────────────────── */}
      <style>{`
        @keyframes orb1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33%       { transform: translate(5%, 8%) scale(1.08); }
          66%       { transform: translate(-4%, 4%) scale(0.95); }
        }
        @keyframes orb2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          40%       { transform: translate(-6%, -5%) scale(1.1); }
          70%       { transform: translate(4%, -8%) scale(0.92); }
        }
        @keyframes orb3 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50%       { transform: translate(-8%, 10%) scale(1.15); }
        }
      `}</style>
    </Box>
  );
}
