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
  ClipboardCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  Shield,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { useTenant } from '../contexts/TenantContext';
import { TranslationKey } from '../i18n/translations';
import { hasPageAccess } from '../config/pages';

interface MenuItem {
  text: string;
  key: TranslationKey;
  pageKey?: string;
  permission?: string;
  featureKey?: string;
  icon: React.ReactNode;
  path: string;
  iconColor: string;
}

function userHasAccess(user: any, item: MenuItem): boolean {
  if (!user) return false;
  if (user.isTenantAdmin) return true;

  if (item.permission) {
    if (!user.permissions?.includes(item.permission)) return false;
  }

  if (item.pageKey) {
    return hasPageAccess(user.allowedPages, user.role, item.pageKey);
  }

  return true;
}

export default function Sidebar({ onMobileClose }: { onMobileClose?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, isRTL } = useLanguage();
  const { user, logout } = useAuth();
  const effectiveUser = useEffectiveUser();
  const { mode } = useThemeMode();
  const { tenant } = useTenant();
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isDark = mode === 'dark';
  const tenantPrimary = tenant?.primaryColor ?? '#111827';

  const handleNavigate = (path: string) => {
    navigate(path);
    if (onMobileClose) onMobileClose();
  };

  const menuSections: {
    titleKey: TranslationKey;
    items: MenuItem[];
  }[] = [
    {
      titleKey: 'menuOverview',
      items: [
        { text: 'داشبۆرد', key: 'dashboard', pageKey: 'dashboard', featureKey: 'dashboard', permission: 'dashboard:view', icon: <LayoutDashboard size={18} />, path: '/', iconColor: '#3B82F6' },
      ],
    },
    {
      titleKey: 'menuHR',
      items: [
        { text: 'زیادکردنی کارمەند', key: 'addEmployee', pageKey: 'staff', featureKey: 'staff_add', permission: 'staff:create', icon: <PlusCircle size={18} />, path: '/staff/add', iconColor: '#10B981' },
        { text: 'لیستی کارمەندان', key: 'employeeList', pageKey: 'staff', featureKey: 'staff_list', permission: 'staff:view', icon: <Users size={18} />, path: '/staff', iconColor: '#3B82F6' },
        { text: 'پاڵپشتی', key: 'recruitment', pageKey: 'recruitment', featureKey: 'recruitment', permission: 'recruitment:view', icon: <Briefcase size={18} />, path: '/recruitment', iconColor: '#8B5CF6' },
        { text: 'پابەندبوون و مۆڵەتنامەکان', key: 'compliance', pageKey: 'compliance', featureKey: 'compliance', permission: 'compliance:view', icon: <ClipboardList size={18} />, path: '/compliance', iconColor: '#EF4444' },
        { text: 'بەشەکان', key: 'departments', pageKey: 'departments', featureKey: 'departments', permission: 'departments:view', icon: <Building2 size={18} />, path: '/departments', iconColor: '#8B5CF6' },
        { text: 'ڕاپۆرتەکان', key: 'reports', pageKey: 'reports', featureKey: 'reports', permission: 'reports:view', icon: <BarChart3 size={18} />, path: '/reports', iconColor: '#06B6D4' },
        { text: 'هێڵکاری کارگێڕی', key: 'orgChart', pageKey: 'orgchart', featureKey: 'orgchart', permission: 'orgchart:view', icon: <Network size={18} />, path: '/org-chart', iconColor: '#6366F1' },
        { text: 'هەڵسەنگاندن و پاداشت', key: 'performance', pageKey: 'performance', featureKey: 'performance', permission: 'performance:view', icon: <Star size={18} />, path: '/performance', iconColor: '#F59E0B' },
        { text: 'ئاگادارییەکان', key: 'announcements', pageKey: 'announcements', featureKey: 'announcements', permission: 'announcements:view', icon: <Megaphone size={18} />, path: '/announcements', iconColor: '#EC4899' },
        { text: 'سەنتەری ژمێریاری', key: 'accountingCenter', pageKey: 'accounting', featureKey: 'accounting', permission: 'accounting:view', icon: <Calculator size={18} />, path: '/accounting-messages', iconColor: '#10B981' },
      ],
    },
    {
      titleKey: 'menuOperations',
      items: [
        { text: 'بەڕێوەبردنی شفتەکان', key: 'shiftManagement', pageKey: 'shifts', featureKey: 'shifts', permission: 'shifts:view', icon: <Clock size={18} />, path: '/shifts', iconColor: '#F59E0B' },
        { text: 'ئامادەبوون', key: 'attendance', pageKey: 'attendance', featureKey: 'attendance_log', permission: 'attendance:view', icon: <ClipboardCheck size={18} />, path: '/attendance', iconColor: '#10B981' },
        { text: 'ئۆتۆماتیک', key: 'attendanceAutomation', pageKey: 'attendance-automation', featureKey: 'attendance_auto', permission: 'attendance:manage', icon: <Bot size={18} />, path: '/attendance/automation', iconColor: '#6366F1' },
        { text: 'خشتەکان', key: 'schedules', pageKey: 'roster', featureKey: 'schedules', permission: 'roster:view', icon: <CalendarDays size={18} />, path: '/roster', iconColor: '#3B82F6' },
        { text: 'داشبۆردی مۆڵەت', key: 'leaveDashboard', pageKey: 'leave-dashboard', featureKey: 'leave_dashboard', permission: 'leave:view', icon: <PieChart size={18} />, path: '/leave-dashboard', iconColor: '#8B5CF6' },
        { text: 'داواکاری مۆڵەت', key: 'applyLeave', pageKey: 'leave', featureKey: 'leave_requests', permission: 'leave:request', icon: <Umbrella size={18} />, path: '/leave', iconColor: '#F59E0B' },
      ],
    },
    {
      titleKey: 'menuFinance',
      items: [
        { text: 'مووچە', key: 'payroll', pageKey: 'payroll', featureKey: 'payroll', permission: 'payroll:view', icon: <CreditCard size={18} />, path: '/payroll', iconColor: '#10B981' },
      ],
    },
    {
      titleKey: 'menuSystem',
      items: [
        { text: 'زانیارییە کەسییەکان', key: 'personalDetails', pageKey: 'profile', featureKey: 'personal_details', icon: <User size={18} />, path: '/profile', iconColor: '#6B7280' },
        { text: 'ڕێکخستنەکان', key: 'settings', pageKey: 'settings', featureKey: 'settings', icon: <Settings size={18} />, path: '/settings', iconColor: '#6B7280' },
        { text: 'کۆنترۆڵی دەستپێگەیشتن', key: 'accessControl', pageKey: 'access-control', featureKey: 'access_control', permission: 'access-control:manage', icon: <ShieldCheck size={18} />, path: '/access-control', iconColor: '#EF4444' },
        { text: 'دەسەڵاتەکان', key: 'permissions', pageKey: 'permissions', featureKey: 'permissions', permission: 'roles:manage', icon: <KeyRound size={18} />, path: '/permissions', iconColor: '#6366F1' },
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
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, overflow: 'hidden' }}>
          {tenant?.logoUrl ? (
            <Box
              component="img"
              src={tenant.logoUrl}
              alt={tenant.name}
              sx={{
                width: 34,
                height: 34,
                borderRadius: '8px',
                objectFit: 'contain',
                flexShrink: 0,
              }}
            />
          ) : (
            <Box sx={{
              width: 34,
              height: 34,
              borderRadius: '8px',
              flexShrink: 0,
              background: tenantPrimary,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Building2 size={17} color="#fff" strokeWidth={2.2} />
            </Box>
          )}

          {!isCollapsed && (
            <Box sx={{ overflow: 'hidden' }}>
              <Typography sx={{
                fontWeight: 700,
                fontSize: '0.85rem',
                lineHeight: 1.2,
                color: isDark ? '#F1F5F9' : '#111827',
                whiteSpace: 'nowrap',
              }}>
                {tenant?.name ?? t('appName')}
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
          const filteredItems = section.items.filter((item) => {
            if (!effectiveUser) return false;

            // ── Feature/module gate ─────────────────────────────────────────
            // Skip for platform admins and items without a featureKey.
            // If enabledFeatures is empty (tenant not yet configured), bypass
            // the gate entirely — show all items so nothing is accidentally
            // hidden before a Super Admin sets the module list.
            if (item.featureKey && user?.isPlatformAdmin !== true) {
              const raw: string[] = tenant?.enabledFeatures ?? [];

              if (raw.length > 0) {
                // Normalise raw DB keys (any generation) into the current
                // underscore-format Set so we can do a single strict match.
                const enabled = new Set(raw);

                // ── Gen-1: expand old group keys ───────────────────────────
                const hasGranularStaff =
                  enabled.has('staff_add') || enabled.has('staff_list');
                const hasGranularAttendance =
                  enabled.has('attendance_log') || enabled.has('shifts') ||
                  enabled.has('schedules')      || enabled.has('attendance_auto');
                const hasGranularLeave =
                  enabled.has('leave_dashboard') || enabled.has('leave_requests');
                const hasSystemKeys =
                  enabled.has('personal_details') || enabled.has('settings') ||
                  enabled.has('access_control')   || enabled.has('permissions');

                if (enabled.has('staff') && !hasGranularStaff) {
                  enabled.add('staff_add'); enabled.add('staff_list');
                }
                if (enabled.has('attendance') && !hasGranularAttendance) {
                  enabled.add('shifts'); enabled.add('attendance_log');
                  enabled.add('attendance_auto'); enabled.add('schedules');
                }
                if (enabled.has('leave') && !hasGranularLeave) {
                  enabled.add('leave_dashboard'); enabled.add('leave_requests');
                }
                // System pages were always-visible before featureKeys — always
                // inject so old tenants never lose access to them.
                if (!hasSystemKeys) {
                  enabled.add('personal_details'); enabled.add('settings');
                  enabled.add('access_control');   enabled.add('permissions');
                }

                // ── Gen-2: rename hyphen keys → underscore keys ────────────
                const RENAME: Record<string, string> = {
                  'roster':                'schedules',
                  'leave-dashboard':       'leave_dashboard',
                  'attendance-automation': 'attendance_auto',
                  'access-control':        'access_control',
                  'profile':               'personal_details',
                };
                Object.entries(RENAME).forEach(([old, next]) => {
                  if (enabled.has(old)) enabled.add(next);
                });

                // ── Strict exact match ─────────────────────────────────────
                if (!enabled.has(item.featureKey)) return false;
              }
            }

            // ── Permission / page-access gate ───────────────────────────────
            return userHasAccess(effectiveUser, item);
          });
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

      {user?.isPlatformAdmin && (
        <Box sx={{ px: isCollapsed ? 1 : 1.5, mb: 1 }}>
          <Box
            component="a"
            href="/super-admin"
            onClick={(e: React.MouseEvent) => { e.preventDefault(); navigate('/super-admin'); }}
            sx={{
              display: 'flex', alignItems: 'center', gap: 1.25,
              p: isCollapsed ? 1 : '12px 14px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)',
              border: '2px solid #FF0000',
              cursor: 'pointer',
              textDecoration: 'none',
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              transition: 'all 0.15s',
              boxShadow: '0 0 12px rgba(220,38,38,0.5)',
              '&:hover': {
                background: 'linear-gradient(135deg, #EF4444 0%, #B91C1C 100%)',
                boxShadow: '0 0 20px rgba(220,38,38,0.8)',
                transform: 'scale(1.02)',
              },
            }}
          >
            <Shield size={isCollapsed ? 20 : 18} color="#FFFFFF" />
            {!isCollapsed && (
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 900, color: '#FFFFFF', letterSpacing: '0.02em', textShadow: '0 1px 2px rgba(0,0,0,0.4)' }}>
                🚨 GOD MODE: SUPER ADMIN
              </Typography>
            )}
          </Box>
        </Box>
      )}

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
                  {user?.roleName?.replace(/_/g, ' ') || user?.role?.replace(/_/g, ' ')}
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
