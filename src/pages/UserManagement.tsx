import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Avatar, Chip, IconButton,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Select, MenuItem, Button, TextField, InputAdornment,
  CircularProgress, Skeleton, Tooltip, Divider, FormControl, InputLabel,
  Dialog, DialogTitle, DialogContent, DialogActions, Switch, Tabs, Tab,
  TablePagination, Grid, Stack
} from '@mui/material';
import { Search, ShieldCheck, Users, Save, FileLock2, Settings2, Pen, UserCog, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { employeesApi, departmentsApi, permissionGroupsApi } from '../services/api';
import { getDynamicPermissions, getAllDynamicPermissionKeys } from '../config/permissions';
import { PAGE_REGISTRY } from '../config/pages';
import { UserRole } from '../types';
import { toast } from '../lib/toast';

// ── Kurdish role labels ───────────────────────────────────────────────────────
const ROLE_KU: Record<string, string> = {
  SUPER_ADMIN: 'بەڕێوەبەری گشتی',
  HR_MANAGER: 'سەرچاوە مرۆییەکان',
  DEPT_HEAD: 'سەرۆک بەش',
  STAFF: 'کارمەندی ئاسایی',
  ACCOUNTING: 'ژمێرداری',
  DRIVER: 'شۆفێر',
};

// ── Role badge colours ────────────────────────────────────────────────────────
const ROLE_COLOR: Record<string, { bg: string; text: string; border: string }> = {
  SUPER_ADMIN: { bg: '#EEF2FF', text: '#4F46E5', border: '#C7D2FE' },
  HR_MANAGER: { bg: '#ECFDF5', text: '#059669', border: '#A7F3D0' },
  DEPT_HEAD: { bg: '#FFFBEB', text: '#D97706', border: '#FDE68A' },
  STAFF: { bg: '#F3F4F6', text: '#6B7280', border: '#E5E7EB' },
  ACCOUNTING: { bg: '#FFF7ED', text: '#EA580C', border: '#FED7AA' },
  DRIVER: { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
};

const ROLE_DARK: Record<string, { bg: string; text: string }> = {
  SUPER_ADMIN: { bg: 'rgba(99,102,241,0.15)', text: '#818CF8' },
  HR_MANAGER: { bg: 'rgba(16,185,129,0.12)', text: '#34D399' },
  DEPT_HEAD: { bg: 'rgba(245,158,11,0.12)', text: '#FBBF24' },
  STAFF: { bg: 'rgba(107,114,128,0.12)', text: '#9CA3AF' },
  ACCOUNTING: { bg: 'rgba(234,88,12,0.12)', text: '#FB923C' },
  DRIVER: { bg: 'rgba(16,185,129,0.14)', text: '#34D399' },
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
  customPermissions: Record<string, boolean>;
  permissionGroupId?: string | null;
  pendingRole: string;
  saving: boolean;
}

interface PageModalState {
  open: boolean;
  emp?: EmpRow | null;
  groupId?: string | null;
  groupName?: string;
  pendingPermissions: Record<string, boolean>;
  saving: boolean;
}

export default function UserManagement() {
  const { user, updateSession } = useAuth();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';

  const [employees, setEmployees] = useState<EmpRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [savingAll, setSavingAll] = useState(false);
  const [pageModal, setPageModal] = useState<PageModalState>({ open: false, emp: null, pendingPermissions: {}, saving: false });
  const [departments, setDepartments] = useState<any[]>([]);
  const [permissionGroups, setPermissionGroups] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState(0);
  const [editModal, setEditModal] = useState({ open: false, emp: null as EmpRow | null, saving: false });
  const [editForm, setEditForm] = useState({ firstName: '', lastName: '', email: '', password: '', departmentId: '', jobTitle: '' });
  const [assignDeptModal, setAssignDeptModal] = useState({ open: false, groupId: '', groupName: '', departmentId: '', saving: false });

  const PERMISSION_GROUPS = useMemo(() => getDynamicPermissions(), []);
  const ALL_PERMISSION_KEYS = useMemo(() => getAllDynamicPermissionKeys(), []);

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
            customPermissions: e.customPermissions ?? {},
            permissionGroupId: e.permissionGroupId ?? null,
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

  const loadDepts = useCallback(async () => {
    try {
      const res = await departmentsApi.getAll();
      setDepartments(res);
    } catch {}
  }, []);

  const loadGroups = useCallback(async () => {
    try {
      const res = await permissionGroupsApi.getAll();
      setPermissionGroups(res);
    } catch {}
  }, []);

  useEffect(() => { load(); loadDepts(); loadGroups(); }, [load, loadDepts, loadGroups]);

  const setPendingRole = (id: string, role: string) => {
    setEmployees(prev => prev.map(e => e.id === id ? { ...e, pendingRole: role } : e));
  };

  const handleSave = async (emp: EmpRow) => {
    if (emp.pendingRole === emp.role) return;

    const pendingRoleStr = emp.pendingRole.toUpperCase();
    if (emp.id === user?.id && pendingRoleStr !== 'SUPER_ADMIN' && emp.pendingRole !== 'سەرپەرشتیار' && pendingRoleStr !== 'SUPER ADMIN') {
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
    const matchGroup = groupFilter === 'ALL' || (groupFilter === 'NONE' ? !e.permissionGroupId : e.permissionGroupId === groupFilter);
    const matchRole = roleFilter === 'ALL' || e.role === roleFilter;

    return matchSearch && matchDept && matchGroup && matchRole;
  });

  const paginated = filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

  const handlePageChange = (event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleRowsPerPageChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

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
    let initialPerms: Record<string, boolean> = { ...(emp.customPermissions || {}) };
    if (Object.keys(initialPerms).length === 0) {
      initialPerms = {};
      const roleUpper = (emp.role || '').toUpperCase();
      const isHr = roleUpper === 'HR_MANAGER' || roleUpper === 'HR MANAGER' || roleUpper === 'HR' || emp.role === 'بەڕێوەبەری سەرچاوە مرۆییەکان' || emp.role === 'سەرچاوە مرۆییەکان';
      const isSuper = roleUpper === 'SUPER_ADMIN' || roleUpper === 'ADMIN' || emp.role === 'سەرپەرشتیار' || emp.role === 'بەڕێوەبەری گشتی';
      const isDeptHead = roleUpper === 'DEPT_HEAD' || roleUpper === 'DEPARTMENT_HEAD' || emp.role === 'سەرۆک بەش';

      if (isSuper) {
        ALL_PERMISSION_KEYS.forEach(k => { initialPerms[k] = true; });
      } else {
        const defaultRolePages = PAGE_REGISTRY.filter(p => {
          if (isHr) return p.roles.includes(UserRole.HR_MANAGER);
          if (isDeptHead) return p.roles.includes(UserRole.DEPT_HEAD);
          return p.roles.includes(UserRole.STAFF);
        }).map(p => `page:${p.key}`);

        defaultRolePages.forEach(p => { initialPerms[p] = true; });

        if (isHr) {
          initialPerms['view:attendance'] = true;
          initialPerms['action:staff:create'] = true;
          initialPerms['action:staff:edit'] = true;
          initialPerms['action:attendance:view_team'] = true;
          initialPerms['action:attendance:edit'] = true;
          initialPerms['action:leave:view_department'] = true;
          initialPerms['action:leave:approve_hr'] = true;
          initialPerms['action:payroll:edit'] = true;
          initialPerms['action:fleet:create'] = true;
          initialPerms['action:fleet:edit'] = true;
          initialPerms['action:inventory:read'] = true;
          initialPerms['action:inventory:create'] = true;
          initialPerms['action:inventory:update'] = true;
        } else if (isDeptHead) {
          initialPerms['view:attendance'] = true;
          initialPerms['action:attendance:view_team'] = true;
          initialPerms['action:leave:view_department'] = true;
          initialPerms['action:leave:approve_head'] = true;
        }
      }
    }
    setPageModal({ open: true, emp, pendingPermissions: initialPerms, saving: false });
  };

  const togglePermission = (permissionKey: string) => {
    setPageModal(prev => {
      if (prev.emp?.role === 'SUPER_ADMIN') return prev; // Super admin cannot be changed
      const current = prev.pendingPermissions[permissionKey] === true;
      return {
        ...prev,
        pendingPermissions: {
          ...prev.pendingPermissions,
          [permissionKey]: !current,
        },
      };
    });
  };

  const openEditModal = (emp: EmpRow) => {
    setEditForm({
      firstName: emp.firstName || '',
      lastName: emp.lastName || '',
      email: emp.email || '',
      password: '',
      departmentId: emp.department?.id || '',
      jobTitle: emp.jobTitle || ''
    });
    setEditModal({ open: true, emp, saving: false });
  };

  const handleEditSave = async () => {
    if (!editModal.emp) return;
    setEditModal(prev => ({ ...prev, saving: true }));
    try {
      const payload: any = {
        firstName: editForm.firstName,
        lastName: editForm.lastName,
        email: editForm.email,
        jobTitle: editForm.jobTitle,
        departmentId: editForm.departmentId || null
      };
      if (editForm.password) payload.password = editForm.password;
      
      await employeesApi.update(editModal.emp.id, payload);
      toast.success('زانیارییەکان بە سەرکەوتوویی نوێ کرانەوە');
      setEditModal({ open: false, emp: null, saving: false });
      load(true);
    } catch (err: any) {
      toast.error(err?.message || 'هەڵە لە نوێکردنەوەی زانیارییەکان');
      setEditModal(prev => ({ ...prev, saving: false }));
    }
  };

  const savePermissions = async () => {
    setPageModal(prev => ({ ...prev, saving: true }));
    try {
      // Filter out legacy keys and map all dynamic keys to explicit boolean values
      const cleanPermissions: Record<string, boolean> = {};
      ALL_PERMISSION_KEYS.forEach(key => {
        cleanPermissions[key] = pageModal.pendingPermissions[key] === true;
      });

      if (pageModal.emp) {
        const empName = `${pageModal.emp.firstName} ${pageModal.emp.lastName}`;
        await employeesApi.updatePermissions(pageModal.emp.id, cleanPermissions);
        setEmployees(prev =>
          prev.map(e =>
            e.id === pageModal.emp!.id ? { ...e, customPermissions: cleanPermissions } : e
          )
        );
        toast.success(`دەسەڵاتەکانی ${empName} نوێ کرایەوە`);
      } else if (pageModal.groupId !== undefined) {
        if (!pageModal.groupName?.trim()) {
          toast.error('ناوی گرووپ پێویستە');
          setPageModal(prev => ({ ...prev, saving: false }));
          return;
        }
        if (pageModal.groupId && pageModal.groupId !== 'NEW') {
          await permissionGroupsApi.update(pageModal.groupId, { name: pageModal.groupName.trim(), permissions: cleanPermissions });
          toast.success('گرووپ نوێ کرایەوە');
        } else {
          await permissionGroupsApi.create({ name: pageModal.groupName.trim(), permissions: cleanPermissions });
          toast.success('گرووپ دروستکرا');
        }

        loadGroups();
      }
      setPageModal({ open: false, emp: null, groupId: null, pendingPermissions: {}, saving: false });
      if (pageModal.emp) load(true);
      await updateSession();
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
      <Tabs value={activeTab} onChange={(_, val) => setActiveTab(val)} sx={{ mb: 3, borderBottom: 1, borderColor: borderCol, '& .MuiTab-root': { fontWeight: 700, fontSize: 14 } }}>
        <Tab label="بەکار‌هێنەران (Users)" />
        <Tab label="گرووپەکانی دەسەڵات (Permission Groups)" />
      </Tabs>

      {activeTab === 0 && (
        <>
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
        <Box sx={{ px: 3, py: 2, borderBottom: `1px solid ${borderCol}` }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                لیستی کارمەندان
              </Typography>
              <Chip label={`${filtered.length} کارمەند`} size="small" sx={{ fontWeight: 600, fontSize: 11, borderRadius: 2 }} />
              {pendingChanges > 0 && (
                <Chip label={`${pendingChanges} گۆڕانکاری پاشەکەوت نەکراو`} size="small" color="warning" sx={{ fontWeight: 600, fontSize: 11, borderRadius: 2 }} />
              )}
            </Box>
          </Box>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <TextField fullWidth size="small" placeholder="گەڕان بەدوای کارمەند..." value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', '& fieldset': { borderColor: borderCol } } }} InputProps={{ startAdornment: <InputAdornment position="start"><Search size={15} color="#9CA3AF" /></InputAdornment> }} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel sx={{ fontSize: 13 }}>بەش</InputLabel>
                <Select value={deptFilter} label="بەش" onChange={e => { setDeptFilter(e.target.value); setPage(0); }} sx={{ borderRadius: 2, fontSize: '0.8125rem', bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', '& .MuiOutlinedInput-notchedOutline': { borderColor: borderCol } }}>
                  <MenuItem value="ALL" sx={{ fontSize: '0.8125rem' }}>هەموو بەشەکان</MenuItem>
                  {uniqueDepts.map(d => <MenuItem key={d} value={d} sx={{ fontSize: '0.8125rem' }}>{d}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel sx={{ fontSize: 13 }}>گرووپی دەسەڵات</InputLabel>
                <Select value={groupFilter} label="گرووپی دەسەڵات" onChange={e => { setGroupFilter(e.target.value); setPage(0); }} sx={{ borderRadius: 2, fontSize: '0.8125rem', bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', '& .MuiOutlinedInput-notchedOutline': { borderColor: borderCol } }}>
                  <MenuItem value="ALL" sx={{ fontSize: '0.8125rem' }}>هەموو گرووپەکان</MenuItem>
                  <MenuItem value="NONE" sx={{ fontSize: '0.8125rem' }}>بێ گرووپ</MenuItem>
                  {permissionGroups.map(g => <MenuItem key={g.id} value={g.id} sx={{ fontSize: '0.8125rem' }}>{g.name}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <FormControl fullWidth size="small">
                <InputLabel sx={{ fontSize: 13 }}>ڕۆڵ</InputLabel>
                <Select value={roleFilter} label="ڕۆڵ" onChange={e => { setRoleFilter(e.target.value); setPage(0); }} sx={{ borderRadius: 2, fontSize: '0.8125rem', bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', '& .MuiOutlinedInput-notchedOutline': { borderColor: borderCol } }}>
                  <MenuItem value="ALL" sx={{ fontSize: '0.8125rem' }}>هەموو ڕۆڵەکان</MenuItem>
                  {Object.entries(ROLE_KU).map(([val, label]) => <MenuItem key={val} value={val} sx={{ fontSize: '0.8125rem' }}>{label}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </Box>

        <TableContainer sx={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <Table sx={{ minWidth: 700 }}>
            <TableHead>
              <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'text.secondary', bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB', whiteSpace: 'nowrap', borderBottom: `1px solid ${borderCol}` } }}>
                <TableCell sx={{ pl: 3 }}>کارمەند</TableCell>
                <TableCell>بەش</TableCell>
                <TableCell>پیشە</TableCell>
                <TableCell>گرووپی دەسەڵات</TableCell>
                <TableCell>رۆڵی ئێستا</TableCell>
                <TableCell>رۆڵی نوێ</TableCell>
                <TableCell align="center">کردار</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 7 }).map((__, j) => (
                      <TableCell key={j} sx={{ py: 2 }}><Skeleton height={36} sx={{ borderRadius: 1 }} /></TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} sx={{ textAlign: 'center', py: 8 }}>
                    <Users size={40} color="#D1D5DB" style={{ marginBottom: 12 }} />
                    <Typography color="text.secondary">{search ? 'هیچ کارمەندێک نەدۆزرایەوە' : 'هیچ کارمەندێک نییە'}</Typography>
                  </TableCell>
                </TableRow>
              ) : (
                paginated.map((emp, idx) => {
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
                        <Select
                          size="small"
                          value={emp.permissionGroupId || ''}
                          displayEmpty
                          onChange={async (e) => {
                            const val = e.target.value;
                            try {
                              if (val) {
                                await permissionGroupsApi.assign(val, emp.id);
                              } else {
                                await employeesApi.update(emp.id, { permissionGroupId: null });
                              }
                              toast.success('گرووپی دەسەڵات دیاریکرا');
                              if (emp.id === user?.id) {
                                await updateSession();
                              }
                              load(true);
                            } catch {
                              toast.error('هەڵە لە دیاریکردنی گرووپ');
                            }
                          }}
                          sx={{ borderRadius: 2, fontSize: '0.8125rem', minWidth: 140, bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB', '& .MuiOutlinedInput-notchedOutline': { borderColor: borderCol } }}
                        >
                          <MenuItem value="" sx={{ fontStyle: 'italic', fontSize: '0.8125rem' }}>بێ گرووپ (دەسەڵاتی تایبەت)</MenuItem>
                          {permissionGroups.map(g => (
                            <MenuItem key={g.id} value={g.id} sx={{ fontSize: '0.8125rem' }}>{g.name}</MenuItem>
                          ))}
                        </Select>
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
                          <Tooltip title="دەستکاری زانیارییەکان">
                            <Box>
                              <IconButton size="small" onClick={() => openEditModal(emp)} sx={{ color: 'text.secondary', border: '1px solid', borderColor: borderCol, borderRadius: 1.5, p: 0.75, '&:hover': { color: '#3B82F6', borderColor: '#3B82F6', bgcolor: 'rgba(59,130,246,0.08)' } }}>
                                <Pen size={14} />
                              </IconButton>
                            </Box>
                          </Tooltip>
                          <Tooltip title="دەسەڵاتەکان">
                            <Box>
                              <IconButton size="small" onClick={() => openPageModal(emp)} sx={{ color: Object.keys(emp.customPermissions).length > 0 ? '#6366F1' : 'text.secondary', border: '1px solid', borderColor: Object.keys(emp.customPermissions).length > 0 ? '#6366F1' : borderCol, borderRadius: 1.5, p: 0.75, '&:hover': { bgcolor: 'rgba(99,102,241,0.08)' } }}>
                                <Settings2 size={14} />
                              </IconButton>
                            </Box>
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
          <TablePagination
            component="div"
            count={filtered.length}
            page={page}
            onPageChange={handlePageChange}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={handleRowsPerPageChange}
            labelRowsPerPage="ژمارەی ڕیزەکان لە پەڕەیەکدا:"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} لە ${count !== -1 ? count : `زیاتر لە ${to}`}`}
            sx={{ borderTop: `1px solid ${borderCol}` }}
          />
        )}
      </Card>

      {pendingChanges > 0 && (
        <Box sx={{ position: 'fixed', bottom: { xs: 80, md: 32 }, insetInlineEnd: 32, zIndex: 1300 }}>
          <Button variant="contained" disabled={savingAll} onClick={handleSaveAll} startIcon={savingAll ? <CircularProgress size={16} sx={{ color: '#fff' }} /> : <Save size={16} />} sx={{ borderRadius: 3, px: 3, py: 1.25, fontWeight: 800, fontSize: 13, background: 'linear-gradient(135deg, #6366F1 0%, #4F46E5 100%)', boxShadow: '0 4px 20px rgba(99,102,241,0.45)', '&:hover': { background: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)', boxShadow: '0 6px 28px rgba(99,102,241,0.55)', transform: 'translateY(-2px)' }, transition: 'all 0.2s ease' }}>
            {savingAll ? 'پاشەکەوتکردن...' : `پاشەکەوتکردنی هەموو (${pendingChanges})`}
          </Button>
        </Box>
      )}
        </>
      )}

      {activeTab === 1 && (
        <Card sx={{ borderRadius: 3, border: `1px solid ${borderCol}`, boxShadow: 'none', overflow: 'hidden' }}>
          <Box sx={{ px: 3, py: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${borderCol}` }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                گرووپەکانی دەسەڵات
              </Typography>
              <Chip label={`${permissionGroups.length} گرووپ`} size="small" sx={{ fontWeight: 600, fontSize: 11, borderRadius: 2 }} />
            </Box>
            <Button
              variant="contained"
              startIcon={<Plus size={16} />}
              onClick={() => setPageModal({ open: true, groupId: 'NEW', groupName: '', pendingPermissions: {}, saving: false })}
              sx={{ borderRadius: 2, fontWeight: 600, bgcolor: '#3B82F6', '&:hover': { bgcolor: '#2563EB' } }}
            >
              دروستکردنی گرووپ
            </Button>
          </Box>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 12, color: 'text.secondary', bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB' } }}>
                  <TableCell>ناوی گرووپ</TableCell>
                  <TableCell align="center">ژمارەی دەسەڵاتەکان</TableCell>
                  <TableCell align="center">ژمارەی بەکارهێنەران</TableCell>
                  <TableCell align="center">کردارەکان</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {permissionGroups.map(g => {
                  const permCount = Object.keys(g.permissions || {}).length;
                  return (
                    <TableRow key={g.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{g.name}</TableCell>
                      <TableCell align="center">
                        <Chip label={permCount} size="small" sx={{ bgcolor: 'rgba(99,102,241,0.1)', color: '#6366F1', fontWeight: 700 }} />
                      </TableCell>
                      <TableCell align="center">{g._count?.employees ?? 0}</TableCell>
                      <TableCell align="center">
                        <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1 }}>
                          <Tooltip title="دەستکاری دەسەڵاتەکان">
                            <IconButton size="small" onClick={() => setPageModal({ open: true, groupId: g.id, groupName: g.name, pendingPermissions: g.permissions || {}, saving: false })} sx={{ color: 'text.secondary', '&:hover': { color: '#3B82F6' } }}>
                              <Settings2 size={18} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="پەیوەستکردن بە بەشەوە">
                            <IconButton size="small" onClick={() => setAssignDeptModal({ open: true, groupId: g.id, groupName: g.name, departmentId: '', saving: false })} sx={{ color: 'text.secondary', '&:hover': { color: '#10B981' } }}>
                              <Users size={18} />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="سڕینەوەی گرووپ">
                            <IconButton size="small" onClick={async () => {
                              if (confirm('دڵنیای لە سڕینەوەی ئەم گرووپە؟')) {
                                try {
                                  await permissionGroupsApi.delete(g.id);
                                  toast.success('گرووپ سڕایەوە');
                                  loadGroups();
                                } catch { toast.error('هەڵە لە سڕینەوەی گرووپ'); }
                              }
                            }} sx={{ color: 'text.secondary', '&:hover': { color: '#EF4444' } }}>
                              <Trash2 size={18} />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {permissionGroups.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} sx={{ textAlign: 'center', py: 4 }}>
                      <Typography color="text.secondary">هیچ گرووپێک نەدۆزرایەوە</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>
      )}

      {/* ── Modal-ی دەستکاری کارمەند ───────────────────────────────────────── */}
      <Dialog open={editModal.open} onClose={() => !editModal.saving && setEditModal(prev => ({ ...prev, open: false }))} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3, bgcolor: isDark ? '#1E1E2E' : '#fff', '& .MuiOutlinedInput-root': { '& fieldset': { borderColor: borderCol } } } }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, background: 'linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)', color: '#fff', borderRadius: '12px 12px 0 0' }}>
          <UserCog size={20} />
          <Typography variant="subtitle1" component="div" fontWeight={700}>دەستکاری زانیارییەکان</Typography>
        </DialogTitle>
        <DialogContent sx={{ pt: 3, pb: 1, px: 3, display: 'flex', flexDirection: 'column', gap: 2.5, mt: 1 }}>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField fullWidth label="ناوی یەکەم" size="small" value={editForm.firstName || ""} onChange={e => setEditForm(prev => ({ ...prev, firstName: e.target.value }))} />
            <TextField fullWidth label="ناوی دووەم" size="small" value={editForm.lastName || ""} onChange={e => setEditForm(prev => ({ ...prev, lastName: e.target.value }))} />
          </Box>
          <TextField fullWidth label="ئیمەیڵ" type="email" size="small" value={editForm.email || ""} onChange={e => setEditForm(prev => ({ ...prev, email: e.target.value }))} dir="ltr" />
          <TextField fullWidth label="تێپەڕەوشەی نوێ (ئارەزوومەندانە)" type="password" size="small" value={editForm.password || ""} onChange={e => setEditForm(prev => ({ ...prev, password: e.target.value }))} dir="ltr" placeholder="********" />
          
          <Box sx={{ display: 'flex', gap: 2 }}>
            <FormControl fullWidth size="small">
              <InputLabel>بەش</InputLabel>
              <Select value={editForm.departmentId || ""} label="بەش" onChange={e => setEditForm(prev => ({ ...prev, departmentId: e.target.value }))}>
                <MenuItem value=""><em>بێ بەش</em></MenuItem>
                {departments.map(d => (
                  <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField fullWidth label="پیشە" size="small" value={editForm.jobTitle || ""} onChange={e => setEditForm(prev => ({ ...prev, jobTitle: e.target.value }))} />
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setEditModal(prev => ({ ...prev, open: false }))} disabled={editModal.saving} variant="outlined" sx={{ borderRadius: 2, flex: 1, borderColor: borderCol }}>
            پاشگەزبوونەوە
          </Button>
          <Button onClick={handleEditSave} disabled={editModal.saving} variant="contained" startIcon={editModal.saving ? <CircularProgress size={14} color="inherit" /> : <Save size={14} />} sx={{ borderRadius: 2, flex: 2, fontWeight: 700, bgcolor: '#3B82F6', '&:hover': { bgcolor: '#2563EB' } }}>
            پاشەکەوتکردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Modal-ی پەیوەستکردن بە بەشەوە ───────────────────────────────────────── */}
      <Dialog open={assignDeptModal.open} onClose={() => !assignDeptModal.saving && setAssignDeptModal(prev => ({ ...prev, open: false }))} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3, bgcolor: isDark ? '#1E1E2E' : '#fff' } }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)', color: '#fff', borderRadius: '12px 12px 0 0' }}>
          <Users size={20} />
          <Typography variant="subtitle1" component="div" fontWeight={700}>پەیوەستکردنی {assignDeptModal.groupName} بە بەش</Typography>
        </DialogTitle>
        <DialogContent sx={{ pt: 3, pb: 1, px: 3 }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            بە هەڵبژاردنی بەشێک، سەرجەم کارمەندەکانی ئەو بەشە بە شێوەیەکی ئۆتۆماتیکی ئەم گرووپەی دەسەڵاتیان پێ دەدرێت.
          </Typography>
          <FormControl fullWidth size="small">
            <InputLabel>بەش هەڵبژێرە</InputLabel>
            <Select value={assignDeptModal.departmentId || ""} label="بەش هەڵبژێرە" onChange={e => setAssignDeptModal(prev => ({ ...prev, departmentId: e.target.value }))}>
              {departments.map(d => (
                <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button onClick={() => setAssignDeptModal(prev => ({ ...prev, open: false }))} disabled={assignDeptModal.saving} variant="outlined" sx={{ borderRadius: 2, flex: 1, borderColor: borderCol }}>
            پاشگەزبوونەوە
          </Button>
          <Button 
            onClick={async () => {
              if (!assignDeptModal.departmentId) return toast.error('تکایە بەشێک هەڵبژێرە');
              setAssignDeptModal(prev => ({ ...prev, saving: true }));
              try {
                await permissionGroupsApi.assignToDepartment(assignDeptModal.groupId, assignDeptModal.departmentId);
                toast.success('بە سەرکەوتوویی جێبەجێ کرا');
                loadGroups();
                load(true);
                await updateSession();
                setAssignDeptModal(prev => ({ ...prev, open: false }));
              } catch {
                toast.error('هەڵە لە جێبەجێکردن');
              } finally {
                setAssignDeptModal(prev => ({ ...prev, saving: false }));
              }
            }} 
            disabled={assignDeptModal.saving} 
            variant="contained" 
            startIcon={assignDeptModal.saving ? <CircularProgress size={14} color="inherit" /> : <Save size={14} />} 
            sx={{ borderRadius: 2, flex: 2, fontWeight: 700, bgcolor: '#10B981', '&:hover': { bgcolor: '#059669' } }}
          >
            پاشەکەوتکردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Modal-ی دەسەڵاتەکان ────────────────────────────────────────────── */}
      <Dialog open={pageModal.open} onClose={() => !pageModal.saving && setPageModal(prev => ({ ...prev, open: false }))} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3, bgcolor: isDark ? '#1E1E2E' : '#fff' } }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, background: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)', color: '#fff', borderRadius: '12px 12px 0 0' }}>
          <FileLock2 size={20} />
          <Box>
            <Typography variant="subtitle1" component="div" fontWeight={700} lineHeight={1.2}>
              {pageModal.emp ? 'دەسەڵاتەکان' : (pageModal.groupId === 'NEW' ? 'دروستکردنی گرووپ' : 'دەستکاری گرووپ')}
            </Typography>
            {pageModal.emp && (
              <Typography variant="caption" sx={{ opacity: 0.85 }}>
                {pageModal.emp.firstName} {pageModal.emp.lastName} — {ROLE_KU[pageModal.emp.role] ?? pageModal.emp.role}
              </Typography>
            )}
          </Box>
        </DialogTitle>

        <DialogContent sx={{ pt: 2, pb: 1, px: 2.5 }}>
          {!pageModal.emp && (
            <Box sx={{ mb: 3, mt: 1 }}>
              <TextField
                fullWidth
                size="small"
                label="ناوی گرووپ"
                value={pageModal.groupName || ''}
                onChange={e => setPageModal(prev => ({ ...prev, groupName: e.target.value }))}
              />
            </Box>
          )}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, pb: 1.5, borderBottom: '1px solid', borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#F3F4F6' }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
              {Object.keys(pageModal.pendingPermissions).filter(k => pageModal.pendingPermissions[k]).length} / {ALL_PERMISSION_KEYS.length} هەڵبژێردراوە
            </Typography>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button size="small" variant="outlined" onClick={() => setPageModal(prev => ({ ...prev, pendingPermissions: {} }))} disabled={pageModal.emp?.role === 'SUPER_ADMIN' || pageModal.emp?.role === 'سەرپەرشتیار' || pageModal.emp?.role?.toUpperCase() === 'SUPER ADMIN'} sx={{ fontSize: 10, py: 0.25, px: 1.25, borderRadius: 1.5, minWidth: 0, borderColor: borderCol }}>
                لابردنی هەمووی
              </Button>
              <Button size="small" variant="contained" onClick={() => setPageModal(prev => {
                const all: Record<string, boolean> = {};
                ALL_PERMISSION_KEYS.forEach(k => { all[k] = true; });
                return { ...prev, pendingPermissions: all };
              })} disabled={pageModal.emp?.role === 'SUPER_ADMIN' || pageModal.emp?.role === 'سەرپەرشتیار' || pageModal.emp?.role?.toUpperCase() === 'SUPER ADMIN'} sx={{ fontSize: 10, py: 0.25, px: 1.25, borderRadius: 1.5, minWidth: 0, bgcolor: '#6366F1', '&:hover': { bgcolor: '#4F46E5' } }}>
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
                  const roleStr = (pageModal.emp?.role || '').toUpperCase();
                  const isSuperAdmin = roleStr === 'SUPER_ADMIN' || pageModal.emp?.role === 'سەرپەرشتیار' || roleStr === 'SUPER ADMIN';
                  const checked = isSuperAdmin ? true : pageModal.pendingPermissions[item.key] === true;
                  return (
                    <Box key={item.key} onClick={() => !isSuperAdmin && togglePermission(item.key)} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1.5, py: 1, borderRadius: 1.5, cursor: isSuperAdmin ? 'not-allowed' : 'pointer', border: '1px solid', borderColor: checked ? '#6366F1' : (isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB'), bgcolor: checked ? 'rgba(99,102,241,0.07)' : (isDark ? 'rgba(255,255,255,0.02)' : '#FAFAFA'), transition: 'all 0.15s', opacity: isSuperAdmin ? 0.6 : 1, '&:hover': { bgcolor: (checked && !isSuperAdmin) ? 'rgba(99,102,241,0.12)' : (!isSuperAdmin ? (isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6') : undefined) } }}>
                      <Typography variant="body2" sx={{ fontWeight: checked ? 600 : 400, fontSize: 12, color: checked ? '#6366F1' : 'text.primary', lineHeight: 1.3, flex: 1, pr: 0.5 }}>
                        {item.labelKu}
                      </Typography>
                      <Switch checked={checked} disabled={isSuperAdmin} size="small" onClick={e => e.stopPropagation()} onChange={() => !isSuperAdmin && togglePermission(item.key)} sx={{ flexShrink: 0, '& .MuiSwitch-switchBase.Mui-checked': { color: '#6366F1' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#6366F1' } }} />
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