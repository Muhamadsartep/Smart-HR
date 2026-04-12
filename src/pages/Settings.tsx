import React, { useState, useRef, useEffect } from 'react';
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
} from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';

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

    const formData = new FormData();
    formData.append('avatar', file);
    const token = localStorage.getItem('hospital_hr_token');

    try {
      const res = await fetch(`/api/employees/${user.id}/avatar`, {
        method: 'PATCH',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      updateSession(data.token);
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
