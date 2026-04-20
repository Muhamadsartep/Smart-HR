import React, { useState, useCallback, memo } from 'react';
import {
  Box, Drawer, Typography, IconButton, Avatar,
  Popover, List, ListItemButton, ListItemIcon, ListItemText, Divider,
} from '@mui/material';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import BottomNav from '../components/BottomNav';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { UserRole } from '../types';
import { motion } from 'motion/react';

import { useThemeMode } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Sun, Moon, Settings, LogOut, UserCircle } from 'lucide-react';

const MemoizedSidebar = memo(Sidebar);

export default function MainLayout() {
  const { user, logout } = useAuth();

  const effectiveUser = useEffectiveUser();
  const navigate = useNavigate();
  const location = useLocation();
  const { mode, toggleTheme } = useThemeMode();
  const { t, isRTL } = useLanguage();
  const isStaff = effectiveUser?.role === UserRole.STAFF;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarAnchorEl, setAvatarAnchorEl] = useState<HTMLElement | null>(null);

  const isDark = mode === 'dark';
  const borderCol = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

  const handleDrawerToggle = useCallback(() => {
    setMobileOpen(prev => !prev);
  }, []);

  const handleMobileClose = useCallback(() => {
    setMobileOpen(false);
  }, []);

  const handleAvatarClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    setAvatarAnchorEl(e.currentTarget);
  }, []);

  const handleMenuClose = useCallback(() => {
    setAvatarAnchorEl(null);
  }, []);

  const handleLogout = useCallback(() => {
    handleMenuClose();
    logout();
    navigate('/login');
  }, [logout, navigate, handleMenuClose]);

  const menuOpen = Boolean(avatarAnchorEl);

  return (
    <Box
      dir={isRTL ? 'rtl' : 'ltr'}
      className="app-canvas"
      sx={{
        display: 'flex',
        flexDirection: 'row',
        minHeight: '100vh',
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

        {/* ── Staff mobile top bar ── */}
        {isStaff && (
          <Box sx={{
            display: { xs: 'flex', md: 'none' },
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 2,
            height: 56,
            background: isDark
              ? 'rgba(17,19,24,0.95)'
              : 'rgba(255,255,255,0.95)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            borderBottom: `1px solid ${borderCol}`,
            position: 'sticky',
            top: 0,
            zIndex: 1100,
          }}>
            {/* Theme toggle */}
            <IconButton size="small" onClick={toggleTheme} sx={{ color: isDark ? '#9CA3AF' : '#6B7280' }}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </IconButton>

            {/* Centered title */}
            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: isDark ? '#F1F5F9' : '#111827', letterSpacing: '-0.01em' }}>
              {t('hcpaStaff')}
            </Typography>

            {/* Avatar → opens user menu */}
            <IconButton size="small" onClick={handleAvatarClick} sx={{ p: 0.5 }}>
              <Avatar
                src={user?.avatar}
                sx={{
                  width: 32, height: 32,
                  bgcolor: 'primary.main',
                  fontSize: 13, fontWeight: 700,
                  border: menuOpen ? '2px solid #2b7cee' : '2px solid transparent',
                  transition: 'border-color 0.15s',
                }}
              >
                {!user?.avatar && (user?.name?.charAt(0) ?? '?')}
              </Avatar>
            </IconButton>

            {/* ── User mini menu ── */}
            <Popover
              open={menuOpen}
              anchorEl={avatarAnchorEl}
              onClose={handleMenuClose}
              anchorOrigin={{ vertical: 'bottom', horizontal: isRTL ? 'left' : 'right' }}
              transformOrigin={{ vertical: 'top',    horizontal: isRTL ? 'left' : 'right' }}
              PaperProps={{
                sx: {
                  mt: 0.75,
                  minWidth: 210,
                  borderRadius: '16px',
                  border: `1px solid ${borderCol}`,
                  boxShadow: isDark
                    ? '0 16px 48px rgba(0,0,0,0.5)'
                    : '0 8px 32px rgba(0,0,0,0.14)',
                  bgcolor: isDark ? '#1e2330' : '#fff',
                  overflow: 'hidden',
                },
              }}
            >
              {/* User info header */}
              <Box sx={{ px: 2.5, py: 2, bgcolor: isDark ? 'rgba(43,124,238,0.1)' : 'rgba(43,124,238,0.05)' }}>
                <Typography variant="body2" sx={{ fontWeight: 800, color: 'text.primary', lineHeight: 1.3 }}>
                  {user?.name}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                  {user?.role}
                </Typography>
              </Box>

              <Divider />

              <List dense disablePadding sx={{ py: 0.75 }}>
                <ListItemButton
                  onClick={() => { handleMenuClose(); navigate('/settings'); }}
                  sx={{ px: 2, borderRadius: 0, py: 1.1, '&:hover': { bgcolor: 'action.hover' } }}
                >
                  <ListItemIcon sx={{ minWidth: 34, color: 'text.secondary' }}>
                    <Settings size={17} />
                  </ListItemIcon>
                  <ListItemText
                    primary={t('settings')}
                    primaryTypographyProps={{ fontSize: 14, fontWeight: 600 }}
                  />
                </ListItemButton>

                <ListItemButton
                  onClick={() => { handleMenuClose(); navigate('/profile'); }}
                  sx={{ px: 2, borderRadius: 0, py: 1.1, '&:hover': { bgcolor: 'action.hover' } }}
                >
                  <ListItemIcon sx={{ minWidth: 34, color: 'text.secondary' }}>
                    <UserCircle size={17} />
                  </ListItemIcon>
                  <ListItemText
                    primary={t('myProfile') || 'پرۆفایلەکەم'}
                    primaryTypographyProps={{ fontSize: 14, fontWeight: 600 }}
                  />
                </ListItemButton>

                <Divider sx={{ my: 0.5 }} />

                <ListItemButton
                  onClick={handleLogout}
                  sx={{ px: 2, borderRadius: 0, py: 1.1, '&:hover': { bgcolor: 'rgba(239,68,68,0.07)' } }}
                >
                  <ListItemIcon sx={{ minWidth: 34, color: '#ef4444' }}>
                    <LogOut size={17} />
                  </ListItemIcon>
                  <ListItemText
                    primary="چوونەدەرەوە"
                    primaryTypographyProps={{ fontSize: 14, fontWeight: 700, color: '#ef4444' }}
                  />
                </ListItemButton>
              </List>
            </Popover>
          </Box>
        )}

        <Box component="main" sx={{
          flex: 1,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          p: { xs: 2, md: 4 },
          background: 'transparent',
        }}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            style={{ height: '100%' }}
          >
            <Outlet />
          </motion.div>
        </Box>

        {/* Bottom nav: strictly STAFF only */}
        {isStaff && <BottomNav />}
      </Box>
    </Box>
  );
}
