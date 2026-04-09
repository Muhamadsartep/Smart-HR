import React, { useState, useCallback, useRef, memo } from 'react';
import { Box, Drawer, Typography, IconButton, Avatar, Button, CircularProgress } from '@mui/material';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import BottomNav from '../components/BottomNav';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { UserRole } from '../types';
import { AnimatePresence, motion } from 'motion/react';

import { useThemeMode } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Sun, Moon } from 'lucide-react';
import { employeesApi } from '../services/api';

const MemoizedSidebar = memo(Sidebar);

export default function MainLayout() {
  const { user, updateSession } = useAuth();

  const effectiveUser = useEffectiveUser();
  const navigate = useNavigate();
  const location = useLocation();
  const { mode, toggleTheme } = useThemeMode();
  const { t, isRTL } = useLanguage();
  const isStaff = effectiveUser?.role === UserRole.STAFF;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const mobileAvatarInputRef = useRef<HTMLInputElement>(null);

  const isDark = mode === 'dark';
  const borderCol = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

  const handleDrawerToggle = useCallback(() => {
    setMobileOpen(prev => !prev);
  }, []);

  const handleMobileClose = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const handleMobileAvatarChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    e.target.value = '';
    setAvatarUploading(true);
    try {
      const { token: newToken } = await employeesApi.uploadAvatar(user.id, file);
      if (newToken) updateSession(newToken);
    } catch {}
    finally { setAvatarUploading(false); }
  }, [user?.id, updateSession]);

  return (
    <Box
      dir={isRTL ? 'rtl' : 'ltr'}
      sx={{
        display: 'flex',
        flexDirection: 'row',
        minHeight: '100vh',
        bgcolor: isDark ? '#09090B' : '#F9FAFB',
      }}>

      {/* Permanent sidebar: visible for non-staff on desktop only */}
      <Box sx={{
        display: isStaff ? 'none' : { xs: 'none', md: 'block' },
        flexShrink: 0,
        zIndex: 10,
        position: 'relative',
      }}>
        <MemoizedSidebar />
      </Box>

      {/* Mobile drawer: only for non-staff (admins/managers on small screens) */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={handleDrawerToggle}
        anchor={isRTL ? 'right' : 'left'}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: 260,
            background: isDark ? '#111318' : '#FFFFFF',
            border: 'none',
          },
        }}
      >
        <MemoizedSidebar onMobileClose={handleMobileClose} />
      </Drawer>

      <Box sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        // Only add bottom padding for staff (bottom nav clearance), never for admins
        pb: isStaff ? { xs: 8, md: 8 } : 0,
        height: '100vh',
        position: 'relative',
        zIndex: 1,
      }}>
        {!isStaff ? (
          <Header onMenuClick={handleDrawerToggle} />
        ) : (
          <Box sx={{ display: { xs: 'none', md: 'block' } }}>
            <Header onMenuClick={handleDrawerToggle} />
          </Box>
        )}

        {isStaff && (
          <Box sx={{
            display: { xs: 'flex', md: 'none' },
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 2,
            height: 52,
            background: isDark ? '#111318' : '#FFFFFF',
            borderBottom: `1px solid ${borderCol}`,
            position: 'sticky',
            top: 0,
            zIndex: 1100,
          }}>
            <IconButton size="small" onClick={toggleTheme} sx={{ color: isDark ? '#9CA3AF' : '#6B7280' }}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </IconButton>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, color: isDark ? '#F1F5F9' : '#111827' }}>
              {t('hcpaStaff')}
            </Typography>
            <input
              type="file"
              accept="image/*"
              ref={mobileAvatarInputRef}
              style={{ display: 'none' }}
              onChange={handleMobileAvatarChange}
            />
            <IconButton
              size="small"
              disabled={avatarUploading}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); mobileAvatarInputRef.current?.click(); }}
              sx={{ position: 'relative' }}
            >
              <Avatar src={user?.avatar} sx={{ width: 30, height: 30, opacity: avatarUploading ? 0.5 : 1 }} />
              {avatarUploading && (
                <CircularProgress size={20} sx={{ position: 'absolute', color: 'primary.main' }} />
              )}
            </IconButton>
          </Box>
        )}

        <Box component="main" sx={{
          flex: 1,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          p: { xs: 2, md: 3 },
        }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              style={{ height: '100%' }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </Box>

        {/* Bottom nav: strictly STAFF only — never rendered for any admin role */}
        {isStaff && <BottomNav />}
      </Box>
    </Box>
  );
}
