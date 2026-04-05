import React, { useState } from 'react';
import {
  Box, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, Avatar, Divider, Chip, IconButton, Tooltip
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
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
  const theme = useTheme();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isDark = mode === 'dark';
  const accent = theme.palette.primary.main;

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

  const sidebarBg   = isDark ? 'rgba(9,12,23,0.97)' : '#FFFFFF';
  const borderCol   = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)';
  const hoverBg     = isDark ? 'rgba(255,255,255,0.05)' : `${accent}0A`;
  const labelColor  = isDark ? 'rgba(255,255,255,0.3)' : '#94A3B8';
  const inactiveText = isDark ? '#64748B' : '#64748B';
  const hoverText    = isDark ? '#E2E8F0' : '#0F172A';

  const sidebarShadow = isDark
    ? (isRTL ? '-4px 0 32px rgba(0,0,0,0.4)' : '4px 0 32px rgba(0,0,0,0.4)')
    : (isRTL ? '-2px 0 20px rgba(15,23,42,0.06)' : '2px 0 20px rgba(15,23,42,0.06)');

  return (
    <Box
      sx={{
        width: { xs: 272, sm: sidebarW },
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: sidebarBg,
        borderRight: isRTL ? 'none' : `1px solid ${borderCol}`,
        borderLeft:  isRTL ? `1px solid ${borderCol}` : 'none',
        boxShadow: sidebarShadow,
        transition: 'width 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        overflowX: 'hidden',
        position: 'relative',
        zIndex: 100,
      }}>

      {/* ── Brand area ─────────────────────────────────────────────── */}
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
          borderRadius: '12px',
          flexShrink: 0,
          background: `linear-gradient(145deg, ${accent} 0%, ${accent}cc 100%)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: `0 4px 14px ${accent}40`,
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

      {/* ── Separator ─────────────────────────────────────────────── */}
      <Box sx={{ mx: 2, height: '1px', bgcolor: borderCol, mb: 1.5 }} />

      {/* ── Nav list ──────────────────────────────────────────────── */}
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
              {!isCollapsed && (
                <Typography sx={{
                  px: 1.5,
                  pt: 1.5,
                  pb: 0.5,
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  color: labelColor,
                  textTransform: 'uppercase',
                  letterSpacing: '0.09em',
                  whiteSpace: 'nowrap',
                }}>
                  {t(section.titleKey)}
                </Typography>
              )}

              <List component="div" disablePadding>
                {filteredItems.map((item) => {
                  const isActive = location.pathname === item.path;

                  return (
                    <ListItem key={item.key} disablePadding sx={{ mb: 0.25 }}>
                      <Tooltip
                        title={isCollapsed ? t(item.key) : ''}
                        placement={isRTL ? 'left' : 'right'}
                        arrow
                        disableHoverListener={!isCollapsed}
                      >
                        <ListItemButton
                          onClick={() => handleNavigate(item.path)}
                          selected={isActive}
                          sx={{
                            borderRadius: '12px',
                            justifyContent: isCollapsed ? 'center' : 'flex-start',
                            px: isCollapsed ? 1.25 : 1.5,
                            py: 0.85,
                            minHeight: 40,
                            transition: 'all 0.2s ease',

                            '&.Mui-selected': {
                              background: `${accent}14`,
                              '& .MuiListItemIcon-root': { color: accent },
                              '& .MuiListItemText-primary': { color: accent, fontWeight: 700 },
                              '&:hover': { background: `${accent}1A` },
                            },

                            '&:not(.Mui-selected):hover': {
                              background: hoverBg,
                              '& .MuiListItemIcon-root': { color: hoverText },
                              '& .MuiListItemText-primary': { color: hoverText },
                            },
                          }}
                        >
                          <ListItemIcon sx={{
                            minWidth: isCollapsed ? 'auto' : 34,
                            color: isActive ? accent : inactiveText,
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
                                  fontSize: '0.83rem',
                                  fontWeight: isActive ? 700 : 500,
                                  color: isActive ? accent : inactiveText,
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

      {/* ── Footer ────────────────────────────────────────────────── */}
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
                  borderRadius: 99,
                  bgcolor: user?.role === role
                    ? accent
                    : (isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)'),
                  color: user?.role === role
                    ? '#fff'
                    : inactiveText,
                  border: '1px solid',
                  borderColor: user?.role === role ? 'transparent' : borderCol,
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    bgcolor: user?.role === role ? accent : `${accent}18`,
                    color: user?.role === role ? '#fff' : accent,
                  },
                }}
              />
            ))}
          </Box>
        )}

        {/* Language switch */}
        <Tooltip title={isCollapsed ? (language === 'en' ? 'کوردی' : 'English') : ''} placement={isRTL ? 'left' : 'right'} disableHoverListener={!isCollapsed}>
          <ListItemButton
            onClick={() => setLanguage(language === 'en' ? 'ku' : 'en')}
            sx={{
              borderRadius: '12px',
              mb: 0.75,
              px: isCollapsed ? 1.25 : 1.5,
              py: 0.85,
              minHeight: 38,
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              background: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)',
              border: `1px solid ${borderCol}`,
              transition: 'all 0.2s ease',
              '&:hover': {
                background: `${accent}0A`,
                borderColor: `${accent}30`,
                '& .MuiListItemIcon-root': { color: accent },
              },
            }}
          >
            <ListItemIcon sx={{
              minWidth: isCollapsed ? 'auto' : 34,
              color: inactiveText,
              justifyContent: 'center',
            }}>
              <Globe size={16} />
            </ListItemIcon>
            {!isCollapsed && (
              <ListItemText
                primary={language === 'en' ? 'کوردی' : 'English'}
                sx={{ whiteSpace: 'nowrap', m: 0 }}
                primaryTypographyProps={{
                  sx: { fontSize: '0.8rem', fontWeight: 600, color: inactiveText },
                }}
              />
            )}
          </ListItemButton>
        </Tooltip>

        {/* User card */}
        <Box sx={{
          p: isCollapsed ? 1 : 1.25,
          borderRadius: '12px',
          background: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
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
              bgcolor: accent,
              color: '#FFFFFF',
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
