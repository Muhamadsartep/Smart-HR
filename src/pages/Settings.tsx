import React, { useState, useRef, useEffect } from 'react';
import { toast as libToast } from '../lib/toast';
import { loadingStore } from '../services/loadingStore';
import {
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  Button,
  Divider,
  Avatar,
  IconButton,
  Snackbar,
  Alert,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
} from '@mui/material';
import {
  User,
  Camera,
  Save,
  Palette,
  Moon,
  Sun,
  Check,
  Globe,
  LogOut,
  ShieldCheck,
  ShieldAlert,
  Smartphone,
  Copy,
  Check as CheckIcon,
  ExternalLink,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { employeesApi, authApi } from '../services/api';
import { TextField, Chip } from '@mui/material';

export default function Settings() {
  const { t, language, setLanguage } = useLanguage();
  const { mode, primaryColor, toggleTheme, setPrimaryColor } = useThemeMode();
  const { user, logout, updateSession } = useAuth();
  const [snackbar, setSnackbar] = useState({ open: false, message: '' });

  // ── Profile image upload ──────────────────────────────────────
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarSrc, setAvatarSrc] = useState<string | undefined>(user?.avatar || undefined);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setAvatarSrc(user?.avatar || undefined);
  }, [user?.avatar]);

  function handleAvatarClick() {
    fileInputRef.current?.click();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    e.target.value = '';

    const previewUrl = URL.createObjectURL(file);
    setAvatarSrc(previewUrl);
    setUploading(true);

    try {
      const data = await employeesApi.uploadAvatar(user.id, file);
      // Refresh session from /me so name/role/avatar in the JWT-derived
      // context state stay in sync. The token is now an httpOnly cookie.
      await updateSession();
      setAvatarSrc(data.avatarUrl);
      setSnackbar({ open: true, message: 'وێنەی پرۆفایل نوێکرایەوە!' });
    } catch (err: any) {
      setAvatarSrc(user?.avatar || undefined);
      setSnackbar({ open: true, message: `هەڵە: ${err.message}` });
    } finally {
      setUploading(false);
    }
  }

  // ── Theme colour swatches ─────────────────────────────────────
  const themes = [
    { id: 'blue',    color: '#3b82f6', name: 'Blue'    },
    { id: 'emerald', color: '#10b981', name: 'Emerald' },
    { id: 'violet',  color: '#8b5cf6', name: 'Violet'  },
    { id: 'amber',   color: '#f59e0b', name: 'Amber'   },
    { id: 'rose',    color: '#f43f5e', name: 'Rose'    },
  ];

  const handleSave = () => {
    setSnackbar({ open: true, message: t('saveChanges') });
  };

  // ── 2FA setup state ────────────────────────────────────────────
  // `setupOpen` switches the Security card from "status only" to the
  // QR + verification code entry view. We never persist any of this in
  // localStorage — everything lives on the server (secret) or in
  // ephemeral component state (code being typed).
  const [setupOpen,        setSetupOpen]        = useState(false);
  const [twoFaBusy,        setTwoFaBusy]        = useState(false);
  const [twoFaQr,          setTwoFaQr]          = useState<string>('');
  const [twoFaSecret,      setTwoFaSecret]      = useState<string>('');
  const [twoFaOtpauthUrl,  setTwoFaOtpauthUrl]  = useState<string>('');
  const [twoFaCode,        setTwoFaCode]        = useState<string>('');
  const [twoFaError,       setTwoFaError]       = useState<string>('');
  const [secretCopied,     setSecretCopied]     = useState(false);
  // Track the "copied" reset timer so we can cancel it on cancel/unmount and
  // avoid a stale callback flipping the badge after the modal is gone.
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
  }, []);
  const twoFactorEnabled = !!user?.twoFactorEnabled;

  const handleStart2FaSetup = async () => {
    setTwoFaBusy(true);
    setTwoFaError('');
    loadingStore.show();
    try {
      const { qrDataUrl, secret, otpauthUrl } = await authApi.generate2Fa();
      setTwoFaQr(qrDataUrl);
      setTwoFaSecret(secret);
      setTwoFaOtpauthUrl(otpauthUrl);
      setSetupOpen(true);
    } catch (err: any) {
      libToast.show('error', `هەڵە: ${err.message}`, '2FA setup failed');
    } finally {
      setTwoFaBusy(false);
      loadingStore.hide();
    }
  };

  const handleConfirm2Fa = async () => {
    if (!/^\d{6}$/.test(twoFaCode)) {
      setTwoFaError('کۆدی ٦ ژمارەیی پێویستە.');
      return;
    }
    setTwoFaBusy(true);
    setTwoFaError('');
    loadingStore.show();
    try {
      await authApi.enable2Fa(twoFaCode);
      // Refresh user so `twoFactorEnabled` flips to true everywhere.
      await updateSession();
      setSetupOpen(false);
      setTwoFaQr('');
      setTwoFaSecret('');
      setTwoFaOtpauthUrl('');
      setSecretCopied(false);
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setTwoFaCode('');
      libToast.show('success', 'پشتڕاستکردنەوەی دوو هەنگاوی چالاککرا!', '2FA enabled successfully');
    } catch (err: any) {
      setTwoFaError(err.message || 'پشتڕاستکردنەوە سەرکەوتوو نەبوو.');
      libToast.show('error', err.message || 'پشتڕاستکردنەوە سەرکەوتوو نەبوو.', '2FA verification failed');
    } finally {
      setTwoFaBusy(false);
      loadingStore.hide();
    }
  };

  const handleCancel2FaSetup = () => {
    setSetupOpen(false);
    setTwoFaQr('');
    setTwoFaSecret('');
    setTwoFaOtpauthUrl('');
    setTwoFaCode('');
    setTwoFaError('');
    setSecretCopied(false);
    if (copiedTimerRef.current) {
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
  };

  // Copy the raw Base32 secret to the clipboard. Falls back to a hidden
  // <textarea> + execCommand for very old browsers / insecure contexts where
  // navigator.clipboard is unavailable. The fallback path checks the return
  // value so we never show a green "کۆپی کرا" badge for a copy that silently
  // failed.
  const handleCopySecret = async () => {
    if (!twoFaSecret) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(twoFaSecret);
      } else {
        const ta = document.createElement('textarea');
        ta.value = twoFaSecret;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('execCommand copy failed');
      }
      setSecretCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setSecretCopied(false);
        copiedTimerRef.current = null;
      }, 2000);
    } catch {
      setSnackbar({ open: true, message: 'هەڵە لە کۆپیکردندا.' });
    }
  };

  const containerVariants = {
    hidden:  { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, staggerChildren: 0.1 } },
  };
  const itemVariants = {
    hidden:  { opacity: 0, x: -20 },
    visible: { opacity: 1, x: 0 },
  };

  const displayName = user?.name || 'کارمەند';
  const displayRole = user?.role || '';

  return (
    <Box sx={{ p: { xs: 2, sm: 4 } }}>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('settings')}</Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {t('manageAccountSettings')}
      </Typography>

      {/* Hidden file input for photo upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <motion.div variants={containerVariants} initial="hidden" animate="visible">
        <Grid container spacing={4}>

          {/* ── Left column: avatar + nav ── */}
          <Grid size={{ xs: 12, md: 4 }}>
            <motion.div variants={itemVariants}>

              {/* Avatar card */}
              <Card sx={{ mb: 3 }}>
                <CardContent sx={{ p: 3, textAlign: 'center' }}>
                  <Box
                    sx={{
                      position: 'relative',
                      display: 'inline-block',
                      mb: 2,
                      cursor: 'pointer',
                    }}
                    onClick={handleAvatarClick}
                  >
                    <Avatar
                      src={avatarSrc}
                      sx={{
                        width: 100,
                        height: 100,
                        border: '4px solid #f1f5f9',
                        fontSize: '2rem',
                        bgcolor: 'primary.main',
                        opacity: uploading ? 0.6 : 1,
                        transition: 'opacity 0.2s',
                      }}
                    >
                      {!avatarSrc && displayName.charAt(0)}
                    </Avatar>

                    {/* Upload progress overlay */}
                    {uploading && (
                      <Box sx={{
                        position: 'absolute', inset: 0,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        borderRadius: '50%',
                      }}>
                        <CircularProgress size={32} thickness={4} />
                      </Box>
                    )}

                    {/* Camera badge */}
                    <IconButton
                      size="small"
                      disabled={uploading}
                      onClick={(e) => { e.stopPropagation(); handleAvatarClick(); }}
                      sx={{
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        bgcolor: 'primary.main',
                        color: 'white',
                        width: 32,
                        height: 32,
                        border: '2px solid #fff',
                        '&:hover': { bgcolor: 'primary.dark' },
                      }}
                    >
                      <Camera size={15} />
                    </IconButton>
                  </Box>

                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{displayName}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12 }}>
                    {displayRole}
                  </Typography>
                  <Typography variant="caption" color="text.disabled" sx={{ mt: 0.5, display: 'block', fontSize: 11 }}>
                    دەستکاری وێنەی پرۆفایل
                  </Typography>
                </CardContent>
              </Card>

              {/* Side nav card */}
              <Card>
                <CardContent sx={{ p: 0 }}>
                  <Box sx={{
                    p: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 2,
                    bgcolor: mode === 'light' ? 'primary.main' : 'primary.dark',
                    color: 'white',
                    borderRadius: '12px 12px 0 0',
                  }}>
                    <User size={20} />
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('accountSettings')}</Typography>
                  </Box>
                  <Divider />
                  <Box sx={{
                    p: 2, display: 'flex', alignItems: 'center', gap: 2,
                    cursor: 'pointer', '&:hover': { bgcolor: 'grey.50' },
                  }}>
                    <Globe size={20} color="#64748b" />
                    <Typography variant="body2">{t('languageSettings')}</Typography>
                  </Box>
                </CardContent>
              </Card>

            </motion.div>
          </Grid>

          {/* ── Right column: settings cards ── */}
          <Grid size={{ xs: 12, md: 8 }}>
            <motion.div variants={itemVariants}>

              {/* Language & Appearance card */}
              <Card sx={{ mb: 4 }}>
                <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
                  <Typography variant="h6" sx={{ fontWeight: 700, mb: 3 }}>
                    {t('languageSettings')}
                  </Typography>

                  {/* ── Language dropdown ── */}
                  <Box sx={{ mb: 4 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Globe size={16} />
                      زمان / Language
                    </Typography>
                    <FormControl fullWidth size="small">
                      <InputLabel id="lang-select-label">زمان / Language</InputLabel>
                      <Select
                        labelId="lang-select-label"
                        value={language}
                        label="زمان / Language"
                        onChange={(e) => setLanguage(e.target.value as 'ku' | 'en')}
                        sx={{ borderRadius: '10px' }}
                      >
                        <MenuItem value="ku">🇮🇶&nbsp;&nbsp;کوردی (سۆرانی)</MenuItem>
                        <MenuItem value="en">🇬🇧&nbsp;&nbsp;English</MenuItem>
                      </Select>
                    </FormControl>
                  </Box>

                  {/* ── Theme mode ── */}
                  <Box sx={{ mb: 4 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1.5 }}>
                      {t('mode') || 'Theme Mode'}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 2 }}>
                      <Button
                        variant={mode === 'light' ? 'contained' : 'outlined'}
                        onClick={() => mode !== 'light' && toggleTheme()}
                        startIcon={<Sun size={18} />}
                        sx={{ flex: 1, borderRadius: '10px' }}
                      >
                        Light
                      </Button>
                      <Button
                        variant={mode === 'dark' ? 'contained' : 'outlined'}
                        onClick={() => mode !== 'dark' && toggleTheme()}
                        startIcon={<Moon size={18} />}
                        sx={{ flex: 1, borderRadius: '10px' }}
                      >
                        Dark
                      </Button>
                    </Box>
                  </Box>

                  {/* ── Primary colour ── */}
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1.5 }}>
                      {t('primaryColor') || 'Primary Color'}
                    </Typography>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                      {themes.map((theme) => (
                        <Box
                          key={theme.id}
                          onClick={() => setPrimaryColor(theme.id as any)}
                          title={theme.name}
                          sx={{
                            width: 52,
                            height: 52,
                            borderRadius: '50%',
                            bgcolor: theme.color,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: '4px solid',
                            borderColor: primaryColor === theme.id ? 'primary.main' : 'transparent',
                            boxShadow: primaryColor === theme.id ? `0 0 0 2px ${theme.color}40` : 'none',
                            transition: 'all 0.2s ease',
                            '&:hover': { transform: 'scale(1.1)', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' },
                          }}
                        >
                          {primaryColor === theme.id && <Check size={22} color="white" />}
                        </Box>
                      ))}
                    </Box>
                  </Box>
                </CardContent>
              </Card>

              {/* ── Security card (2FA / TOTP) ─────────────────────── */}
              <Card sx={{ mb: 4 }}>
                <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700 }}>
                      ئاسایش
                    </Typography>
                    <Chip
                      size="small"
                      icon={twoFactorEnabled
                        ? <ShieldCheck size={14} />
                        : <ShieldAlert size={14} />}
                      label={twoFactorEnabled ? 'چالاک' : 'ناچالاک'}
                      color={twoFactorEnabled ? 'success' : 'default'}
                      variant={twoFactorEnabled ? 'filled' : 'outlined'}
                      sx={{ fontWeight: 700 }}
                    />
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                    پشتڕاستکردنەوەی دوو هەنگاوی (TOTP) — بە بەکارهێنانی ئەپێکی وەک
                    Google Authenticator یان 1Password ئاسایشی هەژمارەکەت زیاد بکە.
                  </Typography>

                  {/* ── Status view ── */}
                  {!setupOpen && twoFactorEnabled && (
                    <Box sx={{
                      display: 'flex', alignItems: 'center', gap: 2,
                      p: 2, borderRadius: 2,
                      bgcolor: mode === 'dark' ? 'rgba(34,197,94,0.08)' : '#ecfdf5',
                      border: '1px solid',
                      borderColor: mode === 'dark' ? 'rgba(34,197,94,0.25)' : '#a7f3d0',
                    }}>
                      <ShieldCheck size={22} color="#10b981" />
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        پشتڕاستکردنەوەی دوو هەنگاوی بۆ هەژمارەکەت چالاکە.
                      </Typography>
                    </Box>
                  )}

                  {!setupOpen && !twoFactorEnabled && (
                    <Button
                      variant="contained"
                      startIcon={twoFaBusy
                        ? <CircularProgress size={16} sx={{ color: 'inherit' }} />
                        : <Smartphone size={18} />}
                      onClick={handleStart2FaSetup}
                      disabled={twoFaBusy}
                      sx={{ borderRadius: '10px', fontWeight: 700 }}
                    >
                      دەستپێکردنی ڕێکخستن
                    </Button>
                  )}

                  {/* ── Setup view: QR + code ── */}
                  {setupOpen && (
                    <Box sx={{
                      mt: 1, p: { xs: 2, sm: 3 }, borderRadius: 2,
                      bgcolor: mode === 'dark' ? 'rgba(99,102,241,0.06)' : '#f8fafc',
                      border: '1px solid',
                      borderColor: mode === 'dark' ? 'rgba(99,102,241,0.18)' : '#e2e8f0',
                    }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, mb: 2 }}>
                        ١. ئەم QR کۆدە بە ئەپی Authenticator خۆتدا سکان بکە:
                      </Typography>

                      <Box sx={{
                        display: 'flex', justifyContent: 'center', mb: 2.5,
                        p: 2, bgcolor: '#fff', borderRadius: 2,
                        boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                        maxWidth: 240, mx: 'auto',
                      }}>
                        {twoFaQr
                          ? <Box component="img" src={twoFaQr} alt="2FA QR code"
                              sx={{ width: '100%', height: 'auto', display: 'block' }} />
                          : <CircularProgress />}
                      </Box>

                      {/* ── Mobile-friendly fallback: deep-link the
                            otpauth:// URL straight into the user's
                            authenticator app. On a phone this opens
                            Google Authenticator / Authy / 1Password and
                            registers the account with no scanning needed.
                            On desktop the link still works (the OS just
                            asks which app to open it with) so we render
                            the same button everywhere. ── */}
                      {twoFaOtpauthUrl && (
                        <Button
                          fullWidth
                          variant="contained"
                          color="primary"
                          component="a"
                          href={twoFaOtpauthUrl}
                          startIcon={<ExternalLink size={18} />}
                          sx={{
                            mb: 2.5,
                            fontWeight: 700,
                            borderRadius: '10px',
                            py: 1.25,
                          }}
                        >
                          کردنەوە لە بەرنامەی Authenticator
                        </Button>
                      )}

                      {twoFaSecret && (
                        <Box sx={{ mb: 2.5 }}>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: 'block', mb: 0.5, lineHeight: 1.5 }}
                          >
                            ناتوانیت سکانی بکەیت؟ ئەم کۆدە کۆپی بکە و بیخە ناو بەرنامەکەوە.
                          </Typography>
                          <Box sx={{
                            display: 'flex',
                            alignItems: 'stretch',
                            gap: 1,
                            mt: 0.5,
                          }}>
                            <Typography
                              variant="body2"
                              sx={{
                                flex: 1,
                                fontFamily: 'monospace', fontWeight: 700,
                                p: 1.25, borderRadius: 1, textAlign: 'center',
                                letterSpacing: '0.1em', wordBreak: 'break-all',
                                bgcolor: mode === 'dark' ? 'rgba(0,0,0,0.3)' : '#fff',
                                border: '1px solid', borderColor: 'divider',
                                userSelect: 'all',
                                direction: 'ltr',
                              }}
                            >
                              {twoFaSecret}
                            </Typography>
                            <Button
                              variant="outlined"
                              onClick={handleCopySecret}
                              aria-label="Copy secret key"
                              startIcon={secretCopied
                                ? <CheckIcon size={16} />
                                : <Copy size={16} />}
                              sx={{
                                minWidth: 92,
                                borderRadius: 1,
                                fontWeight: 700,
                                color: secretCopied ? 'success.main' : 'inherit',
                                borderColor: secretCopied ? 'success.main' : 'divider',
                                '&:hover': {
                                  borderColor: secretCopied ? 'success.main' : 'primary.main',
                                },
                              }}
                            >
                              {secretCopied ? 'کۆپی کرا' : 'کۆپی'}
                            </Button>
                          </Box>
                        </Box>
                      )}

                      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
                        ٢. کۆدی ٦ ژمارەیی کە لە ئەپەکەدا دەردەکەوێت بنووسە:
                      </Typography>
                      <TextField
                        fullWidth
                        size="medium"
                        placeholder="000000"
                        value={twoFaCode}
                        onChange={e => setTwoFaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        inputProps={{
                          inputMode: 'numeric',
                          pattern: '[0-9]*',
                          maxLength: 6,
                          dir: 'ltr',
                          style: {
                            textAlign: 'center',
                            letterSpacing: '0.5em',
                            fontSize: '1.4rem',
                            fontWeight: 700,
                            fontFamily: 'monospace',
                          },
                        }}
                        error={!!twoFaError}
                        helperText={twoFaError || ' '}
                        sx={{ mb: 2 }}
                      />

                      <Box sx={{ display: 'flex', gap: 1.5, justifyContent: 'flex-end' }}>
                        <Button
                          variant="text"
                          color="inherit"
                          onClick={handleCancel2FaSetup}
                          disabled={twoFaBusy}
                        >
                          هەڵوەشاندنەوە
                        </Button>
                        <Button
                          variant="contained"
                          onClick={handleConfirm2Fa}
                          disabled={twoFaBusy || twoFaCode.length !== 6}
                          startIcon={twoFaBusy
                            ? <CircularProgress size={16} sx={{ color: 'inherit' }} />
                            : <ShieldCheck size={18} />}
                          sx={{ borderRadius: '10px', fontWeight: 700 }}
                        >
                          چالاککردن
                        </Button>
                      </Box>
                    </Box>
                  )}
                </CardContent>
              </Card>

              {/* Action buttons */}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, flexWrap: 'wrap' }}>
                <Button variant="text" color="inherit" sx={{ display: { xs: 'none', md: 'inline-flex' } }} onClick={logout}>
                  {t('logout')}
                </Button>
                <Button variant="contained" startIcon={<Save size={18} />} onClick={handleSave}>
                  {t('saveChanges')}
                </Button>
              </Box>

            </motion.div>
          </Grid>

        </Grid>

        {/* ── Mobile Sign Out section ── */}
        <Box sx={{ display: { xs: 'block', md: 'none' }, mt: 4 }}>
          <Card sx={{
            borderRadius: 3,
            border: '1.5px solid #fecaca',
            bgcolor: '#fff5f5',
            boxShadow: 'none',
          }}>
            <CardContent sx={{ p: 2.5 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#dc2626', mb: 0.4, fontSize: 14 }}>
                چوونەدەرەوە
              </Typography>
              <Typography variant="body2" sx={{ color: '#ef4444', mb: 2, fontSize: 12, fontWeight: 500 }}>
                دەرچوون لە ئەکاونتی خۆت
              </Typography>
              <Button
                fullWidth
                variant="contained"
                onClick={logout}
                startIcon={<LogOut size={18} />}
                sx={{
                  bgcolor: '#dc2626',
                  '&:hover': { bgcolor: '#b91c1c' },
                  borderRadius: '14px',
                  py: 1.6,
                  fontWeight: 800,
                  fontSize: 15,
                  letterSpacing: '-0.01em',
                  boxShadow: '0 4px 16px rgba(220,38,38,0.32)',
                  textTransform: 'none',
                }}
              >
                چوونەدەرەوە
              </Button>
            </CardContent>
          </Card>
        </Box>

      </motion.div>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity="success" variant="filled" sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
