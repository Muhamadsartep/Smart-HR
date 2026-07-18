import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Avatar, Chip, IconButton,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Select, MenuItem, Button, TextField, InputAdornment,
  CircularProgress, Skeleton, Tooltip, Divider, FormControl, InputLabel,
  Dialog, DialogTitle, DialogContent, DialogActions, Switch,
} from '@mui/material';
import { Search, ShieldCheck, Users, RefreshCw, Save, KeyRound, AlertTriangle, FileLock2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { employeesApi } from '../services/api';
import { toast } from '../lib/toast';

// ── پێناسەکردنی تەواوی دەسەڵاتەکان (بە ستانداردی نوێی page و action) ──────────────
const PERMISSION_GROUPS = [
  {
    group: 'گشتی',
    items: [
      { key: 'page:dashboard', labelKu: 'داشبۆرد' },
      { key: 'page:profile', labelKu: 'پڕۆفایلی کەسی' },
      { key: 'page:announcements', labelKu: 'ئاگادارییەکان' },
    ]
  },
  {
    group: 'کارمەندان',
    items: [
      { key: 'page:staff', labelKu: 'لیستی کارمەندان' },
      { key: 'action:staff:create', labelKu: 'زیادکردنی کارمەند' },
      { key: 'action:staff:delete', labelKu: 'سڕینەوەی کارمەند (کردار)' },
      { key: 'page:departments', labelKu: 'بەشەکان' },
      { key: 'page:orgchart', labelKu: 'چارتی ئۆرگانی' },
    ]
  },
  {
    group: 'ئامادەبوون و شەفت',
    items: [
      { key: 'page:attendance', labelKu: 'ئامادەبوون (گشتی)' },
      { key: 'action:attendance:view_team', labelKu: 'بینینی ئامادەبوونی کارمەندان' },
      { key: 'action:attendance:edit', labelKu: 'دەستکاری ئامادەبوون (کردار)' },
      { key: 'page:shifts', labelKu: 'بەڕێوەبردنی شەفتەکان' },
      { key: 'page:roster', labelKu: 'خشتەی شەفتەکان' },
      { key: 'page:shift-swaps', labelKu: 'گۆڕینەوەی شەفتەکان' },
      { key: 'page:attendance-automation', labelKu: 'ئۆتۆماتیک' },
    ]
  },
  {
    group: 'مۆڵەتەکان',
    items: [
      { key: 'page:leave', labelKu: 'پێشکەشکردنی مۆڵەت' },
      { key: 'page:leaves', labelKu: 'داواکارییەکانی مۆڵەت' },
      { key: 'page:leave-dashboard', labelKu: 'داشبۆردی مۆڵەت' },
      { key: 'action:leave:view_department', labelKu: 'بینینی مۆڵەتی بەش' },
      { key: 'action:leave:approve_head', labelKu: 'پەسەندکردنی مۆڵەت (سەرۆک بەش)' },
      { key: 'action:leave:approve_hr', labelKu: 'پەسەندکردنی مۆڵەت (HR)' },
    ]
  },
  {
    group: 'مووچە و دارایی',
    items: [
      { key: 'page:payroll', labelKu: 'مووچە' },
      { key: 'action:payroll:edit', labelKu: 'دەستکاری مووچە (کردار)' },
      { key: 'page:accounting', labelKu: 'نامەکانی ژمێریاری' },
    ]
  },
  {
    group: 'ڕاپۆرت و ڕێکخستن',
    items: [
      { key: 'page:reports', labelKu: 'ڕاپۆرتەکان' },
      { key: 'page:audit-logs', labelKu: 'لۆگی سیستەم' },
      { key: 'page:settings', labelKu: 'ڕێکخستنی سیستەم' },
      { key: 'page:access-control', labelKu: 'کۆنتڕۆڵی دەسەڵات' },
      { key: 'action:roles:manage', labelKu: 'گۆڕینی دەسەڵاتەکان (کردار)' },
    ]
  }
];

// دەرکێشانی هەموو کلیلەکان بە یەک لیست بۆ هەڵبژاردنی گشتی
const ALL_PERMISSION_KEYS = PERMISSION_GROUPS.flatMap(g => g.items.map(i => i.key));

// ── Kurdish role labels ───────────────────────────────────────────────────────
const ROLE_KU: Record<string, string> = {
  SUPER_ADMIN: 'بەڕێوەبەری گشتی',
  HR_MANAGER: 'سەرچاوە مرۆییەکان',
  DEPT_HEAD: 'سەرۆک بەش',
  STAFF: 'کارمەندی ئاسایی',
  ACCOUNTING: 'ژمێرداری',
};

// ── Role badge colours ────────────────────────────────────────────────────────
const ROLE_COLOR: Record<string, { bg: string; text: string; border: string }> = {
  SUPER_ADMIN: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
  HR_MANAGER: { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' },
  DEPT_HEAD: { bg: '#FFFBEB', text: '#D97706', border: '#FDE68A' },
  STAFF: { bg: '#F3F4F6', text: '#6B7280', border: '#E5E7EB' },
  ACCOUNTING: { bg: '#FFF7ED', text: '#EA580C', border: '#FED7AA' },
};

const ROLE_DARK: Record<string, { bg: string; text: string }> = {
  SUPER_ADMIN: { bg: 'rgba(99,102,241,0.15)', text: '#818CF8' },
  HR_MANAGER: { bg: 'rgba(16,185,129,0.12)', text: '#34D399' },
  DEPT_HEAD: { bg: 'rgba(245,158,11,0.12)', text: '#FBBF24' },
  STAFF: { bg: 'rgba(107,114,128,0.12)', text: '#9CA3AF' },
  ACCOUNTING: { bg: 'rgba(234,88,12,0.12)', text: '#FB923C' },
};

interface EmpRow {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  jobTitle: string;
  avatar?: string;
  role: string;
  department?: { id: string; name: string } | null;
  permissions: string[];
  pendingRole: string;
  saving: boolean;
}

interface PageModalState {
  open: boolean;
  emp: EmpRow | null;
  pendingPermissions: string[];
  saving: boolean;
}

export default function Permissions() {
  const { user } = useAuth();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';

  const [employees, setEmployees] = useState<EmpRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [savingAll, setSavingAll] = useState(false);
  const [pageModal, setPageModal] = useState<PageModalState>({ open: false, emp: null, pendingPermissions: [], saving: false });

  const borderCol = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await employeesApi.getAllPaginated();
      setTotalCount(res.totalCount);
      setEmployees(
        res.data.map((e: any) => {
          const roleName = (e.role as any)?.name ?? e.role;
          return {
            ...e,
            role: roleName,
            permissions: e.permissions ?? [],
            pendingRole: roleName,
            saving: false,
          };
        })
      );
    } catch {
      toast.error('هەڵە: نەتوانرا کارمەندەکان بار بکرێن');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const setPendingRole = (id: string, role: string) => {
    setEmployees(prev => prev.map(e => e.id === id ? { ...e, pendingRole: role } : e));
  };

  const handleSave = async (emp: EmpRow) => {
    if (emp.pendingRole === emp.role) return;

    if (emp.id === user?.id && emp.pendingRole !== 'SUPER_ADMIN') {
      toast.error('ناتوانی رۆڵی خۆت بگۆڕی');
      return;
    }

    setEmployees(prev => prev.map(e => e.id === emp.id ? { ...e, saving: true } : e));
    try {
      const res = await employeesApi.updateRole(emp.id, emp.pendingRole);
      const updated: string = res.employee?.role ?? emp.pendingRole;
      setEmployees(prev =>
        prev.map(e =>
          e.id === emp.id
            ? { ...e, role: updated, pendingRole: updated, saving: false }
            : e
        )
      );
      toast.success(`رۆڵی ${emp.firstName} ${emp.lastName} گۆڕدرا بۆ ${ROLE_KU[updated] ?? updated}`);
      load(true);
    } catch (err: any) {
      const raw = (err?.message || '').trim();
      const msg = raw.includes('403') || raw.toLowerCase().includes('forbidden')
        ? 'تۆ دەسەڵاتت نییە رۆڵ بگۆڕی'
        : raw.toLowerCase().includes('cannot change your own role')
          ? 'ناتوانی رۆڵی خۆت بگۆڕی'
          : raw.toLowerCase().includes('role') && raw.toLowerCase().includes('not found')
            ? `رۆڵەکە بوونی نییە: ${raw}`
            : raw || 'هەڵەیەک ڕووی دا — دووبارە هەوڵ بدەرەوە';
      setEmployees(prev => prev.map(e => e.id === emp.id ? { ...e, saving: false } : e));
      toast.error(msg);
    }
  };

  const uniqueDepts = useMemo(() => {
    const names = new Set<string>();
    employees.forEach(e => { if (e.department?.name) names.add(e.department.name); });
    return Array.from(names).sort();
  }, [employees]);

  const filtered = employees.filter(e => {
    const q = search.toLowerCase();
    const matchSearch = (
      !q ||
      `${e.firstName} ${e.lastName}`.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      e.jobTitle?.toLowerCase().includes(q) ||
      e.department?.name?.toLowerCase().includes(q) ||
      ROLE_KU[e.role]?.toLowerCase().includes(q)
    );
    const matchDept = deptFilter === 'ALL' || e.department?.name === deptFilter;
    return matchSearch && matchDept;
  });

  const handleSaveAll = async () => {
    const dirty = employees.filter(e => e.pendingRole !== e.role && e.id !== user?.id);
    if (dirty.length === 0) return;
    setSavingAll(true);
    let successCount = 0;
    let failCount = 0;
    await Promise.allSettled(
      dirty.map(async emp => {
        try {
          const res = await employeesApi.updateRole(emp.id, emp.pendingRole);
          const updated: string = res.employee?.role ?? emp.pendingRole;
          setEmployees(prev =>
            prev.map(e =>
              e.id === emp.id
                ? { ...e, role: updated, pendingRole: updated, saving: false }
                : e
            )
          );
          successCount++;
        } catch {
          failCount++;
        }
      })
    );
    setSavingAll(false);
    if (failCount === 0) {
      toast.success(`${successCount} گۆڕانکاری بە سەرکەوتوویی پاشەکەوت کرا`);
    } else {
      toast.error(`${successCount} سەرکەوتوو — ${failCount} شکستهێنا`);
    }
    load(true);
  };

  const openPageModal = (emp: EmpRow) => {
    setPageModal({ open: true, emp, pendingPermissions: emp.permissions || [], saving: false });
  };

  const togglePermission = (permissionKey: string) => {
    setPageModal(prev => {
      const has = prev.pendingPermissions.includes(permissionKey);
      return {
        ...prev,
        pendingPermissions: has
          ? prev.pendingPermissions.filter(p => p !== permissionKey)
          : [...prev.pendingPermissions, permissionKey],
      };
    });
  };

  const savePermissions = async () => {
    if (!pageModal.emp) return;
    setPageModal(prev => ({ ...prev, saving: true }));
    const empName = `${pageModal.emp!.firstName} ${pageModal.emp!.lastName}`;
    try {
      await employeesApi.updatePermissions(pageModal.emp!.id, pageModal.pendingPermissions);
      setEmployees(prev =>
        prev.map(e =>
          e.id === pageModal.emp!.id ? { ...e, permissions: pageModal.pendingPermissions } : e
        )
      );
      toast.success(`دەسەڵاتەکانی ${empName} نوێ کرایەوە`);
      setPageModal({ open: false, emp: null, pendingPermissions: [], saving: false });
      load(true);
    } catch {
      toast.error('هەڵە: نەتوانرا دەسەڵاتەکان پاشەکەوت بکرێت');
      setPageModal(prev => ({ ...prev, saving: false }));
    }
  };

  const roleCounts = Object.keys(ROLE_KU).reduce((acc, r) => {
    acc[r] = employees.filter(e => e.role === r).length;
    return acc;
  }, {} as Record<string, number>);

  const pendingChanges = employees.filter(e => e.pendingRole !== e.role).length;

  const statCards = [
    { label: 'کۆی کارمەندان', value: totalCount, icon: <Users size={20} />, color: '#3B82F6' },
    ...Object.entries(ROLE_KU).map(([role, label]) => ({
      label,
      value: roleCounts[role] ?? 0,
      icon: <ShieldCheck size={20} />,
      color: ROLE_COLOR[role]?.text ?? '#6B7280',
    })),
  ];

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, pb: { xs: 10, md: 4 } }}>
      <Box sx={{ mb: 4, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 0.75 }}>
            <Box sx={{
              width: 40, height: 40, borderRadius: 2,
              bgcolor: isDark ? 'rgba(99,102,241,0.15)' : '#EEF2FF',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <KeyRound size={20} color="#6366F1" />
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: 'text.primary' }}>
              کۆنتڕۆڵی دەسەڵات
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            بەڕێوەبردنی رۆڵ و مافەکانی کارمەندان لە سیستەم — تەنها بەڕێوەبەری گشتی دەتوانێت ئەم بەشە بگۆڕێت
          </Typography>
        </Box>
        <Tooltip title="نوێکردنەوە">
          <IconButton onClick={() => load()} disabled={loading} sx={{ borderRadius: 2, border: `1px solid ${borderCol}` }}>
            <RefreshCw size={18} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
          </IconButton>
        </Tooltip>
      </Box>

      <Card sx={{ mb: 3, border: `1px solid ${isDark ? 'rgba(245,158,11,0.25)' : '#FDE68A'}`, bgcolor: isDark ? 'rgba(245,158,11,0.06)' : '#FFFBEB', borderRadius: 3, boxShadow: 'none' }}>
        <CardContent sx={{ py: 1.5, px: 2.5, '&:last-child': { pb: 1.5 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <AlertTriangle size={16} color="#D97706" style={{ flexShrink: 0 }} />
            <Typography variant="body2" sx={{ color: isDark ? '#FBBF24' : '#92400E', fontWeight: 500 }}>
              ئاگادارکردنەوە: گۆڕینی رۆڵی کارمەند کاریگەری ڕاستەوخۆی لەسەر دەسترسی ئەوان دەبێت. ئەم کارە بە وریایی بکە.
            </Typography>
          </Box>
        </CardContent>
      </Card>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', sm: 'repeat(3,1fr)', md: 'repeat(6,1fr)' }, gap: 2, mb: 4 }}>
        {statCards.map(({ label, value, color }) => (
          <Card key={label} sx={{ borderRadius: 3, border: `1px solid ${borderCol}`, boxShadow: 'none' }}>
            <CardContent sx={{ py: 2, px: 2, '&:last-child': { pb: 2 } }}>
              <Typography variant="h5" sx={{ fontWeight: 800, color, mb: 0.25 }}>{value}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500, lineHeight: 1.3, display: 'block' }}>
                {label}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      <Card sx={{ borderRadius: 3, border: `1px solid ${borderCol}`, boxShadow: 'none', overflow: 'hidden' }}>
        <Box sx={{ px: 3, py: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, borderBottom: `1px solid ${borderCol}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              لیستی کارمەندان
            </Typography>
            <Chip label={`${filtered.length} کارمەند`} size="small" sx={{ fontWeight: 600, fontSize: 11, borderRadius: 2 }} />
            {pendingChanges > 0 && (
              <Chip label={`${pendingChanges} گۆڕانکاری پاشەکەوت نەکراو`} size="small" color="warning" sx={{ fontWeight: 600, fontSize: 11, borderRadius: 2 }} />
            )}
          </Box>
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <FormControl size="small" sx={{ minWidth: 170 }}>
              <InputLabel sx={{ fontSize: 13 }}>فلتەری بەش</InputLabel>
              <Select value={deptFilter} label="فلتەری بەش" onChange={e => setDeptFilter(e.target.value)} sx={{ borderRadius: 2, fontSize: '0.8125rem', bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', '& .MuiOutlinedInput-notchedOutline': { borderColor: borderCol } }}>
                <MenuItem value="ALL" sx={{ fontSize: '0.8125rem' }}>هەموو بەشەکان</MenuItem>
                {uniqueDepts.map(d => <MenuItem key={d} value={d} sx={{ fontSize: '0.8125rem' }}>{d}</MenuItem>)}
              </Select>
            </FormControl>
            <TextField size="small" placeholder="گەڕان بەدوای کارمەند..." value={search} onChange={e => setSearch(e.target.value)} sx={{ minWidth: 220, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', '& fieldset': { borderColor: borderCol } } }} InputProps={{ startAdornment: <InputAdornment position="start"><Search size={15} color="#9CA3AF" /></InputAdornment> }} />
          </Box>
        </Box>

        <TableContainer sx={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <Table sx={{ minWidth: 700 }}>
            <TableHead>
              <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'text.secondary', bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB', whiteSpace: 'nowrap', borderBottom: `1px solid ${borderCol}` } }}>
                <TableCell sx={{ pl: 3 }}>کارمەند</TableCell>
                <TableCell>بەش</TableCell>
                <TableCell>پیشە</TableCell>
                <TableCell>رۆڵی ئێستا</TableCell>
                <TableCell>رۆڵی نوێ</TableCell>
                <TableCell align="center">کردار</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 6 }).map((__, j) => (
                      <TableCell key={j} sx={{ py: 2 }}><Skeleton height={36} sx={{ borderRadius: 1 }} /></TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} sx={{ textAlign: 'center', py: 8 }}>
                    <Users size={40} color="#D1D5DB" style={{ marginBottom: 12 }} />
                    <Typography color="text.secondary">{search ? 'هیچ کارمەندێک نەدۆزرایەوە' : 'هیچ کارمەندێک نییە'}</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((emp, idx) => {
                  const isSelf = emp.id === user?.id;
                  const isDirty = emp.pendingRole !== emp.role;
                  const lightColors = ROLE_COLOR[emp.role] ?? ROLE_COLOR.STAFF;
                  const darkColors = ROLE_DARK[emp.role] ?? ROLE_DARK.STAFF;
                  const chipBg = isDark ? darkColors.bg : lightColors.bg;
                  const chipText = isDark ? darkColors.text : lightColors.text;

                  return (
                    <TableRow key={emp.id} hover sx={{ bgcolor: isDirty ? (isDark ? 'rgba(245,158,11,0.04)' : '#FFFBEB') : 'transparent', borderBottom: idx === filtered.length - 1 ? 'none' : `1px solid ${borderCol}`, '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB' }, transition: 'background 0.15s' }}>
                      <TableCell sx={{ pl: 3, py: 2, whiteSpace: 'nowrap' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                          <Avatar src={emp.avatar || undefined} sx={{ width: 36, height: 36, fontSize: 13, fontWeight: 700, bgcolor: isDark ? '#374151' : '#E5E7EB', color: isDark ? '#D1D5DB' : '#374151' }}>
                            {!emp.avatar && `${emp.firstName[0]}${emp.lastName[0]}`}
                          </Avatar>
                          <Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                              <Typography variant="body2" component="span" sx={{ fontWeight: 700, lineHeight: 1.2 }}>{emp.firstName} {emp.lastName}</Typography>
                              {isSelf && <Chip label="تۆ" size="small" sx={{ fontSize: 9, fontWeight: 700, height: 18, borderRadius: 1, bgcolor: '#EEF2FF', color: '#4F46E5' }} />}
                            </Box>
                            <Typography variant="caption" color="text.secondary">{emp.email}</Typography>
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 500, color: 'text.secondary' }}>{emp.department?.name || '—'}</Typography>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" color="text.secondary">{emp.jobTitle || '—'}</Typography>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Chip label={ROLE_KU[emp.role] ?? emp.role} size="small" sx={{ fontWeight: 700, fontSize: 10, borderRadius: 2, bgcolor: chipBg, color: chipText, border: 'none' }} />
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Select size="small" value={emp.pendingRole} disabled={emp.saving || isSelf} onChange={e => setPendingRole(emp.id, e.target.value)} sx={{ borderRadius: 2, fontSize: '0.8125rem', fontWeight: 600, minWidth: 180, bgcolor: isDirty ? (isDark ? 'rgba(245,158,11,0.08)' : '#FFFBEB') : (isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB'), '& .MuiOutlinedInput-notchedOutline': { borderColor: isDirty ? '#F59E0B' : borderCol }, '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: isDirty ? '#D97706' : '#9CA3AF' } }}>
                          {Object.entries(ROLE_KU).map(([value, label]) => (
                            <MenuItem key={value} value={value} sx={{ fontSize: '0.8125rem', fontWeight: 500 }}>{label}</MenuItem>
                          ))}
                        </Select>
                        {isSelf && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, fontSize: 10 }}>ناتوانی رۆڵی خۆت بگۆڕی</Typography>}
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Tooltip title="دەسەڵاتەکان (پەڕە و کردار)" arrow>
                            <IconButton size="small" onClick={() => openPageModal(emp)} sx={{ color: emp.permissions.length > 0 ? '#6366F1' : 'text.secondary', border: '1px solid', borderColor: emp.permissions.length > 0 ? '#6366F1' : borderCol, borderRadius: 1.5, p: 0.75, '&:hover': { bgcolor: 'rgba(99,102,241,0.08)' } }}>
                              <FileLock2 size={15} />
                            </IconButton>
                          </Tooltip>
                          {emp.saving ? (
                            <CircularProgress size={22} thickness={4} />
                          ) : (
                            <Tooltip title={!isDirty ? 'هیچ گۆڕانکارییەک نییە' : 'پاشەکەوتکردن'} arrow>
                              <span>
                                <Button size="small" variant={isDirty ? 'contained' : 'outlined'} disabled={!isDirty || isSelf} onClick={() => handleSave(emp)} startIcon={<Save size={14} />} sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 2, minWidth: 100, ...(isDirty && { bgcolor: '#6366F1', '&:hover': { bgcolor: '#4F46E5' } }) }}>
                                  پاشەکەوتکردن
                                </Button>
                              </span>
                            </Tooltip>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {!loading && filtered.length > 0 && (
          <>
            <Divider sx={{ borderColor: borderCol }} />
            <Box sx={{ px: 3, py: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Typography variant="caption" color="text.secondary">
                کۆی {filtered.length} کارمەند {search ? `(فلتەرکراو لە ${employees.length})` : ''}
              </Typography>
              {pendingChanges > 0 && (
                <Typography variant="caption" sx={{ color: '#D97706', fontWeight: 600 }}>
                  {pendingChanges} گۆڕانکاری پاشەکەوت نەکراوە — دوگمەی پاشەکەوتکردن بدە
                </Typography>
              )}
            </Box>
          </>
        )}
      </Card>

      {pendingChanges > 0 && (
        <Box sx={{ position: 'fixed', bottom: { xs: 80, md: 32 }, insetInlineEnd: 32, zIndex: 1300 }}>
          <Button variant="contained" disabled={savingAll} onClick={handleSaveAll} startIcon={savingAll ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <Save size={16} />} sx={{ borderRadius: 3, px: 3, py: 1.25, fontWeight: 800, fontSize: 13, background: 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)', boxShadow: '0 4px 20px rgba(99,102,241,0.45)', '&:hover': { background: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)', boxShadow: '0 6px 28px rgba(99,102,241,0.55)', transform: 'translateY(-2px)' }, transition: 'all 0.2s ease' }}>
            {savingAll ? 'پاشەکەوتکردن...' : `پاشەکەوتکردنی هەموو (${pendingChanges})`}
          </Button>
        </Box>
      )}

      {/* ── Modal-ی دەسەڵاتەکان ────────────────────────────────────────────── */}
      <Dialog open={pageModal.open} onClose={() => !pageModal.saving && setPageModal(prev => ({ ...prev, open: false }))} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3, bgcolor: isDark ? '#1E1E2E' : '#fff' } }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, background: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)', color: '#fff', borderRadius: '12px 12px 0 0' }}>
          <FileLock2 size={20} />
          <Box>
            <Typography variant="subtitle1" fontWeight={700} lineHeight={1.2}>دەسەڵاتەکان</Typography>
            {pageModal.emp && (
              <Typography variant="caption" sx={{ opacity: 0.85 }}>
                {pageModal.emp.firstName} {pageModal.emp.lastName} — {ROLE_KU[pageModal.emp.role] ?? pageModal.emp.role}
              </Typography>
            )}
          </Box>
        </DialogTitle>

        <DialogContent sx={{ pt: 2, pb: 1, px: 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, pb: 1.5, borderBottom: '1px solid', borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#F3F4F6' }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
              {pageModal.pendingPermissions.length} / {ALL_PERMISSION_KEYS.length} هەڵبژێردراوە
            </Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button size="small" variant="outlined" onClick={() => setPageModal(prev => ({ ...prev, pendingPermissions: [] }))} sx={{ fontSize: 10, py: 0.25, px: 1.25, borderRadius: 1.5, minWidth: 0, borderColor: borderCol }}>
                لابردنی هەمووی
              </Button>
              <Button size="small" variant="contained" onClick={() => setPageModal(prev => ({ ...prev, pendingPermissions: ALL_PERMISSION_KEYS }))} sx={{ fontSize: 10, py: 0.25, px: 1.25, borderRadius: 1.5, minWidth: 0, bgcolor: '#6366F1', '&:hover': { bgcolor: '#4F46E5' } }}>
                دیاریکردنی هەمووی
              </Button>
            </Box>
          </Box>

          {PERMISSION_GROUPS.map(group => (
            <Box key={group.group} sx={{ mb: 2.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10, letterSpacing: 0.5, color: '#6366F1', display: 'block', mb: 1, px: 0.5 }}>
                {group.group}
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                {group.items.map(item => {
                  const checked = pageModal.pendingPermissions.includes(item.key);
                  return (
                    <Box key={item.key} onClick={() => togglePermission(item.key)} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1.5, py: 1, borderRadius: 1.5, cursor: 'pointer', border: '1px solid', borderColor: checked ? '#6366F1' : (isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB'), bgcolor: checked ? 'rgba(99,102,241,0.07)' : (isDark ? 'rgba(255,255,255,0.02)' : '#FAFAFA'), transition: 'all 0.15s', '&:hover': { bgcolor: checked ? 'rgba(99,102,241,0.12)' : (isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6') } }}>
                      <Typography variant="body2" sx={{ fontWeight: checked ? 600 : 400, fontSize: 12, color: checked ? '#6366F1' : 'text.primary', lineHeight: 1.3, flex: 1, pr: 0.5 }}>
                        {item.labelKu}
                      </Typography>
                      <Switch checked={checked} size="small" onClick={e => e.stopPropagation()} onChange={() => togglePermission(item.key)} sx={{ flexShrink: 0, '& .MuiSwitch-switchBase.Mui-checked': { color: '#6366F1' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#6366F1' } }} />
                    </Box>
                  );
                })}
              </Box>
            </Box>
          ))}
        </DialogContent>

        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setPageModal(prev => ({ ...prev, open: false }))} disabled={pageModal.saving} variant="outlined" sx={{ borderRadius: 2, flex: 1 }}>
            پاشگەزبوونەوە
          </Button>
          <Button onClick={savePermissions} disabled={pageModal.saving} variant="contained" startIcon={pageModal.saving ? <CircularProgress size={14} color="inherit" /> : <Save size={14} />} sx={{ borderRadius: 2, flex: 2, fontWeight: 700, background: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)', '&:hover': { background: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)' } }}>
            پاشەکەوتکردن
          </Button>
        </DialogActions>
      </Dialog>

      <style>{`@keyframes spin { 0%{transform:rotate(0deg)} 100%{transform:rotate(360deg)} }`}</style>
    </Box>
  );
}