import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box, Typography, Button, Paper, Avatar, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Select, FormControl, InputLabel,
  Skeleton, Divider, Alert, Snackbar, InputAdornment,
  Stack, Tooltip, IconButton,
} from '@mui/material';
import { Megaphone, Plus, Globe, Building2, Clock, Search, X, ShieldCheck, User, Trash2, CheckCheck } from 'lucide-react';
import { formatDistanceToNow, format, isToday, isYesterday, isThisWeek } from 'date-fns';
import { announcementsApi, departmentsApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { useNotifications } from '../contexts/NotificationContext';
import AnimatedState from '../components/AnimatedState';
import emptyImg  from '@assets/empty.png';
import searchImg from '@assets/search.png';

const CAN_POST = ['SUPER_ADMIN', 'HR_MANAGER', 'ACCOUNTING'];

const ROLE_BADGE: Record<string, { label: string; color: string; bg: string; border: string }> = {
  SUPER_ADMIN: { label: 'Super Admin',       color: '#6366F1', bg: 'rgba(99,102,241,0.08)',   border: 'rgba(99,102,241,0.2)'  },
  HR_MANAGER:  { label: 'HR Manager',        color: '#0EA5E9', bg: 'rgba(14,165,233,0.08)',   border: 'rgba(14,165,233,0.2)'  },
  DEPT_HEAD:   { label: 'Department Head',   color: '#F59E0B', bg: 'rgba(245,158,11,0.08)',   border: 'rgba(245,158,11,0.2)'  },
  ACCOUNTING:  { label: 'Accounting',        color: '#F97316', bg: 'rgba(249,115,22,0.08)',   border: 'rgba(249,115,22,0.2)'  },
  STAFF:       { label: 'Staff',             color: '#64748B', bg: 'rgba(100,116,139,0.08)',  border: 'rgba(100,116,139,0.2)' },
};

interface Announcement {
  id: string;
  title: string;
  content: string;
  imageUrl?: string | null;
  createdAt: string;
  sender: { firstName: string; lastName: string; jobTitle: string; role: string; avatar?: string };
  targetDepartment: { id?: string; name: string } | null;
  isRead?: boolean;
}

function groupByDate(items: Announcement[]) {
  const groups: { label: string; items: Announcement[] }[] = [];
  const seen = new Map<string, Announcement[]>();

  items.forEach(item => {
    const d = new Date(item.createdAt);
    let label: string;
    if (isToday(d))     label = 'Today';
    else if (isYesterday(d)) label = 'Yesterday';
    else if (isThisWeek(d))  label = 'This Week';
    else                      label = format(d, 'MMMM yyyy');

    if (!seen.has(label)) { seen.set(label, []); groups.push({ label, items: seen.get(label)! }); }
    seen.get(label)!.push(item);
  });
  return groups;
}

// ── Illustrated empty state ───────────────────────────────────────────────
function EmptyState({ hasFilters, canPost, onClear }: { hasFilters: boolean; canPost: boolean; onClear: () => void }) {
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';

  return (
    <Box sx={{
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      py: { xs: 8, md: 10 }, px: 3, textAlign: 'center',
      bgcolor: isDark ? '#1E293B' : '#FFFFFF',
      borderRadius: '20px',
      border: '1px dashed',
      borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)',
    }}>
      <Box sx={{
        width: 80, height: 80, mb: 3,
        borderRadius: '24px',
        background: isDark ? 'rgba(56, 189, 248, 0.1)' : 'rgba(14, 165, 233, 0.08)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: isDark ? '0 0 30px rgba(56,189,248,0.05)' : '0 0 30px rgba(14,165,233,0.1)',
        transform: 'rotate(-5deg)',
      }}>
        {hasFilters ? (
          <Search size={36} color={isDark ? '#38BDF8' : '#0EA5E9'} />
        ) : (
          <Megaphone size={36} color={isDark ? '#38BDF8' : '#0EA5E9'} />
        )}
      </Box>
      <Typography sx={{ fontWeight: 800, fontSize: '1.25rem', color: isDark ? '#F8FAFC' : '#0F172A', mb: 1.5 }}>
        {hasFilters ? 'هیچ ئەنجامێک نەدۆزرایەوە' : 'هیچ ئاگادارییەک بوونی نییە'}
      </Typography>
      <Typography sx={{ fontSize: '0.9rem', color: isDark ? '#94A3B8' : '#64748B', maxWidth: 450, lineHeight: 1.8 }}>
        {hasFilters
          ? "تکایە گەڕانەکەت بگۆڕە یان فلتەرەکان لابدە بۆ بینینی ئاگادارییەکان."
          : canPost
            ? "هیچ ئاگادارییەک تا ئێستا نەنووسراوە، لێرەدا دەتوانیت یەکەم ئاگاداری بۆ تیپەکەت بڵاوبکەیتەوە."
            : "هیچ ئاگادارییەک نییە، چاوەڕێی نوێکارییەکانی بەڕێوەبەرایەتی بە."}
      </Typography>
      {hasFilters && (
        <Button
          onClick={onClear}
          variant="outlined"
          sx={{
            mt: 3.5, borderRadius: '12px', fontWeight: 700, px: 4, py: 1,
            color: '#0EA5E9', borderColor: 'rgba(14,165,233,0.3)',
            '&:hover': { bgcolor: 'rgba(14,165,233,0.08)', borderColor: '#0EA5E9' }
          }}
        >
          لابردنی فلتەرەکان
        </Button>
      )}
    </Box>
  );
}

export default function Announcements() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const {
    isAnnouncementRead,
    markAnnouncementAsRead,
    markAllAnnouncementsAsRead,
    refreshAnnouncements,
  } = useNotifications();

  const isDark = mode === 'dark';
  const canPost = CAN_POST.includes(user?.role ?? '');
  const canDelete = ['SUPER_ADMIN', 'HR_MANAGER'].includes(user?.role ?? '');

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [departments, setDepartments]     = useState<any[]>([]);
  const [loading, setLoading]             = useState(true);
  const [modalOpen, setModalOpen]         = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [annToDelete, setAnnToDelete]     = useState<string | null>(null);
  const [saving, setSaving]               = useState(false);
  const [snack, setSnack] = useState<{ open: boolean; msg: string; sev: 'success' | 'error' }>({ open: false, msg: '', sev: 'success' });
  const [form, setForm] = useState({ title: '', content: '', targetDepartmentId: '' });
  const [imageFile, setImageFile]   = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch]                 = useState('');
  const [filterDept, setFilterDept]         = useState('');
  const [filterDate, setFilterDate]         = useState(''); // DEFAULT TO EMPTY (ALL DATES)!
  const [filterReadStatus, setFilterReadStatus] = useState(''); // DEFAULT TO EMPTY (ALL)!

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qParams = {
        search: search.trim() || undefined,
        department: filterDept || undefined,
        date: filterDate || undefined,
        readStatus: filterReadStatus || undefined,
      };
      const data = await announcementsApi.getAll(qParams);
      setAnnouncements(data);
    } catch { /* silent */ }
    setLoading(false);
  }, [search, filterDept, filterDate, filterReadStatus]);

  useEffect(() => {
    departmentsApi.getAll().then(setDepartments).catch(() => {});
  }, []);

  // Debounced API fetch when filters change
  useEffect(() => {
    const timer = setTimeout(() => {
      load();
    }, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const resetModal = () => {
    setForm({ title: '', content: '', targetDepartmentId: '' });
    setImageFile(null);
    setImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const handlePost = async () => {
    if (!form.title.trim() || !form.content.trim()) return;
    setSaving(true);
    try {
      const newAnn = await announcementsApi.create({
        title: form.title.trim(),
        content: form.content.trim(),
        targetDepartmentId: form.targetDepartmentId || null,
        image: imageFile,
      });
      setModalOpen(false);
      resetModal();
      setSnack({ open: true, msg: t('messageSent'), sev: 'success' });
      setAnnouncements(prev => [newAnn, ...prev]);
      refreshAnnouncements();
    } catch {
      setSnack({ open: true, msg: 'Failed to post announcement.', sev: 'error' });
    }
    setSaving(false);
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setImageFile(file);
    setImagePreview(file ? URL.createObjectURL(file) : null);
  };

  const handleDeleteClick = (id: string) => {
    setAnnToDelete(id);
    setDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!annToDelete) return;
    try {
      await announcementsApi.delete(annToDelete);
      setSnack({ open: true, msg: 'سڕایەوە', sev: 'success' });
      setAnnouncements(prev => prev.filter(a => a.id !== annToDelete));
      refreshAnnouncements();
    } catch {
      setSnack({ open: true, msg: 'سڕینەوە سەرنەکەوت', sev: 'error' });
    }
    setDeleteModalOpen(false);
    setAnnToDelete(null);
  };

  const clearFilters = () => {
    setSearch('');
    setFilterDept('');
    setFilterDate('');
    setFilterReadStatus('');
  };
  const hasFilters = !!(search || filterDept || filterDate || filterReadStatus);

  const handleMarkAsRead = (id: string) => {
    markAnnouncementAsRead(id);
    setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, isRead: true } : a));
  };

  const handleMarkAllRead = () => {
    markAllAnnouncementsAsRead();
    setAnnouncements(prev => prev.map(a => ({ ...a, isRead: true })));
    setSnack({ open: true, msg: 'هەموو ئاگادارییەکان وەک خوێندراوە دیاریکران', sev: 'success' });
  };

  // Synchronized unread count for banner button
  const unreadCount = useMemo(() => {
    return announcements.filter(a => !(isAnnouncementRead(a.id) || a.isRead)).length;
  }, [announcements, isAnnouncementRead]);

  // Client-side quick filter safety in case API takes a moment
  const filtered = useMemo(() => announcements.filter(ann => {
    const isRead = isAnnouncementRead(ann.id) || !!ann.isRead;
    if (filterReadStatus === 'read' && !isRead) return false;
    if (filterReadStatus === 'unread' && isRead) return false;
    return true;
  }), [announcements, isAnnouncementRead, filterReadStatus]);

  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  return (
    <Box sx={{ p: { xs: 0, md: 0 }, maxWidth: 860, mx: 'auto' }}>

      {/* ── Page header ─────────────────────────────────────────────── */}
      <Box sx={{ mb: 3.5, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.35rem', letterSpacing: '-0.03em', color: isDark ? '#F8FAFC' : '#0F172A', mb: 0.25 }}>
            {t('announcements')}
          </Typography>
          <Typography sx={{ fontSize: '0.82rem', color: 'text.secondary', fontWeight: 500 }}>
            {!loading && (
              <>
                {filtered.length} {filtered.length === 1 ? 'ئاگاداری' : 'ئاگاداری'}
                {unreadCount > 0 && ` · ${unreadCount} نەخوێندراوە`}
              </>
            )}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {unreadCount > 0 && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<CheckCheck size={14} />}
              onClick={handleMarkAllRead}
              sx={{
                borderRadius: '10px',
                fontWeight: 700,
                fontSize: '0.78rem',
                px: 1.75,
                py: 0.75,
                color: '#6366F1',
                borderColor: 'rgba(99,102,241,0.3)',
                '&:hover': { bgcolor: 'rgba(99,102,241,0.08)', borderColor: '#6366F1' },
              }}
            >
              هەموو بخوێنەوە ({unreadCount})
            </Button>
          )}

          <Tooltip title={t('immutableRecord')}>
            <Chip
              icon={<ShieldCheck size={12} />}
              label={t('readOnly')}
              size="small"
              sx={{
                fontSize: '0.7rem', fontWeight: 700, height: 26,
                bgcolor: isDark ? 'rgba(16,185,129,0.08)' : 'rgba(16,185,129,0.08)',
                color: '#10B981',
                border: '1px solid rgba(16,185,129,0.2)',
              }}
            />
          </Tooltip>

          {canPost && (
            <Button
              variant="contained"
              size="small"
              startIcon={<Plus size={15} />}
              onClick={() => { resetModal(); setModalOpen(true); }}
              sx={{
                borderRadius: '10px',
                fontWeight: 700,
                fontSize: '0.8rem',
                px: 2,
                py: 0.85,
                background: 'linear-gradient(145deg, #1E293B 0%, #0F172A 100%)',
                boxShadow: '0 2px 8px rgba(15,23,42,0.2)',
                '&:hover': {
                  background: 'linear-gradient(145deg, #334155 0%, #1E293B 100%)',
                  boxShadow: '0 4px 16px rgba(15,23,42,0.3)',
                  transform: 'translateY(-1px)',
                },
              }}
            >
              {t('newAnnouncement')}
            </Button>
          )}
        </Box>
      </Box>

      {/* ── Filter bar ──────────────────────────────────────────────── */}
      <Paper elevation={1} sx={{ mb: 3.5, p: 1.75 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems="center">
          <TextField
            size="small"
            fullWidth
            placeholder={t('searchAnnouncements')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Search size={15} color="#64748B" /></InputAdornment>,
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearch('')} sx={{ color: 'text.secondary', '&:hover': { color: 'text.primary' } }}>
                    <X size={13} />
                  </IconButton>
                </InputAdornment>
              ) : null,
              sx: { borderRadius: '10px', fontSize: '0.82rem' },
            }}
          />

          <FormControl size="small" sx={{ minWidth: 165, flexShrink: 0 }}>
            <InputLabel sx={{ fontSize: '0.82rem' }}>{t('filterByDepartment')}</InputLabel>
            <Select
              value={filterDept}
              label={t('filterByDepartment')}
              onChange={e => setFilterDept(e.target.value)}
              sx={{ borderRadius: '10px', fontSize: '0.82rem' }}
            >
              <MenuItem value="">{t('allDepartments')}</MenuItem>
              <MenuItem value="broadcast">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Globe size={13} /> {t('broadcastAll')}
                </Box>
              </MenuItem>
              {departments.map((d: any) => (
                <MenuItem key={d.id} value={d.id}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <Building2 size={13} /> {d.name}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 140, flexShrink: 0 }}>
            <InputLabel sx={{ fontSize: '0.82rem', fontFamily: 'inherit' }}>کات</InputLabel>
            <Select
              value={filterDate}
              label="کات"
              onChange={e => setFilterDate(e.target.value)}
              sx={{ 
                borderRadius: '10px', 
                fontSize: '0.85rem', 
                fontFamily: 'inherit',
                '& .MuiOutlinedInput-notchedOutline': { borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)' },
                '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#0EA5E9' },
                '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#0EA5E9' }
              }}
            >
              <MenuItem value="" sx={{ fontSize: '0.85rem' }}>هەموو کاتەکان</MenuItem>
              <MenuItem value="today" sx={{ fontSize: '0.85rem' }}>ڕۆژی ئەمڕۆ</MenuItem>
              <MenuItem value="yesterday" sx={{ fontSize: '0.85rem' }}>دوێنێ</MenuItem>
              <MenuItem value="week" sx={{ fontSize: '0.85rem' }}>ئەم هەفتەیە</MenuItem>
              <MenuItem value="month" sx={{ fontSize: '0.85rem' }}>ئەم مانگە</MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 140, flexShrink: 0 }}>
            <InputLabel sx={{ fontSize: '0.82rem', fontFamily: 'inherit' }}>دۆخی خوێندنەوە</InputLabel>
            <Select
              value={filterReadStatus}
              label="دۆخی خوێندنەوە"
              onChange={e => setFilterReadStatus(e.target.value)}
              sx={{ 
                borderRadius: '10px', 
                fontSize: '0.85rem', 
                fontFamily: 'inherit',
                '& .MuiOutlinedInput-notchedOutline': { borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)' },
                '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#0EA5E9' },
                '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#0EA5E9' }
              }}
            >
              <MenuItem value="" sx={{ fontSize: '0.85rem' }}>هەموو</MenuItem>
              <MenuItem value="unread" sx={{ fontSize: '0.85rem' }}>نەخوێندراوە</MenuItem>
              <MenuItem value="read" sx={{ fontSize: '0.85rem' }}>خوێندراوە</MenuItem>
            </Select>
          </FormControl>

          {hasFilters && (
            <Tooltip title={t('clearFilters')}>
              <IconButton
                size="small"
                onClick={clearFilters}
                sx={{
                  flexShrink: 0, borderRadius: '10px', width: 34, height: 34,
                  color: '#E11D48',
                  bgcolor: 'rgba(225,29,72,0.06)',
                  border: '1px solid rgba(225,29,72,0.15)',
                  '&:hover': { bgcolor: 'rgba(225,29,72,0.1)' },
                }}
              >
                <X size={16} />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      </Paper>

      {/* ── Feed ─────────────────────────────────────────────────────── */}
      {loading ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[1, 2, 3].map(i => (
            <Skeleton key={i} variant="rounded" height={160} sx={{ borderRadius: '16px', bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} />
          ))}
        </Box>
      ) : filtered.length === 0 ? (
        <Paper elevation={1}>
          <EmptyState hasFilters={hasFilters} canPost={canPost} onClear={clearFilters} />
        </Paper>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {groups.map(group => (
            <Box key={group.label}>
              {/* Date group header */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
                <Typography sx={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  color: 'text.secondary',
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}>
                  {group.label}
                </Typography>
                <Box sx={{ flex: 1, height: '1px', bgcolor: 'divider' }} />
              </Box>

              {/* Cards */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
                {group.items.map(ann => {
                  const isRead = isAnnouncementRead(ann.id) || !!ann.isRead;
                  const senderName = `${ann.sender.firstName} ${ann.sender.lastName}`;
                  const initials   = `${ann.sender.firstName[0]}${ann.sender.lastName[0]}`.toUpperCase();
                  const ago        = formatDistanceToNow(new Date(ann.createdAt), { addSuffix: true });
                  const roleMeta   = ROLE_BADGE[ann.sender.role] ?? ROLE_BADGE.STAFF;
                  const isGlobal   = ann.targetDepartment === null;

                  return (
                    <Paper
                      key={ann.id}
                      elevation={0}
                      onClick={() => handleMarkAsRead(ann.id)}
                      sx={{
                        borderRadius: '16px',
                        overflow: 'hidden',
                        border: '1px solid',
                        borderColor: !isRead
                          ? (isDark ? '#6366F1' : '#818CF8')
                          : (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)'),
                        bgcolor: isDark
                          ? (!isRead ? '#1A2035' : '#1E293B')
                          : (!isRead ? '#F8FAFF' : '#FFFFFF'),
                        boxShadow: isDark ? '0 4px 20px rgba(0,0,0,0.2)' : '0 10px 30px rgba(226,232,240,0.5)',
                        position: 'relative',
                        cursor: !isRead ? 'pointer' : 'default',
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        '&:hover': {
                          boxShadow: isDark ? '0 8px 30px rgba(0,0,0,0.3)' : '0 20px 40px rgba(226,232,240,0.8)',
                          transform: 'translateY(-3px)',
                        },
                      }}
                    >
                      {/* Top accent bar — better for RTL */}
                      <Box sx={{
                        height: 4,
                        width: '100%',
                        background: !isRead
                          ? 'linear-gradient(90deg, #6366F1 0%, #A855F7 100%)'
                          : isGlobal
                            ? 'linear-gradient(90deg, #0EA5E9 0%, #38BDF8 100%)'
                            : 'linear-gradient(90deg, #10B981 0%, #34D399 100%)',
                      }} />

                      <Box sx={{ p: { xs: 2.5, sm: 3.5 } }}>
                        {/* ── Sender row ──────────────────────────── */}
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 3 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Avatar
                              src={ann.sender.avatar || undefined}
                              sx={{
                                width: 44, height: 44,
                                fontSize: '0.9rem', fontWeight: 800,
                                bgcolor: roleMeta.bg,
                                color: roleMeta.color,
                                border: `2px solid ${roleMeta.border}`,
                                boxShadow: '0 2px 10px rgba(0,0,0,0.05)',
                              }}
                            >
                              {!ann.sender.avatar && initials}
                            </Avatar>
                            <Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.25 }}>
                                <Typography sx={{ fontWeight: 800, fontSize: '0.9rem', color: isDark ? '#F8FAFC' : '#0F172A' }}>
                                  {senderName}
                                </Typography>
                                <Chip
                                  label={roleMeta.label}
                                  size="small"
                                  sx={{
                                    height: 20, fontSize: '0.65rem', fontWeight: 700,
                                    bgcolor: roleMeta.bg, color: roleMeta.color,
                                    border: `1px solid ${roleMeta.border}`,
                                  }}
                                />
                              </Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
                                <User size={12} />
                                <Typography sx={{ fontSize: '0.75rem', fontWeight: 500, color: 'text.secondary' }}>
                                  {ann.sender.jobTitle}
                                </Typography>
                              </Box>
                            </Box>
                          </Box>

                          {/* Audience badge + unread badge + delete */}
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
                            {!isRead && (
                              <Tooltip title="کرتە بکە بۆ نیشانەکردن وەک خوێندراوە">
                                <Chip
                                  size="small"
                                  label="نوێ"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMarkAsRead(ann.id);
                                  }}
                                  sx={{
                                    cursor: 'pointer',
                                    height: 22,
                                    fontSize: '0.68rem',
                                    fontWeight: 800,
                                    bgcolor: isDark ? 'rgba(239, 68, 68, 0.2)' : 'rgba(239, 68, 68, 0.1)',
                                    color: '#EF4444',
                                    border: '1px solid rgba(239, 68, 68, 0.3)',
                                    '&:hover': {
                                      bgcolor: isDark ? 'rgba(239, 68, 68, 0.3)' : 'rgba(239, 68, 68, 0.2)',
                                    },
                                  }}
                                />
                              </Tooltip>
                            )}

                            <Chip
                              size="small"
                              icon={isGlobal
                                ? <Globe size={11} style={{ color: '#0EA5E9' }} />
                                : <Building2 size={11} style={{ color: '#10B981' }} />
                              }
                              label={isGlobal ? t('allStaff') : (ann.targetDepartment?.name || 'بەش')}
                              sx={{
                                fontSize: '0.68rem', fontWeight: 700, height: 22,
                                bgcolor: isGlobal ? 'rgba(14,165,233,0.08)' : 'rgba(16,185,129,0.08)',
                                color: isGlobal ? '#0EA5E9' : '#10B981',
                                border: `1px solid ${isGlobal ? 'rgba(14,165,233,0.2)' : 'rgba(16,185,129,0.2)'}`,
                              }}
                            />
                            {canDelete && (
                              <Tooltip title={t('deleteAnnouncement')}>
                                <IconButton
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteClick(ann.id);
                                  }}
                                  sx={{ color: 'text.disabled', '&:hover': { color: 'error.main' }, p: 0.5 }}
                                >
                                  <Trash2 size={14} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Box>
                        </Box>

                        {/* ── Content ─────────────────────────────── */}
                        <Box sx={{ mb: 2.5 }}>
                          <Typography sx={{
                            fontWeight: 800,
                            fontSize: '1.15rem',
                            letterSpacing: '-0.01em',
                            color: isDark ? '#F8FAFC' : '#0F172A',
                            mb: 1.5,
                            lineHeight: 1.4,
                          }}>
                            {ann.title}
                          </Typography>
                          <Typography sx={{
                            fontSize: '0.9rem',
                            color: isDark ? '#94A3B8' : '#475569',
                            lineHeight: 1.85,
                            whiteSpace: 'pre-wrap',
                          }}>
                            {ann.content}
                          </Typography>
                        </Box>

                        {/* ── Announcement image ───────────────── */}
                        {ann.imageUrl && (
                          <Box sx={{ mt: 3, mb: 1, overflow: 'hidden', borderRadius: '16px', border: '1px solid', borderColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }}>
                            <Box
                              component="img"
                              src={ann.imageUrl}
                              alt={ann.title}
                              sx={{
                                width: '100%',
                                maxHeight: 400,
                                objectFit: 'cover',
                                display: 'block',
                                transition: 'transform 0.5s ease',
                                '&:hover': { transform: 'scale(1.02)' }
                              }}
                            />
                          </Box>
                        )}

                        {/* ── Footer ──────────────────────────────── */}
                        <Box sx={{
                          mt: 3,
                          pt: 2,
                          borderTop: '1px solid', borderColor: 'divider',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          color: 'text.secondary',
                        }}>
                          <Clock size={14} style={{ color: '#94A3B8' }} />
                          <Typography sx={{ fontSize: '0.78rem', fontWeight: 500, color: 'text.secondary' }}>
                            {ago} &nbsp;•&nbsp; {format(new Date(ann.createdAt), 'dd MMM yyyy, HH:mm')}
                          </Typography>
                        </Box>
                      </Box>
                    </Paper>
                  );
                })}
              </Box>
            </Box>
          ))}
        </Box>
      )}

      {/* ── Compose dialog ──────────────────────────────────────────── */}
      <Dialog
        open={modalOpen}
        onClose={() => { setModalOpen(false); resetModal(); }}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '24px',
            background: isDark ? '#1E293B' : '#FFFFFF',
            border: '1px solid', borderColor: 'divider',
            boxShadow: isDark
              ? '0 24px 64px rgba(0,0,0,0.5)'
              : '0 24px 64px rgba(15,23,42,0.14)',
          },
        }}
      >
        <DialogTitle sx={{ pb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 36, height: 36, borderRadius: '10px',
            background: 'linear-gradient(145deg, #1E293B, #0F172A)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(15,23,42,0.2)',
          }}>
            <Megaphone size={17} color="#fff" />
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: isDark ? '#F8FAFC' : '#0F172A', letterSpacing: '-0.02em' }}>
              {t('newAnnouncement')}
            </Typography>
            <Typography sx={{ fontSize: '0.73rem', color: 'text.secondary', fontWeight: 500 }}>
              This will be permanently recorded
            </Typography>
          </Box>
        </DialogTitle>

        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2.5 }}>
            <TextField
              label={t('announcementTitle')}
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              fullWidth
              required
              inputProps={{ maxLength: 120 }}
              helperText={`${form.title.length} / 120`}
            />

            <FormControl fullWidth size="small">
              <InputLabel>{t('targetAudience')}</InputLabel>
              <Select
                value={form.targetDepartmentId}
                label={t('targetAudience')}
                onChange={e => setForm(f => ({ ...f, targetDepartmentId: e.target.value }))}
              >
                <MenuItem value="">
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Globe size={14} /> {t('broadcastAll')}
                  </Box>
                </MenuItem>
                {departments.map(dep => (
                  <MenuItem key={dep.id} value={dep.id}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Building2 size={14} /> {dep.name}
                    </Box>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              label={t('announcementContent')}
              value={form.content}
              onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
              fullWidth
              required
              multiline
              rows={5}
              placeholder={t('announcementContent')}
            />

            {/* ── Image upload ── */}
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 1, color: isDark ? '#CBD5E1' : '#374151', fontSize: '0.83rem' }}>
                بارکردنی وێنە (ئارەزوومەندانە)
              </Typography>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleImageChange}
              />
              <Box
                onClick={() => imageInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer overflow-hidden transition-colors ${imagePreview ? 'border-emerald-500' : 'border-gray-200 dark:border-gray-700 hover:border-emerald-500'}`}
              >
                {imagePreview ? (
                  <Box sx={{ position: 'relative' }}>
                    <Box
                      component="img"
                      src={imagePreview}
                      alt="Preview"
                      sx={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block', borderRadius: '12px' }}
                    />
                    <Button
                      size="small"
                      onClick={e => { e.stopPropagation(); setImageFile(null); setImagePreview(null); if (imageInputRef.current) imageInputRef.current.value = ''; }}
                      sx={{
                        position: 'absolute', top: 8, right: 8,
                        minWidth: 0, p: 0.5, bgcolor: 'rgba(0,0,0,0.55)', color: '#fff',
                        borderRadius: '8px', fontSize: 11, fontWeight: 700,
                        '&:hover': { bgcolor: 'rgba(225,29,72,0.85)' },
                      }}
                    >
                      سڕینەوە
                    </Button>
                  </Box>
                ) : (
                  <Box>
                    <Typography sx={{ fontSize: '1.6rem', mb: 0.5 }}>🖼️</Typography>
                    <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.78rem' }}>
                      کلیک بکە بۆ هەڵبژاردنی وێنە
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', opacity: 0.7 }}>
                      PNG، JPG، WEBP · زیاتر نەبێت لە ٨ MB
                    </Typography>
                  </Box>
                )}
              </Box>
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 3, gap: 1 }}>
          <Button
            onClick={() => { setModalOpen(false); resetModal(); }}
            sx={{ borderRadius: '10px', fontWeight: 600, color: 'text.secondary' }}
          >
            پاشگەزبوونەوە
          </Button>
          <Button
            variant="contained"
            onClick={handlePost}
            disabled={saving || !form.title.trim() || !form.content.trim()}
            sx={{
              borderRadius: '10px',
              fontWeight: 700,
              px: 3,
              color: '#ffffff',
              background: 'linear-gradient(145deg, #1E293B, #0F172A)',
              boxShadow: '0 2px 8px rgba(15,23,42,0.2)',
              '&:hover': {
                background: 'linear-gradient(145deg, #334155, #1E293B)',
                boxShadow: '0 4px 16px rgba(15,23,42,0.3)',
                color: '#ffffff',
              },
              '&.Mui-disabled': {
                bgcolor: 'rgba(15,23,42,0.06)',
                color: 'rgba(15,23,42,0.3)',
              },
            }}
          >
            {saving ? 'نێردەکرێت…' : 'ناردنی ئاگاداری'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Custom Delete Confirmation ──────────────────────────────── */}
      <Dialog
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        PaperProps={{
          sx: {
            borderRadius: '24px',
            background: isDark ? '#1E293B' : '#FFFFFF',
            border: '1px solid', borderColor: 'divider',
            p: 1.5,
          },
        }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 36, height: 36, borderRadius: '10px',
            background: 'rgba(225,29,72,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Trash2 size={17} color="#E11D48" />
          </Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: isDark ? '#F8FAFC' : '#0F172A' }}>
            دڵنیای لە سڕینەوەی ئەم ئاگادارییە؟
          </Typography>
        </DialogTitle>
        <DialogActions sx={{ pt: 2, gap: 1 }}>
          <Button
            onClick={() => setDeleteModalOpen(false)}
            sx={{ color: 'text.secondary', fontWeight: 600, borderRadius: '10px' }}
          >
            نەخێر
          </Button>
          <Button
            onClick={confirmDelete}
            sx={{
              borderRadius: '10px',
              fontWeight: 700,
              bgcolor: '#E11D48',
              color: '#fff',
              '&:hover': { bgcolor: '#BE123C' }
            }}
          >
            بەڵێ، بسڕەوە
          </Button>
        </DialogActions>
      </Dialog>


      {/* ── Snackbar ─────────────────────────────────────────────────── */}
      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity={snack.sev} sx={{ width: '100%' }}>{snack.msg}</Alert>
      </Snackbar>
    </Box>
  );
}
