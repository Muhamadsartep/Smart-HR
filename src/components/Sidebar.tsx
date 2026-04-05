import React, { useState } from 'react';
import {
  Box, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Typography, Avatar, Chip, IconButton, Tooltip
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
        { text: 'Dashboard', key: 'dashboard', icon: <LayoutDashboard size={18} />, path: '/', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
      ],
    },
    {
      titleKey: 'menuHR',
      icon: <Users size={16} />,
      items: [
        { text: 'Add Employee', key: 'addEmployee', icon: <PlusCircle size={18} />, path: '/staff/add', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Employee List', key: 'employeeList', icon: <Users size={18} />, path: '/staff', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Recruitment', key: 'recruitment', icon: <Briefcase size={18} />, path: '/recruitment', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Compliance & Licenses', key: 'compliance', icon: <ClipboardList size={18} />, path: '/compliance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Departments', key: 'departments', icon: <Building2 size={18} />, path: '/departments', roles: [UserRole.SUPER_ADMIN] },
        { text: 'Reports', key: 'reports', icon: <BarChart3 size={18} />, path: '/reports', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Org Chart', key: 'orgChart', icon: <Network size={18} />, path: '/org-chart', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Performance', key: 'performance', icon: <Star size={18} />, path: '/performance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Announcements', key: 'announcements', icon: <Megaphone size={18} />, path: '/announcements', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF, UserRole.ACCOUNTING] },
        { text: 'Accounting Center', key: 'accountingCenter', icon: <Calculator size={18} />, path: '/accounting-messages', roles: [UserRole.SUPER_ADMIN, UserRole.ACCOUNTING] },
      ],
    },
    {
      titleKey: 'menuOperations',
      icon: <Clock size={16} />,
      items: [
        { text: 'Shifts', key: 'shiftManagement', icon: <Clock size={18} />, path: '/shifts', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Attendance', key: 'attendance', icon: <Activity size={18} />, path: '/attendance', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD] },
        { text: 'Automation', key: 'attendanceAutomation', icon: <Bot size={18} />, path: '/attendance/automation', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER] },
        { text: 'Schedules', key: 'schedules', icon: <CalendarDays size={18} />, path: '/roster', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Leave Dashboard', key: 'leaveDashboard', icon: <PieChart size={18} />, path: '/leave-dashboard', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Leave', key: 'applyLeave', icon: <Umbrella size={18} />, path: '/leave', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF, UserRole.DEPT_HEAD] },
      ],
    },
    {
      titleKey: 'menuFinance',
      icon: <CreditCard size={16} />,
      items: [
        { text: 'Payroll', key: 'payroll', icon: <CreditCard size={18} />, path: '/payroll', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.STAFF] },
      ],
    },
    {
      titleKey: 'menuSystem',
      icon: <Settings size={16} />,
      items: [
        { text: 'Profile', key: 'personalDetails', icon: <User size={18} />, path: '/profile', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Settings', key: 'settings', icon: <Settings size={18} />, path: '/settings', roles: [UserRole.SUPER_ADMIN, UserRole.HR_MANAGER, UserRole.DEPT_HEAD, UserRole.STAFF] },
        { text: 'Access Control', key: 'accessControl', icon: <ShieldCheck size={18} />, path: '/access-control', roles: [UserRole.SUPER_ADMIN] },
      ],
    },
  ];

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
        borderRight: isRTL ? 'none' : `1px solid ${borderCol}`,
        borderLeft:  isRTL ? `1px solid ${borderCol}` : 'none',
        boxShadow: 'none',
        transition: 'width 0.2s ease',
        overflowX: 'hidden',
        position: 'relative',
        zIndex: 100,
      }}>

      <Box sx={{
        px: isCollapsed ? 1.5 : 2.5,
        pt: 2.5,
        pb: 1.5,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        justifyContent: isCollapsed ? 'center' : 'flex-start',
      }}>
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
            (item) => user && item.roles.includes(user.role)
          );
          if (filteredItems.length === 0) return null;

          return (
            <Box key={section.titleKey} sx={{ mb: 0.5 }}>
              {!isCollapsed && (
                <Typography sx={{
                  px: 1.5,
                  pt: 2,
                  pb: 0.75,
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  color: isDark ? 'rgba(255,255,255,0.3)' : '#9CA3AF',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  whiteSpace: 'nowrap',
                }}>
                  {t(section.titleKey)}
                </Typography>
              )}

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
                            transition: 'all 0.1s ease',

                            '&.Mui-selected': {
                              background: isDark ? 'rgba(255,255,255,0.08)' : '#F3F4F6',
                              '& .MuiListItemIcon-root': { color: isDark ? '#F1F5F9' : '#111827' },
                              '& .MuiListItemText-primary': { color: isDark ? '#F1F5F9' : '#111827', fontWeight: 600 },
                              '&:hover': { background: isDark ? 'rgba(255,255,255,0.1)' : '#EDEFF2' },
                            },

                            '&:not(.Mui-selected):hover': {
                              background: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
                              '& .MuiListItemIcon-root': { color: isDark ? '#CBD5E1' : '#374151' },
                              '& .MuiListItemText-primary': { color: isDark ? '#CBD5E1' : '#374151' },
                            },
                          }}
                        >
                          <ListItemIcon sx={{
                            minWidth: isCollapsed ? 'auto' : 34,
                            color: isActive ? (isDark ? '#F1F5F9' : '#111827') : (isDark ? '#4B5563' : '#9CA3AF'),
                            justifyContent: 'center',
                            transition: 'color 0.1s',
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
                                  fontWeight: isActive ? 600 : 400,
                                  color: isActive ? (isDark ? '#F1F5F9' : '#111827') : (isDark ? '#6B7280' : '#6B7280'),
                                  transition: 'color 0.1s',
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

      <Box sx={{
        px: isCollapsed ? 1 : 1.5,
        pb: 2,
        pt: 1,
        borderTop: `1px solid ${borderCol}`,
      }}>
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
                  fontWeight: 500,
                  cursor: 'pointer',
                  borderRadius: 99,
                  bgcolor: user?.role === role
                    ? '#111827'
                    : (isDark ? 'rgba(255,255,255,0.04)' : '#F3F4F6'),
                  color: user?.role === role
                    ? '#fff'
                    : (isDark ? '#6B7280' : '#6B7280'),
                  border: '1px solid',
                  borderColor: user?.role === role ? 'transparent' : borderCol,
                  '&:hover': {
                    bgcolor: user?.role === role ? '#1F2937' : '#E5E7EB',
                  },
                }}
              />
            ))}
          </Box>
        )}

        <Tooltip title={isCollapsed ? (language === 'en' ? 'کوردی' : 'English') : ''} placement={isRTL ? 'left' : 'right'} disableHoverListener={!isCollapsed}>
          <ListItemButton
            onClick={() => setLanguage(language === 'en' ? 'ku' : 'en')}
            sx={{
              borderRadius: '8px',
              mb: 0.75,
              px: isCollapsed ? 1.25 : 1.5,
              py: 0.7,
              minHeight: 36,
              justifyContent: isCollapsed ? 'center' : 'flex-start',
              background: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB',
              border: `1px solid ${borderCol}`,
              '&:hover': {
                background: isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6',
              },
            }}
          >
            <ListItemIcon sx={{
              minWidth: isCollapsed ? 'auto' : 34,
              color: isDark ? '#6B7280' : '#9CA3AF',
              justifyContent: 'center',
            }}>
              <Globe size={16} />
            </ListItemIcon>
            {!isCollapsed && (
              <ListItemText
                primary={language === 'en' ? 'کوردی' : 'English'}
                sx={{ whiteSpace: 'nowrap', m: 0 }}
                primaryTypographyProps={{
                  sx: { fontSize: '0.8rem', fontWeight: 500, color: isDark ? '#9CA3AF' : '#6B7280' },
                }}
              />
            )}
          </ListItemButton>
        </Tooltip>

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
              <IconButton
                size="small"
                onClick={() => logout()}
                title={t('logout')}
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
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}
