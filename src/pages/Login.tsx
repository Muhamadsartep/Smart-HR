import React, { useState } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment, IconButton,
  Alert, CircularProgress, Chip, Select, MenuItem, FormControl, useTheme,
  Divider
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { Eye, EyeOff, Lock, Mail, Cross, Activity, Heart, Shield } from 'lucide-react';
import { motion } from 'motion/react';

const DEMO_ACCOUNTS = [
  { role: 'Super Admin',     email: 'admin@medicore.com',         password: 'admin123', color: '#1e40af' },
  { role: 'HR Manager',      email: 'sarah.jenkins@hospital.org', password: 'hr123',    color: '#0d9488' },
  { role: 'Department Head', email: 'james.lee@medicore.com',     password: 'dept123',  color: '#0369a1' },
  { role: 'Staff Member',    email: 'mark.wilson@hospital.org',   password: 'staff123', color: '#047857' },
];

const ROLES = [
  { value: 'admin',  label: 'بەڕێوەبەر'  },
  { value: 'doctor', label: 'دکتۆر'       },
  { value: 'nurse',  label: 'نێرسی'       },
  { value: 'staff',  label: 'ستاف'        },
];

/* Subtle SVG cross / plus pattern used as background texture */
const CrossPattern = () => (
  <svg
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.04, pointerEvents: 'none' }}
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <pattern id="crosses" x="0" y="0" width="48" height="48" patternUnits="userSpaceOnUse">
        <rect x="20" y="12" width="8" height="24" fill="white" rx="2" />
        <rect x="12" y="20" width="24" height="8"  fill="white" rx="2" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#crosses)" />
  </svg>
);

export default function Login() {
  const { login } = useAuth();
  const theme = useTheme();

  const [email,       setEmail]       = useState('');
  const [password,    setPassword]    = useState('');
  const [role,        setRole]        = useState('');
  const [showPass,    setShowPass]    = useState(false);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState('');
  const [forgotSent,  setForgotSent]  = useState(false);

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

  const handleForgot = () => {
    setForgotSent(true);
    setTimeout(() => setForgotSent(false), 4000);
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: { xs: 'column', md: 'row' } }}>

      {/* ─────────────── LEFT PANEL — Hospital Image ─────────────── */}
      <Box sx={{
        position: 'relative',
        flex: { md: '0 0 55%' },
        minHeight: { xs: 220, md: '100vh' },
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'flex-end',
      }}>
        {/* Background photo */}
        <Box
          component="img"
          src="/garmyan-medical-city.jpg"
          alt="Garmyan Medical City"
          sx={{
            position: 'absolute', inset: 0,
            width: '100%', height: '100%',
            objectFit: 'cover', objectPosition: 'center',
          }}
        />

        {/* Gradient overlay — dark at bottom for text legibility */}
        <Box sx={{
          position: 'absolute', inset: 0,
          background: 'linear-gradient(to bottom, rgba(2,42,100,0.35) 0%, rgba(2,42,100,0.85) 100%)',
        }} />

        {/* Cross / pulse pattern */}
        <CrossPattern />

        {/* Floating health stat chips */}
        <Box sx={{
          position: 'absolute', top: { xs: 16, md: 36 }, left: { xs: 16, md: 36 },
          display: 'flex', gap: 1.5, flexWrap: 'wrap',
        }}>
          {[
            { icon: <Heart size={14} />, text: '٩٨٪ ڕێژەی سەرکەوتن' },
            { icon: <Activity size={14} />, text: '+٥٠٠ دکتۆر' },
            { icon: <Shield size={14} />, text: 'بەندپێکراو' },
          ].map(({ icon, text }) => (
            <Box key={text} sx={{
              display: 'flex', alignItems: 'center', gap: 0.75,
              bgcolor: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)',
              color: 'white', px: 1.5, py: 0.6, borderRadius: '999px',
              fontSize: 11, fontWeight: 600, border: '1px solid rgba(255,255,255,0.25)',
              direction: 'rtl',
            }}>
              {icon} {text}
            </Box>
          ))}
        </Box>

        {/* Bottom text overlay */}
        <Box sx={{ position: 'relative', p: { xs: 3, md: 5 }, color: 'white', direction: 'rtl' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
            <Box sx={{
              width: 42, height: 42, borderRadius: '50%',
              bgcolor: '#0ea5e9',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 0 0 4px rgba(14,165,233,0.3)',
              flexShrink: 0,
            }}>
              <Cross size={20} color="white" />
            </Box>
            <Typography sx={{ fontSize: 13, fontWeight: 700, color: '#93c5fd', letterSpacing: 1, textTransform: 'uppercase' }}>
              HIGH Q HOSPITALS
            </Typography>
          </Box>
          <Typography
            variant="h4"
            fontWeight={800}
            sx={{ lineHeight: 1.3, mb: 1, textShadow: '0 2px 12px rgba(0,0,0,0.4)', direction: 'rtl' }}
          >
            شاری پزیشکی گەرمیان
          </Typography>
          <Typography sx={{ color: 'rgba(255,255,255,0.75)', fontSize: 14, maxWidth: 380, direction: 'rtl' }}>
            پلاتفۆرمی بەڕێوەبردنی ستافی نەخۆشخانە — بەرامبەری، ماوانە، و زانیاری کارمەندان
          </Typography>
          <Box sx={{ display: 'flex', gap: 2, mt: 3, flexWrap: 'wrap' }}>
            {[
              { num: '+٢٠٠', label: 'کارمەند' },
              { num: '٢٤/٧', label: 'خزمەتگوزاری' },
              { num: '١٢',   label: 'بەش' },
            ].map(({ num, label }) => (
              <Box key={label} sx={{ textAlign: 'center' }}>
                <Typography fontWeight={800} fontSize={22} color="#7dd3fc">{num}</Typography>
                <Typography fontSize={11} color="rgba(255,255,255,0.65)">{label}</Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>

      {/* ─────────────── RIGHT PANEL — Login Form ─────────────── */}
      <Box sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        bgcolor: theme.palette.mode === 'dark' ? '#0f172a' : '#f0f7ff',
        p: { xs: 3, md: 6 },
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Subtle cross texture on right panel */}
        <Box sx={{
          position: 'absolute', inset: 0, opacity: theme.palette.mode === 'dark' ? 0.03 : 0.04,
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48'%3E%3Crect x='20' y='12' width='8' height='24' fill='%230369a1' rx='2'/%3E%3Crect x='12' y='20' width='24' height='8' fill='%230369a1' rx='2'/%3E%3C/svg%3E")`,
          backgroundSize: '48px 48px',
          pointerEvents: 'none',
        }} />

        <motion.div
          initial={{ opacity: 0, x: 30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          style={{ width: '100%', maxWidth: 420, position: 'relative' }}
        >
          {/* Header */}
          <Box sx={{ textAlign: 'center', mb: 4, direction: 'rtl' }}>
            <Box sx={{
              width: 64, height: 64, borderRadius: '16px',
              background: 'linear-gradient(135deg, #1e40af 0%, #0ea5e9 100%)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              mx: 'auto', mb: 2.5,
              boxShadow: '0 8px 32px rgba(14,165,233,0.4)',
            }}>
              <Cross size={30} color="white" />
            </Box>
            <Typography
              variant="h5"
              fontWeight={800}
              sx={{ color: theme.palette.mode === 'dark' ? 'white' : '#1e3a5f', mb: 0.5, direction: 'rtl' }}
            >
              چوونەژوورەوەی شاری پزیشکی گەرمیان
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ direction: 'rtl' }}>
              بڕۆ ژوورەوە بۆ ئاکاوندەکەت
            </Typography>
          </Box>

          {/* Error */}
          {error && (
            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2, direction: 'rtl' }} onClose={() => setError('')}>
              {error}
            </Alert>
          )}
          {forgotSent && (
            <Alert severity="info" sx={{ mb: 2.5, borderRadius: 2, direction: 'rtl' }} onClose={() => setForgotSent(false)}>
              ئیمەیڵی دووبارە دانانی پاسۆرد نێردرا.
            </Alert>
          )}

          {/* Form card */}
          <Box sx={{
            bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'white',
            border: '1px solid',
            borderColor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : '#dbeafe',
            borderRadius: 3,
            p: { xs: 3, md: 4 },
            boxShadow: theme.palette.mode === 'dark'
              ? '0 20px 60px rgba(0,0,0,0.5)'
              : '0 8px 40px rgba(30,64,175,0.1)',
          }}>
            <Typography
              variant="h6"
              fontWeight={700}
              sx={{ mb: 3, direction: 'rtl', color: theme.palette.mode === 'dark' ? 'white' : '#1e3a5f' }}
            >
              بڕۆ ژوورەوە
            </Typography>

            <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>

              {/* Email */}
              <TextField
                placeholder="ناوی بەکارهێنەر یان ئیمەیڵ"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                fullWidth
                required
                autoComplete="email"
                inputProps={{ dir: 'ltr', style: { textAlign: 'left' } }}
                label={<span style={{ direction: 'rtl', display: 'block' }}>* ئیمەیڵ</span>}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Mail size={18} color="#0369a1" />
                    </InputAdornment>
                  ),
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />

              {/* Password */}
              <TextField
                placeholder="پاسۆرد"
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                fullWidth
                required
                autoComplete="current-password"
                inputProps={{ dir: 'ltr', style: { textAlign: 'left' } }}
                label={<span style={{ direction: 'rtl', display: 'block' }}>* پاسۆرد</span>}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Lock size={18} color="#0369a1" />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton size="small" onClick={() => setShowPass(v => !v)} edge="end" tabIndex={-1}>
                        {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />

              {/* Role Dropdown */}
              <FormControl fullWidth>
                <Typography
                  variant="caption"
                  fontWeight={600}
                  sx={{ mb: 0.75, color: 'text.secondary', direction: 'rtl', display: 'block' }}
                >
                  ڕۆڵ (ئارەزووییە)
                </Typography>
                <Select
                  value={role}
                  onChange={e => setRole(e.target.value)}
                  displayEmpty
                  sx={{
                    borderRadius: 2,
                    direction: 'rtl',
                    '& .MuiSelect-select': { textAlign: 'right' },
                  }}
                  renderValue={v => v ? ROLES.find(r => r.value === v)?.label : (
                    <Typography color="text.secondary" variant="body2">ڕۆڵەکەت هەڵبژێرە</Typography>
                  )}
                >
                  {ROLES.map(r => (
                    <MenuItem key={r.value} value={r.value} sx={{ direction: 'rtl', justifyContent: 'flex-end' }}>
                      {r.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {/* Forgot password */}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  variant="text"
                  size="small"
                  onClick={handleForgot}
                  sx={{
                    color: '#0369a1', fontWeight: 600, fontSize: 13,
                    textDecoration: 'underline', p: 0, minWidth: 0,
                    '&:hover': { background: 'transparent', color: '#1e40af' },
                  }}
                >
                  تێپەڕەوشەم بیرچووە؟
                </Button>
              </Box>

              {/* Submit */}
              <Button
                type="submit"
                variant="contained"
                fullWidth
                size="large"
                disabled={loading}
                startIcon={loading ? <CircularProgress size={18} color="inherit" /> : null}
                sx={{
                  py: 1.6, fontWeight: 800, fontSize: '1rem', borderRadius: 2,
                  background: 'linear-gradient(135deg, #1e40af 0%, #0ea5e9 100%)',
                  boxShadow: '0 4px 20px rgba(14,165,233,0.4)',
                  letterSpacing: 1,
                  '&:hover': {
                    background: 'linear-gradient(135deg, #1d3a9e 0%, #0284c7 100%)',
                    boxShadow: '0 6px 28px rgba(14,165,233,0.5)',
                  },
                }}
              >
                {loading ? 'چاوەڕێ بکە...' : 'چوونەژوورەوە'}
              </Button>
            </Box>
          </Box>

          {/* Demo Accounts */}
          <Box sx={{ mt: 3.5 }}>
            <Divider sx={{ mb: 2.5 }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ letterSpacing: 1 }}>
                DEMO ACCOUNTS
              </Typography>
            </Divider>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
              {DEMO_ACCOUNTS.map(acc => (
                <Box
                  key={acc.email}
                  onClick={() => fillDemo(acc.email, acc.password)}
                  sx={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    p: 1.5, borderRadius: 2, cursor: 'pointer',
                    border: '1px solid',
                    borderColor: email === acc.email ? acc.color : 'divider',
                    bgcolor: email === acc.email ? `${acc.color}10` : 'transparent',
                    transition: 'all 0.15s',
                    '&:hover': { bgcolor: `${acc.color}08`, borderColor: acc.color }
                  }}
                >
                  <Box>
                    <Chip
                      label={acc.role}
                      size="small"
                      sx={{ bgcolor: `${acc.color}18`, color: acc.color, fontWeight: 700, fontSize: 10, mb: 0.5 }}
                    />
                    <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 11 }}>{acc.email}</Typography>
                  </Box>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{
                      fontFamily: 'monospace',
                      bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'grey.100',
                      px: 1, py: 0.5, borderRadius: 1, fontSize: 11,
                    }}
                  >
                    {acc.password}
                  </Typography>
                </Box>
              ))}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center', mt: 1.5 }}>
              Click any account to auto-fill
            </Typography>
          </Box>

          {/* Footer */}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', textAlign: 'center', mt: 3, direction: 'rtl' }}
          >
            شاری پزیشکی گەرمیان — HIGH Q HOSPITALS © 2025
          </Typography>
        </motion.div>
      </Box>
    </Box>
  );
}
