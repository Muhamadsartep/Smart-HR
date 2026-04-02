import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Button, Paper, Avatar, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Select, FormControl, InputLabel,
  Skeleton, Divider, Alert, Snackbar, InputAdornment,
  Stack, Tooltip, IconButton,
} from '@mui/material';
import {
  Megaphone, Plus, Globe, Building2, Clock, Search, X,
  ShieldCheck, User,
} from 'lucide-react';
import { formatDistanceToNow, format, isToday, isYesterday, isThisWeek } from 'date-fns';
import { announcementsApi, departmentsApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';

const CAN_POST = ['SUPER_ADMIN', 'HR_MANAGER', 'ACCOUNTING'];

const ROLE_BADGE: Record<string, { label: string; color: string; bg: string }> = {
  SUPER_ADMIN: { label: 'Super Admin',       color: '#6366f1', bg: 'rgba(99,102,241,0.10)'  },
  HR_MANAGER:  { label: 'HR Manager',        color: '#0ea5e9', bg: 'rgba(14,165,233,0.10)'  },
  DEPT_HEAD:   { label: 'Department Head',   color: '#f59e0b', bg: 'rgba(245,158,11,0.10)'  },
  ACCOUNTING:  { label: 'Accounting',        color: '#f97316', bg: 'rgba(249,115,22,0.10)'  },
  STAFF:       { label: 'Staff',             color: '#64748b', bg: 'rgba(100,116,139,0.10)' },
};

interface Announcement {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  sender: { firstName: string; lastName: string; jobTitle: string; role: string; avatar?: string };
  targetDepartment: { name: string } | null;
}

function groupByDate(items: Announcement[]) {
  const groups: { label: string; items: Announcement[] }[] = [];
  const seen = new Map<string, Announcement[]>();

  items.forEach(item => {
    const d = new Date(item.createdAt);
    let label: string;
    if (isToday(d)) label = 'Today';
    else if (isYesterday(d)) label = 'Yesterday';
    else if (isThisWeek(d)) label = 'This Week';
    else label = format(d, 'MMMM yyyy');

    if (!seen.has(label)) { seen.set(label, []); groups.push({ label, items: seen.get(label)! }); }
    seen.get(label)!.push(item);
  });
  return groups;
}

export default function Announcements() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const canPost = CAN_POST.includes(user?.role ?? '');

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [snack, setSnack] = useState<{ open: boolean; msg: string; sev: 'success' | 'error' }>({ open: false, msg: '', sev: 'success' });

  const [form, setForm] = useState({ title: '', content: '', targetDepartmentId: '' });

  // ── Filters ────────────────────────────────────────────────────────
  const [search, setSearch]         = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterDate, setFilterDate] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await announcementsApi.getAll();
      setAnnouncements(data);
    } catch { /* silent */ }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    // Always load departments — needed for both the filter bar and (for posters) the compose modal
    departmentsApi.getAll().then(setDepartments).catch(() => {});
  }, [load]);

  const openModal = () => {
    setForm({ title: '', content: '', targetDepartmentId: '' });
    setModalOpen(true);
  };

  const handlePost = async () => {
    if (!form.title.trim() || !form.content.trim()) return;
    setSaving(true);
    try {
      await announcementsApi.create({
        title: form.title.trim(),
        content: form.content.trim(),
        targetDepartmentId: form.targetDepartmentId || null,
      });
      setModalOpen(false);
      setSnack({ open: true, msg: t('messageSent'), sev: 'success' });
      load();
    } catch {
      setSnack({ open: true, msg: 'Failed to post announcement.', sev: 'error' });
    }
    setSaving(false);
  };

  const clearFilters = () => { setSearch(''); setFilterDept(''); setFilterDate(''); };
  const hasFilters = search || filterDept || filterDate;

  // ── Filtered list ──────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return announcements.filter(ann => {
      const senderName = `${ann.sender.firstName} ${ann.sender.lastName}`.toLowerCase();
      const q = search.toLowerCase();

      if (search && !ann.title.toLowerCase().includes(q) && !ann.content.toLowerCase().includes(q) && !senderName.includes(q)) return false;
      if (filterDept) {
        if (filterDept === 'broadcast' && ann.targetDepartment !== null) return false;
        if (filterDept !== 'broadcast' && ann.targetDepartment?.name !== filterDept) return false;
      }
      if (filterDate) {
        const d = new Date(ann.createdAt);
        if (filterDate === 'today' && !isToday(d)) return false;
        if (filterDate === 'week' && !isThisWeek(d)) return false;
        if (filterDate === 'month' && !(d.getMonth() === new Date().getMonth() && d.getFullYear() === new Date().getFullYear())) return false;
      }
      return true;
    });
  }, [announcements, search, filterDept, filterDate]);

  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  // ── Unique senders (for future sender filter extension) ────────────
  const uniqueDeptNames = useMemo(() =>
    [...new Set(announcements.filter(a => a.targetDepartment).map(a => a.targetDepartment!.name))],
    [announcements]);

  // ── Theme tokens ───────────────────────────────────────────────────
  const surface  = mode === 'light' ? '#ffffff' : '#1e293b';
  const surfaceAlt = mode === 'light' ? '#f8fafc' : '#0f172a';
  const border   = mode === 'light' ? '#e2e8f0' : 'rgba(255,255,255,0.07)';
  const textSec  = mode === 'light' ? '#64748b' : '#94a3b8';

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 860, mx: 'auto' }}>

      {/* ── Page header ─────────────────────────────────────────────── */}
      <Box sx={{ mb: 3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 44, height: 44, borderRadius: 2.5,
            background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 14px rgba(14,165,233,0.3)',
          }}>
            <Megaphone size={22} color="#fff" />
          </Box>
          <Box>
            <Typography variant="h6" fontWeight={800} sx={{ lineHeight: 1.2 }}>
              {t('announcements')}
            </Typography>
            <Typography variant="caption" sx={{ color: textSec }}>
              {filtered.length} {filtered.length === 1 ? 'announcement' : 'announcements'}
              {!loading && announcements.length !== filtered.length && ` (filtered from ${announcements.length})`}
            </Typography>
          </Box>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* Immutable badge — always visible */}
          <Tooltip title={t('immutableRecord')}>
            <Chip
              icon={<ShieldCheck size={13} />}
              label={t('readOnly')}
              size="small"
              sx={{
                fontSize: 11, fontWeight: 700, height: 26,
                bgcolor: 'rgba(16,185,129,0.1)', color: '#10b981',
                border: '1px solid rgba(16,185,129,0.25)',
              }}
            />
          </Tooltip>

          {canPost && (
            <Button
              variant="contained"
              size="small"
              startIcon={<Plus size={16} />}
              onClick={openModal}
              sx={{
                borderRadius: 2, fontWeight: 700, px: 2,
                background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                boxShadow: '0 2px 8px rgba(14,165,233,0.35)',
                '&:hover': { background: 'linear-gradient(135deg, #0284c7, #0369a1)' },
              }}
            >
              {t('newAnnouncement')}
            </Button>
          )}
        </Box>
      </Box>

      {/* ── Filter bar ──────────────────────────────────────────────── */}
      <Paper elevation={0} sx={{
        mb: 3, p: 2, borderRadius: 3,
        border: `1px solid ${border}`,
        background: surface,
      }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
          {/* Search */}
          <TextField
            size="small"
            fullWidth
            placeholder={t('searchAnnouncements')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Search size={16} color={textSec} /></InputAdornment>,
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearch('')}><X size={14} /></IconButton>
                </InputAdornment>
              ) : null,
              sx: { borderRadius: 2, fontSize: 13 },
            }}
          />

          {/* Filter by Department */}
          <FormControl size="small" sx={{ minWidth: 170, flexShrink: 0 }}>
            <InputLabel sx={{ fontSize: 13 }}>{t('filterByDepartment')}</InputLabel>
            <Select
              value={filterDept}
              label={t('filterByDepartment')}
              onChange={e => setFilterDept(e.target.value)}
              sx={{ borderRadius: 2, fontSize: 13 }}
            >
              <MenuItem value="">{t('allDepartments')}</MenuItem>
              <MenuItem value="broadcast">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Globe size={13} /> {t('broadcastAll')}
                </Box>
              </MenuItem>
              {uniqueDeptNames.map(name => (
                <MenuItem key={name} value={name}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <Building2 size={13} /> {name}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {/* Filter by Date */}
          <FormControl size="small" sx={{ minWidth: 140, flexShrink: 0 }}>
            <InputLabel sx={{ fontSize: 13 }}>{t('filterByDate')}</InputLabel>
            <Select
              value={filterDate}
              label={t('filterByDate')}
              onChange={e => setFilterDate(e.target.value)}
              sx={{ borderRadius: 2, fontSize: 13 }}
            >
              <MenuItem value="">{t('allDates')}</MenuItem>
              <MenuItem value="today">Today</MenuItem>
              <MenuItem value="week">This Week</MenuItem>
              <MenuItem value="month">This Month</MenuItem>
            </Select>
          </FormControl>

          {hasFilters && (
            <Tooltip title={t('clearFilters')}>
              <IconButton size="small" onClick={clearFilters} sx={{ flexShrink: 0, color: 'error.main' }}>
                <X size={18} />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      </Paper>

      {/* ── Feed ─────────────────────────────────────────────────────── */}
      {loading ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {[1, 2, 3].map(i => <Skeleton key={i} variant="rounded" height={140} sx={{ borderRadius: 3 }} />)}
        </Box>
      ) : filtered.length === 0 ? (
        <Paper elevation={0} sx={{
          textAlign: 'center', py: 10, borderRadius: 3,
          border: `1px solid ${border}`, background: surface,
        }}>
          <Megaphone size={52} style={{ opacity: 0.12, marginBottom: 12, color: '#0ea5e9' }} />
          <Typography variant="h6" fontWeight={600} color="text.secondary">
            {hasFilters ? t('noResultsFound') : 'No announcements yet'}
          </Typography>
          <Typography variant="body2" sx={{ mt: 0.5, color: textSec, maxWidth: 320, mx: 'auto' }}>
            {hasFilters
              ? 'Try adjusting your search or removing some filters.'
              : canPost
                ? 'Create the first announcement using the button above.'
                : 'Check back later for updates from HR or management.'}
          </Typography>
          {hasFilters && (
            <Button size="small" onClick={clearFilters} sx={{ mt: 2, borderRadius: 2 }}>
              {t('clearFilters')}
            </Button>
          )}
        </Paper>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {groups.map(group => (
            <Box key={group.label}>
              {/* Date group label */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: textSec, textTransform: 'uppercase', letterSpacing: 0.8, fontSize: 10 }}>
                  {group.label}
                </Typography>
                <Box sx={{ flex: 1, height: 1, bgcolor: border }} />
              </Box>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {group.items.map(ann => {
                  const senderName = `${ann.sender.firstName} ${ann.sender.lastName}`;
                  const initials   = `${ann.sender.firstName[0]}${ann.sender.lastName[0]}`.toUpperCase();
                  const ago        = formatDistanceToNow(new Date(ann.createdAt), { addSuffix: true });
                  const roleMeta   = ROLE_BADGE[ann.sender.role] ?? ROLE_BADGE.STAFF;
                  const isGlobal   = ann.targetDepartment === null;

                  return (
                    <Paper key={ann.id} elevation={0} sx={{
                      borderRadius: 3,
                      border: `1px solid ${border}`,
                      background: surface,
                      overflow: 'hidden',
                      transition: 'box-shadow 0.2s ease',
                      '&:hover': { boxShadow: mode === 'light' ? '0 4px 20px rgba(0,0,0,0.07)' : '0 4px 20px rgba(0,0,0,0.3)' },
                    }}>
                      {/* Top accent bar — blue for global, teal for targeted */}
                      <Box sx={{
                        height: 3,
                        background: isGlobal
                          ? 'linear-gradient(90deg, #0ea5e9, #38bdf8)'
                          : 'linear-gradient(90deg, #10b981, #34d399)',
                      }} />

                      <Box sx={{ p: 2.5 }}>
                        {/* ── Sender row ── */}
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar
                              src={ann.sender.avatar || undefined}
                              sx={{
                                width: 38, height: 38, fontSize: 13, fontWeight: 700,
                                bgcolor: roleMeta.bg,
                                color: roleMeta.color,
                                border: `2px solid ${border}`,
                              }}
                            >
                              {!ann.sender.avatar && initials}
                            </Avatar>
                            <Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                                <Typography variant="subtitle2" fontWeight={700} sx={{ fontSize: 13 }}>
                                  {senderName}
                                </Typography>
                                <Chip
                                  label={roleMeta.label}
                                  size="small"
                                  sx={{
                                    height: 18, fontSize: 10, fontWeight: 700,
                                    bgcolor: roleMeta.bg, color: roleMeta.color,
                                    border: `1px solid ${roleMeta.color}30`,
                                  }}
                                />
                              </Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25, color: textSec }}>
                                <User size={11} />
                                <Typography variant="caption" sx={{ fontSize: 11 }}>
                                  {ann.sender.jobTitle}
                                </Typography>
                              </Box>
                            </Box>
                          </Box>

                          {/* Audience chip */}
                          <Chip
                            size="small"
                            icon={isGlobal ? <Globe size={11} /> : <Building2 size={11} />}
                            label={isGlobal ? t('allStaff') : ann.targetDepartment!.name}
                            sx={{
                              flexShrink: 0, fontSize: 11, fontWeight: 600, height: 22,
                              bgcolor: isGlobal ? 'rgba(14,165,233,0.1)' : 'rgba(16,185,129,0.1)',
                              color: isGlobal ? '#0ea5e9' : '#10b981',
                              border: '1px solid',
                              borderColor: isGlobal ? 'rgba(14,165,233,0.25)' : 'rgba(16,185,129,0.25)',
                            }}
                          />
                        </Box>

                        {/* ── Content ── */}
                        <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 0.75, fontSize: '0.95rem', lineHeight: 1.35 }}>
                          {ann.title}
                        </Typography>
                        <Typography variant="body2" sx={{ color: textSec, lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
                          {ann.content}
                        </Typography>

                        <Divider sx={{ my: 1.5, borderColor: border }} />

                        {/* ── Footer timestamp ── */}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: textSec }}>
                          <Clock size={11} />
                          <Typography variant="caption" sx={{ fontSize: 11 }}>
                            {ago} &nbsp;·&nbsp; {format(new Date(ann.createdAt), 'dd MMM yyyy, HH:mm')}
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

      {/* ── Compose Modal ───────────────────────────────────────────── */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            background: surface,
            border: `1px solid ${border}`,
          },
        }}
      >
        <DialogTitle sx={{ pb: 0.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{
            width: 32, height: 32, borderRadius: 2,
            background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Megaphone size={16} color="#fff" />
          </Box>
          {t('newAnnouncement')}
        </DialogTitle>

        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 2 }}>
            <TextField
              label={t('announcementTitle')}
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              fullWidth
              required
              size="small"
              inputProps={{ maxLength: 120 }}
              helperText={`${form.title.length}/120`}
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
              placeholder="Type your announcement message here..."
            />
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setModalOpen(false)} sx={{ borderRadius: 2 }}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handlePost}
            disabled={saving || !form.title.trim() || !form.content.trim()}
            sx={{
              borderRadius: 2, fontWeight: 700, px: 3,
              background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
              '&:hover': { background: 'linear-gradient(135deg, #0284c7, #0369a1)' },
            }}
          >
            {saving ? 'Posting...' : 'Post Announcement'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Snackbar ─────────────────────────────────────────────────── */}
      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={snack.sev} sx={{ width: '100%' }}>{snack.msg}</Alert>
      </Snackbar>
    </Box>
  );
}
