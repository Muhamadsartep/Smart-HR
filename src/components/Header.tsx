import React, { useState, useMemo } from 'react';
import {
  Box, Typography, IconButton, Badge, Avatar,
  Popover, List, ListItem, ListItemText, ListItemAvatar,
  Divider, Button, ListItemButton, Tooltip,
} from '@mui/material';
import {
  Bell, Settings, Sun, Moon, Info, AlertTriangle, CheckCircle,
  X, Clock, LogOut, User, ChevronDown, Menu as MenuIcon, MoreHorizontal,
} from 'lucide-react';
import { useThemeMode } from '../contexts/ThemeContext';
import { useNotifications, NotificationType } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { useLanguage } from '../contexts/LanguageContext';
import { UserRole } from '../types';
import InstallAppButton from './InstallAppButton';
import { TranslationKey } from '../i18n/translations';

// ─── Permission helpers (same logic as Sidebar) ───────────────────────────────
function isSuperUser(user: any): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin || user.isTenantAdmin) return true;
  const role = (typeof user.role === 'string' ? user.role : user?.role?.name ?? '').toUpperCase();
  const roleName = (user?.roleName ?? '').toUpperCase();
  const superRoles = ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'HR MANAGER', 'HR'];
  return superRoles.includes(role) || superRoles.includes(roleName);
}

interface NavItem {
  labelKey: TranslationKey;
  path: string;
  adminOnly?: boolean;
  permissionKey?: string;
}

function userCanSee(user: any, item: NavItem): boolean {
  if (!user) return false;
  if (item.adminOnly) return isSuperUser(user);
  if (isSuperUser(user)) return true;
  if (item.permissionKey) {
    const perms: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
    return perms.includes(item.permissionKey);
  }
  return true;
}

// ─── Nav definitions ──────────────────────────────────────────────────────────
const ADMIN_PRIMARY: NavItem[] = [
  { labelKey: 'managementDashboard', path: '/',              adminOnly: true },
  { labelKey: 'employeeList',        path: '/staff',         permissionKey: 'page:staff' },
  { labelKey: 'attendance',          path: '/attendance',    permissionKey: 'page:attendance' },
  { labelKey: 'payroll',             path: '/payroll',       permissionKey: 'page:payroll' },
  { labelKey: 'leaveDashboard',      path: '/leave-dashboard', permissionKey: 'page:leave-dashboard' },
  { labelKey: 'departments',         path: '/departments',   permissionKey: 'page:departments' },
  { labelKey: 'reports',             path: '/reports',       permissionKey: 'page:reports' },
];

const ADMIN_MORE: NavItem[] = [
  { labelKey: 'shiftManagement',      path: '/shifts',                permissionKey: 'page:shifts' },
  { labelKey: 'shiftSwaps',           path: '/shift-swaps',           permissionKey: 'page:shift-swaps' },
  { labelKey: 'schedules',            path: '/roster',                permissionKey: 'page:roster' },
  { labelKey: 'compliance',           path: '/compliance',            permissionKey: 'page:compliance' },
  { labelKey: 'projectSites',         path: '/project-sites',         adminOnly: true },
  { labelKey: 'orgChart',             path: '/org-chart',             permissionKey: 'page:orgchart' },
  { labelKey: 'performance',          path: '/performance',           permissionKey: 'page:performance' },
  { labelKey: 'announcements',        path: '/announcements',         permissionKey: 'page:announcements' },
  { labelKey: 'accountingCenter',     path: '/accounting-messages',   permissionKey: 'page:accounting' },
  { labelKey: 'recruitment',          path: '/recruitment',           permissionKey: 'page:recruitment' },
  { labelKey: 'attendanceAutomation', path: '/attendance/automation', permissionKey: 'page:attendance-automation' },
  { labelKey: 'settings',             path: '/settings',              permissionKey: 'page:settings' },
  { labelKey: 'accessControl',        path: '/access-control',        permissionKey: 'page:access-control' },
  { labelKey: 'permissions',          path: '/permissions',           permissionKey: 'page:permissions' },
  { labelKey: 'printSettings',        path: '/settings/print',        permissionKey: 'page:print-settings' },
];

const STAFF_NAV: NavItem[] = [
  { labelKey: 'attendance',      path: '/attendance', permissionKey: 'page:attendance' },
  { labelKey: 'roster',         path: '/roster',     permissionKey: 'page:roster' },
  { labelKey: 'applyLeave',     path: '/leave',      permissionKey: 'page:leave' },
  { labelKey: 'personalDetails', path: '/profile',   permissionKey: 'page:profile' },
];

// ─── Role badge ───────────────────────────────────────────────────────────────
const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  SUPER_ADMIN: { label: 'Super Admin', color: '#6366F1', bg: '#EEF2FF' },
  HR_MANAGER:  { label: 'HR Manager',  color: '#059669', bg: '#ECFDF5' },
  DEPT_HEAD:   { label: 'Dept Head',   color: '#D97706', bg: '#FFFBEB' },
  STAFF:       { label: 'Staff',       color: '#6B7280', bg: '#F3F4F6' },
  ACCOUNTING:  { label: 'Accounting',  color: '#EA580C', bg: '#FFF7ED' },
};

// ─── Component ────────────────────────────────────────────────────────────────
export default function Header() {
  const { mode, toggleTheme }   = useThemeMode();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const { user, logout }        = useAuth();
  const effectiveUser           = useEffectiveUser();
  const navigate                = useNavigate();
  const location                = useLocation();
  const { t, isRTL }            = useLanguage();
  const isDark                  = mode === 'dark';
  const isStaff                 = effectiveUser?.role === UserRole.STAFF;

  const [bellAnchor, setBellAnchor]     = useState<HTMLButtonElement | null>(null);
  const [userAnchor, setUserAnchor]     = useState<HTMLElement | null>(null);
  const [moreAnchor, setMoreAnchor]     = useState<HTMLElement | null>(null);
  const [mobileOpen, setMobileOpen]     = useState(false);

  const bellOpen = Boolean(bellAnchor);
  const userOpen = Boolean(userAnchor);
  const moreOpen = Boolean(moreAnchor);

  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';
  const safeRole    = typeof user?.role === 'string' ? user.role : (user?.role as any)?.name;
  const roleInfo    = ROLE_LABELS[user?.roleName || safeRole || ''] ?? ROLE_LABELS.STAFF;
  const initials    = user?.name ? user.name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() : '?';

  // ── Build visible nav lists ─────────────────────────────────────────────────
  const primaryLinks = useMemo(() => {
    const src = isStaff ? STAFF_NAV : ADMIN_PRIMARY;
    return src.filter(item => userCanSee(effectiveUser, item));
  }, [effectiveUser, isStaff]);

  const moreLinks = useMemo(() => {
    if (isStaff) return [];
    return ADMIN_MORE.filter(item => userCanSee(effectiveUser, item));
  }, [effectiveUser, isStaff]);

  const allMobileLinks = useMemo(
    () => [...primaryLinks, ...moreLinks],
    [primaryLinks, moreLinks]
  );

  // ── Active detection ────────────────────────────────────────────────────────
  const isActive = (path: string) =>
    path === '/'
      ? location.pathname === '/'
      : location.pathname === path || location.pathname.startsWith(path + '/') || location.pathname.startsWith(path + '?');

  const moreIsActive = moreLinks.some(item => isActive(item.path));

  // ── Notification icon ───────────────────────────────────────────────────────
  const getIcon = (type: NotificationType) => {
    switch (type) {
      case 'info':    return <Info    size={16} color="#3B82F6" />;
      case 'warning': return <AlertTriangle size={16} color="#F59E0B" />;
      case 'success': return <CheckCircle  size={16} color="#10B981" />;
      case 'error':   return <AlertTriangle size={16} color="#EF4444" />;
      default:        return <Info    size={16} />;
    }
  };

  const handleLogout = () => {
    setUserAnchor(null);
    logout();
    navigate('/login');
  };

  const go = (path: string) => {
    navigate(path);
    setMoreAnchor(null);
    setMobileOpen(false);
  };

  const popoverSx = {
    borderRadius: '12px',
    background: isDark ? '#111318' : '#FFFFFF',
    border: `1px solid ${borderColor}`,
    boxShadow: isDark ? '0 8px 30px rgba(0,0,0,0.5)' : '0 4px 20px rgba(0,0,0,0.08)',
  };

  const iconBtnSx = {
    color: isDark ? '#6B7280' : '#9CA3AF',
    borderRadius: 99,
    width: 36, height: 36,
    '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.07)' : '#F1F5F9', color: isDark ? '#E2E8F0' : '#374151' },
  };

  // ── NavLink helper (desktop) ────────────────────────────────────────────────
  const NavLink = ({ item }: { item: NavItem }) => {
    const active = isActive(item.path);
    return (
      <button
        key={item.path}
        onClick={() => go(item.path)}
        className={`relative px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
          active
            ? isDark
              ? 'text-white bg-white/10'
              : 'text-indigo-600 bg-indigo-50'
            : isDark
            ? 'text-gray-400 hover:text-gray-200 hover:bg-white/[0.06]'
            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
        }`}
      >
        {t(item.labelKey)}
        {active && (
          <span
            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-0.5 rounded-full"
            style={{ background: '#6366f1' }}
          />
        )}
      </button>
    );
  };

  return (
    <>
      {/* ── Main header bar ─────────────────────────────────────────────────── */}
      <Box
        component="header"
        sx={{
          height: 64,
          display: 'flex',
          alignItems: 'center',
          px: { xs: 3, md: 4 },
          gap: 2,
          position: 'sticky',
          top: 0,
          zIndex: 1100,
          background: isDark ? '#111318' : '#ffffff',
          borderBottom: `1px solid ${borderColor}`,
          boxShadow: 'none',
          flexShrink: 0,
        }}
      >
        {/* ── Logo ── */}
        <Box
          onClick={() => go('/')}
          sx={{
            display: 'flex', alignItems: 'center', gap: 1, cursor: 'pointer',
            flexShrink: 0, userSelect: 'none',
          }}
        >
          <Box
            sx={{
              width: 28, height: 28, borderRadius: '8px',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 900, color: '#fff', letterSpacing: '-0.02em' }}>HR</Typography>
          </Box>
          <Typography
            sx={{
              fontWeight: 900, fontSize: '0.9rem', letterSpacing: '-0.03em',
              color: isDark ? '#F1F5F9' : '#111827',
              display: { xs: 'none', sm: 'block' },
            }}
          >
            AL-SHAHD
          </Typography>
        </Box>

        {/* ── Desktop nav links ── */}
        <Box
          sx={{
            display: { xs: 'none', md: 'flex' },
            alignItems: 'center',
            gap: 0.5,
            flex: 1,
            overflowX: 'auto',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
            justifyContent: 'center',
          }}
        >
          {primaryLinks.map(item => (
            <NavLink key={item.path} item={item} />
          ))}

          {/* More dropdown trigger */}
          {moreLinks.length > 0 && (
            <button
              onClick={e => setMoreAnchor(e.currentTarget)}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                moreIsActive
                  ? isDark ? 'text-white bg-white/10' : 'text-indigo-600 bg-indigo-50'
                  : isDark ? 'text-gray-400 hover:text-gray-200 hover:bg-white/[0.06]'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              <MoreHorizontal size={15} />
              <span>زیاتر</span>
              <ChevronDown
                size={12}
                style={{ transform: moreOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
              />
            </button>
          )}
        </Box>

        {/* ── Right actions ── */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, ml: 'auto' }}>
          <Box sx={{ display: { xs: 'none', sm: 'flex' } }}>
            <InstallAppButton />
          </Box>

          <Tooltip title={isDark ? 'مۆدی ڕووناک' : 'مۆدی تاریک'} arrow>
            <IconButton size="small" onClick={toggleTheme} sx={iconBtnSx}>
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </IconButton>
          </Tooltip>

          <Tooltip title={t('notifications')} arrow>
            <IconButton size="small" onClick={e => setBellAnchor(e.currentTarget)} sx={iconBtnSx}>
              <Badge
                badgeContent={unreadCount} color="error" max={99}
                sx={{ '& .MuiBadge-badge': { fontSize: '0.6rem', minWidth: 16, height: 16, fontWeight: 600 } }}
              >
                <Bell size={17} />
              </Badge>
            </IconButton>
          </Tooltip>

          {/* Divider */}
          <Box sx={{ width: 1, height: 24, bgcolor: borderColor, mx: 0.5 }} />

          {/* User avatar */}
          <Box
            onClick={e => setUserAnchor(e.currentTarget)}
            sx={{
              display: 'flex', alignItems: 'center', gap: 1,
              px: 1, py: 0.5, borderRadius: '8px', cursor: 'pointer',
              border: `1px solid ${userOpen ? (isDark ? 'rgba(255,255,255,0.15)' : '#D1D5DB') : 'transparent'}`,
              bgcolor: userOpen ? (isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB') : 'transparent',
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB' },
            }}
          >
            <Avatar
              src={user?.avatar || undefined}
              sx={{ width: 28, height: 28, bgcolor: isDark ? '#374151' : '#E5E7EB', fontSize: '0.7rem', fontWeight: 600, color: isDark ? '#D1D5DB' : '#374151' }}
            >
              {!user?.avatar && initials}
            </Avatar>
            <Typography
              sx={{ display: { xs: 'none', sm: 'block' }, fontWeight: 600, fontSize: '0.78rem', lineHeight: 1.2, color: isDark ? '#E2E8F0' : '#111827' }}
            >
              {user?.name?.split(' ')[0] ?? 'User'}
            </Typography>
            <ChevronDown size={14} style={{ color: '#9CA3AF', flexShrink: 0, transform: userOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
          </Box>

          {/* Mobile hamburger */}
          <IconButton
            size="small"
            onClick={() => setMobileOpen(v => !v)}
            sx={{ display: { xs: 'flex', md: 'none' }, ...iconBtnSx }}
          >
            <MenuIcon size={20} />
          </IconButton>
        </Box>
      </Box>

      {/* ── Mobile nav overlay ──────────────────────────────────────────────── */}
      {mobileOpen && (
        <>
          {/* Backdrop */}
          <Box
            onClick={() => setMobileOpen(false)}
            sx={{
              position: 'fixed', inset: 0, zIndex: 1099,
              bgcolor: 'rgba(0,0,0,0.3)',
              display: { xs: 'block', md: 'none' },
            }}
          />
          <Box
            sx={{
              position: 'fixed', top: 64, left: 0, right: 0,
              zIndex: 1100,
              display: { xs: 'block', md: 'none' },
              background: isDark ? '#111318' : '#ffffff',
              borderBottom: `1px solid ${borderColor}`,
              maxHeight: 'calc(100vh - 64px)',
              overflowY: 'auto',
              pb: 3,
            }}
          >
            <Box sx={{ px: 3, pt: 2, pb: 1 }}>
              <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: '0.08em', mb: 1.5 }}>
                ناڤیگەیشتن
              </Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                {allMobileLinks.map(item => {
                  const active = isActive(item.path);
                  return (
                    <button
                      key={item.path}
                      onClick={() => go(item.path)}
                      style={{
                        display: 'block', width: '100%', textAlign: isRTL ? 'right' : 'left',
                        padding: '10px 14px',
                        borderRadius: '10px',
                        fontSize: '0.875rem',
                        fontWeight: active ? 700 : 500,
                        background: active
                          ? isDark ? 'rgba(99,102,241,0.15)' : '#EEF2FF'
                          : 'transparent',
                        color: active
                          ? '#6366f1'
                          : isDark ? '#9CA3AF' : '#374151',
                        border: 'none', cursor: 'pointer',
                        transition: 'background 0.15s',
                      }}
                    >
                      {t(item.labelKey)}
                    </button>
                  );
                })}
              </Box>
            </Box>

            {/* Logout in mobile menu */}
            <Box sx={{ px: 3, pt: 1, borderTop: `1px solid ${borderColor}`, mt: 1 }}>
              <button
                onClick={handleLogout}
                style={{
                  display: 'block', width: '100%', textAlign: isRTL ? 'right' : 'left',
                  padding: '10px 14px', borderRadius: '10px',
                  fontSize: '0.875rem', fontWeight: 600,
                  background: 'transparent', color: '#EF4444',
                  border: 'none', cursor: 'pointer',
                }}
              >
                {t('logout')}
              </button>
            </Box>
          </Box>
        </>
      )}

      {/* ── "More" desktop dropdown ──────────────────────────────────────────── */}
      <Popover
        open={moreOpen}
        anchorEl={moreAnchor}
        onClose={() => setMoreAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'center' }}
        PaperProps={{
          sx: {
            ...popoverSx, mt: 0.75,
            width: 240,
            maxHeight: 480,
            overflowY: 'auto',
          },
        }}
      >
        <List dense disablePadding sx={{ p: 0.75 }}>
          {moreLinks.map(item => {
            const active = isActive(item.path);
            return (
              <ListItemButton
                key={item.path}
                onClick={() => go(item.path)}
                sx={{
                  borderRadius: '8px', py: 0.85,
                  bgcolor: active ? (isDark ? 'rgba(99,102,241,0.15)' : '#EEF2FF') : 'transparent',
                  color: active ? '#6366f1' : isDark ? '#9CA3AF' : '#374151',
                  fontWeight: active ? 700 : 400,
                  '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB' },
                }}
              >
                <ListItemText
                  primary={t(item.labelKey)}
                  primaryTypographyProps={{
                    fontSize: '0.8375rem',
                    fontWeight: active ? 700 : 500,
                    color: active ? '#6366f1' : 'inherit',
                  }}
                />
              </ListItemButton>
            );
          })}
        </List>
      </Popover>

      {/* ── Bell popover ─────────────────────────────────────────────────────── */}
      <Popover
        open={bellOpen}
        anchorEl={bellAnchor}
        onClose={() => setBellAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { ...popoverSx, width: 360, maxHeight: 500, mt: 0.75 } }}
      >
        <Box sx={{ px: 2.5, py: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${borderColor}` }}>
          <Typography sx={{ fontWeight: 600, fontSize: '0.875rem', color: isDark ? '#F1F5F9' : '#111827' }}>
            {t('notifications')}
          </Typography>
          {unreadCount > 0 && (
            <Button size="small" onClick={markAllAsRead} sx={{ fontSize: '0.75rem', color: '#6366F1', fontWeight: 500, textTransform: 'none' }}>
              {t('markAllAsRead')}
            </Button>
          )}
        </Box>
        <List sx={{ p: 0 }}>
          {notifications.length === 0 ? (
            <Box sx={{ py: 5, textAlign: 'center' }}>
              <Bell size={20} color="#D1D5DB" style={{ marginBottom: 8 }} />
              <Typography sx={{ fontSize: '0.8125rem', color: '#9CA3AF' }}>{t('noNotifications')}</Typography>
            </Box>
          ) : (
            notifications.map(notif => (
              <React.Fragment key={notif.id}>
                <ListItem
                  alignItems="flex-start"
                  secondaryAction={
                    <IconButton edge="end" size="small" onClick={e => { e.stopPropagation(); clearNotification(notif.id); }}
                      sx={{ color: '#9CA3AF', '&:hover': { color: '#EF4444' }, borderRadius: '6px' }}>
                      <X size={13} />
                    </IconButton>
                  }
                  disablePadding
                >
                  <ListItemButton
                    onClick={() => { markAsRead(notif.id); if (notif.link) { navigate(notif.link); setBellAnchor(null); } }}
                    sx={{
                      px: 2.5, py: 1.25,
                      background: notif.read ? 'transparent' : (isDark ? 'rgba(99,102,241,0.06)' : '#F5F3FF'),
                      borderRight: notif.read ? '3px solid transparent' : '3px solid #6366F1',
                      '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB' },
                    }}
                  >
                    <ListItemAvatar sx={{ minWidth: 40 }}>
                      <Box sx={{ width: 32, height: 32, borderRadius: '8px', bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {getIcon(notif.type)}
                      </Box>
                    </ListItemAvatar>
                    <ListItemText
                      primary={
                        <Typography sx={{ fontSize: '0.8125rem', fontWeight: notif.read ? 400 : 600, color: isDark ? '#E2E8F0' : '#111827', mb: 0.25 }}>
                          {notif.title}
                        </Typography>
                      }
                      secondary={
                        <React.Fragment>
                          <Typography component="span" sx={{ display: 'block', fontSize: '0.75rem', color: '#9CA3AF', mb: 0.5 }}>
                            {notif.message}
                          </Typography>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Clock size={11} color="#9CA3AF" />
                            <Typography sx={{ fontSize: '0.6875rem', color: '#9CA3AF' }}>
                              {formatDistanceToNow(notif.timestamp, { addSuffix: true })}
                            </Typography>
                          </Box>
                        </React.Fragment>
                      }
                    />
                  </ListItemButton>
                </ListItem>
                <Divider sx={{ borderColor }} />
              </React.Fragment>
            ))
          )}
        </List>
      </Popover>

      {/* ── User popover ─────────────────────────────────────────────────────── */}
      <Popover
        open={userOpen}
        anchorEl={userAnchor}
        onClose={() => setUserAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { ...popoverSx, width: 260, mt: 0.75, overflow: 'hidden' } }}
      >
        <Box sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 1.5, borderBottom: `1px solid ${borderColor}` }}>
          <Avatar
            src={user?.avatar || undefined}
            sx={{ width: 40, height: 40, bgcolor: isDark ? '#374151' : '#E5E7EB', fontSize: '0.875rem', fontWeight: 600, color: isDark ? '#D1D5DB' : '#374151' }}
          >
            {!user?.avatar && initials}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600, fontSize: '0.8125rem', color: isDark ? '#F1F5F9' : '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name ?? 'Unknown User'}
            </Typography>
            <Typography sx={{ fontSize: '0.75rem', color: '#9CA3AF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.email}
            </Typography>
          </Box>
        </Box>

        <List sx={{ p: 0.75 }}>
          {[
            { icon: <User size={15} />, label: t('myProfile') || 'پرۆفایلەکەم', action: () => { navigate('/profile'); setUserAnchor(null); } },
            { icon: <Settings size={15} />, label: t('settings'), action: () => { navigate('/settings'); setUserAnchor(null); } },
          ].map(({ icon, label, action }) => (
            <ListItemButton
              key={label}
              onClick={action}
              sx={{ borderRadius: '6px', gap: 1.5, py: 0.75, color: isDark ? '#9CA3AF' : '#6B7280', '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', color: isDark ? '#E2E8F0' : '#111827' } }}
            >
              {icon}
              <Typography sx={{ fontSize: '0.8125rem', fontWeight: 500 }}>{label}</Typography>
            </ListItemButton>
          ))}
        </List>

        <Divider sx={{ borderColor }} />

        <Box sx={{ p: 0.75 }}>
          <ListItemButton
            onClick={handleLogout}
            sx={{ borderRadius: '6px', gap: 1.5, py: 0.75, color: '#EF4444', '&:hover': { bgcolor: 'rgba(239,68,68,0.06)' } }}
          >
            <LogOut size={15} />
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 500, color: '#EF4444' }}>{t('logout')}</Typography>
          </ListItemButton>
        </Box>
      </Popover>
    </>
  );
}
