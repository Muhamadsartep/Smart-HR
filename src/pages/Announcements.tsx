import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Box, Typography, Button, Paper, Avatar, Chip,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Select, FormControl, InputLabel,
  Skeleton, Divider, Alert, Snackbar, InputAdornment,
  Stack, Tooltip, IconButton,
} from '@mui/material';
import { Megaphone, Plus, Globe, Building2, Clock, Search, X, ShieldCheck, User, Trash2 } from 'lucide-react';
import { formatDistanceToNow, format, isToday, isYesterday, isThisWeek } from 'date-fns';
import { announcementsApi, departmentsApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';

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
  targetDepartment: { name: string } | null;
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

// ── Premium empty state SVG composition ──────────────────────────────────
function EmptyState({ hasFilters, canPost, onClear }: { hasFilters: boolean; canPost: boolean; onClear: () => void }) {
  return (
    <Box sx={{ textAlign: 'center', py: 10, px: 4 }}>
      {/* Geometric SVG composition */}
      <Box sx={{ display: 'flex', justifyContent: 'center', mb: 4 }}>
        <svg width="96" height="96" viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg">
          {/* Outer ring */}
          <circle cx="48" cy="48" r="46" stroke="rgba(15,23,42,0.06)" strokeWidth="1.5" strokeDasharray="4 4" />
          {/* Mid ring */}
          <circle cx="48" cy="48" r="34" stroke="rgba(15,23,42,0.07)" strokeWidth="1" />
          {/* Inner fill circle */}
          <circle cx="48" cy="48" r="24" fill="rgba(15,23,42,0.03)" />
          {/* Megaphone body */}
          <path
            d="M38 44h-5a2 2 0 00-2 2v4a2 2 0 002 2h5l8 6V38l-8 6z"
            fill="rgba(15,23,42,0.15)"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Speaker waves */}
          <path d="M51 43.5a6 6 0 010 9" stroke="rgba(15,23,42,0.2)" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
          <path d="M55 40a11 11 0 010 16" stroke="rgba(15,23,42,0.1)" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
          {/* Small dots for decoration */}
          <circle cx="22" cy="28" r="2" fill="rgba(14,165,233,0.2)" />
          <circle cx="74" cy="68" r="2" fill="rgba(99,102,241,0.2)" />
          <circle cx="72" cy="24" r="1.5" fill="rgba(16,185,129,0.25)" />
          <circle cx="24" cy="70" r="1.5" fill="rgba(245,158,11,0.25)" />
        </svg>
      </Box>

      <Typography sx={{
        fontWeight: 800,
        fontSize: '1.1rem',
        color: '#0F172A',
        letterSpacing: '-0.02em',
        mb: 1,
      }}>
        {hasFilters ? 'No results found' : 'Nothing here yet'}
      </Typography>

      <Typography sx={{
        fontSize: '0.85rem',
        color: '#94A3B8',
        lineHeight: 1.7,
        maxWidth: 300,
        mx: 'auto',
        mb: hasFilters ? 3 : 0,
      }}>
        {hasFilters
          ? 'Try adjusting your filters or broadening your search to find what you\'re looking for.'
          : canPost
            ? 'Start the conversation — post the first announcement for your team.'
            : 'Check back later for updates from HR and management.'}
      </Typography>

      {hasFilters && (
        <Button
          size="small"
          onClick={onClear}
          variant="outlined"
          sx={{
            borderRadius: '10px',
            fontWeight: 600,
            fontSize: '0.8rem',
            px: 3,
            py: 0.9,
            borderColor: 'rgba(15,23,42,0.15)',
            color: '#64748B',
            '&:hover': { borderColor: 'rgba(15,23,42,0.25)', bgcolor: 'rgba(15,23,42,0.03)' },
          }}
        >
          Clear filters
        </Button>
      )}
    </Box>
  );
}

export default function Announcements() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';
  const canPost = CAN_POST.includes(user?.role ?? '');
  const canDelete = ['SUPER_ADMIN', 'HR_MANAGER'].includes(user?.role ?? '');

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [departments, setDepartments]     = useState<any[]>([]);
  const [loading, setLoading]             = useState(true);
  const [modalOpen, setModalOpen]         = useState(false);
  const [saving, setSaving]               = useState(false);
  const [snack, setSnack] = useState<{ open: boolean; msg: string; sev: 'success' | 'error' }>({ open: false, msg: '', sev: 'success' });
  const [form, setForm] = useState({ title: '', content: '', targetDepartmentId: '' });
  const [imageFile, setImageFile]   = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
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
    departmentsApi.getAll().then(setDepartments).catch(() => {});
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
      await announcementsApi.create({
        title: form.title.trim(),
        content: form.content.trim(),
        targetDepartmentId: form.targetDepartmentId || null,
        image: imageFile,
      });
      setModalOpen(false);
      resetModal();
      setSnack({ open: true, msg: t('messageSent'), sev: 'success' });
      load();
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

  const handleDelete = async (id: string) => {
    if (!window.confirm(t('deleteAnnouncement') + '?')) return;
    try {
      await announcementsApi.delete(id);
      setSnack({ open: true, msg: 'سڕایەوە', sev: 'success' });
      load();
    } catch {
      setSnack({ open: true, msg: 'سڕینەوە سەرنەکەوت', sev: 'error' });
    }
  };

  const clearFilters = () => { setSearch(''); setFilterDept(''); setFilterDate(''); };
  const hasFilters   = !!(search || filterDept || filterDate);

  const filtered = useMemo(() => announcements.filter(ann => {
    const q = search.toLowerCase();
    const senderName = `${ann.sender.firstName} ${ann.sender.lastName}`.toLowerCase();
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
  }), [announcements, search, filterDept, filterDate]);

  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  const uniqueDeptNames = useMemo(() =>
    [...new Set(announcements.filter(a => a.targetDepartment).map(a => a.targetDepartment!.name))],
    [announcements]);

  // ── Design tokens — glass surfaces, NOT solid overrides ────────────
  const surface     = isDark ? 'rgba(22,28,45,0.85)' : 'rgba(255,255,255,0.80)';
  const border      = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)';
  const textSec     = isDark ? '#94A3B8' : '#64748B';
  const shadow      = isDark ? '0 4px 24px rgba(0,0,0,0.4)' : '0 4px 24px rgba(15,23,42,0.06)';
  const hoverShadow = isDark ? '0 12px 40px rgba(0,0,0,0.5)' : '0 12px 40px rgba(15,23,42,0.10)';

  return (
    <Box sx={{ p: { xs: 0, md: 0 }, maxWidth: 860, mx: 'auto' }}>

      {/* ── Page header ─────────────────────────────────────────────── */}
      <Box sx={{ mb: 3.5, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.35rem', letterSpacing: '-0.03em', color: isDark ? '#F8FAFC' : '#0F172A', mb: 0.25 }}>
            {t('announcements')}
          </Typography>
          <Typography sx={{ fontSize: '0.82rem', color: textSec, fontWeight: 500 }}>
            {!loading && (
              <>
                {filtered.length} {filtered.length === 1 ? 'announcement' : 'announcements'}
                {announcements.length !== filtered.length && ` · filtered from ${announcements.length}`}
              </>
            )}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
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
      <Paper elevation={0} sx={{
        mb: 3.5, p: 1.75, borderRadius: '16px',
        border: `1px solid ${border}`,
        background: surface,
        boxShadow: shadow,
      }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} alignItems="center">
          <TextField
            size="small"
            fullWidth
            placeholder={t('searchAnnouncements')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Search size={15} color={textSec} /></InputAdornment>,
              endAdornment: search ? (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearch('')} sx={{ color: textSec, '&:hover': { color: '#0F172A' } }}>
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
              {uniqueDeptNames.map(name => (
                <MenuItem key={name} value={name}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <Building2 size={13} /> {name}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 135, flexShrink: 0 }}>
            <InputLabel sx={{ fontSize: '0.82rem' }}>{t('filterByDate')}</InputLabel>
            <Select
              value={filterDate}
              label={t('filterByDate')}
              onChange={e => setFilterDate(e.target.value)}
              sx={{ borderRadius: '10px', fontSize: '0.82rem' }}
            >
              <MenuItem value="">{t('allDates')}</MenuItem>
              <MenuItem value="today">Today</MenuItem>
              <MenuItem value="week">This Week</MenuItem>
              <MenuItem value="month">This Month</MenuItem>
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
        <Paper elevation={0} sx={{
          borderRadius: '20px',
          border: `1px solid ${border}`,
          background: surface,
          boxShadow: shadow,
        }}>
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
                  color: textSec,
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}>
                  {group.label}
                </Typography>
                <Box sx={{ flex: 1, height: '1px', bgcolor: border }} />
              </Box>

              {/* Cards */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
                {group.items.map(ann => {
                  const senderName = `${ann.sender.firstName} ${ann.sender.lastName}`;
                  const initials   = `${ann.sender.firstName[0]}${ann.sender.lastName[0]}`.toUpperCase();
                  const ago        = formatDistanceToNow(new Date(ann.createdAt), { addSuffix: true });
                  const roleMeta   = ROLE_BADGE[ann.sender.role] ?? ROLE_BADGE.STAFF;
                  const isGlobal   = ann.targetDepartment === null;

                  return (
                    <Paper
                      key={ann.id}
                      elevation={0}
                      sx={{
                        borderRadius: '18px',
                        border: `1px solid ${border}`,
                        background: surface,
                        boxShadow: shadow,
                        overflow: 'hidden',
                        display: 'flex',
                        transition: 'box-shadow 0.3s ease, transform 0.3s ease',
                        '&:hover': {
                          boxShadow: hoverShadow,
                          transform: 'translateY(-2px)',
                        },
                      }}
                    >
                      {/* Left accent bar — editorial style */}
                      <Box sx={{
                        width: 4,
                        flexShrink: 0,
                        background: isGlobal
                          ? 'linear-gradient(180deg, #0EA5E9 0%, #38BDF8 100%)'
                          : 'linear-gradient(180deg, #10B981 0%, #34D399 100%)',
                      }} />

                      <Box sx={{ flex: 1, p: 2.5 }}>
                        {/* ── Sender row ──────────────────────────── */}
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar
                              src={ann.sender.avatar || undefined}
                              sx={{
                                width: 36, height: 36,
                                fontSize: '0.78rem', fontWeight: 800,
                                bgcolor: roleMeta.bg,
                                color: roleMeta.color,
                                border: `2px solid ${roleMeta.border}`,
                              }}
                            >
                              {!ann.sender.avatar && initials}
                            </Avatar>
                            <Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mb: 0.2 }}>
                                <Typography sx={{ fontWeight: 700, fontSize: '0.83rem', color: isDark ? '#E2E8F0' : '#0F172A' }}>
                                  {senderName}
                                </Typography>
                                <Chip
                                  label={roleMeta.label}
                                  size="small"
                                  sx={{
                                    height: 18, fontSize: '0.62rem', fontWeight: 700,
                                    bgcolor: roleMeta.bg, color: roleMeta.color,
                                    border: `1px solid ${roleMeta.border}`,
                                  }}
                                />
                              </Box>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: textSec }}>
                                <User size={10} />
                                <Typography sx={{ fontSize: '0.72rem', color: textSec }}>
                                  {ann.sender.jobTitle}
                                </Typography>
                              </Box>
                            </Box>
                          </Box>

                          {/* Audience badge + delete */}
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
                            <Chip
                              size="small"
                              icon={isGlobal
                                ? <Globe size={11} style={{ color: '#0EA5E9' }} />
                                : <Building2 size={11} style={{ color: '#10B981' }} />
                              }
                              label={isGlobal ? t('allStaff') : ann.targetDepartment!.name}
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
                                  onClick={() => handleDelete(ann.id)}
                                  sx={{ color: 'text.disabled', '&:hover': { color: 'error.main' }, p: 0.5 }}
                                >
                                  <Trash2 size={14} />
                                </IconButton>
                              </Tooltip>
                            )}
                          </Box>
                        </Box>

                        {/* ── Content ─────────────────────────────── */}
                        <Typography sx={{
                          fontWeight: 800,
                          fontSize: '0.95rem',
                          letterSpacing: '-0.02em',
                          color: isDark ? '#F8FAFC' : '#0F172A',
                          mb: 0.75,
                          lineHeight: 1.35,
                        }}>
                          {ann.title}
                        </Typography>
                        <Typography sx={{
                          fontSize: '0.85rem',
                          color: textSec,
                          lineHeight: 1.8,
                          whiteSpace: 'pre-wrap',
                        }}>
                          {ann.content}
                        </Typography>

                        {/* ── Announcement image ───────────────── */}
                        {ann.imageUrl && (
                          <Box
                            component="img"
                            src={ann.imageUrl}
                            alt={ann.title}
                            sx={{
                              mt: 1.5,
                              width: '100%',
                              maxHeight: 280,
                              objectFit: 'cover',
                              borderRadius: '12px',
                              border: `1px solid ${border}`,
                              display: 'block',
                            }}
                          />
                        )}

                        {/* ── Footer ──────────────────────────────── */}
                        <Box sx={{
                          mt: 1.75,
                          pt: 1.5,
                          borderTop: `1px solid ${border}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 0.5,
                          color: textSec,
                        }}>
                          <Clock size={11} />
                          <Typography sx={{ fontSize: '0.72rem', color: textSec }}>
                            {ago}&nbsp;·&nbsp;{format(new Date(ann.createdAt), 'dd MMM yyyy, HH:mm')}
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
            border: `1px solid ${border}`,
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
            <Typography sx={{ fontSize: '0.73rem', color: textSec, fontWeight: 500 }}>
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
                sx={{
                  border: `2px dashed ${imagePreview ? '#10B981' : (isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.15)')}`,
                  borderRadius: '14px',
                  p: imagePreview ? 0 : 2.5,
                  textAlign: 'center',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  transition: 'border-color 0.2s',
                  '&:hover': { borderColor: '#10B981' },
                }}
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
                    <Typography variant="body2" sx={{ color: textSec, fontWeight: 600, fontSize: '0.78rem' }}>
                      کلیک بکە بۆ هەڵبژاردنی وێنە
                    </Typography>
                    <Typography variant="caption" sx={{ color: textSec, opacity: 0.7 }}>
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
            sx={{ borderRadius: '10px', fontWeight: 600, color: textSec }}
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
