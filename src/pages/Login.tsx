import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress, Chip, Divider
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Eye, EyeOff, Lock, Mail, Activity } from 'lucide-react';
import { motion } from 'motion/react';

const DEMO_ACCOUNTS = [
  { role: 'بەڕێوەبەری سیستەم',  email: 'admin@gmc.com',     password: 'password123', color: '#1e40af' },
  { role: 'بەڕێوەبەری HR',     email: 'sara@gmc.com',      password: 'password123', color: '#0d9488' },
  { role: 'سەرۆکی بەش',        email: 'rebaz@gmc.com',     password: 'password123', color: '#0369a1' },
  { role: 'کارمەند',            email: 'shilan@gmc.com',    password: 'password123', color: '#047857' },
];

export default function Login() {
  const { login } = useAuth();
  const { t } = useLanguage();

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
        position: 'absolute',
        top: '-30%',
        right: '-10%',
        width: '60%',
        height: '80%',
        background: 'radial-gradient(ellipse at center, rgba(99,102,241,0.06) 0%, transparent 70%)',
        filter: 'blur(80px)',
        pointerEvents: 'none',
      }} />
      <Box sx={{
        position: 'absolute',
        bottom: '-20%',
        left: '-15%',
        width: '50%',
        height: '70%',
        background: 'radial-gradient(ellipse at center, rgba(16,185,129,0.05) 0%, transparent 70%)',
        filter: 'blur(80px)',
        pointerEvents: 'none',
      }} />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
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
              width: 48,
              height: 48,
              mx: 'auto',
              mb: 2,
              borderRadius: '12px',
              background: '#111827',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Activity size={22} color="#fff" strokeWidth={2.2} />
            </Box>

            <Typography
              variant="h5"
              sx={{
                fontWeight: 800,
                color: '#0F172A',
                lineHeight: 1.3,
                direction: 'rtl',
                mb: 0.5,
                fontSize: '1.35rem',
              }}
            >
              {t('loginTitleGarmyanMedicalCity')}
            </Typography>
            <Typography sx={{ color: '#6B7280', fontSize: '0.85rem', direction: 'rtl' }}>
              بڕۆ ژوورەوە بۆ ئاکاوندەکەت بۆ مەرجی سیستەم
            </Typography>
          </Box>

          {error && (
            <Typography sx={{
              color: '#DC2626',
              fontSize: '0.8rem',
              fontWeight: 500,
              mb: 2,
              direction: 'rtl',
              textAlign: 'center',
            }}>
              {error}
            </Typography>
          )}

          <Box
            component="form"
            onSubmit={handleSubmit}
            sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}
          >
            <Box>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151', mb: 0.75, direction: 'rtl' }}>
                {t('usernameOrEmailLabel')} *
              </Typography>
              <TextField
                placeholder={t('usernameOrEmailLabel')}
                type="email"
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
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '10px',
                    bgcolor: '#F9FAFB',
                    '& fieldset': { borderColor: '#E5E7EB' },
                    '&:hover fieldset': { borderColor: '#D1D5DB' },
                    '&.Mui-focused fieldset': { borderColor: '#111827', borderWidth: '1.5px' },
                    '&.Mui-focused': { bgcolor: '#FFFFFF' },
                  },
                  '& .MuiOutlinedInput-input': { py: 1.5, fontSize: '0.9rem' },
                }}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151', mb: 0.75, direction: 'rtl' }}>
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
                      <IconButton
                        size="small"
                        onClick={() => setShowPass(v => !v)}
                        tabIndex={-1}
                        sx={{ color: '#9CA3AF' }}
                      >
                        {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                      </IconButton>
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <Lock size={17} color="#9CA3AF" />
                    </InputAdornment>
                  ),
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: '10px',
                    bgcolor: '#F9FAFB',
                    '& fieldset': { borderColor: '#E5E7EB' },
                    '&:hover fieldset': { borderColor: '#D1D5DB' },
                    '&.Mui-focused fieldset': { borderColor: '#111827', borderWidth: '1.5px' },
                    '&.Mui-focused': { bgcolor: '#FFFFFF' },
                  },
                  '& .MuiOutlinedInput-input': { py: 1.5, fontSize: '0.9rem' },
                }}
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
                direction: 'rtl',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: '#1F2937',
                  transform: 'translateY(-1px)',
                },
                '&:active': {
                  transform: 'scale(0.98)',
                },
                '&:disabled': {
                  bgcolor: '#111827',
                  color: 'rgba(255,255,255,0.7)',
                },
              }}
            >
              {loading ? (
                <CircularProgress size={20} sx={{ color: 'rgba(255,255,255,0.9)' }} />
              ) : (
                t('logInBtn')
              )}
            </Button>
          </Box>
        </Box>

        <Box sx={{ mt: 3 }}>
          <Divider sx={{ mb: 2 }}>
            <Typography
              variant="caption"
              sx={{ fontWeight: 700, letterSpacing: '0.08em', fontSize: 10, color: '#9CA3AF' }}
            >
              {t('demoAccounts')}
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
                  p: 1.5,
                  borderRadius: '10px',
                  cursor: 'pointer',
                  bgcolor: email === acc.email ? '#FFFFFF' : 'transparent',
                  border: '1px solid',
                  borderColor: email === acc.email ? '#E5E7EB' : 'transparent',
                  transition: 'all 0.15s ease',
                  '&:hover': {
                    bgcolor: '#FFFFFF',
                    borderColor: '#E5E7EB',
                  },
                }}
              >
                <Box>
                  <Chip
                    label={acc.role}
                    size="small"
                    sx={{
                      bgcolor: `${acc.color}12`,
                      color: acc.color,
                      fontWeight: 700,
                      fontSize: 9,
                      height: 18,
                      mb: 0.4,
                      borderRadius: '6px',
                    }}
                  />
                  <Typography sx={{ fontWeight: 600, fontSize: 11, color: '#374151' }}>
                    {acc.email}
                  </Typography>
                </Box>
                <Typography
                  variant="caption"
                  sx={{
                    fontFamily: 'monospace',
                    bgcolor: '#F3F4F6',
                    color: '#6B7280',
                    px: 1,
                    py: 0.4,
                    borderRadius: '6px',
                    fontSize: 10,
                    fontWeight: 500,
                  }}
                >
                  {acc.password}
                </Typography>
              </Box>
            ))}
          </Box>
        </Box>

        <Typography
          variant="caption"
          sx={{
            display: 'block',
            textAlign: 'center',
            mt: 3,
            direction: 'rtl',
            color: '#9CA3AF',
            fontSize: '0.7rem',
          }}
        >
          {t('highQHospitals')} © 2025
        </Typography>

        {/* Developer credit */}
        <Typography
          variant="caption"
          sx={{
            display: 'block',
            textAlign: 'center',
            mt: 1,
            direction: 'rtl',
            color: '#C9CDD4',
            fontSize: '0.62rem',
            fontWeight: 500,
            letterSpacing: '0.01em',
            userSelect: 'none',
          }}
        >
          دروست کراوە لەلایەن Muhammad IT
        </Typography>
      </motion.div>
    </Box>
  );
}
