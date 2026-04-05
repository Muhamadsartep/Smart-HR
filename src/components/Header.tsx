import React, { useState } from 'react';
import {
  Box, Typography, TextField, InputAdornment, IconButton, Badge,
  Avatar, Popover, List, ListItem, ListItemText, ListItemAvatar,
  Divider, Button, ListItemButton, Chip, Tooltip
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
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
  SUPER_ADMIN: { label: 'Super Admin',  color: '#818CF8', bg: 'rgba(129,140,248,0.12)' },
  HR_MANAGER:  { label: 'HR Manager',   color: '#10B981', bg: 'rgba(16,185,129,0.12)'  },
  DEPT_HEAD:   { label: 'Dept Head',    color: '#F59E0B', bg: 'rgba(245,158,11,0.12)'  },
  STAFF:       { label: 'Staff',        color: '#64748B', bg: 'rgba(100,116,139,0.12)' },
  ACCOUNTING:  { label: 'Accounting',   color: '#F97316', bg: 'rgba(249,115,22,0.12)'  },
};

export default function Header({ onMenuClick }: HeaderProps) {
  const { mode, toggleTheme } = useThemeMode();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const { user, logout } = useAuth();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [userAnchorEl, setUserAnchorEl] = useState<HTMLElement | null>(null);
  const navigate = useNavigate();
  const { t } = useLanguage();
  const theme = useTheme();
  const isDark = mode === 'dark';
  const accent = theme.palette.primary.main;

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

  const roleInfo = ROLE_LABELS[user?.role ?? ''] ?? ROLE_LABELS.STAFF;
  const initials = user?.name ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';

  const borderColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)';

  const popoverPaperSx = {
    borderRadius: '16px',
    boxShadow: isDark
      ? '0 20px 60px rgba(0,0,0,0.5), 0 4px 16px rgba(0,0,0,0.4)'
      : '0 20px 60px rgba(15,23,42,0.1), 0 4px 16px rgba(15,23,42,0.06)',
    background: isDark ? 'rgba(9,12,23,0.98)' : '#FFFFFF',
    border: `1px solid ${borderColor}`,
  };

  const iconButtonSx = {
    color: 'text.secondary',
    borderRadius: '10px',
    width: 38,
    height: 38,
    transition: 'all 0.2s ease',
    '&:hover': {
      bgcolor: isDark ? 'rgba(255,255,255,0.07)' : '#F1F5F9',
      color: isDark ? '#F1F5F9' : '#0F172A',
    },
  };

  return (
    <Box
      sx={{
        height: 68,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        px: { xs: 2, md: 4 },
        position: 'sticky',
        top: 0,
        zIndex: 10,
        background: isDark
          ? 'rgba(9,12,23,0.95)'
          : 'rgba(255,255,255,0.95)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        borderBottom: `1px solid ${borderColor}`,
        boxShadow: isDark
          ? '0 1px 0 rgba(255,255,255,0.04)'
          : '0 1px 0 rgba(15,23,42,0.06), 0 4px 20px rgba(15,23,42,0.03)',
      }}>

      {/* ── Left: search + mobile menu ──────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1, maxWidth: { xs: 'none', md: 400 } }}>
        <IconButton
          onClick={onMenuClick}
          sx={{ display: { xs: 'flex', md: 'none' }, ...iconButtonSx }}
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
              borderRadius: '12px',
              bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F4F7FE',
              border: `1px solid ${borderColor}`,
              height: 38,
              '& fieldset': { border: 'none' },
              '&:hover': {
                bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#EEF2FD',
                border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)'}`,
              },
              '&.Mui-focused': {
                bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#fff',
                boxShadow: `0 0 0 3px ${accent}18`,
                border: `1px solid ${accent}`,
              },
            },
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={15} color={isDark ? '#475569' : '#94A3B8'} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end" sx={{ display: { xs: 'none', lg: 'flex' } }}>
                <Box sx={{
                  bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0',
                  px: 0.9,
                  py: 0.2,
                  borderRadius: '6px',
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  color: isDark ? '#475569' : '#94A3B8',
                  letterSpacing: '0.02em',
                }}>
                  ⌘K
                </Box>
              </InputAdornment>
            ),
          }}
        />

        <Typography variant="h6" sx={{ display: { xs: 'block', sm: 'none' }, fontWeight: 800, color: 'text.primary', fontSize: '1rem' }}>
          GMC
        </Typography>
      </Box>

      {/* ── Right: actions + user ────────────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        <InstallAppButton />

        <Tooltip title={isDark ? 'Light mode' : 'Dark mode'} arrow>
          <IconButton size="small" onClick={toggleTheme} sx={iconButtonSx}>
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </IconButton>
        </Tooltip>

        <Tooltip title={t('notifications')} arrow>
          <IconButton size="small" onClick={handleBellClick} sx={iconButtonSx}>
            <Badge
              badgeContent={unreadCount}
              color="error"
              max={99}
              sx={{ '& .MuiBadge-badge': { fontSize: '0.6rem', minWidth: 16, height: 16, fontWeight: 700 } }}
            >
              <Bell size={18} />
            </Badge>
          </IconButton>
        </Tooltip>

        {/* Notification Popover */}
        <Popover
          open={bellOpen}
          anchorEl={anchorEl}
          onClose={handleBellClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{ sx: { ...popoverPaperSx, width: 360, maxHeight: 500, mt: 1.5 } }}
        >
          <Box sx={{
            px: 2.5, py: 2,
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            borderBottom: `1px solid ${borderColor}`,
          }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.9rem', color: isDark ? '#F8FAFC' : '#0F172A' }}>
              {t('notifications')}
            </Typography>
            {unreadCount > 0 && (
              <Button size="small" onClick={markAllAsRead} sx={{ fontSize: '0.72rem', color: accent, fontWeight: 600 }}>
                {t('markAllAsRead')}
              </Button>
            )}
          </Box>

          <List sx={{ p: 0 }}>
            {notifications.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center' }}>
                <Box sx={{
                  width: 48, height: 48, borderRadius: '14px',
                  bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F4F7FE',
                  border: `1px solid ${borderColor}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  mx: 'auto', mb: 2,
                }}>
                  <Bell size={20} color={isDark ? '#334155' : '#CBD5E1'} />
                </Box>
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: isDark ? '#475569' : '#94A3B8' }}>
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
                        sx={{ color: '#94A3B8', '&:hover': { color: '#EF4444', bgcolor: 'rgba(239,68,68,0.08)' }, borderRadius: '8px' }}>
                        <X size={13} />
                      </IconButton>
                    }
                    disablePadding
                  >
                    <ListItemButton
                      onClick={() => handleNotificationClick(notif.id, notif.link)}
                      sx={{
                        px: 2.5, py: 1.5,
                        background: notif.read ? 'transparent' : (isDark ? `${accent}08` : `${accent}06`),
                        borderRight: notif.read ? '3px solid transparent' : `3px solid ${accent}`,
                        '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC' },
                      }}
                    >
                      <ListItemAvatar sx={{ minWidth: 44 }}>
                        <Box sx={{
                          width: 34, height: 34, borderRadius: '10px',
                          bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F4F7FE',
                          border: `1px solid ${borderColor}`,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {getIcon(notif.type)}
                        </Box>
                      </ListItemAvatar>
                      <ListItemText
                        primary={
                          <Typography sx={{ fontSize: '0.81rem', fontWeight: notif.read ? 500 : 700, color: isDark ? '#E2E8F0' : '#0F172A', mb: 0.25 }}>
                            {notif.title}
                          </Typography>
                        }
                        secondary={
                          <React.Fragment>
                            <Typography component="span" sx={{ display: 'block', fontSize: '0.75rem', color: isDark ? '#64748B' : '#94A3B8', mb: 0.5 }}>
                              {notif.message}
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#94A3B8' }}>
                              <Clock size={11} />
                              <Typography sx={{ fontSize: '0.7rem', color: '#94A3B8' }}>
                                {formatDistanceToNow(notif.timestamp, { addSuffix: true })}
                              </Typography>
                            </Box>
                          </React.Fragment>
                        }
                      />
                    </ListItemButton>
                  </ListItem>
                  <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} />
                </React.Fragment>
              ))
            )}
          </List>
        </Popover>

        <Tooltip title="Settings" arrow>
          <IconButton size="small" sx={iconButtonSx} onClick={() => navigate('/settings')}>
            <Settings size={18} />
          </IconButton>
        </Tooltip>

        {/* ── Divider ───────────────────────────────────────── */}
        <Box sx={{ width: 1, height: 28, bgcolor: borderColor, mx: 0.5 }} />

        {/* ── User profile button ───────────────────────────── */}
        <Box
          onClick={handleUserClick}
          sx={{
            display: 'flex', alignItems: 'center', gap: 1,
            px: 1.25, py: 0.75,
            borderRadius: '12px',
            cursor: 'pointer',
            border: `1px solid ${userOpen
              ? (isDark ? 'rgba(255,255,255,0.15)' : `${accent}30`)
              : borderColor
            }`,
            bgcolor: userOpen
              ? (isDark ? 'rgba(255,255,255,0.08)' : `${accent}08`)
              : (isDark ? 'rgba(255,255,255,0.03)' : 'transparent'),
            transition: 'all 0.2s ease',
            '&:hover': {
              bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F4F7FE',
              borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
            },
          }}
        >
          <Avatar
            src={user?.avatar || undefined}
            sx={{
              width: 30, height: 30,
              bgcolor: accent,
              fontSize: '0.72rem',
              fontWeight: 800,
              border: `2px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.9)'}`,
              boxShadow: `0 0 0 1px ${accent}40`,
            }}
          >
            {!user?.avatar && initials}
          </Avatar>
          <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.78rem', lineHeight: 1.2, color: isDark ? '#E2E8F0' : '#0F172A' }}>
              {user?.name?.split(' ')[0] ?? 'User'}
            </Typography>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 600, color: roleInfo.color }}>
              {roleInfo.label}
            </Typography>
          </Box>
          <ChevronDown
            size={13}
            style={{
              color: '#94A3B8',
              flexShrink: 0,
              transform: userOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.2s ease',
            }}
          />
        </Box>

        {/* ── User profile popover ──────────────────────────── */}
        <Popover
          open={userOpen}
          anchorEl={userAnchorEl}
          onClose={handleUserClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{ sx: { ...popoverPaperSx, width: 280, mt: 1.5, overflow: 'hidden' } }}
        >
          {/* Header */}
          <Box sx={{
            p: 2.5,
            background: isDark
              ? 'rgba(30,41,59,0.5)'
              : `linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)`,
            display: 'flex', alignItems: 'center', gap: 2,
            borderBottom: `1px solid ${borderColor}`,
          }}>
            <Avatar
              src={user?.avatar || undefined}
              sx={{
                width: 46, height: 46,
                bgcolor: accent,
                fontSize: '1rem', fontWeight: 800,
                border: `2.5px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,1)'}`,
                boxShadow: `0 4px 12px ${accent}30`,
              }}
            >
              {!user?.avatar && initials}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: isDark ? '#F8FAFC' : '#0F172A', mb: 0.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.name ?? 'Unknown User'}
              </Typography>
              <Typography sx={{ fontSize: '0.72rem', color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', mb: 0.6 }}>
                {user?.email}
              </Typography>
              <Chip
                label={roleInfo.label}
                size="small"
                sx={{
                  height: 20, fontSize: '0.63rem', fontWeight: 700, borderRadius: 99,
                  bgcolor: roleInfo.bg, color: roleInfo.color,
                  border: `1px solid ${roleInfo.color}28`,
                }}
              />
            </Box>
          </Box>

          {/* Menu */}
          <List sx={{ p: 1 }}>
            {[
              { icon: <User size={15} />, label: 'My Profile', action: () => { navigate('/profile'); handleUserClose(); } },
              { icon: <Settings size={15} />, label: 'Settings', action: () => { navigate('/settings'); handleUserClose(); } },
            ].map(({ icon, label, action }) => (
              <ListItemButton
                key={label}
                onClick={action}
                sx={{
                  borderRadius: '10px', gap: 1.5, py: 0.9, mb: 0.25,
                  color: isDark ? '#64748B' : '#64748B',
                  transition: 'all 0.2s',
                  '&:hover': {
                    bgcolor: `${accent}0A`,
                    color: accent,
                  },
                }}
              >
                {icon}
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 500 }}>{label}</Typography>
              </ListItemButton>
            ))}
          </List>

          <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)' }} />

          <Box sx={{ p: 1 }}>
            <ListItemButton
              onClick={handleLogout}
              sx={{
                borderRadius: '10px', gap: 1.5, py: 0.9,
                color: '#E11D48',
                transition: 'all 0.2s',
                '&:hover': { bgcolor: 'rgba(225,29,72,0.08)' },
              }}
            >
              <LogOut size={15} />
              <Typography sx={{ fontSize: '0.82rem', fontWeight: 600, color: '#E11D48' }}>Sign Out</Typography>
            </ListItemButton>
          </Box>
        </Popover>
      </Box>
    </Box>
  );
}
