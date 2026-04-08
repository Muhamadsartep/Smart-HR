import React, { useState, useMemo } from 'react';
import {
  Box, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, Avatar, IconButton, Tooltip, Collapse, ButtonBase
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  KeyRound,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { TranslationKey } from '../i18n/translations';
import { UserRole } from '../types';
import { hasPageAccess } from '../config/pages';

export default function Sidebar({ onMobileClose }: { onMobileClose?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, isRTL } = useLanguage();
  const { user, logout } = useAuth();
  const effectiveUser = useEffectiveUser();
  const { mode } = useThemeMode();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isDark = mode === 'dark';

  const handleNavigate = (path: string) => {
    navigate(path);
    if (onMobileClose) onMobileClose();
  };

  const menuSections: {
    titleKey: TranslationKey;
    items: { text: string; key: TranslationKey; pageKey?: string; icon: React.ReactNode; path: string; roles: UserRole[]; iconColor: string }[];
  }[] = [
    {
      titleKey: 'menuOverview',
      items: [
        { text: 'Dashboard', key: 'dashboard', pageKey: 'dashboard', icon: <LayoutDashboard size={18} />, path: '/', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF], iconColor: '#3B82F6' },
      ],
    },
    {
      titleKey: 'menuHR',
      items: [
        { text: 'Add Employee', key: 'addEmployee', pageKey: 'staff', icon: <PlusCircle size={18} />, path: '/staff/add', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], iconColor: '#10B981' },
        { text: 'Employee List', key: 'employeeList', pageKey: 'staff', icon: <Users size={18} />, path: '/staff', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], iconColor: '#3B82F6' },
        { text: 'Recruitment', key: 'recruitment', pageKey: 'recruitment', icon: <Briefcase size={18} />, path: '/recruitment', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], iconColor: '#8B5CF6' },
        { text: 'Compliance & Licenses', key: 'compliance', pageKey: 'compliance', icon: <ClipboardList size={18} />, path: '/compliance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD], iconColor: '#EF4444' },
        { text: 'Departments', key: 'departments', pageKey: 'departments', icon: <Building2 size={18} />, path: '/departments', roles: [UserRole.SUPER_ADMIN], iconColor: '#8B5CF6' },
        { text: 'Reports', key: 'reports', pageKey: 'reports', icon: <BarChart3 size={18} />, path: '/reports', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], iconColor: '#06B6D4' },
        { text: 'Org Chart', key: 'orgChart', pageKey: 'orgchart', icon: <Network size={18} />, path: '/org-chart', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD], iconColor: '#6366F1' },
        { text: 'Performance', key: 'performance', pageKey: 'performance', icon: <Star size={18} />, path: '/performance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], iconColor: '#F59E0B' },
        { text: 'Announcements', key: 'announcements', pageKey: 'announcements', icon: <Megaphone size={18} />, path: '/announcements', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING], iconColor: '#EC4899' },
        { text: 'Accounting Center', key: 'accountingCenter', pageKey: 'accounting', icon: <Calculator size={18} />, path: '/accounting-messages', roles: [UserRole.SUPER_ADMIN, UserRole.ACCOUNTING], iconColor: '#10B981' },
      ],
    },
    {
      titleKey: 'menuOperations',
      items: [
        { text: 'Shifts', key: 'shiftManagement', pageKey: 'shifts', icon: <Clock size={18} />, path: '/shifts', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD], iconColor: '#F59E0B' },
        { text: 'Attendance', key: 'attendance', pageKey: 'attendance', icon: <Activity size={18} />, path: '/attendance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD], iconColor: '#10B981' },
        { text: 'Automation', key: 'attendanceAutomation', pageKey: 'attendance-automation', icon: <Bot size={18} />, path: '/attendance/automation', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER], iconColor: '#6366F1' },
        { text: 'Schedules', key: 'schedules', pageKey: 'roster', icon: <CalendarDays size={18} />, path: '/roster', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF], iconColor: '#3B82F6' },
        { text: 'Leave Dashboard', key: 'leaveDashboard', pageKey: 'leave-dashboard', icon: <PieChart size={18} />, path: '/leave-dashboard', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF], iconColor: '#8B5CF6' },
        { text: 'Leave', key: 'applyLeave', pageKey: 'leave', icon: <Umbrella size={18} />, path: '/leave', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF, UserRole.DEPT_HEAD], iconColor: '#F59E0B' },
      ],
    },
    {
      titleKey: 'menuFinance',
      items: [
        { text: 'Payroll', key: 'payroll', pageKey: 'payroll', icon: <CreditCard size={18} />, path: '/payroll', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF], iconColor: '#10B981' },
      ],
    },
    {
      titleKey: 'menuSystem',
      items: [
        { text: 'Profile', key: 'personalDetails', pageKey: 'profile', icon: <User size={18} />, path: '/profile', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF], iconColor: '#6B7280' },
        { text: 'Settings', key: 'settings', pageKey: 'settings', icon: <Settings size={18} />, path: '/settings', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF], iconColor: '#6B7280' },
        { text: 'Access Control', key: 'accessControl', pageKey: 'access-control', icon: <ShieldCheck size={18} />, path: '/access-control', roles: [UserRole.SUPER_ADMIN], iconColor: '#EF4444' },
        { text: 'Permissions',   key: 'permissions',   pageKey: 'permissions', icon: <KeyRound size={18} />,   path: '/permissions',    roles: [UserRole.SUPER_ADMIN], iconColor: '#6366F1' },
      ],
    },
  ];

  const activeSectionKeys = useMemo(() => {
    const keys: string[] = [];
    menuSections.forEach((section) => {
      const hasActive = section.items.some(
        (item) =>
          location.pathname === item.path ||
          (item.path !== '/' && location.pathname.startsWith(item.path))
      );
      if (hasActive) keys.push(section.titleKey);
    });
    return keys;
  }, [location.pathname]);

  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    menuSections.forEach((section) => {
      const hasActive = section.items.some(
        (item) =>
          location.pathname === item.path ||
          (item.path !== '/' && location.pathname.startsWith(item.path))
      );
      initial[section.titleKey] = hasActive;
    });
    if (Object.values(initial).every((v) => !v)) {
      initial[menuSections[0].titleKey] = true;
    }
    return initial;
  });

  const toggleSection = (titleKey: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [titleKey]: !prev[titleKey],
    }));
  };

  const sidebarW = isCollapsed ? 72 : 260;
  const borderCol = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

  return (
    <Box
      sx={{
        width: { xs: 260, sm: sidebarW },
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: isDark ? '#111318' : '#FFFFFF',
        borderRight: `1px solid ${borderCol}`,
        boxShadow: 'none',
        transition: 'width 0.2s ease',
        overflowX: 'hidden',
        position: 'relative',
        zIndex: 100,
      }}>

      <Box sx={{
        px: isCollapsed ? 1 : 2.5,
        pt: isCollapsed ? 1.5 : 2.5,
        pb: isCollapsed ? 1 : 1.5,
        display: 'flex',
        flexDirection: isCollapsed ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: isCollapsed ? 'center' : 'space-between',
        gap: isCollapsed ? 0.75 : 0,
      }}>
        {/* Logo + text */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, overflow: 'hidden' }}>
          <Box sx={{
            width: 34,
            height: 34,
            borderRadius: '8px',
            flexShrink: 0,
            background: '#111827',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Activity size={17} color="#fff" strokeWidth={2.2} />
          </Box>

          {!isCollapsed && (
            <Box sx={{ overflow: 'hidden' }}>
              <Typography sx={{
                fontWeight: 700,
                fontSize: '0.85rem',
                lineHeight: 1.2,
                color: isDark ? '#F1F5F9' : '#111827',
                whiteSpace: 'nowrap',
              }}>
                {t('hospitalName')}
              </Typography>
              <Typography sx={{
                fontSize: '0.68rem',
                fontWeight: 400,
                color: isDark ? '#64748B' : '#9CA3AF',
                whiteSpace: 'nowrap',
              }}>
                {t('adminDashboard')}
              </Typography>
            </Box>
          )}
        </Box>

        {/* Collapse / expand toggle — hidden inside mobile drawer */}
        {!onMobileClose && (
          <Tooltip
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            placement={isRTL ? 'left' : 'right'}
            arrow
          >
            <IconButton
              size="small"
              onClick={() => setIsCollapsed(prev => !prev)}
              sx={{
                width: 26,
                height: 26,
                flexShrink: 0,
                color: isDark ? 'rgba(255,255,255,0.35)' : '#9CA3AF',
                border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : '#E5E7EB'}`,
                borderRadius: '6px',
                '&:hover': {
                  bgcolor: isDark ? 'rgba(255,255,255,0.07)' : '#F3F4F6',
                  color: isDark ? '#E2E8F0' : '#374151',
                },
                transition: 'all 0.15s ease',
              }}
            >
              {/* LTR expanded → ChevronLeft (point left to collapse) */}
              {/* LTR collapsed → ChevronRight (point right to expand) */}
              {/* RTL expanded → ChevronRight, RTL collapsed → ChevronLeft */}
              {isCollapsed !== isRTL
                ? <ChevronRight size={14} />
                : <ChevronLeft size={14} />}
            </IconButton>
          </Tooltip>
        )}
      </Box>

      <Box sx={{ mx: 2.5, height: '1px', bgcolor: borderCol, mb: 1 }} />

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
            (item) =>
              effectiveUser &&
              item.roles.includes(effectiveUser.role) &&
              (!item.pageKey || hasPageAccess(effectiveUser.allowedPages, effectiveUser.role, item.pageKey))
          );
          if (filteredItems.length === 0) return null;

          const isExpanded = expandedSections[section.titleKey] ?? false;
          const sectionHasActive = activeSectionKeys.includes(section.titleKey);

          return (
            <Box key={section.titleKey} sx={{ mb: 0.5 }}>
              {!isCollapsed ? (
                <ButtonBase
                  onClick={() => toggleSection(section.titleKey)}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    px: 1.5,
                    pt: 2,
                    pb: 0.75,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    '&:hover': {
                      background: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB',
                    },
                  }}
                >
                  <Typography sx={{
                    fontSize: '0.68rem',
                    fontWeight: sectionHasActive ? 700 : 600,
                    color: sectionHasActive
                      ? (isDark ? 'rgba(255,255,255,0.6)' : '#6B7280')
                      : (isDark ? 'rgba(255,255,255,0.3)' : '#9CA3AF'),
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    whiteSpace: 'nowrap',
                    userSelect: 'none',
                  }}>
                    {t(section.titleKey)}
                  </Typography>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'transform 0.25s ease',
                      transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                      color: isDark ? 'rgba(255,255,255,0.25)' : '#9CA3AF',
                    }}
                  >
                    <ChevronDown size={14} />
                  </Box>
                </ButtonBase>
              ) : (
                <Box sx={{ height: 8 }} />
              )}

              <Collapse in={isCollapsed || isExpanded} timeout={250}>
                <List component="div" disablePadding>
                  {filteredItems.map((item) => {
                    const isActive = location.pathname === item.path;

                    return (
                      <ListItem key={item.key} disablePadding sx={{ mb: '2px' }}>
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
                              borderRadius: '8px',
                              justifyContent: isCollapsed ? 'center' : 'flex-start',
                              px: isCollapsed ? 1.25 : 1.5,
                              py: 0.75,
                              minHeight: 38,
                              mr: isCollapsed ? 0 : 0,
                              ml: isCollapsed ? 0 : 1,
                              transition: 'all 0.1s ease',

                              '&.Mui-selected': {
                                background: isDark ? 'rgba(255,255,255,0.08)' : '#F3F4F6',
                                '& .MuiListItemText-primary': { color: isDark ? '#F1F5F9' : '#111827', fontWeight: 700 },
                                '&:hover': { background: isDark ? 'rgba(255,255,255,0.1)' : '#EDEFF2' },
                              },

                              '&:not(.Mui-selected):hover': {
                                background: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
                                '& .MuiListItemText-primary': { color: isDark ? '#CBD5E1' : '#374151' },
                              },
                            }}
                          >
                            <ListItemIcon sx={{
                              minWidth: isCollapsed ? 'auto' : 34,
                              color: item.iconColor,
                              justifyContent: 'center',
                            }}>
                              {item.icon}
                            </ListItemIcon>

                            {!isCollapsed && (
                              <ListItemText
                                primary={t(item.key)}
                                sx={{ whiteSpace: 'nowrap', m: 0 }}
                                primaryTypographyProps={{
                                  sx: {
                                    fontSize: '0.8125rem',
                                    fontWeight: isActive ? 700 : 600,
                                    color: isActive ? (isDark ? '#F1F5F9' : '#111827') : (isDark ? '#94A3B8' : '#374151'),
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
              </Collapse>
            </Box>
          );
        })}
      </List>

      <Box sx={{
        px: isCollapsed ? 1 : 1.5,
        pb: 2,
        pt: 1,
        borderTop: `1px solid ${borderCol}`,
      }}>
        <Box sx={{
          p: isCollapsed ? 1 : 1.25,
          borderRadius: '8px',
          background: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB',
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
              fontWeight: 600,
              bgcolor: isDark ? '#374151' : '#E5E7EB',
              color: isDark ? '#D1D5DB' : '#374151',
              flexShrink: 0,
            }}
          />
          {!isCollapsed && (
            <>
              <Box sx={{ overflow: 'hidden', flex: 1 }}>
                <Typography sx={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: isDark ? '#E2E8F0' : '#111827',
                  lineHeight: 1.2,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}>
                  {user?.name}
                </Typography>
                <Typography sx={{
                  fontSize: '0.67rem',
                  fontWeight: 400,
                  color: isDark ? '#6B7280' : '#9CA3AF',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                }}>
                  {user?.role?.replace(/_/g, ' ')}
                </Typography>
              </Box>
              <Tooltip title={t('logout')} placement={isRTL ? 'left' : 'right'}>
                <IconButton
                  size="small"
                  onClick={() => logout()}
                  sx={{
                    color: '#9CA3AF',
                    width: 28,
                    height: 28,
                    flexShrink: 0,
                    '&:hover': { color: '#EF4444', bgcolor: 'rgba(239,68,68,0.08)' },
                  }}
                >
                  <LogOut size={15} />
                </IconButton>
              </Tooltip>
            </>
          )}
        </Box>

        {/* Developer credit */}
        {!isCollapsed && (
          <Typography sx={{
            fontSize: '0.62rem',
            fontWeight: 500,
            color: isDark ? 'rgba(255,255,255,0.18)' : '#C9CDD4',
            textAlign: 'center',
            mt: 1.25,
            letterSpacing: '0.01em',
            userSelect: 'none',
          }}>
            دروست کراوە لەلایەن Muhammad IT
          </Typography>
        )}
      </Box>
    </Box>
  );
}
