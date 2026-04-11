import React, { useState, useEffect } from 'react';
import { Box, Typography, TextField, Button, CircularProgress, InputAdornment, IconButton } from '@mui/material';
import { Eye, EyeOff, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';

const MotionDiv = motion.div;

export default function SuperAdminLogin() {
  const { login, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [success, setSuccess]   = useState(false);
  const [error, setError]       = useState('');

  // Redirect once auth state settles — only platform admins belong here.
  // A regular tenant admin who somehow lands on this page is sent to their
  // own dashboard instead of the super-admin panel.
  useEffect(() => {
    if (!isAuthenticated) return;
    if (user?.isPlatformAdmin) {
      navigate('/super-admin', { replace: true });
    } else {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Both fields are required.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password, '');
      setSuccess(true);
      // useEffect handles the navigation once user state reflects isPlatformAdmin
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
      setLoading(false);
    }
  };

  // ── Success / redirect screen ──────────────────────────────────────────────
  if (success) {
    return (
      <Box sx={{
        minHeight: '100vh',
        bgcolor: '#080C14',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
      }}>
        <Box sx={{
          width: 56, height: 56,
          borderRadius: '16px',
          background: 'linear-gradient(135deg, rgba(16,185,129,0.2), rgba(99,102,241,0.2))',
          border: '1px solid rgba(16,185,129,0.4)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          mb: 1,
        }}>
          <ShieldCheck size={26} color="#34D399" strokeWidth={1.8} />
        </Box>
        <Typography sx={{ color: '#E2E8F0', fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.01em' }}>
          Entering System Admin Mode…
        </Typography>
        <CircularProgress size={20} sx={{ color: '#6366f1', mt: 0.5 }} />
      </Box>
    );
  }

  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '10px',
      bgcolor: 'rgba(255,255,255,0.04)',
      '& fieldset': { borderColor: 'rgba(255,255,255,0.1)' },
      '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.2)' },
      '&.Mui-focused fieldset': { borderColor: '#6366f1', borderWidth: '1.5px' },
      '&.Mui-focused': { bgcolor: 'rgba(255,255,255,0.07)', boxShadow: '0 0 0 3px rgba(99,102,241,0.12)' },
    },
    '& .MuiOutlinedInput-input': {
      py: 1.5,
      fontSize: '0.875rem',
      color: '#E2E8F0',
      '&::placeholder': { color: 'rgba(148,163,184,0.6)', opacity: 1 },
    },
    '& .MuiInputAdornment-root svg': { color: 'rgba(148,163,184,0.5)' },
  };

  return (
    <Box sx={{
      minHeight: '100vh',
      bgcolor: '#080C14',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      p: 2,
      position: 'relative',
      overflow: 'hidden',
    }}>
      {/* subtle background glow */}
      <Box sx={{
        position: 'absolute',
        top: '20%', left: '50%',
        transform: 'translateX(-50%)',
        width: '600px', height: '400px',
        background: 'radial-gradient(ellipse, rgba(99,102,241,0.08) 0%, transparent 70%)',
        pointerEvents: 'none',
      }} />

      <MotionDiv
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        style={{ width: '100%', maxWidth: 380, position: 'relative', zIndex: 1 }}
      >
        {/* Icon mark */}
        <Box sx={{ textAlign: 'center', mb: 4 }}>
          <Box sx={{
            width: 52, height: 52, mx: 'auto', mb: 2.5,
            borderRadius: '14px',
            background: 'linear-gradient(135deg, rgba(99,102,241,0.2), rgba(139,92,246,0.2))',
            border: '1px solid rgba(99,102,241,0.3)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <ShieldAlert size={24} color="#818CF8" strokeWidth={1.8} />
          </Box>
          <Typography sx={{
            fontSize: '1.1rem',
            fontWeight: 700,
            color: '#E2E8F0',
            letterSpacing: '-0.01em',
            mb: 0.5,
          }}>
            System Administration
          </Typography>
          <Typography sx={{ fontSize: '0.78rem', color: 'rgba(148,163,184,0.6)', fontWeight: 400 }}>
            Restricted access — authorised personnel only
          </Typography>
        </Box>

        {/* Card */}
        <Box sx={{
          bgcolor: 'rgba(15,23,42,0.8)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: '18px',
          p: 3.5,
          boxShadow: '0 24px 64px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05)',
        }}>
          {error && (
            <Box sx={{
              mb: 2.5, px: 2.5, py: 1.25,
              borderRadius: '10px',
              bgcolor: 'rgba(239,68,68,0.1)',
              border: '1px solid rgba(239,68,68,0.2)',
            }}>
              <Typography sx={{ color: '#FCA5A5', fontSize: '0.8rem', fontWeight: 500, textAlign: 'center' }}>
                {error}
              </Typography>
            </Box>
          )}

          <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box>
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'rgba(148,163,184,0.7)', mb: 0.75, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Admin Email
              </Typography>
              <TextField
                placeholder="admin@system.com"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                fullWidth required autoFocus autoComplete="email"
                inputProps={{ dir: 'ltr' }}
                sx={fieldSx}
              />
            </Box>

            <Box>
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: 'rgba(148,163,184,0.7)', mb: 0.75, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Password
              </Typography>
              <TextField
                placeholder="••••••••••"
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                fullWidth required autoComplete="current-password"
                inputProps={{ dir: 'ltr' }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setShowPass(v => !v)} tabIndex={-1}
                        sx={{ color: 'rgba(148,163,184,0.5)', '&:hover': { color: '#94A3B8' } }}>
                        {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                      </IconButton>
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
              disabled={loading}
              disableElevation
              sx={{
                mt: 0.5,
                py: 1.5,
                fontWeight: 700,
                fontSize: '0.875rem',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #4F46E5, #6366f1)',
                color: '#fff',
                textTransform: 'none',
                letterSpacing: '0.01em',
                boxShadow: '0 4px 16px rgba(99,102,241,0.3)',
                transition: 'all 0.2s ease',
                '&:hover': {
                  background: 'linear-gradient(135deg, #4338CA, #4F46E5)',
                  boxShadow: '0 6px 22px rgba(99,102,241,0.45)',
                  transform: 'translateY(-1px)',
                },
                '&:active': { transform: 'translateY(0) scale(0.98)' },
                '&:disabled': {
                  background: 'linear-gradient(135deg, #4F46E5, #6366f1)',
                  color: 'rgba(255,255,255,0.6)',
                  boxShadow: 'none',
                  transform: 'none',
                },
              }}
            >
              {loading
                ? <CircularProgress size={18} sx={{ color: 'rgba(255,255,255,0.8)' }} />
                : 'Authenticate'}
            </Button>
          </Box>
        </Box>

        <Typography sx={{
          textAlign: 'center', mt: 3,
          fontSize: '0.65rem',
          color: 'rgba(71,85,105,0.8)',
          fontWeight: 500,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
        }}>
          Kalar HR — Platform Control
        </Typography>
      </MotionDiv>
    </Box>
  );
}
