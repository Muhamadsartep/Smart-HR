import React from 'react';
import { Box, Typography } from '@mui/material';
import { LayoutDashboard, CalendarDays, Umbrella, CreditCard, Clock, Users, Settings } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import { motion } from 'motion/react';
import { useThemeMode } from '../contexts/ThemeContext';

export default function BottomNav() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useLanguage();
  const { user } = useAuth();
  const { mode } = useThemeMode();
  const isStaff = user?.role === UserRole.STAFF;

  const navItems = isStaff ? [
    { label: t('dashboard'), icon: <LayoutDashboard size={22} />, path: '/' },
    { label: t('schedules'),  icon: <CalendarDays size={22} />, path: '/roster' },
    { label: t('attendance'), icon: <Clock size={22} />,         path: '/attendance' },
    { label: t('applyLeave'), icon: <Umbrella size={22} />,      path: '/leave' },
    { label: t('settings'),   icon: <Settings size={22} />,      path: '/settings' },
  ] : [
    { label: t('dashboard'),    icon: <LayoutDashboard size={22} />, path: '/' },
    { label: t('employeeList'), icon: <Users size={22} />,           path: '/staff' },
    { label: t('schedules'),    icon: <CalendarDays size={22} />,    path: '/roster' },
    { label: t('payroll'),      icon: <CreditCard size={22} />,      path: '/payroll' },
    { label: t('settings'),     icon: <Settings size={22} />,        path: '/settings' },
  ];

  const activeIndex = navItems.findIndex(item =>
    item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path)
  );
  const safeActiveIndex = activeIndex === -1 ? 0 : activeIndex;

  // Active item color per nav
  const activeColor = '#2b7cee';

  return (
    <Box sx={{
      display: isStaff ? 'block' : { xs: 'block', md: 'none' },
      position: 'fixed',
      bottom: 0,
      left: 0,
      right: 0,
      zIndex: 2000,
      // Safe-area bottom padding for iPhone notches
      pb: 'env(safe-area-inset-bottom)',
    }}>
      {/* Floating pill bar */}
      <Box sx={{
        mx: { xs: 1.5, sm: 2 },
        mb: { xs: 1, sm: 1.5 },
        borderRadius: '28px',
        // Premium glass
        background: mode === 'light'
          ? 'rgba(255,255,255,0.82)'
          : 'rgba(15,23,42,0.88)',
        backdropFilter: 'blur(28px) saturate(200%)',
        WebkitBackdropFilter: 'blur(28px) saturate(200%)',
        border: mode === 'light'
          ? '1px solid rgba(255,255,255,0.7)'
          : '1px solid rgba(255,255,255,0.06)',
        boxShadow: mode === 'light'
          ? '0 -2px 0 rgba(0,0,0,0.03), 0 8px 40px rgba(0,0,0,0.10)'
          : '0 8px 40px rgba(0,0,0,0.35)',
      }}>
        <Box sx={{
          display: 'flex',
          justifyContent: 'space-around',
          alignItems: 'center',
          height: 66,
          px: 0.5,
        }}>
          {navItems.map((item, index) => {
            const isActive = safeActiveIndex === index;
            return (
              <Box
                key={item.path}
                onClick={() => navigate(item.path)}
                sx={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  position: 'relative',
                  height: '100%',
                  gap: 0.4,
                  borderRadius: '22px',
                  transition: 'color 0.18s ease',
                  color: isActive ? activeColor : mode === 'light' ? '#94a3b8' : '#64748b',
                  '&:active': { opacity: 0.7 },
                }}
              >
                {/* Active background pill */}
                {isActive && (
                  <motion.div
                    layoutId="nav-active-bg"
                    style={{
                      position: 'absolute',
                      inset: '10px 6px',
                      borderRadius: 16,
                      background: mode === 'light'
                        ? 'rgba(43,124,238,0.09)'
                        : 'rgba(43,124,238,0.15)',
                      zIndex: 0,
                    }}
                    transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  />
                )}

                {/* Icon */}
                <motion.div
                  animate={{ scale: isActive ? 1.12 : 1, y: isActive ? -1 : 0 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                  style={{ position: 'relative', zIndex: 1 }}
                >
                  {item.icon}
                </motion.div>

                {/* Label */}
                <Typography
                  variant="caption"
                  sx={{
                    fontSize: '9.5px',
                    fontWeight: isActive ? 800 : 500,
                    letterSpacing: '0.01em',
                    textAlign: 'center',
                    lineHeight: 1.2,
                    maxWidth: '100%',
                    px: 0.5,
                    display: '-webkit-box',
                    WebkitLineClamp: 1,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  {item.label}
                </Typography>
              </Box>
            );
          })}
        </Box>
      </Box>
    </Box>
  );
}
