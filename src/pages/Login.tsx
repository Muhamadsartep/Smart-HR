import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, Alert, CircularProgress, Chip, Divider, useTheme
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { motion } from 'motion/react';

const DEMO_ACCOUNTS = [
  { role: 'Super Admin',     email: 'admin@medicore.com',         password: 'admin123', color: '#1e40af' },
  { role: 'HR Manager',      email: 'sarah.jenkins@hospital.org', password: 'hr123',    color: '#0d9488' },
  { role: 'Department Head', email: 'james.lee@medicore.com',     password: 'dept123',  color: '#0369a1' },
  { role: 'Staff Member',    email: 'mark.wilson@hospital.org',   password: 'staff123', color: '#047857' },
];

export default function Login() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const theme = useTheme();

  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('تکایە ئیمەیڵ و پاسۆردەکەت داخڵ بکە.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err.message || 'چوونەژوورەوە سەرنەکەوت. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  };

  const isDark = theme.palette.mode === 'dark';

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: { xs: 'column', md: 'row' } }}>

      {/* ── IMAGE PANEL ── */}
      <Box sx={{
        position: 'relative',
        flex: { md: '0 0 58%' },
        minHeight: { xs: 260, md: '100vh' },
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
      }}>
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
            objectPosition: 'center top',
          }}
        />

        {/* Gradient: transparent at top, deep blue at bottom */}
        <Box sx={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(to bottom, rgba(3,30,80,0.18) 0%, rgba(3,30,80,0.55) 55%, rgba(3,30,80,0.92) 100%)',
        }} />

        {/* Subtle cross grid texture */}
        <Box sx={{
          position: 'absolute',
          inset: 0,
          opacity: 0.035,
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56'%3E%3Crect x='24' y='14' width='8' height='28' fill='white' rx='2'/%3E%3Crect x='14' y='24' width='28' height='8' fill='white' rx='2'/%3E%3C/svg%3E")`,
          backgroundSize: '56px 56px',
          pointerEvents: 'none',
        }} />

        {/* Top-left badge */}
        <Box sx={{
          position: 'absolute',
          top: 28,
          left: 28,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          bgcolor: 'rgba(255,255,255,0.12)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255,255,255,0.2)',
          px: 2,
          py: 1,
          borderRadius: 2,
        }}>
          <Box sx={{
            width: 32,
            height: 32,
            borderRadius: '8px',
            bgcolor: '#2563eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18,
            fontWeight: 900,
            color: 'white',
            letterSpacing: -1,
          }}>+</Box>
          <Box>
            <Typography sx={{ color: 'white', fontWeight: 700, fontSize: 12, lineHeight: 1 }}>
              HIGH Q HOSPITALS
            </Typography>
            <Typography sx={{ color: 'rgba(255,255,255,0.65)', fontSize: 10, lineHeight: 1.4 }}>
              Garmyan Medical City
            </Typography>
          </Box>
        </Box>

        {/* Bottom overlay text */}
        <Box sx={{ position: 'relative', p: { xs: 3, md: 4 }, color: 'white', direction: 'rtl' }}>
          <Typography
            variant="h3"
            fontWeight={800}
            sx={{
              lineHeight: 1.25,
              mb: 1,
              textShadow: '0 2px 16px rgba(0,0,0,0.5)',
              fontSize: { xs: '1.6rem', md: '2rem' },
            }}
          >
            شاری پزیشکی گەرمیان
          </Typography>
          <Typography sx={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, mb: 3 }}>
            پلاتفۆرمی بەڕێوەبردنی ستاف و کارمەندانی نەخۆشخانە
          </Typography>
          <Box sx={{ display: 'flex', gap: 3, direction: 'rtl' }}>
            {[
              { num: '+٢٠٠', label: 'کارمەند' },
              { num: '٢٤/٧', label: 'خزمەتگوزاری' },
              { num: '١٢',   label: 'بەش' },
            ].map(({ num, label }) => (
              <Box key={label}>
                <Typography fontWeight={800} fontSize={22} sx={{ color: '#93c5fd' }}>{num}</Typography>
                <Typography fontSize={11} sx={{ color: 'rgba(255,255,255,0.6)' }}>{label}</Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>

      {/* ── FORM PANEL ── */}
      <Box sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: isDark ? '#050f24' : '#eef4ff',
        p: { xs: 3, md: 5 },
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Background cross pattern */}
        <Box sx={{
          position: 'absolute',
          inset: 0,
          opacity: isDark ? 0.025 : 0.045,
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56'%3E%3Crect x='24' y='14' width='8' height='28' fill='%231e40af' rx='2'/%3E%3Crect x='14' y='24' width='28' height='8' fill='%231e40af' rx='2'/%3E%3C/svg%3E")`,
          backgroundSize: '56px 56px',
          pointerEvents: 'none',
        }} />

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          style={{ width: '100%', maxWidth: 400, position: 'relative' }}
        >
          {/* Header */}
          <Box sx={{ textAlign: 'center', mb: 4 }}>
            <Box sx={{
              width: 60,
              height: 60,
              mx: 'auto',
              mb: 2.5,
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 50%, #0ea5e9 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 8px 30px rgba(37,99,235,0.45)',
              fontSize: 28,
              fontWeight: 900,
              color: 'white',
              letterSpacing: -1,
            }}>+</Box>

            <Typography
              variant="h5"
              fontWeight={800}
              sx={{
                color: isDark ? '#e2e8f0' : '#1e2e4a',
                lineHeight: 1.3,
                direction: 'rtl',
                mb: 0.75,
              }}
            >
              {t('loginTitleGarmyanMedicalCity')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ direction: 'rtl' }}>
              بڕۆ ژوورەوە بۆ ئاکاوندەکەت بۆ مەرجی سیستەم
            </Typography>
          </Box>

          {/* Error */}
          {error && (
            <Alert
              severity="error"
              sx={{ mb: 2.5, borderRadius: 2, direction: 'rtl' }}
              onClose={() => setError('')}
            >
              {error}
            </Alert>
          )}

          {/* Form card */}
          <Box sx={{
            bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'white',
            border: '1px solid',
            borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(37,99,235,0.12)',
            borderRadius: '16px',
            p: { xs: 3, md: 4 },
            boxShadow: isDark
              ? '0 24px 64px rgba(0,0,0,0.6)'
              : '0 8px 48px rgba(37,99,235,0.08)',
          }}>
            <Typography
              variant="h6"
              fontWeight={700}
              sx={{
                mb: 3,
                direction: 'rtl',
                color: isDark ? '#e2e8f0' : '#1e2e4a',
                fontSize: '1.15rem',
              }}
            >
              {t('loginHeader')}
            </Typography>

            <Box
              component="form"
              onSubmit={handleSubmit}
              sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}
            >
              {/* Email */}
              <TextField
                label={t('usernameOrEmailLabel')}
                placeholder={t('usernameOrEmailLabel')}
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                fullWidth
                required
                autoComplete="email"
                inputProps={{ dir: 'ltr' }}
                InputLabelProps={{ sx: { direction: 'rtl', right: 0, left: 'unset', transformOrigin: 'top right' } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Mail size={18} color="#2563eb" />
                    </InputAdornment>
                  ),
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
              />

              {/* Password */}
              <TextField
                label={t('passwordLabel')}
                placeholder={t('passwordLabel')}
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                fullWidth
                required
                autoComplete="current-password"
                inputProps={{ dir: 'ltr' }}
                InputLabelProps={{ sx: { direction: 'rtl', right: 0, left: 'unset', transformOrigin: 'top right' } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Lock size={18} color="#2563eb" />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={() => setShowPass(v => !v)}
                        edge="end"
                        tabIndex={-1}
                      >
                        {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: '10px' } }}
              />

              {/* Login button */}
              <Button
                type="submit"
                variant="contained"
                fullWidth
                size="large"
                disabled={loading}
                startIcon={loading ? <CircularProgress size={18} color="inherit" /> : null}
                sx={{
                  mt: 0.5,
                  py: 1.65,
                  fontWeight: 800,
                  fontSize: '1rem',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 60%, #0ea5e9 100%)',
                  boxShadow: '0 4px 20px rgba(37,99,235,0.38)',
                  letterSpacing: '0.5px',
                  direction: 'rtl',
                  '&:hover': {
                    background: 'linear-gradient(135deg, #1e3380 0%, #1d4ed8 60%, #0284c7 100%)',
                    boxShadow: '0 6px 28px rgba(37,99,235,0.52)',
                  },
                  '&:disabled': { opacity: 0.7 },
                }}
              >
                {loading ? '...' : t('logInBtn')}
              </Button>
            </Box>
          </Box>

          {/* Demo Accounts */}
          <Box sx={{ mt: 3.5 }}>
            <Divider sx={{ mb: 2.5 }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 700, letterSpacing: '0.08em', fontSize: 10 }}
              >
                DEMO ACCOUNTS
              </Typography>
            </Divider>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {DEMO_ACCOUNTS.map(acc => (
                <Box
                  key={acc.email}
                  onClick={() => fillDemo(acc.email, acc.password)}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 1.4,
                    borderRadius: '10px',
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: email === acc.email ? acc.color : 'divider',
                    bgcolor: email === acc.email ? `${acc.color}10` : 'transparent',
                    transition: 'all 0.15s ease',
                    '&:hover': { bgcolor: `${acc.color}08`, borderColor: acc.color },
                  }}
                >
                  <Box>
                    <Chip
                      label={acc.role}
                      size="small"
                      sx={{
                        bgcolor: `${acc.color}18`,
                        color: acc.color,
                        fontWeight: 700,
                        fontSize: 9,
                        height: 18,
                        mb: 0.4,
                      }}
                    />
                    <Typography sx={{ fontWeight: 600, fontSize: 11 }}>{acc.email}</Typography>
                  </Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      fontFamily: 'monospace',
                      bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
                      px: 1,
                      py: 0.4,
                      borderRadius: '6px',
                      fontSize: 10,
                    }}
                  >
                    {acc.password}
                  </Typography>
                </Box>
              ))}
            </Box>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', textAlign: 'center', mt: 1.5, fontSize: 10 }}
            >
              Click any account to auto-fill credentials
            </Typography>
          </Box>

          {/* Footer */}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', textAlign: 'center', mt: 3, direction: 'rtl', opacity: 0.6 }}
          >
            شاری پزیشکی گەرمیان · HIGH Q HOSPITALS © 2025
          </Typography>
        </motion.div>
      </Box>
    </Box>
  );
}
