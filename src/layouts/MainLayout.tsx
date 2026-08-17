import React, { memo } from 'react';
import { Box } from '@mui/material';
import Header from '../components/Header';
import BottomNav from '../components/BottomNav';
import { Outlet, useLocation } from 'react-router-dom';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { UserRole } from '../types';
import { motion } from 'motion/react';
import { useLanguage } from '../contexts/LanguageContext';

export default function MainLayout() {
  const effectiveUser = useEffectiveUser();
  const location = useLocation();
  const { isRTL } = useLanguage();
  const isStaff = effectiveUser?.role === UserRole.STAFF;

  return (
    <Box
      dir={isRTL ? 'rtl' : 'ltr'}
      className="app-canvas"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
      }}
    >
      {/* ── Top navigation bar — always visible for all users ── */}
      <Header />

      {/* ── Page content ── */}
      <Box
        component="main"
        sx={{
          flex: 1,
          overflowY: 'auto',
          WebkitOverflowScrolling: 'touch',
          pb: isStaff ? { xs: 8, md: 8 } : 0,
          background: 'transparent',
        }}
      >
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          style={{ minHeight: '100%' }}
        >
          <Outlet />
        </motion.div>
      </Box>

      {/* ── Bottom nav: staff only on mobile ── */}
      {isStaff && <BottomNav />}
    </Box>
  );
}
