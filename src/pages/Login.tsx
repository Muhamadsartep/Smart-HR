import React, { useState } from 'react';
import {
  Box, Card, Typography, Button, TextField, InputAdornment, IconButton,
  Alert, CircularProgress, Divider, Chip, useTheme
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';

const DEMO_ACCOUNTS = [
  { role: 'Super Admin',      email: 'admin@medicore.com',          password: 'admin123', color: '#6366f1' },
  { role: 'HR Manager',       email: 'sarah.jenkins@hospital.org',  password: 'hr123',    color: '#ec4899' },
  { role: 'Department Head',  email: 'james.lee@medicore.com',      password: 'dept123',  color: '#10b981' },
  { role: 'Staff Member',     email: 'mark.wilson@hospital.org',    password: 'staff123', color: '#f59e0b' },
];

export default function Login() {
  const { login } = useAuth();
  const theme = useTheme();
  const { t } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
    } catch (err: any) {
      setError(err.message || 'Login failed. Please try again.');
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
      bgcolor: 'background.default',
      p: 3,
      background: theme.palette.mode === 'dark'
        ? 'radial-gradient(ellipse at 60% 30%, rgba(99,102,241,0.08) 0%, transparent 70%)'
        : 'radial-gradient(ellipse at 60% 30%, rgba(43,124,238,0.06) 0%, transparent 70%)',
    }}>
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
        style={{ width: '100%', maxWidth: 440 }}
      >
        <Card sx={{ p: { xs: 3, md: 5 }, borderRadius: 4, boxShadow: theme.shadows[12] }}>
          {/* Logo / Header */}
          <Box sx={{ textAlign: 'center', mb: 4 }}>
            <Box sx={{
              width: 64, height: 64, borderRadius: '50%',
              bgcolor: 'primary.main', color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              mx: 'auto', mb: 2,
              boxShadow: '0 8px 24px rgba(43,124,238,0.3)'
            }}>
              <ShieldCheck size={32} />
            </Box>
            <Typography variant="h5" fontWeight="800" gutterBottom>
              {t('hospitalName')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Sign in to your account to continue
            </Typography>
          </Box>

          {/* Error */}
          {error && (
            <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }} onClose={() => setError('')}>
              {error}
            </Alert>
          )}

          {/* Login Form */}
          <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            <TextField
              label="Email address"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              fullWidth
              required
              autoComplete="email"
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Mail size={18} color="#94a3b8" />
                  </InputAdornment>
                )
              }}
            />

            <TextField
              label="Password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              fullWidth
              required
              autoComplete="current-password"
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Lock size={18} color="#94a3b8" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      onClick={() => setShowPassword(v => !v)}
                      edge="end"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </IconButton>
                  </InputAdornment>
                )
              }}
            />

            <Button
              type="submit"
              variant="contained"
              fullWidth
              size="large"
              disabled={loading}
              startIcon={loading ? <CircularProgress size={18} color="inherit" /> : null}
              sx={{
                py: 1.5, fontWeight: 700, fontSize: '1rem', borderRadius: 2,
                boxShadow: '0 4px 14px rgba(43,124,238,0.35)',
                '&:hover': { boxShadow: '0 6px 20px rgba(43,124,238,0.45)' }
              }}
            >
              {loading ? 'Signing in…' : 'Sign In'}
            </Button>
          </Box>

          {/* Demo Accounts */}
          <Box sx={{ mt: 4 }}>
            <Divider sx={{ mb: 3 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={600}>
                DEMO ACCOUNTS
              </Typography>
            </Divider>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              {DEMO_ACCOUNTS.map(acc => (
                <Box
                  key={acc.email}
                  onClick={() => fillDemo(acc.email, acc.password)}
                  sx={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    p: 1.5, borderRadius: 2, cursor: 'pointer',
                    border: '1px solid',
                    borderColor: email === acc.email ? acc.color : 'divider',
                    bgcolor: email === acc.email ? `${acc.color}08` : 'transparent',
                    transition: 'all 0.15s',
                    '&:hover': { bgcolor: `${acc.color}08`, borderColor: acc.color }
                  }}
                >
                  <Box>
                    <Chip
                      label={acc.role}
                      size="small"
                      sx={{ bgcolor: `${acc.color}15`, color: acc.color, fontWeight: 700, fontSize: 10, mb: 0.5 }}
                    />
                    <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 12 }}>{acc.email}</Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', bgcolor: 'grey.100', px: 1, py: 0.5, borderRadius: 1 }}>
                    {acc.password}
                  </Typography>
                </Box>
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center', mt: 2 }}>
              Click any account above to auto-fill credentials
            </Typography>
          </Box>
        </Card>
      </motion.div>
    </Box>
  );
}
