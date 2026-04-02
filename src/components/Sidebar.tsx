import React, { useState } from 'react';
import {
  Box, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, Avatar, Divider, Chip, IconButton, Tooltip
} from '@mui/material';
import {
  LayoutDashboard,
  Users,
  Building2,
  CalendarDays,
  ShieldCheck,
  Clock,
  CreditCard,
  Settings,
  LogOut,
  PlusCircle,
  Globe,
  Umbrella,
  User,
  Bot,
  PieChart,
  Briefcase,
  ClipboardList,
  BarChart3,
  Network,
  Star,
  Megaphone,
  Calculator,
  Activity,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { TranslationKey } from '../i18n/translations';
import { UserRole } from '../types';

export default function Sidebar({ onMobileClose }: { onMobileClose?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, language, setLanguage, isRTL } = useLanguage();
  const { user, login, logout } = useAuth();
  const { mode } = useThemeMode();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isDark = mode === 'dark';

  const handleNavigate = (path: string) => {
    navigate(path);
    if (onMobileClose) onMobileClose();
  };

  const menuSections: {
    titleKey: TranslationKey;
    icon?: React.ReactNode;
    items: { text: string; key: TranslationKey; icon: React.ReactNode; path: string; roles: UserRole[] }[];
  }[] = [
    {
      titleKey: 'menuOverview',
      icon: <LayoutDashboard size={16} />,
      items: [
        { text: 'Dashboard', key: 'dashboard', icon: <LayoutDashboard size={17} />, path: '/', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
      ],
    },
    {
      titleKey: 'menuHR',
      icon: <Users size={16} />,
      items: [
        { text: 'Add Employee', key: 'addEmployee', icon: <PlusCircle size={17} />, path: '/staff/add', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Employee List', key: 'employeeList', icon: <Users size={17} />, path: '/staff', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Recruitment', key: 'recruitment', icon: <Briefcase size={17} />, path: '/recruitment', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Compliance & Licenses', key: 'compliance', icon: <ClipboardList size={17} />, path: '/compliance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Departments', key: 'departments', icon: <Building2 size={17} />, path: '/departments', roles: [UserRole.SUPER_ADMIN] },
        { text: 'Reports', key: 'reports', icon: <BarChart3 size={17} />, path: '/reports', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Org Chart', key: 'orgChart', icon: <Network size={17} />, path: '/org-chart', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Performance', key: 'performance', icon: <Star size={17} />, path: '/performance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Announcements', key: 'announcements', icon: <Megaphone size={17} />, path: '/announcements', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING] },
        { text: 'Accounting Center', key: 'accountingCenter', icon: <Calculator size={17} />, path: '/accounting-messages', roles: [UserRole.SUPER_ADMIN, UserRole.ACCOUNTING] },
      ],
    },
    {
      titleKey: 'menuOperations',
      icon: <Clock size={16} />,
      items: [
        { text: 'Shifts', key: 'shiftManagement', icon: <Clock size={17} />, path: '/shifts', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Attendance', key: 'attendance', icon: <Activity size={17} />, path: '/attendance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Automation', key: 'attendanceAutomation', icon: <Bot size={17} />, path: '/attendance/automation', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Schedules', key: 'schedules', icon: <CalendarDays size={17} />, path: '/roster', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Leave Dashboard', key: 'leaveDashboard', icon: <PieChart size={17} />, path: '/leave-dashboard', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Leave', key: 'applyLeave', icon: <Umbrella size={17} />, path: '/leave', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF, UserRole.DEPT_HEAD] },
      ],
    },
    {
      titleKey: 'menuFinance',
      icon: <CreditCard size={16} />,
      items: [
        { text: 'Payroll', key: 'payroll', icon: <CreditCard size={17} />, path: '/payroll', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF] },
      ],
    },
    {
      titleKey: 'menuSystem',
      icon: <Settings size={16} />,
      items: [
        { text: 'Profile', key: 'personalDetails', icon: <User size={17} />, path: '/profile', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Settings', key: 'settings', icon: <Settings size={17} />, path: '/settings', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Access Control', key: 'accessControl', icon: <ShieldCheck size={17} />, path: '/access-control', roles: [UserRole.SUPER_ADMIN] },
      ],
    },
  ];

  const sidebarW = isCollapsed ? 72 : 272;

  // ── Sidebar background tokens ───────────────────────────────────────────
  const sidebarBg  = isDark ? 'rgba(9,12,23,0.92)' : 'rgba(255,255,255,0.82)';
  const borderCol  = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
  const hoverBg    = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)';
  const labelColor = isDark ? 'rgba(255,255,255,0.3)'  : '#94A3B8';

  return (
    <Box
      className="glass-sidebar"
      sx={{
        width: { xs: 272, sm: sidebarW },
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: sidebarBg,
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        borderRight: isRTL ? 'none' : `1px solid ${borderCol}`,
        borderLeft:  isRTL ? `1px solid ${borderCol}` : 'none',
        boxShadow: isDark
          ? '4px 0 32px rgba(0,0,0,0.3)'
          : '4px 0 24px rgba(15,23,42,0.04)',
        transition: 'width 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        overflowX: 'hidden',
        position: 'relative',
        zIndex: 100,
      }}>

      {/* ── Brand area ───────────────────────────────────────────────── */}
      <Box sx={{
        px: isCollapsed ? 1.5 : 2.5,
        pt: 2.5,
        pb: 2,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        justifyContent: isCollapsed ? 'center' : 'flex-start',
      }}>
        <Box sx={{
          width: 38,
          height: 38,
          borderRadius: '11px',
          flexShrink: 0,
          background: 'linear-gradient(145deg, #1E293B 0%, #0F172A 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(15,23,42,0.25), inset 0 1px 0 rgba(255,255,255,0.08)',
        }}>
          <Activity size={19} color="#fff" strokeWidth={2.2} />
        </Box>

        {!isCollapsed && (
          <Box sx={{ overflow: 'hidden', opacity: isCollapsed ? 0 : 1, transition: 'opacity 0.2s' }}>
            <Typography sx={{
              fontWeight: 800,
              fontSize: '0.83rem',
              lineHeight: 1.2,
              color: isDark ? '#F8FAFC' : '#0F172A',
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
            }}>
              {t('hospitalName')}
            </Typography>
            <Typography sx={{
              fontSize: '0.67rem',
              fontWeight: 500,
              color: labelColor,
              letterSpacing: '0.01em',
              whiteSpace: 'nowrap',
            }}>
              {t('adminDashboard')}
            </Typography>
          </Box>
        )}
      </Box>

      {/* ── Thin separator ───────────────────────────────────────────── */}
      <Box sx={{ mx: 2, height: '1px', bgcolor: borderCol, mb: 1.5 }} />

      {/* ── Nav list ─────────────────────────────────────────────────── */}
      <List sx={{
        flex: 1,
        px: isCollapsed ? 1 : 1.5,
        overflowY: 'auto',
        overflowX: 'hidden',
        pb: 1,
        '&::-webkit-scrollbar': { width: 0 },
      }}>
        {menuSections.map((section) => {
          const filteredItems = section.items.filter(
            (item) => user && item.roles.includes(user.role)
          );
          if (filteredItems.length === 0) return null;

          return (
            <Box key={section.titleKey} sx={{ mb: 0.5 }}>
              {/* Section label */}
              {!isCollapsed && (
                <Typography sx={{
                  px: 1.5,
                  pt: 1.5,
                  pb: 0.5,
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  color: labelColor,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  whiteSpace: 'nowrap',
                }}>
                  {t(section.titleKey)}
                </Typography>
              )}

              {/* Section items */}
              <List component="div" disablePadding>
                {filteredItems.map((item) => {
                  const isActive = location.pathname === item.path;

                  return (
                    <ListItem key={item.key} disablePadding sx={{ mb: 0.25 }}>
                      <Tooltip
                        title={isCollapsed ? t(item.key) : ''}
                        placement="right"
                        arrow
                        disableHoverListener={!isCollapsed}
                      >
                        <ListItemButton
                          onClick={() => handleNavigate(item.path)}
                          selected={isActive}
                          sx={{
                            borderRadius: '10px',
                            justifyContent: isCollapsed ? 'center' : 'flex-start',
                            px: isCollapsed ? 1.25 : 1.5,
                            py: 0.9,
                            minHeight: 40,
                            position: 'relative',
                            transition: 'all 0.2s ease',

                            // Active state — premium dark pill
                            '&.Mui-selected': {
                              background: isDark
                                ? 'rgba(255,255,255,0.1)'
                                : 'rgba(15, 23, 42, 0.92)',
                              boxShadow: isDark
                                ? 'inset 0 1px 0 rgba(255,255,255,0.08)'
                                : '0 2px 8px rgba(15,23,42,0.2)',
                              '& .MuiListItemIcon-root': {
                                color: '#fff',
                              },
                              '& .MuiListItemText-primary': {
                                color: '#fff',
                                fontWeight: 700,
                              },
                              '&:hover': {
                                background: isDark
                                  ? 'rgba(255,255,255,0.12)'
                                  : 'rgba(15,23,42,0.96)',
                              },
                            },

                            // Hover state — very subtle
                            '&:not(.Mui-selected):hover': {
                              background: hoverBg,
                              '& .MuiListItemIcon-root': {
                                color: isDark ? '#E2E8F0' : '#0F172A',
                              },
                            },
                          }}
                        >
                          {/* Left accent bar for active */}
                          {isActive && !isCollapsed && (
                            <Box sx={{
                              position: 'absolute',
                              left: 0,
                              top: '20%',
                              height: '60%',
                              width: 3,
                              borderRadius: '0 3px 3px 0',
                              background: 'linear-gradient(180deg, rgba(255,255,255,0.6) 0%, rgba(255,255,255,0.2) 100%)',
                            }} />
                          )}

                          <ListItemIcon sx={{
                            minWidth: isCollapsed ? 'auto' : 34,
                            color: isActive ? '#fff' : (isDark ? '#64748B' : '#94A3B8'),
                            justifyContent: 'center',
                            transition: 'color 0.2s',
                          }}>
                            {item.icon}
                          </ListItemIcon>

                          {!isCollapsed && (
                            <ListItemText
                              primary={t(item.key)}
                              sx={{ whiteSpace: 'nowrap', m: 0 }}
                              primaryTypographyProps={{
                                sx: {
                                  fontSize: '0.82rem',
                                  fontWeight: isActive ? 700 : 500,
                                  color: isActive ? '#fff' : (isDark ? '#94A3B8' : '#475569'),
                                  transition: 'color 0.2s, font-weight 0.2s',
                                },
                              }}
                            />
                          )}
                        </ListItemButton>
                      </Tooltip>
                    </ListItem>
                  );
                })}
              </List>
            </Box>
          );
        })}
      </List>

      {/* ── Footer ───────────────────────────────────────────────────── */}
      <Box sx={{
        px: isCollapsed ? 1 : 1.5,
        pb: 2,
        pt: 1,
        borderTop: `1px solid ${borderCol}`,
      }}>
        {/* Demo role switcher */}
        {!isCollapsed && (
          <Box sx={{ mb: 1.5, display: { xs: 'none', sm: 'flex' }, gap: 0.5, flexWrap: 'wrap', px: 0.5 }}>
            {Object.values(UserRole).map((role) => (
              <Chip
                key={role}
                label={role.split('_')[0]}
                size="small"
                onClick={() => login(role)}
                sx={{
                  fontSize: '0.62rem',
                  height: 20,
                  fontWeight: 700,
                  cursor: 'pointer',
                  bgcolor: user?.role === role
                    ? (isDark ? 'rgba(255,255,255,0.12)' : '#0F172A')
                    : (isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)'),
                  color: user?.role === role
                    ? '#fff'
                    : (isDark ? '#64748B' : '#94A3B8'),
                  border: '1px solid',
                  borderColor: user?.role === role
                    ? 'transparent'
                    : borderCol,
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    bgcolor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)',
                  },
                }}
              />
            ))}
          </Box>
        )}

        {/* Language switch */}
        <Tooltip title={isCollapsed ? (language === 'en' ? 'کوردی' : 'English') : ''} placement="right" disableHoverListener={!isCollapsed}>
          <ListItemButton
            onClick={() => setLanguage(language === 'en' ? 'ku' : 'en')}
            sx={{
              borderRadius: '10px',
              mb: 0.75,
              px: isCollapsed ? 1.25 : 1.5,
              py: 0.85,
              minHeight: 38,
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)',
              border: `1px solid ${borderCol}`,
              transition: 'all 0.2s ease',
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
              },
            }}
          >
            <ListItemIcon sx={{
              minWidth: isCollapsed ? 'auto' : 34,
              color: isDark ? '#64748B' : '#94A3B8',
              justifyContent: 'center',
            }}>
              <Globe size={16} />
            </ListItemIcon>
            {!isCollapsed && (
              <ListItemText
                primary={language === 'en' ? 'کوردی' : 'English'}
                sx={{ whiteSpace: 'nowrap', m: 0 }}
                primaryTypographyProps={{
                  sx: { fontSize: '0.8rem', fontWeight: 600, color: isDark ? '#94A3B8' : '#475569' },
                }}
              />
            )}
          </ListItemButton>
        </Tooltip>

        {/* User card */}
        <Box sx={{
          p: isCollapsed ? 1 : 1.25,
          borderRadius: '12px',
          background: isDark
            ? 'rgba(255,255,255,0.05)'
            : 'rgba(15,23,42,0.03)',
          border: `1px solid ${borderCol}`,
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          justifyContent: isCollapsed ? 'center' : 'flex-start',
        }}>
          <Avatar
            src={user?.avatar}
            sx={{
              width: 32,
              height: 32,
              fontSize: 12,
              fontWeight: 700,
              bgcolor: isDark ? '#1E293B' : '#E2E8F0',
              color: isDark ? '#94A3B8' : '#64748B',
              border: `2px solid ${borderCol}`,
              flexShrink: 0,
            }}
          />
          {!isCollapsed && (
            <>
              <Box sx={{ overflow: 'hidden', flex: 1 }}>
                <Typography sx={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: isDark ? '#E2E8F0' : '#0F172A',
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}>
                  {user?.name}
                </Typography>
                <Typography sx={{
                  fontSize: '0.67rem',
                  fontWeight: 500,
                  color: labelColor,
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}>
                  {user?.role?.replace(/_/g, ' ')}
                </Typography>
              </Box>
              <IconButton
                size="small"
                onClick={() => logout()}
                title={t('logout')}
                sx={{
                  color: '#94A3B8',
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  '&:hover': { color: '#E11D48', bgcolor: 'rgba(225,29,72,0.08)' },
                  transition: 'all 0.2s',
                }}
              >
                <LogOut size={15} />
              </IconButton>
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}
