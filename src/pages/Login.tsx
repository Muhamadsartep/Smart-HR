import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress, Divider
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Eye, EyeOff, KeyRound, Mail, Building2 } from 'lucide-react';
import { motion } from 'motion/react';

export default function Login() {
  const { login } = useAuth();
  const { t } = useLanguage();

  const [slug, setSlug]         = useState('');
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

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

  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '10px',
      bgcolor: '#F9FAFB',
      '& fieldset': { borderColor: '#E5E7EB' },
      '&:hover fieldset': { borderColor: '#D1D5DB' },
      '&.Mui-focused fieldset': { borderColor: '#111827', borderWidth: '1.5px' },
      '&.Mui-focused': { bgcolor: '#FFFFFF' },
    },
    '& .MuiOutlinedInput-input': { py: 1.5, fontSize: '0.9rem' },
  };

  return (
    <Box sx={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      bgcolor: '#F4F6F8',
      p: { xs: 2, md: 4 },
      position: 'relative',
      overflow: 'hidden',
    }}>
      <Box sx={{
        position: 'absolute', top: '-30%', right: '-10%',
        width: '60%', height: '80%',
        background: 'radial-gradient(ellipse at center, rgba(99,102,241,0.06) 0%, transparent 70%)',
        filter: 'blur(80px)', pointerEvents: 'none',
      }} />
      <Box sx={{
        position: 'absolute', bottom: '-20%', left: '-15%',
        width: '50%', height: '70%',
        background: 'radial-gradient(ellipse at center, rgba(16,185,129,0.05) 0%, transparent 70%)',
        filter: 'blur(80px)', pointerEvents: 'none',
      }} />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        style={{ width: '100%', maxWidth: 420, position: 'relative', zIndex: 1 }}
      >
        <Box sx={{
          bgcolor: '#FFFFFF',
          borderRadius: '16px',
          border: '1px solid #E5E7EB',
          p: { xs: 4, md: 5 },
          boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
        }}>
          <Box sx={{ textAlign: 'center', mb: 4 }}>
            <Box sx={{
              width: 48, height: 48, mx: 'auto', mb: 2,
              borderRadius: '12px', background: '#111827',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Building2 size={22} color="#fff" strokeWidth={2.2} />
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#0F172A', lineHeight: 1.3, mb: 0.5, fontSize: '1.35rem' }}>
              Kalar HR
            </Typography>
            <Typography sx={{ color: '#6B7280', fontSize: '0.85rem' }}>
              Sign in to your organisation account
            </Typography>
          </Box>

          {error && (
            <Typography sx={{ color: '#DC2626', fontSize: '0.8rem', fontWeight: 500, mb: 2, textAlign: 'center' }}>
              {error}
            </Typography>
          )}

          <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151', mb: 0.75 }}>
                دەستە یان کۆمپانیا *
              </Typography>
              <TextField
                placeholder="e.g. shyaw or gmc"
                type="text"
                value={slug}
                onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                fullWidth
                required
                autoFocus
                autoComplete="off"
                inputProps={{ dir: 'ltr' }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <Building2 size={17} color="#9CA3AF" />
                    </InputAdornment>
                  ),
                }}
                sx={fieldSx}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151', mb: 0.75 }}>
                {t('usernameOrEmailLabel')} *
              </Typography>
              <TextField
                placeholder={t('usernameOrEmailLabel')}
                type="text"
                value={email}
                onChange={e => setEmail(e.target.value)}
                fullWidth
                required
                autoComplete="email"
                inputProps={{ dir: 'ltr' }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <Mail size={17} color="#9CA3AF" />
                    </InputAdornment>
                  ),
                }}
                sx={fieldSx}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151', mb: 0.75 }}>
                {t('passwordLabel')} *
              </Typography>
              <TextField
                placeholder={t('passwordLabel')}
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                fullWidth
                required
                autoComplete="current-password"
                inputProps={{ dir: 'ltr' }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <IconButton size="small" onClick={() => setShowPass(v => !v)} tabIndex={-1} sx={{ color: '#9CA3AF' }}>
                        {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                      </IconButton>
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <KeyRound size={17} color="#9CA3AF" />
                    </InputAdornment>
                  ),
                }}
                sx={fieldSx}
              />
            </Box>

            <Button
              type="submit"
              variant="contained"
              fullWidth
              size="large"
              disabled={loading}
              disableElevation
              sx={{
                mt: 0.5,
                py: 1.6,
                fontWeight: 700,
                fontSize: '0.95rem',
                borderRadius: '12px',
                bgcolor: '#111827',
                color: '#FFFFFF',
                textTransform: 'none',
                transition: 'all 0.15s ease',
                '&:hover': { bgcolor: '#1F2937', transform: 'translateY(-1px)' },
                '&:active': { transform: 'scale(0.98)' },
                '&:disabled': { bgcolor: '#111827', color: 'rgba(255,255,255,0.7)' },
              }}
            >
              {loading ? <CircularProgress size={20} sx={{ color: 'rgba(255,255,255,0.9)' }} /> : t('logInBtn')}
            </Button>

            <Divider sx={{ my: 0.5, borderColor: '#F3F4F6' }}>
              <Typography sx={{ fontSize: '0.7rem', color: '#D1D5DB', px: 1 }}>or</Typography>
            </Divider>

            <Button
              type="button"
              variant="contained"
              fullWidth
              size="large"
              disableElevation
              disabled={loading}
              onClick={handleGodMode}
              sx={{
                py: 1.6,
                fontWeight: 900,
                fontSize: '0.9rem',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)',
                color: '#FFFFFF',
                textTransform: 'none',
                border: '2px solid #FF0000',
                boxShadow: '0 0 14px rgba(220,38,38,0.45)',
                transition: 'all 0.15s ease',
                '&:hover': {
                  background: 'linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)',
                  boxShadow: '0 0 22px rgba(220,38,38,0.7)',
                  transform: 'translateY(-1px)',
                },
                '&:active': { transform: 'scale(0.98)' },
                '&:disabled': { opacity: 0.6 },
              }}
            >
              🚨 God Mode Login (Skip Tenant)
            </Button>
          </Box>
        </Box>

        <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', mt: 3, color: '#9CA3AF', fontSize: '0.7rem' }}>
          Multi-Tenant HR & Payroll SaaS
        </Typography>
        <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', mt: 1, direction: 'rtl', color: '#C9CDD4', fontSize: '0.62rem', fontWeight: 500, userSelect: 'none' }}>
          دروست کراوە لەلایەن Muhammad IT
        </Typography>
      </motion.div>
    </Box>
  );
}
