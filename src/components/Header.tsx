import React, { useState } from 'react';
import { Box, Typography, TextField, InputAdornment, IconButton, Badge, Avatar, Popover, List, ListItem, ListItemText, ListItemAvatar, Divider, Button, ListItemButton, Chip, Tooltip } from '@mui/material';
import { Search, Bell, Settings, HelpCircle, Menu, Sun, Moon, Info, AlertTriangle, CheckCircle, X, Clock, LogOut, User, ChevronDown } from 'lucide-react';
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
  SUPER_ADMIN:  { label: 'Super Admin',  color: '#818cf8', bg: 'rgba(129,140,248,0.12)' },
  HR_MANAGER:   { label: 'HR Manager',   color: '#34d399', bg: 'rgba(52,211,153,0.12)'  },
  DEPT_HEAD:    { label: 'Dept Head',    color: '#fbbf24', bg: 'rgba(251,191,36,0.12)'  },
  STAFF:        { label: 'Staff',        color: '#94a3b8', bg: 'rgba(148,163,184,0.12)' },
  ACCOUNTING:   { label: 'Accounting',   color: '#fb923c', bg: 'rgba(251,146,60,0.12)'  },
};

export default function Header({ onMenuClick }: HeaderProps) {
  const { mode, toggleTheme } = useThemeMode();
  const { notifications, unreadCount, markAsRead, markAllAsRead, clearNotification } = useNotifications();
  const { user, logout } = useAuth();
  const [anchorEl, setAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [userAnchorEl, setUserAnchorEl] = useState<HTMLElement | null>(null);
  const navigate = useNavigate();
  const { t } = useLanguage();

  const handleBellClick = (event: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(event.currentTarget);
  const handleBellClose = () => setAnchorEl(null);
  const handleUserClick = (event: React.MouseEvent<HTMLElement>) => setUserAnchorEl(event.currentTarget);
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
  const bellId = bellOpen ? 'notification-popover' : undefined;
  const userOpen = Boolean(userAnchorEl);

  const getIcon = (type: NotificationType) => {
    switch (type) {
      case 'info':    return <Info size={20} color="#3b82f6" />;
      case 'warning': return <AlertTriangle size={20} color="#f59e0b" />;
      case 'success': return <CheckCircle size={20} color="#10b981" />;
      case 'error':   return <AlertTriangle size={20} color="#ef4444" />;
      default:        return <Info size={20} />;
    }
  };

  const roleInfo = ROLE_LABELS[user?.role ?? ''] ?? ROLE_LABELS.STAFF;
  const initials = user?.name ? user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';

  return (
    <Box sx={{
      height: 80,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      px: { xs: 2, md: 4 },
      position: 'sticky',
      top: 0,
      zIndex: 10,
      background: mode === 'light' ? 'rgba(255, 255, 255, 0.6)' : 'rgba(24, 24, 27, 0.8)',
      backdropFilter: 'blur(24px)',
      WebkitBackdropFilter: 'blur(24px)',
      borderBottom: mode === 'light' ? '1px solid rgba(255, 255, 255, 0.8)' : '1px solid rgba(255, 255, 255, 0.05)',
    }}>
      {/* ── Left: search ────────────────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, width: '100%', maxWidth: { xs: 'none', md: 400 } }}>
        <IconButton onClick={onMenuClick} sx={{ display: { xs: 'flex', md: 'none' }, color: 'text.secondary' }}>
          <Menu size={24} />
        </IconButton>
        <TextField
          fullWidth
          placeholder={t('search')}
          sx={{ display: { xs: 'none', sm: 'flex' } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start"><Search size={18} color="#94a3b8" /></InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end" sx={{ display: { xs: 'none', md: 'flex' } }}>
                <Box sx={{ bgcolor: 'grey.100', px: 1, py: 0.2, borderRadius: 1, fontSize: 10, fontWeight: 700, color: 'text.secondary', border: '1px solid #e2e8f0' }}>⌘K</Box>
              </InputAdornment>
            ),
            sx: {
              borderRadius: 3,
              bgcolor: 'background.paper',
              '& .MuiOutlinedInput-notchedOutline': { borderColor: '#e2e8f0' },
              '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'primary.main' },
            },
          }}
        />
        <Typography variant="h6" sx={{ display: { xs: 'block', sm: 'none' }, fontWeight: 700, color: 'primary.main' }}>HCPA</Typography>
      </Box>

      {/* ── Right: icons + user card ─────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <InstallAppButton />

        <Tooltip title={mode === 'light' ? 'Dark mode' : 'Light mode'}>
          <IconButton size="small" onClick={toggleTheme} sx={{ color: 'text.secondary' }}>
            {mode === 'light' ? <Moon size={20} /> : <Sun size={20} />}
          </IconButton>
        </Tooltip>

        <Tooltip title="Notifications">
          <IconButton size="small" sx={{ color: 'text.secondary' }} onClick={handleBellClick}>
            <Badge badgeContent={unreadCount} color="error" max={99}>
              <Bell size={20} />
            </Badge>
          </IconButton>
        </Tooltip>

        {/* ── Notification Popover ─────────────────────── */}
        <Popover
          id={bellId}
          open={bellOpen}
          anchorEl={anchorEl}
          onClose={handleBellClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{
            sx: {
              width: 360, maxHeight: 500, mt: 1.5, borderRadius: 3,
              boxShadow: mode === 'light' ? '0px 4px 20px rgba(0,0,0,0.1)' : '0px 4px 20px rgba(0,0,0,0.4)',
              background: mode === 'light' ? 'rgba(255,255,255,0.9)' : 'rgba(15,23,42,0.9)',
              backdropFilter: 'blur(24px)',
            },
          }}
        >
          <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography variant="subtitle1" fontWeight={700}>{t('notifications')}</Typography>
            {unreadCount > 0 && (
              <Button size="small" onClick={markAllAsRead} sx={{ fontSize: 12 }}>{t('markAllAsRead')}</Button>
            )}
          </Box>
          <List sx={{ p: 0 }}>
            {notifications.length === 0 ? (
              <Box sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>
                <Bell size={40} style={{ opacity: 0.2, marginBottom: 8 }} />
                <Typography variant="body2">{t('noNotifications')}</Typography>
              </Box>
            ) : (
              notifications.map((notification) => (
                <React.Fragment key={notification.id}>
                  <ListItem
                    alignItems="flex-start"
                    secondaryAction={
                      <IconButton edge="end" size="small" onClick={(e) => { e.stopPropagation(); clearNotification(notification.id); }}>
                        <X size={14} />
                      </IconButton>
                    }
                    disablePadding
                  >
                    <ListItemButton
                      onClick={() => handleNotificationClick(notification.id, notification.link)}
                      sx={{
                        background: notification.read ? 'rgba(255,255,255,0)' : 'action.hover',
                        borderLeft: notification.read ? '3px solid rgba(255,255,255,0)' : '3px solid #3b82f6',
                      }}
                    >
                      <ListItemAvatar sx={{ minWidth: 40 }}>
                        <Box sx={{ width: 32, height: 32, borderRadius: '50%', bgcolor: 'background.paper', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 1 }}>
                          {getIcon(notification.type)}
                        </Box>
                      </ListItemAvatar>
                      <ListItemText
                        primary={<Typography variant="subtitle2" sx={{ fontWeight: notification.read ? 400 : 600 }}>{notification.title}</Typography>}
                        secondary={
                          <React.Fragment>
                            <Typography component="span" variant="body2" color="text.primary" sx={{ display: 'block', mb: 0.5, fontSize: 13 }}>
                              {notification.message}
                            </Typography>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
                              <Clock size={12} />
                              <Typography variant="caption">{formatDistanceToNow(notification.timestamp, { addSuffix: true })}</Typography>
                            </Box>
                          </React.Fragment>
                        }
                      />
                    </ListItemButton>
                  </ListItem>
                  <Divider component="li" />
                </React.Fragment>
              ))
            )}
          </List>
        </Popover>

        <Tooltip title="Settings">
          <IconButton size="small" sx={{ color: 'text.secondary' }}>
            <Settings size={20} />
          </IconButton>
        </Tooltip>

        {/* ── User Profile Button ──────────────────────── */}
        <Box
          onClick={handleUserClick}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            ml: 1,
            pl: 1.5,
            pr: 1,
            py: 0.75,
            borderRadius: 3,
            cursor: 'pointer',
            border: '1px solid',
            borderColor: userOpen ? 'primary.main' : 'divider',
            bgcolor: userOpen
              ? (mode === 'light' ? 'rgba(99,102,241,0.06)' : 'rgba(99,102,241,0.1)')
              : (mode === 'light' ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.04)'),
            transition: 'all 0.2s ease',
            '&:hover': {
              borderColor: 'primary.main',
              bgcolor: mode === 'light' ? 'rgba(99,102,241,0.06)' : 'rgba(99,102,241,0.1)',
            },
          }}
        >
          <Avatar
            src={user?.avatar || undefined}
            sx={{
              width: 34, height: 34,
              bgcolor: 'primary.main',
              fontSize: 13, fontWeight: 700,
              border: '2px solid',
              borderColor: 'primary.light',
            }}
          >
            {!user?.avatar && initials}
          </Avatar>
          <Box sx={{ display: { xs: 'none', sm: 'block' } }}>
            <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.2, fontSize: 13 }}>
              {user?.name?.split(' ')[0] ?? 'User'}
            </Typography>
            <Typography variant="caption" sx={{ color: roleInfo.color, fontWeight: 600, fontSize: 10 }}>
              {roleInfo.label}
            </Typography>
          </Box>
          <ChevronDown size={14} style={{ color: '#94a3b8', flexShrink: 0, transform: userOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
        </Box>

        {/* ── User Profile Popover ─────────────────────── */}
        <Popover
          open={userOpen}
          anchorEl={userAnchorEl}
          onClose={handleUserClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          PaperProps={{
            sx: {
              width: 280, mt: 1.5, borderRadius: 3, overflow: 'hidden',
              boxShadow: mode === 'light' ? '0px 8px 32px rgba(0,0,0,0.12)' : '0px 8px 32px rgba(0,0,0,0.5)',
              background: mode === 'light' ? 'rgba(255,255,255,0.95)' : 'rgba(15,23,42,0.95)',
              backdropFilter: 'blur(24px)',
              border: '1px solid',
              borderColor: mode === 'light' ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
            },
          }}
        >
          {/* Header section */}
          <Box sx={{
            p: 2.5,
            background: mode === 'light'
              ? 'linear-gradient(135deg, rgba(99,102,241,0.08) 0%, rgba(139,92,246,0.05) 100%)'
              : 'linear-gradient(135deg, rgba(99,102,241,0.15) 0%, rgba(139,92,246,0.1) 100%)',
            display: 'flex', alignItems: 'center', gap: 2,
          }}>
            <Avatar
              src={user?.avatar || undefined}
              sx={{
                width: 52, height: 52,
                bgcolor: 'primary.main',
                fontSize: 18, fontWeight: 700,
                border: '3px solid',
                borderColor: mode === 'light' ? 'white' : 'rgba(255,255,255,0.2)',
                boxShadow: '0 4px 12px rgba(99,102,241,0.3)',
              }}
            >
              {!user?.avatar && initials}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.name ?? 'Unknown User'}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', mb: 0.5 }}>
                {user?.email}
              </Typography>
              <Chip
                label={roleInfo.label}
                size="small"
                sx={{
                  height: 20, fontSize: '0.65rem', fontWeight: 700,
                  bgcolor: roleInfo.bg, color: roleInfo.color,
                  border: `1px solid ${roleInfo.color}30`,
                }}
              />
            </Box>
          </Box>

          <Divider />

          {/* Menu items */}
          <List sx={{ p: 1 }}>
            <ListItemButton
              sx={{ borderRadius: 2, gap: 1.5, py: 1, mb: 0.5, color: 'text.secondary', '&:hover': { color: 'text.primary', bgcolor: mode === 'light' ? 'grey.50' : 'rgba(255,255,255,0.05)' } }}
              onClick={() => { handleUserClose(); }}
            >
              <User size={16} />
              <Typography variant="body2" fontWeight={500}>My Profile</Typography>
            </ListItemButton>
            <ListItemButton
              sx={{ borderRadius: 2, gap: 1.5, py: 1, mb: 0.5, color: 'text.secondary', '&:hover': { color: 'text.primary', bgcolor: mode === 'light' ? 'grey.50' : 'rgba(255,255,255,0.05)' } }}
              onClick={() => { handleUserClose(); }}
            >
              <Settings size={16} />
              <Typography variant="body2" fontWeight={500}>Settings</Typography>
            </ListItemButton>
          </List>

          <Divider />

          {/* Logout */}
          <Box sx={{ p: 1 }}>
            <ListItemButton
              onClick={handleLogout}
              sx={{
                borderRadius: 2, gap: 1.5, py: 1,
                color: '#ef4444',
                '&:hover': { bgcolor: 'rgba(239,68,68,0.08)', color: '#ef4444' },
              }}
            >
              <LogOut size={16} />
              <Typography variant="body2" fontWeight={600}>Sign Out</Typography>
            </ListItemButton>
          </Box>
        </Popover>
      </Box>
    </Box>
  );
}
