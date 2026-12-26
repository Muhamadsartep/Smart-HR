import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Box, Typography, IconButton, Badge, Avatar,
  Popover, List, ListItem, ListItemText, ListItemAvatar,
  Divider, Button, ListItemButton, Tooltip,
} from '@mui/material';
import {
  Bell, Settings, Sun, Moon, Info, AlertTriangle, CheckCircle,
  X, Clock, LogOut, User, ChevronDown, Menu as MenuIcon,
  // Dropdown item icons
  Users, ClipboardCheck, CalendarDays, Calendar, ArrowLeftRight,
  LayoutList, Network, Wallet, BarChart2, BookOpen, ShieldCheck,
  Lock, Printer, HardDrive, FileCheck, Star, Megaphone, UserPlus,
  MapPin, Building2, LayoutDashboard, Car, Bus, GraduationCap, Fingerprint, DollarSign, TrendingDown, Package,
} from 'lucide-react';
import { useThemeMode } from '../contexts/ThemeContext';
import { useNotifications, NotificationType } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useEffectiveUser } from '../contexts/ViewAsContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { useLanguage } from '../contexts/LanguageContext';
import { UserRole } from '../types';
import { getDefaultPagesForRole } from '../config/pages';
import InstallAppButton from './InstallAppButton';

// ─── Permission helpers ────────────────────────────────────────────────────────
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

interface SubItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  permissionKey?: string;
  adminOnly?: boolean;
  featureKey?: string;
}

interface NavCategory {
  id: string;
  label: string;
  icon?: React.ReactNode;
  path?: string; // single link (no dropdown)
  items?: SubItem[];
}

function canSeeItem(user: any, item: SubItem): boolean {
  if (!user) return false;
  if (item.featureKey && Array.isArray(user?.enabledFeatures) && !user.enabledFeatures.includes(item.featureKey)) {
    return false;
  }
  if (item.adminOnly) return isSuperUser(user);
  if (isSuperUser(user)) return true;
  if (item.path === '/school-transport' && user.canDriveFleet === true) {
    return true;
  }
  if (item.permissionKey) {
    // customPermissions is pre-merged (group perms + direct perms) on the backend
    const permsMap: Record<string, boolean> = user?.customPermissions || {};
    if (permsMap[item.permissionKey] === true) return true;
    if (permsMap[item.permissionKey] === false) return false;
    // Fallback: legacy flat permissions array
    const permsArr: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
    if (permsArr.includes('*') || permsArr.includes('all') || permsArr.includes(item.permissionKey)) {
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

// ─── Role badge colours ────────────────────────────────────────────────────────
const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  SUPER_ADMIN: { label: 'Super Admin', color: '#6366F1', bg: '#EEF2FF' },
  HR_MANAGER:  { label: 'HR Manager',  color: '#059669', bg: '#ECFDF5' },
  DEPT_HEAD:   { label: 'Dept Head',   color: '#D97706', bg: '#FFFBEB' },
  STAFF:       { label: 'Staff',       color: '#6B7280', bg: '#F3F4F6' },
  ACCOUNTING:  { label: 'Accounting',  color: '#EA580C', bg: '#FFF7ED' },
};

// ─── 5 admin nav categories ────────────────────────────────────────────────────
const ADMIN_CATEGORIES: NavCategory[] = [
  {
    id: 'dashboard',
    label: 'داشبۆرد',
    path: '/',
  },
  {
    id: 'employees',
    label: 'کارمەندان',
    items: [
      { label: 'لیستی کارمەندان',       path: '/staff',           icon: <Users size={15} />,         permissionKey: 'page:staff',           featureKey: 'staff' },
      { label: 'مۆڵەتەکان',            path: '/leave-dashboard', icon: <CalendarDays size={15} />,   permissionKey: 'page:leave-dashboard', featureKey: 'leave' },
      { label: 'بەشەکان',              path: '/departments',     icon: <Building2 size={15} />,      permissionKey: 'page:departments',     featureKey: 'departments' },
      { label: 'هەڵسەنگاندن و پاداشت', path: '/performance',     icon: <Star size={15} />,           permissionKey: 'page:performance',     featureKey: 'performance' },
      { label: 'چاوپێکەوتنەکان',       path: '/recruitment',     icon: <UserPlus size={15} />,       permissionKey: 'page:recruitment',     featureKey: 'recruitment' },
      { label: 'هێڵکاری کارگێڕی',      path: '/org-chart',       icon: <Network size={15} />,        permissionKey: 'page:orgchart',        featureKey: 'orgchart' },
    ],
  },
  {
    id: 'biometric',
    label: 'پەنجەمۆر',
    icon: <Fingerprint size={14} />,
    items: [
      { label: 'ئامادەبوون',                path: '/attendance',            icon: <ClipboardCheck size={15} />, permissionKey: 'page:attendance',       featureKey: 'attendance' },
      { label: 'ئامێرەکانی پەنجەمۆر',      path: '/biometric',             icon: <Fingerprint size={15} />,    permissionKey: 'page:biometric',        featureKey: 'attendance' },
      { label: 'پەنجەمۆر',                  path: '/biometric-history',     icon: <Clock size={15} />,          permissionKey: 'page:biometric',        featureKey: 'attendance' },
      { label: 'وردەکاریی پەنجەمۆر و پشوو', path: '/reports/daily-punches', icon: <ClipboardCheck size={15} />, permissionKey: 'page:biometric',        featureKey: 'attendance' },
    ],
  },
  {
    id: 'schedules',
    label: 'خشتەکان',
    items: [
      { label: 'بەڕێوەبردنی شفتەکان',     path: '/shifts',                icon: <Calendar size={15} />,       permissionKey: 'page:shifts',                featureKey: 'attendance' },
      { label: 'گۆڕینەوەی شفتەکان',       path: '/shift-swaps',           icon: <ArrowLeftRight size={15} />, permissionKey: 'page:shift-swaps',           featureKey: 'attendance' },
      { label: 'خشتەی کارمەندان',          path: '/roster',                icon: <LayoutList size={15} />,     permissionKey: 'page:roster',                featureKey: 'attendance' },
      { label: 'ئۆتۆماتیکی ئامادەبوون',    path: '/attendance/automation', icon: <ClipboardCheck size={15} />, permissionKey: 'page:attendance-automation', featureKey: 'attendance' },
      { label: 'بەڕێوەبردنی ئۆتۆمبێلەکان', path: '/fleet',                 icon: <Car size={15} />,            permissionKey: 'page:fleet',                 featureKey: 'fleet' },
      { label: 'شوێنەکانی پرۆژە',          path: '/project-sites',         icon: <MapPin size={15} />,         permissionKey: 'page:project-sites' },
      { label: 'ئاگادارییەکان',            path: '/announcements',         icon: <Megaphone size={15} />,      permissionKey: 'page:announcements',         featureKey: 'announcements' },
    ],
  },
  {
    id: 'students',
    label: 'خوێندکاران',
    icon: <GraduationCap size={14} />,
    items: [
      { label: 'خوێندکاران و قستەکان',   path: '/students',           icon: <GraduationCap size={15} />,  permissionKey: 'page:students' },
      { label: 'ئامادەبوونی خوێندکاران', path: '/student-attendance', icon: <ClipboardCheck size={15} />, permissionKey: 'page:student_attendance' },
      { label: 'پاسی مەکتەب',            path: '/school-transport',   icon: <Bus size={15} />,            permissionKey: 'page:school-transport', featureKey: 'school-transport' },
    ],
  },
  {
    id: 'finance',
    label: 'دارایی و مووچە',
    items: [
      { label: 'مووچە',              path: '/payroll',             icon: <Wallet size={15} />,      permissionKey: 'page:payroll',    featureKey: 'payroll' },
      { label: 'زیادەکاری',           path: '/overtime',            icon: <Clock size={15} />,       permissionKey: 'page:overtime' },
      { label: 'پاداشتەکان',          path: '/bonuses',             icon: <DollarSign size={15} />,  permissionKey: 'page:payroll',    featureKey: 'payroll' },
      { label: 'بڕینەکان',            path: '/deductions',          icon: <TrendingDown size={15} />,permissionKey: 'page:payroll',    featureKey: 'payroll' },
      { label: 'ڕاپۆرتەکان',         path: '/reports',             icon: <BarChart2 size={15} />,   permissionKey: 'page:reports',    featureKey: 'reports' },
      { label: 'سەنتەری ژمێریاری',   path: '/accounting-messages', icon: <BookOpen size={15} />,    permissionKey: 'page:accounting', featureKey: 'accounting' },
      { label: 'پابەندبوون',          path: '/compliance',          icon: <FileCheck size={15} />,   permissionKey: 'page:compliance', featureKey: 'compliance' },
    ],
  },
  {
    id: 'settings',
    label: 'ڕێکخستنەکان',
    items: [
      { label: 'ڕێکخستنەکان',             path: '/settings',        icon: <Settings size={15} />,    permissionKey: 'page:settings' },
      { label: 'بەڕێوەبردنی بەکارهێنەران', path: '/user-management',  icon: <ShieldCheck size={15} />, permissionKey: 'page:user-management' },
      { label: 'ڕێکخستنی چاپ',           path: '/settings/print',  icon: <Printer size={15} />,     permissionKey: 'page:print-settings' },
      { label: 'پشتگیری سیستەم',         path: '/system-backup',   icon: <HardDrive size={15} />,   permissionKey: 'page:system-backup' },
      { label: 'جەرد (Inventory)',       path: '/inventory',       icon: <Package size={15} />,     permissionKey: 'page:inventory' },
    ],
  },
];

// ─── Staff nav (flat links) ────────────────────────────────────────────────────
const STAFF_LINKS: SubItem[] = [
  { label: 'ئامادەبوون',       path: '/attendance',       permissionKey: 'page:attendance',       featureKey: 'attendance',       icon: <ClipboardCheck size={18} /> },
  { label: 'خشتەی کارمەندان', path: '/roster',           permissionKey: 'page:roster',           featureKey: 'attendance',       icon: <LayoutList size={18} /> },
  { label: 'داواکاری مۆڵەت',  path: '/leave',            permissionKey: 'page:leave',            featureKey: 'leave',            icon: <CalendarDays size={18} /> },
  { label: 'پاسی مەکتەب',      path: '/school-transport', permissionKey: 'page:school-transport', featureKey: 'school-transport', icon: <Bus size={18} /> },
  { label: 'پڕۆفایلی من',      path: '/profile',          permissionKey: 'page:profile',          icon: <User size={18} /> },
];

// ─── Component ────────────────────────────────────────────────────────────────
export default function Header() {
  const { mode, toggleTheme }   = useThemeMode();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const { user, logout }        = useAuth();
  const effectiveUser           = useEffectiveUser();
  const navigate                = useNavigate();
  const location                = useLocation();
  const { t }                   = useLanguage();
  const isDark                  = mode === 'dark';
  const isStaff                 = effectiveUser?.role === UserRole.STAFF;

  // ── Dropdown open state (one at a time) ─────────────────────────────────────
  const [openMenu, setOpenMenu]         = useState<string | null>(null);
  const [mobileOpen, setMobileOpen]     = useState(false);
  const [bellAnchor, setBellAnchor]     = useState<HTMLButtonElement | null>(null);

  const navRef = useRef<HTMLElement>(null);

  // Click-away listener to close dropdowns
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── Derived ─────────────────────────────────────────────────────────────────
  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';
  const safeRole    = typeof user?.role === 'string' ? user.role : (user?.role as any)?.name;
  const roleInfo    = ROLE_LABELS[user?.roleName || safeRole || ''] ?? ROLE_LABELS.STAFF;
  const initials    = user?.name ? user.name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() : '?';

  // ── Active helpers ──────────────────────────────────────────────────────────
  const isActive = (path: string) => {
    const base = path.split('?')[0];
    const current = location.pathname;
    if (base === '/' || base === '/attendance') {
      return current === base;
    }
    return current === base || current.startsWith(base + '/');
  };

  const categoryIsActive = (cat: NavCategory): boolean => {
    if (cat.path) return isActive(cat.path);
    return cat.items?.some(item => isActive(item.path)) ?? false;
  };

  // ── Filter categories & items by permission ──────────────────────────────────
  const visibleCategories = useMemo(() => {
    if (isStaff) return []; // staff uses flat links
    return ADMIN_CATEGORIES.map(cat => {
      if (cat.path) return cat; // داشبۆرد — always visible for admin
      const visibleItems = cat.items?.filter(item => canSeeItem(effectiveUser, item)) ?? [];
      return { ...cat, items: visibleItems };
    }).filter(cat => cat.path || (cat.items && cat.items.length > 0));
  }, [effectiveUser, isStaff]);

  const visibleStaffLinks = useMemo(() => {
    if (!isStaff) return [];
    return STAFF_LINKS.filter(link => canSeeItem(effectiveUser, link));
  }, [effectiveUser, isStaff]);

  // ── Navigation helper ────────────────────────────────────────────────────────
  const go = (path: string) => {
    navigate(path);
    setOpenMenu(null);
    setMobileOpen(false);
  };

  const handleLogout = () => {
    setOpenMenu(null);
    logout();
    navigate('/login');
  };

  // ── Notification icon ───────────────────────────────────────────────────────
  const getNotifIcon = (type: NotificationType) => {
    switch (type) {
      case 'info':    return <Info size={16} color="#3B82F6" />;
      case 'warning': return <AlertTriangle size={16} color="#F59E0B" />;
      case 'success': return <CheckCircle size={16} color="#10B981" />;
      case 'error':   return <AlertTriangle size={16} color="#EF4444" />;
      default:        return <Info size={16} />;
    }
  };

  // ── MUI popover shared style ────────────────────────────────────────────────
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

  // ── Tailwind classes (theme-aware) ───────────────────────────────────────────
  const headerBg  = isDark ? 'bg-[#111318] border-white/[0.08]' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700';
  const dropBg    = isDark ? 'bg-[#1A1D24] border-white/[0.08]' : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-800';
  const itemHover = isDark ? 'hover:bg-white/[0.05] hover:text-white' : 'hover:bg-gray-50 dark:bg-gray-900 hover:text-gray-900 dark:text-gray-100';
  const textMuted = isDark ? 'text-gray-400' : 'text-gray-600 dark:text-gray-400';
  const textActive= 'text-indigo-600';
  const pillActive= isDark ? 'bg-white/10 text-white' : 'bg-indigo-50 text-indigo-600';

  // ── Dropdown item component ──────────────────────────────────────────────────
  const DropItem = ({ item }: { item: SubItem }) => {
    const active = isActive(item.path);
    return (
      <button
        onClick={() => go(item.path)}
        className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-100 text-right ${
          active
            ? isDark
              ? 'bg-indigo-500/20 text-indigo-400'
              : 'bg-indigo-50 text-indigo-600'
            : `${textMuted} ${itemHover}`
        }`}
        style={{ direction: 'rtl' }}
      >
        <span className={active ? (isDark ? 'text-indigo-400' : 'text-indigo-500') : (isDark ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400')}>
          {item.icon}
        </span>
        {item.label}
        {active && (
          <span className="mr-auto w-1.5 h-1.5 rounded-full bg-indigo-500 flex-shrink-0" />
        )}
      </button>
    );
  };

  // ── Category button + dropdown ───────────────────────────────────────────────
  const CategoryNav = ({ cat }: { cat: NavCategory }) => {
    const active  = categoryIsActive(cat);
    const isOpen  = openMenu === cat.id;

    // Single link (no dropdown)
    if (cat.path) {
      return (
        <button
          onClick={() => go(cat.path!)}
          className={`relative flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
            active ? pillActive : `${textMuted} ${isDark ? 'hover:text-gray-200 hover:bg-white/[0.06]' : 'hover:text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:bg-gray-800'}`
          }`}
        >
          <LayoutDashboard size={14} />
          {cat.label}
          {active && (
            <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-0.5 rounded-full bg-indigo-500" />
          )}
        </button>
      );
    }

    // Dropdown
    return (
      <div className="relative">
        <button
          onClick={() => setOpenMenu(isOpen ? null : cat.id)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
            active || isOpen ? pillActive : `${textMuted} ${isDark ? 'hover:text-gray-200 hover:bg-white/[0.06]' : 'hover:text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:bg-gray-800'}`
          }`}
        >
          {cat.icon}
          {cat.label}
          <ChevronDown
            size={13}
            style={{
              transform: isOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.2s',
              flexShrink: 0,
            }}
          />
        </button>

        {isOpen && (
          <div
            className={`absolute top-full mt-2 min-w-[210px] w-max rounded-xl border shadow-2xl py-1.5 px-1.5 ${dropBg}`}
            style={{
              right: 0,
              direction: 'rtl',
              animation: 'ddFadeIn 0.12s ease-out',
              zIndex: 9999,          /* FIX: float above all page content */
            }}
          >
            {cat.items!.map(item => (
              <DropItem key={item.path} item={item} />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* ── Keyframe for dropdown entrance ─────────────────────────────────── */}
      <style>{`
        @keyframes ddFadeIn {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* ── Main header bar ────────────────────────────────────────────────── */}
      <header
        ref={navRef}
        dir="rtl"
        className={`flex items-center justify-between w-full h-16 px-4 border-b sticky top-0 z-30 ${headerBg}`}
        style={{ boxShadow: 'none', overflow: 'visible' }}
      >
        {/* 3-column grid: [Logo] [Nav] [Actions] */}
        <div className="flex items-center w-full justify-between gap-2">

          {/* ── Col 1 — Logo (right in RTL) ── */}
          <div className="flex items-center gap-2 flex-shrink-0 min-w-[140px]">
            <button
              onClick={() => go('/')}
              className="flex items-center gap-2 select-none"
            >
              <img
                src="/icon-512_2.png"
                alt="AL-SHAHD"
                className="h-10 w-auto object-contain"
                onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
              <span
                className={`font-black text-[0.9rem] tracking-tight hidden sm:block ${isDark ? 'text-gray-100' : 'text-gray-900 dark:text-gray-100'}`}
              >
                AL-SHAHD
              </span>
            </button>
          </div>

          {/* ── Col 2 — Desktop nav (5 categories) centered ── */}
          {/* FIX: no overflow on this element — overflow clips absolute dropdowns */}
          <nav className="hidden md:flex flex-1 justify-center items-center gap-x-1">
            {isStaff
              ? visibleStaffLinks.map(link => {
                  const active = isActive(link.path);
                  return (
                    <button
                      key={link.path}
                      onClick={() => go(link.path)}
                      className={`relative px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors duration-150 ${
                        active ? pillActive : `${textMuted} ${isDark ? 'hover:text-gray-200 hover:bg-white/[0.06]' : 'hover:text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:bg-gray-800'}`
                      }`}
                    >
                      {link.label}
                      {active && (
                        <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-0.5 rounded-full bg-indigo-500" />
                      )}
                    </button>
                  );
                })
              : visibleCategories.map(cat => (
                  <CategoryNav key={cat.id} cat={cat} />
                ))
            }
          </nav>

          {/* ── Col 3 — Actions (left in RTL) ── */}
          <div className="flex items-center gap-1 flex-shrink-0 ml-auto justify-end" dir="ltr">

            {/* Install PWA (hidden on small) */}
            <div className="hidden sm:flex">
              <InstallAppButton />
            </div>

            {/* ── Theme toggle ── */}
            <button
              onClick={toggleTheme}
              title={isDark ? 'مۆدی ڕووناک' : 'مۆدی تاریک'}
              className={`p-2 rounded-full transition-colors ${
                isDark
                  ? 'text-gray-400 hover:bg-white/10 hover:text-gray-200'
                  : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-700 dark:text-gray-300'
              }`}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {/* ── Bell with badge ── */}
            <button
              onClick={e => setBellAnchor(e.currentTarget)}
              title={t('notifications')}
              className={`relative p-2 rounded-full transition-colors ${
                isDark
                  ? 'text-gray-400 hover:bg-white/10 hover:text-gray-200'
                  : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-700 dark:text-gray-300'
              }`}
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 h-4 w-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {/* ── Vertical divider ── */}
            <div className={`w-px h-6 mx-1 ${isDark ? 'bg-white/10' : 'bg-gray-200'}`} />

            {/* ── Profile trigger + dropdown ── */}
            <div className="relative">
              <button
                onClick={() => setOpenMenu(openMenu === 'profile' ? null : 'profile')}
                className={`flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl transition-colors ${
                  openMenu === 'profile'
                    ? isDark ? 'bg-white/10' : 'bg-gray-100 dark:bg-gray-800'
                    : isDark ? 'hover:bg-white/[0.07]' : 'hover:bg-gray-100 dark:bg-gray-800'
                }`}
              >
                {/* Avatar circle */}
                <span
                  className="flex items-center justify-center w-8 h-8 rounded-full text-white text-xs font-bold flex-shrink-0"
                  style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}
                >
                  {initials || 'SA'}
                </span>
                {/* Name */}
                <span className={`hidden sm:block text-sm font-semibold whitespace-nowrap ${isDark ? 'text-gray-200' : 'text-gray-800 dark:text-gray-200'}`}>
                  {user?.name?.split(' ')[0] ?? 'System Admin'}
                </span>
                <ChevronDown
                  size={14}
                  className={`flex-shrink-0 transition-transform duration-200 ${isDark ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400'} ${openMenu === 'profile' ? 'rotate-180' : ''}`}
                />
              </button>

              {/* Profile dropdown panel */}
              {openMenu === 'profile' && (
                <div
                  className={`absolute top-full mt-2 w-52 rounded-xl border shadow-2xl py-1.5 px-1.5 ${dropBg}`}
                  style={{ right: 0, direction: 'rtl', zIndex: 9999, animation: 'ddFadeIn 0.12s ease-out' }}
                >
                  {/* پڕۆفایلی من */}
                  <button
                    onClick={() => { go('/profile'); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-right ${textMuted} ${itemHover}`}
                  >
                    <User size={15} className={isDark ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400'} />
                    پڕۆفایلی من
                  </button>

                  {/* ڕێکخستنەکان */}
                  <button
                    onClick={() => { go('/settings'); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-right ${textMuted} ${itemHover}`}
                  >
                    <Settings size={15} className={isDark ? 'text-gray-500 dark:text-gray-400' : 'text-gray-400'} />
                    ڕێکخستنەکان
                  </button>

                  {/* Divider */}
                  <div className={`my-1.5 border-t ${isDark ? 'border-white/[0.08]' : 'border-gray-100 dark:border-gray-800'}`} />

                  {/* چوونەدەرەوە */}
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-right text-red-500 hover:bg-red-50"
                  >
                    <LogOut size={15} className="text-red-400" />
                    چوونەدەرەوە
                  </button>
                </div>
              )}
            </div>

            {/* ── Mobile hamburger ── */}
            <button
              onClick={() => setMobileOpen(v => !v)}
              className={`md:hidden p-2 rounded-full transition-colors ${
                isDark
                  ? 'text-gray-400 hover:bg-white/10 hover:text-gray-200'
                  : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-700 dark:text-gray-300'
              }`}
            >
              <MenuIcon size={20} />
            </button>

          </div>{/* end Col 3 */}
        </div>{/* end 3-col flex */}
      </header>

      {/* ── Mobile full-width panel ─────────────────────────────────────────── */}
      <div
        className={`fixed inset-0 z-40 transition-opacity duration-300 md:hidden ${
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div 
          onClick={() => setMobileOpen(false)} 
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        />
        <div
          dir="rtl"
          className={`absolute inset-y-0 right-0 w-[280px] shadow-2xl overflow-y-auto transform transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            mobileOpen ? 'translate-x-0' : 'translate-x-full'
          } ${isDark ? 'bg-[#111318]' : 'bg-white'}`}
        >
          {/* Header */}
          <div className={`sticky top-0 z-10 flex justify-between items-center px-6 py-5 border-b backdrop-blur-md ${
            isDark ? 'border-white/[0.08] bg-[#111318]/90' : 'border-gray-100 bg-white/90'
          }`}>
            <span className={`font-extrabold text-lg tracking-wide ${isDark ? 'text-gray-100' : 'text-gray-900'}`}>
              مێنۆی سەرەکی
            </span>
            <button 
              onClick={() => setMobileOpen(false)} 
              className={`p-2 rounded-full transition-all ${
                isDark ? 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100 hover:text-gray-900'
              }`}
            >
              <X size={20} />
            </button>
          </div>
          
          <div className="flex flex-col px-4 py-6 space-y-6">
            {isStaff ? (
              <div className="flex flex-col space-y-1">
                <div className={`px-2 mb-3 text-xs font-bold uppercase tracking-wider ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                  کارمەند
                </div>
                {visibleStaffLinks.map(link => {
                  const active = isActive(link.path);
                  return (
                    <button
                      key={link.path}
                      onClick={() => go(link.path)}
                      className={`w-full flex items-center justify-start gap-4 px-4 py-3 rounded-2xl text-sm font-semibold transition-all duration-200 ${
                        active
                          ? isDark ? 'bg-indigo-500/10 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
                          : `${textMuted} ${isDark ? 'hover:bg-white/[0.04] hover:text-gray-200' : 'hover:bg-gray-50 hover:text-gray-900'}`
                      }`}
                    >
                      <span className={active ? 'text-indigo-500' : 'opacity-70'}>
                        {link.icon}
                      </span>
                      <span>{link.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              visibleCategories.map(cat => (
                <div key={cat.id} className="flex flex-col space-y-1">
                  <div className={`px-2 mb-3 text-xs font-bold uppercase tracking-wider ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>
                    {cat.label}
                  </div>
                  {cat.path ? (
                    <button
                      onClick={() => go(cat.path!)}
                      className={`w-full flex items-center justify-start gap-4 px-4 py-3 rounded-2xl text-sm font-semibold transition-all duration-200 ${
                        isActive(cat.path)
                          ? isDark ? 'bg-indigo-500/10 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
                          : `${textMuted} ${isDark ? 'hover:bg-white/[0.04] hover:text-gray-200' : 'hover:bg-gray-50 hover:text-gray-900'}`
                      }`}
                    >
                      <span className={isActive(cat.path) ? 'text-indigo-500' : 'opacity-70'}>
                        <LayoutDashboard size={18} />
                      </span>
                      <span>{cat.label}</span>
                    </button>
                  ) : (
                    cat.items?.map(item => {
                      const active = isActive(item.path);
                      return (
                        <button
                          key={item.path}
                          onClick={() => go(item.path)}
                          className={`w-full flex items-center justify-start gap-4 px-4 py-3 rounded-2xl text-sm font-semibold transition-all duration-200 ${
                            active
                              ? isDark ? 'bg-indigo-500/10 text-indigo-400' : 'bg-indigo-50 text-indigo-600'
                              : `${textMuted} ${isDark ? 'hover:bg-white/[0.04] hover:text-gray-200' : 'hover:bg-gray-50 hover:text-gray-900'}`
                          }`}
                        >
                          <span className={active ? 'text-indigo-500' : 'opacity-70'}>
                            {item.icon}
                          </span>
                          <span>{item.label}</span>
                        </button>
                      );
                    })
                  )}
                </div>
              ))
            )}
          </div>

          <div className={`mt-4 p-6 border-t ${isDark ? 'border-white/[0.08]' : 'border-gray-100'}`}>
            <button
              onClick={handleLogout}
              className={`w-full flex items-center justify-start gap-4 px-4 py-3 rounded-2xl text-sm font-bold transition-all duration-200 ${
                isDark ? 'text-red-400 hover:bg-red-500/10' : 'text-red-600 hover:bg-red-50'
              }`}
            >
              <LogOut size={18} />
              <span>{t('logout')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Bell popover ───────────────────────────────────────────────────── */}
      <Popover
        open={Boolean(bellAnchor)}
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
                    <IconButton edge="end" size="small"
                      onClick={e => { e.stopPropagation(); clearNotification(notif.id); }}
                      sx={{ color: '#9CA3AF', '&:hover': { color: '#EF4444' }, borderRadius: '6px' }}
                    >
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
                        {getNotifIcon(notif.type)}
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

    </>
  );
}
