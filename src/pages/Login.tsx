import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Button, TextField, InputAdornment,
  IconButton, CircularProgress, Chip, Divider
} from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Eye, EyeOff, KeyRound, Mail, Building2, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { getTenantSlugFromUrl } from '../utils/tenant';

export default function Login() {
  const { login } = useAuth();
  const { tenant, tenantSlug, loading: tenantLoading, error: tenantError, resolveTenant, clearTenant } = useTenant();
  const { t } = useLanguage();

  const subdomainSlug = getTenantSlugFromUrl();
  const isSubdomainMode = !!subdomainSlug;

  const [step, setStep] = useState<'slug' | 'credentials'>(
    isSubdomainMode || (tenantSlug && tenant) ? 'credentials' : 'slug'
  );
  const [slugInput, setSlugInput] = useState(tenantSlug ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isGodMode, setIsGodMode] = useState(false);

  useEffect(() => {
    if (isSubdomainMode) {
      setStep('credentials');
    } else if (tenant && tenantSlug) {
      setStep('credentials');
    }
  }, [tenant, tenantSlug, isSubdomainMode]);

  const handleSlugSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = slugInput.trim().toLowerCase();
    if (!slug) return;
    const result = await resolveTenant(slug);
    if (result) {
      setStep('credentials');
      setError('');
    }
  };

  const handleBackToSlug = () => {
    clearTenant();
    setStep('slug');
    setSlugInput('');
    setEmail('');
    setPassword('');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('تکایە ئیمەیڵ و پاسۆردەکەت داخڵ بکە.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password, isGodMode ? 'gmc' : (tenantSlug ?? undefined));
    } catch (err: any) {
      setError(err.message || 'چوونەژوورەوە سەرنەکەوت. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setLoading(false);
    }
  };

  const tenantPrimary = tenant?.primaryColor ?? '#111827';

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

      <AnimatePresence mode="wait">
        {step === 'slug' ? (
          <motion.div
            key="slug-step"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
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
                  <Building2 size={22} color="#fff" strokeWidth={2.2} />
                </Box>

                <Typography
                  variant="h5"
                  sx={{
                    fontWeight: 800,
                    color: '#0F172A',
                    lineHeight: 1.3,
                    mb: 0.5,
                    fontSize: '1.35rem',
                  }}
                >
                  Select Your Organisation
                </Typography>
                <Typography sx={{ color: '#6B7280', fontSize: '0.85rem' }}>
                  Enter your organisation code to continue
                </Typography>
              </Box>

              {(tenantError) && (
                <Typography sx={{
                  color: '#DC2626',
                  fontSize: '0.8rem',
                  fontWeight: 500,
                  mb: 2,
                  textAlign: 'center',
                }}>
                  {tenantError}
                </Typography>
              )}

              <Box
                component="form"
                onSubmit={handleSlugSubmit}
                sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}
              >
                <Box>
                  <Typography sx={{ fontSize: '0.78rem', fontWeight: 600, color: '#374151', mb: 0.75 }}>
                    Organisation Code *
                  </Typography>
                  <TextField
                    placeholder="e.g. gmc, sth"
                    value={slugInput}
                    onChange={e => setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    fullWidth
                    required
                    autoFocus
                    inputProps={{ dir: 'ltr' }}
                    InputProps={{
                      endAdornment: (
                        <InputAdornment position="end">
                          <Building2 size={17} color="#9CA3AF" />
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
                  disabled={tenantLoading || !slugInput.trim()}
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
                  {tenantLoading ? (
                    <CircularProgress size={20} sx={{ color: 'rgba(255,255,255,0.9)' }} />
                  ) : (
                    'Continue'
                  )}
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
                  onClick={() => { setIsGodMode(true); setStep('credentials'); }}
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
                  }}
                >
                  🚨 God Mode Login (Skip Tenant)
                </Button>
              </Box>
            </Box>

            <Typography
              variant="caption"
              sx={{
                display: 'block',
                textAlign: 'center',
                mt: 3,
                color: '#9CA3AF',
                fontSize: '0.7rem',
              }}
            >
              Multi-Tenant HR & Payroll SaaS
            </Typography>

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
        ) : (
          <motion.div
            key="credentials-step"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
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
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 2 }}>
                  {!isSubdomainMode && (
                    <IconButton
                      size="small"
                      onClick={handleBackToSlug}
                      sx={{
                        position: 'absolute',
                        left: { xs: 20, md: 24 },
                        top: { xs: 20, md: 24 },
                        color: '#9CA3AF',
                        '&:hover': { color: '#374151' },
                      }}
                    >
                      <ArrowLeft size={18} />
                    </IconButton>
                  )}

                  {tenant?.logoUrl ? (
                    <Box
                      component="img"
                      src={tenant.logoUrl}
                      alt={tenant.name}
                      sx={{
                        width: 48,
                        height: 48,
                        borderRadius: '12px',
                        objectFit: 'contain',
                      }}
                    />
                  ) : (
                    <Box sx={{
                      width: 48,
                      height: 48,
                      borderRadius: '12px',
                      background: tenantPrimary,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <Building2 size={22} color="#fff" strokeWidth={2.2} />
                    </Box>
                  )}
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
                  {tenant?.name ?? 'HR & Payroll System'}
                </Typography>
                <Typography sx={{ color: '#6B7280', fontSize: '0.85rem', direction: 'rtl' }}>
                  بڕۆ ژوورەوە بۆ ئاکاوندەکەت بۆ مەرجی سیستەم
                </Typography>
                {tenant && (
                  <Chip
                    label={tenantSlug?.toUpperCase()}
                    size="small"
                    sx={{
                      mt: 1,
                      bgcolor: `${tenantPrimary}12`,
                      color: tenantPrimary,
                      fontWeight: 700,
                      fontSize: '0.65rem',
                      height: 20,
                      borderRadius: '6px',
                    }}
                  />
                )}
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
                    autoFocus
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
                        '&.Mui-focused fieldset': { borderColor: tenantPrimary, borderWidth: '1.5px' },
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
                          <KeyRound size={17} color="#9CA3AF" />
                        </InputAdornment>
                      ),
                    }}
                    sx={{
                      '& .MuiOutlinedInput-root': {
                        borderRadius: '10px',
                        bgcolor: '#F9FAFB',
                        '& fieldset': { borderColor: '#E5E7EB' },
                        '&:hover fieldset': { borderColor: '#D1D5DB' },
                        '&.Mui-focused fieldset': { borderColor: tenantPrimary, borderWidth: '1.5px' },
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
                    bgcolor: tenantPrimary,
                    color: '#FFFFFF',
                    textTransform: 'none',
                    direction: 'rtl',
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      bgcolor: tenantPrimary,
                      filter: 'brightness(1.15)',
                      transform: 'translateY(-1px)',
                    },
                    '&:active': { transform: 'scale(0.98)' },
                    '&:disabled': {
                      bgcolor: tenantPrimary,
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
              {tenant?.name ?? 'HR & Payroll SaaS'} © {new Date().getFullYear()}
            </Typography>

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
        )}
      </AnimatePresence>
    </Box>
  );
}
