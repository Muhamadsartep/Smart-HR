import React, { useState, useMemo } from 'react';
import {
  Box, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, Avatar, IconButton, Tooltip, Collapse, ButtonBase
} from '@mui/material';
import {
  LayoutDashboard,
  Users,
  Building2,
  MapPin,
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
  ArrowLeftRight,
  Printer,
  ShieldAlert,
  ScrollText,
  Car,
  Bus,
  Package,
  Fingerprint,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { TranslationKey } from '../i18n/translations';
import { getDefaultPagesForRole } from '../config/pages';

// ── MenuItem definition ───────────────────────────────────────────────────────
interface MenuItem {
  text: string;
  key: TranslationKey | string;
  /**
   * The unified permission key this item requires (must start with `page:`).
   * If omitted the item is treated as an open authenticated route.
   * SUPER_ADMIN / isTenantAdmin / isPlatformAdmin always bypass this check.
   */
  permissionKey?: string;
  /** When true, the link is only ever shown to admin-role users. */
  adminOnly?: boolean;
  /** Optional subscription feature key required to display this item. */
  featureKey?: string;
  icon: React.ReactNode;
  path: string;
  iconColor: string;
}

// ── Access check — mirrors ProtectedRoute.isSuperUser() exactly ───────────────
function isSuperUser(user: any): boolean {
  if (!user) return false;
  const role = (
    typeof user.role === 'string' ? user.role : user?.role?.name ?? user?.roleName ?? ''
  ).toUpperCase();
  const roleName = (user?.roleName ?? '').toUpperCase();
  const origRole = (user?.roleName ?? '') || (typeof user.role === 'string' ? user.role : user?.role?.name ?? '');

  // HR roles are strictly excluded from superuser privileges
  const isHr =
    role === 'HR_MANAGER' ||
    role === 'HR' ||
    roleName === 'HR_MANAGER' ||
    roleName === 'HR' ||
    origRole === 'سەرچاوە مرۆییەکان' ||
    origRole === 'بەڕێوەبەری سەرچاوە مرۆییەکان';
  if (isHr) return false;

  if (user.isPlatformAdmin || user.isTenantAdmin) return true;
  const superRoles = ['SUPER_ADMIN', 'ADMIN', 'TENANT_ADMIN', 'بەڕێوەبەری گشتی', 'سەرپەرشتیار'];
  return (
    superRoles.includes(role) ||
    superRoles.includes(roleName) ||
    origRole === 'بەڕێوەبەری گشتی' ||
    origRole === 'سەرپەرشتیار'
  );
}

/**
 * Decides whether the sidebar should render a menu item for the current user.
 *
 * Rules:
 *   1. adminOnly → isSuperUser(user)
 *   2. isSuperUser(user) → always true
 *   3. permissionKey present →
 *        a. user.customPermissions[permissionKey] === true  (merged group + direct)
 *        b. OR user.permissions array includes the key (legacy flat array)
 *   4. no permissionKey → true (open authenticated item)
 */
function userCanSeeItem(user: any, item: MenuItem): boolean {
  if (!user) return false;
  if (item.featureKey && Array.isArray(user.enabledFeatures) && !user.enabledFeatures.includes(item.featureKey)) {
    return false;
  }
  if (item.adminOnly) return isSuperUser(user);
  if (isSuperUser(user)) return true;
  if (item.key === 'schoolTransport' && user.canDriveFleet === true) return true;
  if (item.permissionKey) {
    // customPermissions is pre-merged (group perms + direct perms) by the backend
    const perms: Record<string, boolean> = user?.customPermissions || {};
    if (perms[item.permissionKey] === true) return true;
    if (perms[item.permissionKey] === false) return false;
    // Fallback: legacy flat permissions array
    const permArray: string[] = user?.permissions ?? [];
    if (permArray.includes('*') || permArray.includes('all') || permArray.includes(item.permissionKey)) {
      return true;
    }
    // Fallback to role default pages
    if (item.permissionKey.startsWith('page:')) {
      const pageKey = item.permissionKey.replace('page:', '');
      const defaultPages = getDefaultPagesForRole(user.role);
      return defaultPages.includes(pageKey);
    }
    return false;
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
  const [isCollapsed, setIsCollapsed] = useState(false);

  const isDark = mode === 'dark';

  const handleNavigate = (path: string) => {
    navigate(path);
    if (onMobileClose) onMobileClose();
  };

  // ── Menu structure — permissionKey uses the new `page:*` standard ────────────
  const menuSections: {
    titleKey: TranslationKey;
    items: MenuItem[];
  }[] = [
    {
      titleKey: 'menuOverview',
      items: [
        {
          text: 'داشبۆردی بەڕێوەبردن',
          key: 'managementDashboard',
          permissionKey: 'page:dashboard',
          icon: <PieChart size={18} />,
          path: '/',
          iconColor: '#F59E0B',
        },
      ],
    },
    {
      titleKey: 'mySection',
      items: [
        {
          text: 'ئامادەبوونی من',
          key: 'attendance',
          featureKey: 'attendance',
          icon: <Clock size={18} />,
          path: '/attendance',
          iconColor: '#2DD4BF',
        },
        {
          text: 'بەڕێوەبردنی ئۆتۆمبێلەکان',
          key: 'fleet',
          permissionKey: 'page:fleet',
          featureKey: 'fleet',
          icon: <Car size={18} />,
          path: '/fleet',
          iconColor: '#F43F5E',
        },
        {
          text: 'شەفتەکان',
          key: 'roster',
          permissionKey: 'page:roster',
          featureKey: 'attendance',
          icon: <CalendarDays size={18} />,
          path: '/roster',
          iconColor: '#8B5CF6',
        },
        {
          text: 'داواکاری مۆڵەت',
          key: 'applyLeave',
          permissionKey: 'page:leave',
          featureKey: 'leave',
          icon: <Umbrella size={18} />,
          path: '/leave',
          iconColor: '#F59E0B',
        },
      ],
    },
    {
      titleKey: 'menuHR',
      items: [
        {
          text: 'زیادکردنی کارمەند',
          key: 'addEmployee',
          permissionKey: 'page:staff',
          featureKey: 'staff',
          icon: <PlusCircle size={18} />,
          path: '/staff/add',
          iconColor: '#10B981',
        },
        {
          text: 'لیستی کارمەندان',
          key: 'employeeList',
          permissionKey: 'page:staff',
          featureKey: 'staff',
          icon: <Users size={18} />,
          path: '/staff',
          iconColor: '#3B82F6',
        },
        {
          text: 'چاوپێکەوتنەکان',
          key: 'recruitment',
          permissionKey: 'page:recruitment',
          featureKey: 'recruitment',
          icon: <Briefcase size={18} />,
          path: '/recruitment',
          iconColor: '#8B5CF6',
        },
        {
          text: 'پابەندبوون و مۆڵەتنامەکان',
          key: 'compliance',
          permissionKey: 'page:compliance',
          featureKey: 'compliance',
          icon: <ClipboardList size={18} />,
          path: '/compliance',
          iconColor: '#EF4444',
        },
        {
          text: 'شوێنەکانی پرۆژە',
          key: 'projectSites',
          permissionKey: 'page:project-sites',
          icon: <MapPin size={18} />,
          path: '/project-sites',
          iconColor: '#10B981',
        },
        {
          text: 'بەشەکان',
          key: 'departments',
          permissionKey: 'page:departments',
          featureKey: 'departments',
          icon: <Building2 size={18} />,
          path: '/departments',
          iconColor: '#8B5CF6',
        },
        {
          text: 'ڕاپۆرتەکان',
          key: 'reports',
          permissionKey: 'page:reports',
          featureKey: 'reports',
          icon: <BarChart3 size={18} />,
          path: '/reports',
          iconColor: '#06B6D4',
        },
        {
          text: 'هێڵکاری کارگێڕی',
          key: 'orgChart',
          permissionKey: 'page:orgchart',
          featureKey: 'orgchart',
          icon: <Network size={18} />,
          path: '/org-chart',
          iconColor: '#6366F1',
        },
        {
          text: 'هەڵسەنگاندن و پاداشت',
          key: 'performance',
          permissionKey: 'page:performance',
          featureKey: 'performance',
          icon: <Star size={18} />,
          path: '/performance',
          iconColor: '#F59E0B',
        },
        {
          text: 'ئاگادارییەکان',
          key: 'announcements',
          permissionKey: 'page:announcements',
          featureKey: 'announcements',
          icon: <Megaphone size={18} />,
          path: '/announcements',
          iconColor: '#EC4899',
        },
        {
          text: 'جەرد (Inventory)',
          key: 'inventory',
          permissionKey: 'page:inventory',
          icon: <Package size={18} />,
          path: '/inventory',
          iconColor: '#F59E0B',
        },
        {
          text: 'سەنتەری ژمێریاری',
          key: 'accountingCenter',
          permissionKey: 'page:accounting',
          featureKey: 'accounting',
          icon: <Calculator size={18} />,
          path: '/accounting-messages',
          iconColor: '#10B981',
        },
      ],
    },
    {
      titleKey: 'menuOperations',
      items: [
        {
          text: 'بەڕێوەبردنی شفتەکان',
          key: 'shiftManagement',
          permissionKey: 'page:shifts',
          featureKey: 'attendance',
          icon: <Clock size={18} />,
          path: '/shifts',
          iconColor: '#F59E0B',
        },
        {
          text: 'گۆڕینەوەی شفتەکان',
          key: 'shiftSwaps',
          permissionKey: 'page:shift-swaps',
          featureKey: 'attendance',
          icon: <ArrowLeftRight size={18} />,
          path: '/shift-swaps',
          iconColor: '#8B5CF6',
        },
        {
          text: 'ئامادەبوونی تیم',
          key: 'attendance',
          permissionKey: 'view:attendance',
          featureKey: 'attendance',
          icon: <ClipboardCheck size={18} />,
          path: '/attendance?view=team',
          iconColor: '#10B981',
        },
        {
          text: 'ئۆتۆماتیک',
          key: 'attendanceAutomation',
          permissionKey: 'page:attendance-automation',
          featureKey: 'attendance',
          icon: <Bot size={18} />,
          path: '/attendance/automation',
          iconColor: '#6366F1',
        },
        {
          text: 'ئامێرەکانی پەنجەمۆر',
          key: 'biometric',
          permissionKey: 'page:biometric',
          featureKey: 'attendance',
          icon: <Fingerprint size={18} />,
          path: '/biometric',
          iconColor: '#0EA5E9',
        },
        {
          text: 'پاسی مەکتەب',
          key: 'schoolTransport',
          permissionKey: 'page:school-transport',
          featureKey: 'school-transport',
          icon: <Bus size={18} />,
          path: '/school-transport',
          iconColor: '#F59E0B',
        },
        {
          text: 'خشتەی گشتی',
          key: 'schedules',
          permissionKey: 'page:roster',
          featureKey: 'attendance',
          icon: <CalendarDays size={18} />,
          path: '/roster?view=team',
          iconColor: '#3B82F6',
        },
        {
          text: 'داشبۆردی مۆڵەت',
          key: 'leaveDashboard',
          permissionKey: 'page:leave-dashboard',
          featureKey: 'leave',
          icon: <PieChart size={18} />,
          path: '/leave-dashboard',
          iconColor: '#8B5CF6',
        },
      ],
    },
    {
      titleKey: 'menuFinance',
      items: [
        {
          text: 'مووچە',
          key: 'payroll',
          permissionKey: 'page:payroll',
          featureKey: 'payroll',
          icon: <CreditCard size={18} />,
          path: '/payroll',
          iconColor: '#10B981',
        },
      ],
    },
    {
      titleKey: 'menuSystem',
      items: [
        {
          text: 'زانیارییە کەسییەکان',
          key: 'personalDetails',
          permissionKey: 'page:profile',
          icon: <User size={18} />,
          path: '/profile',
          iconColor: '#6B7280',
        },
        {
          text: 'ڕێکخستنەکان',
          key: 'settings',
          permissionKey: 'page:settings',
          icon: <Settings size={18} />,
          path: '/settings',
          iconColor: '#6B7280',
        },
        {
          text: 'ڕێکخستنی چاپکردن',
          key: 'printSettings',
          permissionKey: 'page:print-settings',
          icon: <Printer size={18} />,
          path: '/settings/print',
          iconColor: '#06B6D4',
        },
        {
          text: 'بەڕێوەبردنی بەکارهێنەران',
          key: 'userManagement',
          permissionKey: 'page:user-management',
          icon: <ShieldCheck size={18} />,
          path: '/user-management',
          iconColor: '#6366F1',
        },
        {
          text: 'باکئەپ و پاراستن',
          key: 'systemBackup',
          permissionKey: 'page:system-backup',
          icon: <ShieldAlert size={18} />,
          path: '/system-backup',
          iconColor: '#EF4444',
        },
        {
          text: 'تۆماری چالاکی',
          key: 'auditLogs',
          permissionKey: 'page:audit-logs',
          icon: <ScrollText size={18} />,
          path: '/audit-logs',
          iconColor: '#6366F1',
        },
      ],
    },
  ];

  const activeSectionKeys = useMemo(() => {
    const keys: string[] = [];
    menuSections.forEach((section) => {
      const hasActive = section.items.some(
        (item) =>
          location?.pathname === item.path ||
          (item.path !== '/' && location?.pathname?.startsWith(item.path.split('?')[0]))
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
          location?.pathname === item.path ||
          (item.path !== '/' && location?.pathname?.startsWith(item.path.split('?')[0]))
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
        background: isDark ? '#111318' : '#ffffff',
        borderRight: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : '#E5E7EB'}`,
        boxShadow: 'none',
        transition: 'width 0.2s ease',
        overflowX: 'hidden',
        overflowY: 'hidden',
        position: 'relative',
        zIndex: 100,
        flexShrink: 0,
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
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, overflow: 'hidden' }}>
          {/* Brand mark — gradient pill, no blue block */}
          <Box sx={{
            flexShrink: 0,
            width: 34,
            height: 34,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, #10b981 0%, #6366f1 100%)',
            boxShadow: '0 2px 10px rgba(99,102,241,0.30)',
          }}>
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 900, color: '#fff', letterSpacing: '0.01em', lineHeight: 1, userSelect: 'none' }}>
              AS
            </Typography>
          </Box>

          {!isCollapsed && (
            <Box sx={{ overflow: 'hidden' }}>
              <Typography sx={{
                fontWeight: 800,
                fontSize: '0.875rem',
                lineHeight: 1.2,
                color: isDark ? '#F1F5F9' : '#0f172a',
                whiteSpace: 'nowrap',
                letterSpacing: '-0.02em',
              }}>
                AL-SHAHD
              </Typography>
              <Typography sx={{
                fontSize: '0.62rem',
                fontWeight: 600,
                color: isDark ? '#818cf8' : '#6366f1',
                whiteSpace: 'nowrap',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}>
                Field Service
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
          // ── Filter items the effective user can see ───────────────────────
          const filteredItems = section.items.filter((item) => {
            if (!effectiveUser) return false;
            return userCanSeeItem(effectiveUser, item);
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
                    const isActive = location.pathname === item.path ||
                      (item.path !== '/' && location.pathname.startsWith(item.path.split('?')[0]));

                    return (
                      <ListItem key={item.key} disablePadding sx={{ mb: '2px' }}>
                        <Tooltip
                          title={isCollapsed ? t(item.key as any) : ''}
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
                              ml: isCollapsed ? 0 : 1,
                              transition: 'all 0.1s ease',

                              '&.Mui-selected': {
                                background: isDark ? 'rgba(99,102,241,0.14)' : '#EEF2FF',
                                '& .MuiListItemText-primary': { color: isDark ? '#a5b4fc' : '#4338CA', fontWeight: 700 },
                                '& .MuiListItemIcon-root': { color: isDark ? '#a5b4fc' : '#4338CA' },
                                '&:hover': { background: isDark ? 'rgba(99,102,241,0.20)' : '#E0E7FF' },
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
                                primary={t(item.key as any)}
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
                  {String(user?.roleName || (typeof user?.role === 'string' ? user.role : (user?.role as any)?.name) || '').replace(/_/g, ' ')}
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