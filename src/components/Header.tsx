import React, { useState } from 'react';
import {
  Box, Typography, TextField, InputAdornment, IconButton, Badge,
  Avatar, Popover, List, ListItem, ListItemText, ListItemAvatar,
  Divider, Button, ListItemButton, Chip, Tooltip
} from '@mui/material';
import {
  Search, Bell, Settings, Menu, Sun, Moon, Info, AlertTriangle,
  CheckCircle, X, Clock, LogOut, User, ChevronDown
} from 'lucide-react';
import { useThemeMode } from '../contexts/ThemeContext';
import { useNotifications, NotificationType } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { useLanguage } from '../contexts/LanguageContext';
import InstallAppButton from './InstallAppButton';

interface HeaderProps {
  onMenuClick?: () => void;
}

const ROLE_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  SUPER_ADMIN: { label: 'Super Admin',  color: '#6366F1', bg: '#EEF2FF' },
  HR_MANAGER:  { label: 'HR Manager',   color: '#059669', bg: '#ECFDF5'  },
  DEPT_HEAD:   { label: 'Dept Head',    color: '#D97706', bg: '#FFFBEB'  },
  STAFF:       { label: 'Staff',        color: '#6B7280', bg: '#F3F4F6' },
  ACCOUNTING:  { label: 'Accounting',   color: '#EA580C', bg: '#FFF7ED'  },
};

export default function Header({ onMenuClick }: HeaderProps) {
  const { mode, toggleTheme } = useThemeMode();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const { user, logout } = useAuth();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [userAnchorEl, setUserAnchorEl] = useState<HTMLElement | null>(null);
  const navigate = useNavigate();
  const { t } = useLanguage();
  const isDark = mode === 'dark';

  const handleBellClick = (e: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(e.currentTarget);
  const handleBellClose = () => setAnchorEl(null);
  const handleUserClick = (e: React.MouseEvent<HTMLElement>) => setUserAnchorEl(e.currentTarget);
  const handleUserClose = () => setUserAnchorEl(null);

  const handleNotificationClick = (id: string, link?: string) => {
    markAsRead(id);
    if (link) { navigate(link); handleBellClose(); }
  };

  const handleLogout = () => {
    handleUserClose();
    logout();
    navigate('/login');
  };

  const bellOpen = Boolean(anchorEl);
  const userOpen = Boolean(userAnchorEl);

  const getIcon = (type: NotificationType) => {
    const iconProps = { size: 16 };
    switch (type) {
      case 'info':    return <Info {...iconProps} color="#3B82F6" />;
      case 'warning': return <AlertTriangle {...iconProps} color="#F59E0B" />;
      case 'success': return <CheckCircle {...iconProps} color="#10B981" />;
      case 'error':   return <AlertTriangle {...iconProps} color="#EF4444" />;
      default:        return <Info {...iconProps} />;
    }
  };

  const safeRole = typeof user?.role === 'string' ? user.role : (user?.role as any)?.name;
  const roleInfo = ROLE_LABELS[user?.roleName || safeRole || ''] ?? ROLE_LABELS.STAFF;
  const initials = user?.name ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';

  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

  const popoverPaperSx = {
    borderRadius: '12px',
    boxShadow: isDark
      ? '0 8px 30px rgba(0,0,0,0.5)'
      : '0 4px 20px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)',
    background: isDark ? '#111318' : '#FFFFFF',
    border: `1px solid ${borderColor}`,
  };

  const iconBtnSx = {
    color: isDark ? '#6B7280' : '#9CA3AF',
    borderRadius: 99,
    width: 36,
    height: 36,
    '&:hover': {
      bgcolor: isDark ? 'rgba(255,255,255,0.07)' : '#F1F5F9',
      color: isDark ? '#E2E8F0' : '#374151',
    },
  };

  return (
    <Box
      sx={{
        height: 64,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        px: { xs: 2, md: 3 },
        position: 'sticky',
        top: 0,
        zIndex: 10,
        background: isDark ? 'rgba(17,19,24,0.95)' : 'rgba(255,255,255,0.88)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'}`,
        boxShadow: isDark
          ? '0 1px 0 rgba(255,255,255,0.04)'
          : '0 1px 0 rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.04)',
      }}>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1, minWidth: 0, maxWidth: { xs: 'none', md: 360 } }}>
        <IconButton
          onClick={onMenuClick}
          sx={{ display: { xs: 'flex', md: 'none' }, ...iconBtnSx }}
        >
          <Menu size={20} />
        </IconButton>

        <TextField
          fullWidth
          placeholder={t('search')}
          size="small"
          sx={{
            display: { xs: 'none', sm: 'flex' },
            '& .MuiOutlinedInput-root': {
              borderRadius: 99,
              bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#EAEFF5',
              height: 36,
              '& fieldset': { borderColor: 'transparent' },
              '&:hover fieldset': { borderColor: 'transparent' },
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.09)' : '#E2E8F0' },
              '&.Mui-focused fieldset': { borderColor: isDark ? 'rgba(255,255,255,0.2)' : '#CBD5E1', borderWidth: '1.5px' },
              '&.Mui-focused': { bgcolor: isDark ? 'rgba(255,255,255,0.07)' : '#FFFFFF' },
            },
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={15} color={isDark ? '#4B5563' : '#9CA3AF'} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end" sx={{ display: { xs: 'none', lg: 'flex' } }}>
                <Box sx={{
                  bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6',
                  px: 0.8,
                  py: 0.15,
                  borderRadius: '4px',
                  fontSize: '0.65rem',
                  fontWeight: 500,
                  color: '#9CA3AF',
                  border: `1px solid ${borderColor}`,
                }}>
                  ⌘K
                </Box>
              </InputAdornment>
            ),
          }}
        />

        <Typography variant="h6" sx={{ display: { xs: 'block', sm: 'none' }, fontWeight: 900, color: 'primary.main', fontSize: '1rem', letterSpacing: '-0.02em' }}>
          AL-SHAHD
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.25, sm: 0.5 }, flexShrink: 0 }}>
        {/* Install button: hidden on xs so it doesn't blow out the header */}
        <Box sx={{ display: { xs: 'none', sm: 'flex' } }}>
          <InstallAppButton />
        </Box>

        <Tooltip title={isDark ? 'Light mode' : 'Dark mode'} arrow>
          <IconButton size="small" onClick={toggleTheme} sx={iconBtnSx}>
            {isDark ? <Sun size={17} /> : <Moon size={17} />}
          </IconButton>
        </Tooltip>

        <Tooltip title={t('notifications')} arrow>
          <IconButton size="small" onClick={handleBellClick} sx={iconBtnSx}>
            <Badge
              badgeContent={unreadCount}
              color="error"
              max={99}
              sx={{ '& .MuiBadge-badge': { fontSize: '0.6rem', minWidth: 16, height: 16, fontWeight: 600 } }}
            >
              <Bell size={17} />
            </Badge>
          </IconButton>
        </Tooltip>

        <Popover
          open={bellOpen}
          anchorEl={anchorEl}
          onClose={handleBellClose}
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{ sx: { ...popoverPaperSx, width: 360, maxHeight: 500, mt: 1 } }}
        >
          <Box sx={{
            px: 2.5, py: 1.5,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            borderBottom: `1px solid ${borderColor}`,
          }}>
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
                <Typography sx={{ fontSize: '0.8125rem', color: '#9CA3AF' }}>
                  {t('noNotifications')}
                </Typography>
              </Box>
            ) : (
              notifications.map((notif) => (
                <React.Fragment key={notif.id}>
                  <ListItem
                    alignItems="flex-start"
                    secondaryAction={
                      <IconButton edge="end" size="small" onClick={(e) => { e.stopPropagation(); clearNotification(notif.id); }}
                        sx={{ color: '#9CA3AF', '&:hover': { color: '#EF4444' }, borderRadius: '6px' }}>
                        <X size={13} />
                      </IconButton>
                    }
                    disablePadding
                  >
                    <ListItemButton
                      onClick={() => handleNotificationClick(notif.id, notif.link)}
                      sx={{
                        px: 2.5, py: 1.25,
                        background: notif.read ? 'transparent' : (isDark ? 'rgba(99,102,241,0.06)' : '#F5F3FF'),
                        borderRight: notif.read ? '3px solid transparent' : '3px solid #6366F1',
                        '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB' },
                      }}
                    >
                      <ListItemAvatar sx={{ minWidth: 40 }}>
                        <Box sx={{
                          width: 32, height: 32, borderRadius: '8px',
                          bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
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
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#9CA3AF' }}>
                              <Clock size={11} />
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

        <Box sx={{ width: 1, height: 24, bgcolor: borderColor, mx: 0.75 }} />

        <Box
          onClick={handleUserClick}
          sx={{
            display: 'flex', alignItems: 'center', gap: 1,
            px: 1, py: 0.5,
            borderRadius: '8px',
            cursor: 'pointer',
            border: `1px solid ${userOpen ? (isDark ? 'rgba(255,255,255,0.15)' : '#D1D5DB') : 'transparent'}`,
            bgcolor: userOpen ? (isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB') : 'transparent',
            '&:hover': {
              bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
            },
          }}
        >
          <Avatar
            src={user?.avatar || undefined}
            sx={{
              width: 28, height: 28,
              bgcolor: isDark ? '#374151' : '#E5E7EB',
              fontSize: '0.7rem',
              fontWeight: 600,
              color: isDark ? '#D1D5DB' : '#374151',
            }}
          >
            {!user?.avatar && initials}
          </Avatar>
          <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
            <Typography sx={{ fontWeight: 600, fontSize: '0.78rem', lineHeight: 1.2, color: isDark ? '#E2E8F0' : '#111827' }}>
              {user?.name?.split(' ')[0] ?? 'User'}
            </Typography>
          </Box>
          <ChevronDown
            size={14}
            style={{
              color: '#9CA3AF',
              flexShrink: 0,
              transform: userOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.15s ease',
            }}
          />
        </Box>

        <Popover
          open={userOpen}
          anchorEl={userAnchorEl}
          onClose={handleUserClose}
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{ sx: { ...popoverPaperSx, width: 260, mt: 1, overflow: 'hidden' } }}
        >
          <Box sx={{
            p: 2,
            display: 'flex', alignItems: 'center', gap: 1.5,
            borderBottom: `1px solid ${borderColor}`,
          }}>
            <Avatar
              src={user?.avatar || undefined}
              sx={{
                width: 40, height: 40,
                bgcolor: isDark ? '#374151' : '#E5E7EB',
                fontSize: '0.875rem', fontWeight: 600,
                color: isDark ? '#D1D5DB' : '#374151',
              }}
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
              { icon: <User size={15} />, label: 'My Profile', action: () => { navigate('/profile'); handleUserClose(); } },
              { icon: <Settings size={15} />, label: 'Settings', action: () => { navigate('/settings'); handleUserClose(); } },
            ].map(({ icon, label, action }) => (
              <ListItemButton
                key={label}
                onClick={action}
                sx={{
                  borderRadius: '6px', gap: 1.5, py: 0.75,
                  color: isDark ? '#9CA3AF' : '#6B7280',
                  '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', color: isDark ? '#E2E8F0' : '#111827' },
                }}
              >
                {icon}
                <Typography sx={{ fontSize: '0.8125rem', fontWeight: 400 }}>{label}</Typography>
              </ListItemButton>
            ))}
          </List>

          <Divider sx={{ borderColor }} />

          <Box sx={{ p: 0.75 }}>
            <ListItemButton
              onClick={handleLogout}
              sx={{
                borderRadius: '6px', gap: 1.5, py: 0.75,
                color: '#EF4444',
                '&:hover': { bgcolor: 'rgba(239,68,68,0.06)' },
              }}
            >
              <LogOut size={15} />
              <Typography sx={{ fontSize: '0.8125rem', fontWeight: 500, color: '#EF4444' }}>Sign Out</Typography>
            </ListItemButton>
          </Box>
        </Popover>
      </Box>
    </Box>
  );
}
