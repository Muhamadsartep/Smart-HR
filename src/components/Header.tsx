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
  SUPER_ADMIN: { label: 'Super Admin',  color: '#818CF8', bg: 'rgba(129,140,248,0.1)' },
  HR_MANAGER:  { label: 'HR Manager',   color: '#34D399', bg: 'rgba(52,211,153,0.1)'  },
  DEPT_HEAD:   { label: 'Dept Head',    color: '#FBBF24', bg: 'rgba(251,191,36,0.1)'  },
  STAFF:       { label: 'Staff',        color: '#94A3B8', bg: 'rgba(148,163,184,0.1)' },
  ACCOUNTING:  { label: 'Accounting',   color: '#FB923C', bg: 'rgba(251,146,60,0.1)'  },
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

  const roleInfo = ROLE_LABELS[user?.role ?? ''] ?? ROLE_LABELS.STAFF;
  const initials = user?.name ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';

  // ── Shared glass popover style ─────────────────────────────────────
  const popoverPaperSx = {
    borderRadius: 3,
    boxShadow: isDark
      ? '0 16px 48px rgba(0,0,0,0.5), 0 4px 16px rgba(0,0,0,0.4)'
      : '0 16px 48px rgba(15,23,42,0.12), 0 4px 16px rgba(15,23,42,0.06)',
    background: isDark ? 'rgba(9,12,23,0.95)' : 'rgba(255,255,255,0.96)',
    backdropFilter: 'blur(20px)',
    border: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)'}`,
  };

  return (
    <Box
      className="glass-header"
      sx={{
        height: 72,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        px: { xs: 2, md: 3.5 },
        position: 'sticky',
        top: 0,
        zIndex: 10,
        background: isDark
          ? 'rgba(2,6,23,0.88)'
          : 'rgba(248,250,252,0.88)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
        borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)'}`,
        boxShadow: isDark
          ? '0 1px 3px rgba(0,0,0,0.3)'
          : '0 1px 3px rgba(15,23,42,0.04), 0 4px 16px rgba(15,23,42,0.04)',
      }}>
      {/* ── Left: search ────────────────────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, width: '100%', maxWidth: { xs: 'none', md: 380 } }}>
        <IconButton
          onClick={onMenuClick}
          sx={{ display: { xs: 'flex', md: 'none' }, color: 'text.secondary', borderRadius: 2 }}
        >
          <Menu size={22} />
        </IconButton>

        <TextField
          fullWidth
          placeholder={t('search')}
          size="small"
          sx={{
            display: { xs: 'none', sm: 'flex' },
            '& .MuiOutlinedInput-root': {
              borderRadius: '12px',
              bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
              border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.1)'}`,
              '& fieldset': { border: 'none' },
              '&:hover': {
                bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F8FAFC',
              },
              '&.Mui-focused': {
                bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#fff',
                boxShadow: '0 0 0 3px rgba(37,99,235,0.1)',
              },
            },
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={16} color={isDark ? '#475569' : '#94A3B8'} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end" sx={{ display: { xs: 'none', lg: 'flex' } }}>
                <Box sx={{
                  bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                  px: 0.9,
                  py: 0.2,
                  borderRadius: '6px',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  color: isDark ? '#475569' : '#94A3B8',
                  border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}`,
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
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <InstallAppButton />

        <Tooltip title={isDark ? 'Light mode' : 'Dark mode'} arrow>
          <IconButton
            size="small"
            onClick={toggleTheme}
            sx={{
              color: 'text.secondary',
              borderRadius: '10px',
              width: 36, height: 36,
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)' },
            }}
          >
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </IconButton>
        </Tooltip>

        <Tooltip title={t('notifications')} arrow>
          <IconButton
            size="small"
            onClick={handleBellClick}
            sx={{
              color: 'text.secondary',
              borderRadius: '10px',
              width: 36, height: 36,
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)' },
            }}
          >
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
          PaperProps={{ sx: { ...popoverPaperSx, width: 360, maxHeight: 500, mt: 1 } }}
        >
          <Box sx={{ px: 2.5, py: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)'}` }}>
            <Typography sx={{ fontWeight: 700, fontSize: '0.88rem', color: isDark ? '#F8FAFC' : '#0F172A' }}>
              {t('notifications')}
            </Typography>
            {unreadCount > 0 && (
              <Button size="small" onClick={markAllAsRead} sx={{ fontSize: '0.72rem', color: '#2563EB', fontWeight: 600 }}>
                {t('markAllAsRead')}
              </Button>
            )}
          </Box>

          <List sx={{ p: 0 }}>
            {notifications.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center' }}>
                <Box sx={{
                  width: 48, height: 48, borderRadius: '14px',
                  bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
                  border: `1px solid ${isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)'}`,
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
                      <IconButton edge="end" size="small" onClick={(e) => { e.stopPropagation(); clearNotification(notif.id); }} sx={{ color: '#94A3B8', '&:hover': { color: '#0F172A' } }}>
                        <X size={13} />
                      </IconButton>
                    }
                    disablePadding
                  >
                    <ListItemButton
                      onClick={() => handleNotificationClick(notif.id, notif.link)}
                      sx={{
                        px: 2.5, py: 1.5,
                        background: notif.read ? 'transparent' : (isDark ? 'rgba(37,99,235,0.05)' : 'rgba(37,99,235,0.03)'),
                        borderLeft: notif.read ? '3px solid transparent' : '3px solid #2563EB',
                        '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)' },
                      }}
                    >
                      <ListItemAvatar sx={{ minWidth: 40 }}>
                        <Box sx={{
                          width: 32, height: 32, borderRadius: '10px',
                          bgcolor: isDark ? 'rgba(255,255,255,0.06)' : '#F8FAFC',
                          border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)'}`,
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
                  <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)' }} />
                </React.Fragment>
              ))
            )}
          </List>
        </Popover>

        <Tooltip title="Settings" arrow>
          <IconButton
            size="small"
            sx={{
              color: 'text.secondary',
              borderRadius: '10px',
              width: 36, height: 36,
              '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)' },
            }}
          >
            <Settings size={18} />
          </IconButton>
        </Tooltip>

        {/* ── User profile button ───────────────────────────── */}
        <Box
          onClick={handleUserClick}
          sx={{
            display: 'flex', alignItems: 'center', gap: 1.25,
            ml: 0.5, pl: 1.25, pr: 1, py: 0.75,
            borderRadius: '12px',
            cursor: 'pointer',
            border: `1px solid ${userOpen
              ? (isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.2)')
              : (isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.1)')
            }`,
            bgcolor: userOpen
              ? (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.05)')
              : (isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.8)'),
            backdropFilter: 'blur(12px)',
            boxShadow: userOpen
              ? `0 0 0 3px ${isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.05)'}`
              : '0 1px 3px rgba(15,23,42,0.06)',
            transition: 'all 0.2s ease',
            '&:hover': {
              bgcolor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.05)',
              borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.16)',
            },
          }}
        >
          <Avatar
            src={user?.avatar || undefined}
            sx={{
              width: 30, height: 30,
              bgcolor: isDark ? '#1E293B' : '#0F172A',
              fontSize: '0.72rem',
              fontWeight: 800,
              border: `2px solid ${isDark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.9)'}`,
              boxShadow: '0 0 0 1px rgba(15,23,42,0.1)',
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
          PaperProps={{ sx: { ...popoverPaperSx, width: 280, mt: 1, overflow: 'hidden' } }}
        >
          {/* Header */}
          <Box sx={{
            p: 2.5,
            background: isDark
              ? 'linear-gradient(135deg, rgba(30,41,59,0.8) 0%, rgba(15,23,42,0.6) 100%)'
              : 'linear-gradient(135deg, rgba(248,250,252,1) 0%, rgba(241,245,249,1) 100%)',
            display: 'flex', alignItems: 'center', gap: 2,
            borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'}`,
          }}>
            <Avatar
              src={user?.avatar || undefined}
              sx={{
                width: 46, height: 46,
                bgcolor: isDark ? '#1E293B' : '#0F172A',
                fontSize: '1rem', fontWeight: 800,
                border: `2.5px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.9)'}`,
                boxShadow: '0 4px 12px rgba(15,23,42,0.15)',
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
                  height: 18, fontSize: '0.62rem', fontWeight: 700,
                  bgcolor: roleInfo.bg, color: roleInfo.color,
                  border: `1px solid ${roleInfo.color}30`,
                }}
              />
            </Box>
          </Box>

          {/* Menu */}
          <List sx={{ p: 1 }}>
            {[
              { icon: <User size={15} />, label: 'My Profile' },
              { icon: <Settings size={15} />, label: 'Settings' },
            ].map(({ icon, label }) => (
              <ListItemButton
                key={label}
                onClick={handleUserClose}
                sx={{
                  borderRadius: '10px', gap: 1.5, py: 0.9, mb: 0.25,
                  color: isDark ? '#64748B' : '#64748B',
                  '&:hover': {
                    bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)',
                    color: isDark ? '#E2E8F0' : '#0F172A',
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
