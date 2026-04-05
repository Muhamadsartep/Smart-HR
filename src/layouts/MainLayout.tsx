import React, { useState } from 'react';
import { Box, Drawer, Typography, IconButton, Avatar } from '@mui/material';
import Sidebar from '../components/Sidebar';
import Header from '../components/Header';
import BottomNav from '../components/BottomNav';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import { AnimatePresence, motion } from 'motion/react';

import { useThemeMode } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { Sun, Moon } from 'lucide-react';

export default function MainLayout() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { mode, toggleTheme } = useThemeMode();
  const { t, isRTL } = useLanguage();
  const isStaff = user?.role === UserRole.STAFF;
  const [mobileOpen, setMobileOpen] = useState(false);

  const isDark = mode === 'dark';
  const bgDefault = isDark ? '#020617' : '#F4F7FE';

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  return (
    <Box sx={{
      display: 'flex',
      flexDirection: 'row',
      minHeight: '100vh',
      position: 'relative',
      overflow: 'hidden',
      bgcolor: bgDefault,
    }}>
      {/* Premium background effects */}
      {isDark ? (
        <>
          <Box sx={{
            position: 'fixed',
            top: '-20%',
            left: '-10%',
            width: '50%',
            height: '50%',
            background: 'radial-gradient(circle, rgba(99,102,241,0.12) 0%, transparent 60%)',
            filter: 'blur(100px)',
            zIndex: 0,
            pointerEvents: 'none',
          }} />
          <Box sx={{
            position: 'fixed',
            bottom: '-20%',
            right: '-10%',
            width: '60%',
            height: '60%',
            background: 'radial-gradient(circle, rgba(16,185,129,0.08) 0%, transparent 60%)',
            filter: 'blur(120px)',
            zIndex: 0,
            pointerEvents: 'none',
          }} />
        </>
      ) : (
        <>
          <Box sx={{
            position: 'fixed',
            top: '-10%',
            right: '-5%',
            width: '40%',
            height: '40%',
            background: 'radial-gradient(circle, rgba(147,197,253,0.2) 0%, transparent 70%)',
            filter: 'blur(80px)',
            zIndex: 0,
            pointerEvents: 'none',
          }} />
          <Box sx={{
            position: 'fixed',
            bottom: '-10%',
            left: '-5%',
            width: '40%',
            height: '40%',
            background: 'radial-gradient(circle, rgba(167,243,208,0.2) 0%, transparent 70%)',
            filter: 'blur(80px)',
            zIndex: 0,
            pointerEvents: 'none',
          }} />
        </>
      )}

      {/* Desktop Sidebar */}
      <Box sx={{
        display: isStaff ? 'none' : { xs: 'none', md: 'block' },
        zIndex: 10,
        position: 'relative',
        order: isRTL ? 2 : 0,
      }}>
        <Sidebar />
      </Box>

      {/* Mobile Drawer */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={handleDrawerToggle}
        anchor={isRTL ? 'right' : 'left'}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: isStaff ? 'block' : { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            boxSizing: 'border-box',
            width: 280,
            background: isDark ? '#0D1117' : '#FFFFFF',
            border: 'none',
          },
        }}
      >
        <Sidebar onMobileClose={() => setMobileOpen(false)} />
      </Drawer>

      {/* Main content area */}
      <Box sx={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        pb: { xs: 8, md: isStaff ? 8 : 0 },
        height: '100vh',
        position: 'relative',
        zIndex: 1,
        order: isRTL ? 0 : 1,
      }}>
        {/* Header */}
        {!isStaff ? (
          <Header onMenuClick={handleDrawerToggle} />
        ) : (
          <Box sx={{ display: { xs: 'none', md: 'block' } }}>
            <Header onMenuClick={handleDrawerToggle} />
          </Box>
        )}

        {/* Native title bar for Staff on Mobile */}
        {isStaff && (
          <Box sx={{
            display: { xs: 'flex', md: 'none' },
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 2,
            height: 56,
            background: isDark ? 'rgba(9,12,23,0.95)' : 'rgba(255,255,255,0.95)',
            backdropFilter: 'blur(20px)',
            borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'}`,
            position: 'sticky',
            top: 0,
            zIndex: 1100,
          }}>
            <IconButton size="small" onClick={toggleTheme} sx={{ color: isDark ? 'white' : 'text.secondary' }}>
              {isDark ? <Sun size={20} /> : <Moon size={20} />}
            </IconButton>
            <Typography variant="subtitle1" sx={{ fontWeight: 800, letterSpacing: '-0.02em', color: isDark ? 'white' : 'text.primary' }}>
              {t('hcpaStaff')}
            </Typography>
            <IconButton size="small" onClick={() => navigate('/profile')}>
              <Avatar src={user?.avatar} sx={{ width: 32, height: 32 }} />
            </IconButton>
          </Box>
        )}

        {/* Page content */}
        <Box component="main" sx={{
          flex: 1,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          p: { xs: 2, md: 3.5 },
        }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
              style={{ height: '100%' }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </Box>
        <BottomNav />
      </Box>
    </Box>
  );
}
