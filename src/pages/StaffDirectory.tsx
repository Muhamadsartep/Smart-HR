import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box, Card, CardContent, Avatar, Button,
  TextField, InputAdornment, useMediaQuery, useTheme,
  CircularProgress, Alert, Dialog, DialogTitle, DialogContent,
  DialogActions, Tooltip, Tabs, Tab, Divider,
  Skeleton, MenuItem, Chip, Typography, Menu,
} from '@mui/material';
import AnimatedState from '../components/AnimatedState';
import emptyImg from '@assets/empty.png';
import {
  Search, Plus, LayoutGrid, List as ListIcon, Briefcase, Clock,
  Archive, RotateCcw, AlertTriangle, Users, UserX, Edit2,
  Eye, Trash2, Phone, ChevronLeft, ChevronRight, UserCircle2, MoreVertical, UserPlus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { employeesApi, departmentsApi } from '../services/api';
import { UserRole } from '../types';
import { toast } from '../lib/toast';

// ── Status badge (pure Tailwind, fully Kurdish) ──────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string; dot: string }> = {
  ACTIVE:    { label: 'چالاک',        bg: 'bg-green-100',  text: 'text-green-700',  dot: 'bg-green-500'  },
  ON_LEAVE:  { label: 'مۆڵەت',        bg: 'bg-amber-100',  text: 'text-amber-700',  dot: 'bg-amber-500'  },
  SUSPENDED: { label: 'هاوەڵداخراو',  bg: 'bg-red-100',    text: 'text-red-700',    dot: 'bg-red-500'    },
  PART_TIME: { label: 'نیوەکاتژمێر', bg: 'bg-purple-100', text: 'text-purple-700', dot: 'bg-purple-500' },
};
function StatusBadge({ rawStatus }: { rawStatus: string }) {
  const cfg = STATUS_CONFIG[rawStatus] ?? { label: rawStatus, bg: 'bg-gray-100 dark:bg-gray-800', text: 'text-gray-600 dark:text-gray-400', dot: 'bg-gray-400' };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

// ── Custom RTL Pagination ────────────────────────────────────────────────────
interface PaginationBarProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
  pageSizeOptions?: number[];
}
function PaginationBar({ total, page, pageSize, onPageChange, onPageSizeChange, pageSizeOptions = [6, 10, 25, 50] }: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end   = Math.min(page * pageSize, total);

  const pages: (number | '…')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (page > 3) pages.push('…');
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) pages.push(i);
    if (page < totalPages - 2) pages.push('…');
    pages.push(totalPages);
  }

  const btnBase = 'inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-medium transition-colors';
  const btnActive = 'bg-indigo-600 text-white';
  const btnIdle   = 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800';
  const btnDisabled = 'text-gray-300 cursor-not-allowed';

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-5 pt-4 border-t border-gray-100 dark:border-gray-800" dir="rtl">
      {/* Right: rows-per-page selector */}
      <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <span className="font-medium">ڕیزەکان لە پەڕەیەکدا:</span>
        <select
          value={pageSize}
          onChange={e => { onPageSizeChange(Number(e.target.value)); onPageChange(1); }}
          className="border border-gray-200 dark:border-gray-700 rounded-lg px-2 py-1 text-sm text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
        >
          {pageSizeOptions.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* Center: summary */}
      <span className="text-sm text-gray-500 dark:text-gray-400">
        <span className="font-semibold text-gray-800 dark:text-gray-200">{start}</span>
        {' '}بۆ{' '}
        <span className="font-semibold text-gray-800 dark:text-gray-200">{end}</span>
        {' '}لە کۆی{' '}
        <span className="font-semibold text-gray-800 dark:text-gray-200">{total}</span>
      </span>

      {/* Left: page buttons */}
      <div className="flex items-center gap-1" dir="ltr">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          className={`${btnBase} ${page === 1 ? btnDisabled : btnIdle}`}
        >
          <ChevronLeft size={15} />
        </button>
        {pages.map((p, i) =>
          p === '…' ? (
            <span key={`ellipsis-${i}`} className="w-8 text-center text-gray-400 text-sm">…</span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p as number)}
              className={`${btnBase} ${page === p ? btnActive : btnIdle}`}
            >
              {p}
            </button>
          )
        )}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page === totalPages}
          className={`${btnBase} ${page === totalPages ? btnDisabled : btnIdle}`}
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </div>
  );
}

// ── Action icon button ───────────────────────────────────────────────────────
function ActionBtn({ title, onClick, danger = false, children }: { title: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip title={title} arrow>
      <button
        onClick={onClick}
        className={`p-2 rounded-full transition-colors ${danger ? 'text-red-400 hover:bg-red-50 hover:text-red-600' : 'text-gray-400 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-700 dark:text-gray-300'}`}
      >
        {children}
      </button>
    </Tooltip>
  );
}

// ── Empty state ──────────────────────────────────────────────────────────────
function EmptyState({ archived }: { archived: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mb-4">
        {archived ? <UserX size={28} className="text-gray-400" /> : <UserCircle2 size={28} className="text-gray-400" />}
      </div>
      <p className="text-base font-semibold text-gray-700 dark:text-gray-300 mb-1">هیچ کارمەندێک نەدۆزرایەوە</p>
      <p className="text-sm text-gray-400 max-w-xs">
        {archived ? 'کارمەندانی هاوەڵداخراو لێرە دەردەکەون.' : 'یەکەم کارمەند زیاد بکە بۆ دەستپێکردن.'}
      </p>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
export default function StaffDirectory() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { user, hasPermission } = useAuth();
  const isDeptHead = user?.role === 'DEPT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPARTMENT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPT_HEAD';
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const queryClient = useQueryClient();

  const [activeTab, setActiveTab]   = useState(0);
  const [viewMode, setViewMode]     = useState<'grid' | 'list'>('grid');
  const [enlargedAvatar, setEnlargedAvatar] = useState<string | null>(null);
  const [search, setSearch]         = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('');

  // Grid pagination
  const [gridPage, setGridPage]         = useState(1);
  const [gridPageSize, setGridPageSize] = useState(12);

  // List pagination
  const [listPage, setListPage]         = useState(1);
  const [listPageSize, setListPageSize] = useState(10);

  const [archiveTarget, setArchiveTarget] = useState<any | null>(null);
  const [editTarget,  setEditTarget]      = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    departmentId: '', jobTitle: '', status: '', employmentType: '', phone: '', gender: '', biometricEnrollId: '',
  });

  const isHR =
    user?.role === UserRole.HR_MANAGER ||
    ['HR_MANAGER', 'HR MANAGER', 'HR'].includes((user?.roleName || '').toUpperCase()) ||
    ['بەڕێوەبەری سەرچاوە مرۆییەکان', 'سەرچاوە مرۆییەکان'].includes(user?.roleName || '');
  const canManageArchive = user?.role === UserRole.SUPER_ADMIN || isHR;
  const canAddEmployee = hasPermission('action:staff:create') || hasPermission('staff:create') || isHR || user?.role === UserRole.SUPER_ADMIN || user?.isTenantAdmin || user?.isPlatformAdmin;
  const isArchived = activeTab === 1;

  useEffect(() => {
    setGridPage(1); setListPage(1);
    setSearch(''); setDebouncedSearch('');
  }, [activeTab]);

  useEffect(() => {
    const tid = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(tid);
  }, [search]);

  // ── Departments ──────────────────────────────────────────────────────────
  const { data: departments = [] } = useQuery<any[]>({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.getAll(),
    staleTime: 5 * 60_000,
  });

  // ── Employees ────────────────────────────────────────────────────────────
  const employeesQuery = useQuery({
    queryKey: ['employees', { archived: isArchived, search: debouncedSearch }],
    queryFn: () => {
      const params: Record<string, string> = {};
      if (debouncedSearch) params.search = debouncedSearch;
      if (isArchived)      params.archived = 'true';
      return employeesApi.getAll(params);
    },
    placeholderData: (prev) => prev,
  });

  const loading = employeesQuery.isLoading;
  const error   = employeesQuery.isError ? (employeesQuery.error as any)?.message ?? 'Failed to load staff' : null;

  const staffRows: any[] = useMemo(() => {
    const data = employeesQuery.data || [];
    let filtered = isDeptHead && user?.departmentId
      ? data.filter((e: any) => e.departmentId === user.departmentId)
      : data;
    if (selectedDepartment) {
      filtered = filtered.filter((e: any) => e.departmentId === selectedDepartment);
    }
    return filtered.map((e: any) => ({
      id:             e.id,
      dbId:           e.id,
      name:           `${e.firstName} ${e.lastName}`,
      role:           e.jobTitle || '—',
      dept:           e.department?.name || '—',
      exp:            e.experience ? `${e.experience} سال` : '—',
      phone:          e.phone || '—',
      rawStatus:      e.status,
      avatar:         e.avatar || null,
      firstName:      e.firstName || '',
      employeeId:     e.employeeId,
      biometricEnrollId: e.biometricEnrollId || '',
      email:          e.email || '',
      isActive:       e.isActive,
      departmentId:   e.departmentId   || '',
      jobTitle:       e.jobTitle       || '',
      employmentType: e.employmentType || '',
      gender:         e.gender         || '',
    }));
  }, [employeesQuery.data, isDeptHead, user?.departmentId, selectedDepartment]);

  // ── Mutations ────────────────────────────────────────────────────────────
  const invalidateEmployees = () => {
    queryClient.invalidateQueries({ queryKey: ['employees'] });
    queryClient.invalidateQueries({ queryKey: ['departments'] });
  };

  const archiveMutation = useMutation({
    mutationFn: (id: string) => employeesApi.archive(id),
    onSuccess: () => { toast.deleted(); setArchiveTarget(null); invalidateEmployees(); },
    onError: (err: any) => toast.error(err?.message || undefined),
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => employeesApi.restore(id),
    onSuccess: () => { toast.success(); invalidateEmployees(); },
    onError: (err: any) => toast.error(err?.message || undefined),
  });

  const editMutation = useMutation({
    mutationFn: (vars: { id: string; data: any }) => employeesApi.update(vars.id, vars.data),
    onSuccess: () => { toast.success(); setEditTarget(null); invalidateEmployees(); },
    onError: (err: any) => toast.error(err?.message || undefined),
  });

  const archiveLoading = archiveMutation.isPending;
  const editLoading    = editMutation.isPending;

  const openEdit = (person: any) => {
    setEditForm({
      departmentId:   person.departmentId   || '',
      jobTitle:       person.jobTitle       || '',
      status:         person.rawStatus      || '',
      employmentType: person.employmentType || '',
      phone:          person.phone !== '—' ? person.phone : '',
      gender:         person.gender         || '',
      biometricEnrollId: person.biometricEnrollId || '',
    });
    setEditTarget(person);
  };

  const handleEditSave = () => {
    if (!editTarget) return;
    editMutation.mutate({
      id: editTarget.dbId,
      data: {
        departmentId:   editForm.departmentId   || undefined,
        jobTitle:       editForm.jobTitle        || undefined,
        status:         editForm.status          || undefined,
        employmentType: editForm.employmentType  || undefined,
        phone:          editForm.phone           || undefined,
        gender:         editForm.gender          || undefined,
        biometricEnrollId: editForm.biometricEnrollId.trim() || null,
      },
    });
  };

  const handleArchive = () => {
    if (!archiveTarget) return;
    archiveMutation.mutate(archiveTarget.dbId);
  };

  // Sliced rows
  const paginatedGridRows = staffRows.slice((gridPage - 1) * gridPageSize, gridPage * gridPageSize);
  const paginatedListRows = staffRows.slice((listPage - 1) * listPageSize, listPage * listPageSize);

  // ── Employee card (grid view) ────────────────────────────────────────────
  const EmployeeCard = ({ person, index }: { person: any; index: number }) => {
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const open = Boolean(anchorEl);
    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(e.currentTarget);
    const handleClose = () => setAnchorEl(null);

    return (
      <motion.div
        key={person.id}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.22, delay: index * 0.03 }}
        className="h-full"
      >
        <div className={`relative bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-800 h-full flex flex-col p-4 shadow-sm hover:shadow-md transition-shadow ${isArchived ? 'opacity-80' : ''}`}>
          {isArchived && (
            <div className="absolute top-0 inset-x-0 bg-red-500 py-0.5 text-center rounded-t-xl">
              <span className="text-white text-[9px] font-bold tracking-widest uppercase">● {t('archived')}</span>
            </div>
          )}

          <div className="flex justify-between items-start mb-3">
            <StatusBadge rawStatus={person.rawStatus} />
            <div className="relative">
              <button onClick={handleClick} className="text-gray-400 hover:text-gray-700 dark:text-gray-300 p-1 rounded-full hover:bg-gray-100 dark:bg-gray-800 transition-colors">
                <MoreVertical size={18} />
              </button>
              <Menu anchorEl={anchorEl} open={open} onClose={handleClose} PaperProps={{ sx: { minWidth: 150, borderRadius: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.08)' } }}>
                <MenuItem onClick={() => { handleClose(); navigate('/profile', { state: { staffMember: person } }); }} sx={{ fontSize: 13, gap: 1.5 }}>
                  <Eye size={15} className="text-gray-500 dark:text-gray-400" /> بینینی پڕۆفایل
                </MenuItem>
                {canManageArchive && !isArchived && (
                  <MenuItem onClick={() => { handleClose(); openEdit(person); }} sx={{ fontSize: 13, gap: 1.5 }}>
                    <Edit2 size={15} className="text-gray-500 dark:text-gray-400" /> دەستکاریکردن
                  </MenuItem>
                )}
                {canManageArchive && !isArchived && (
                  <MenuItem onClick={() => { handleClose(); setArchiveTarget(person); }} sx={{ fontSize: 13, gap: 1.5, color: 'error.main' }}>
                    <Archive size={15} className="text-red-500" /> ئەرشیف
                  </MenuItem>
                )}
                {canManageArchive && isArchived && (
                  <MenuItem onClick={() => { handleClose(); restoreMutation.mutate(person.dbId); }} sx={{ fontSize: 13, gap: 1.5, color: 'success.main' }}>
                    <RotateCcw size={15} className="text-green-500" /> {t('reactivateEmployee')}
                  </MenuItem>
                )}
              </Menu>
            </div>
          </div>

          <div 
            className="flex items-center gap-3 cursor-pointer hover:bg-gray-50 dark:bg-gray-900 p-2 -mx-2 rounded-lg transition-colors"
            onClick={() => navigate('/profile', { state: { staffMember: person } })}
          >
            <Avatar
              src={person.avatar || undefined}
              alt={person.name}
              sx={{
                width: 48, height: 48,
                border: '1px solid #e5e7eb',
                transition: 'all 0.3s ease',
                '&:hover': { transform: 'scale(1.3)', zIndex: 10, boxShadow: 3 },
                cursor: person.avatar ? 'pointer' : 'default',
                bgcolor: person.avatar ? 'transparent' : 'primary.main',
                color: 'white',
                fontWeight: 'bold',
                fontSize: 20
              }}
              onClick={(e) => { e.stopPropagation(); if (person.avatar) setEnlargedAvatar(person.avatar); }}
            >
              {!person.avatar && person.firstName ? person.firstName.charAt(0).toUpperCase() : ''}
            </Avatar>
            <div className="flex-1 overflow-hidden">
              <p className="font-bold text-gray-900 dark:text-gray-100 text-sm truncate">{person.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{person.role}</p>
            </div>
          </div>
          
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-medium">
              <Briefcase size={12} /> {person.dept}
            </span>
            {person.exp !== '—' && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-gray-50 dark:bg-gray-900 text-gray-700 dark:text-gray-300 text-xs font-medium">
                <Clock size={12} /> {person.exp}
              </span>
            )}
          </div>
        </div>
      </motion.div>
    );
  };

  // ── Loading skeleton ─────────────────────────────────────────────────────
  const LoadingSkeleton = () => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5">
          <div className="flex flex-col items-center gap-3">
            <Skeleton variant="circular" width={64} height={64} />
            <Skeleton variant="text" width="60%" height={20} />
            <Skeleton variant="text" width="40%" height={16} />
            <Skeleton variant="rounded" height={30} width="100%" sx={{ borderRadius: 2 }} />
          </div>
        </div>
      ))}
    </div>
  );

  // ── Main render ──────────────────────────────────────────────────────────
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir="rtl">

      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 dark:text-gray-100">{t('staffDirectory')}</h1>
        </div>
        {!isArchived && canAddEmployee && (
          <button
            onClick={() => navigate('/staff/add')}
            className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-md transition-all active:scale-95"
          >
            <UserPlus size={18} />
            {t('addNewEmployee')}
          </button>
        )}
      </div>

      {/* ── Tabs + search + view toggle ───────────────────────────────────── */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 mb-5 overflow-hidden">
        {/* Tabs */}
        <div className="px-4 pt-1">
          <Tabs
            value={activeTab}
            onChange={(_, v) => setActiveTab(v)}
            sx={{
              '& .MuiTabs-indicator': { height: 3, borderRadius: '3px 3px 0 0', backgroundColor: '#6366f1' },
              '& .MuiTab-root': { fontWeight: 700, fontSize: '0.875rem', textTransform: 'none', minHeight: 52, px: 3, gap: 1 },
              '& .Mui-selected': { color: '#6366f1 !important' },
            }}
          >
            <Tab
              icon={<Users size={16} />}
              iconPosition="start"
              label={
                <div className="flex items-center gap-2">
                  {t('activeEmployees')}
                  {!loading && activeTab === 0 && (
                    <span className="inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                      {staffRows.length}
                    </span>
                  )}
                </div>
              }
            />
            <Tab
              icon={<UserX size={16} />}
              iconPosition="start"
              label={
                <div className="flex items-center gap-2">
                  {t('archivedEmployees')}
                  {!loading && activeTab === 1 && (
                    <span className="inline-flex items-center justify-center h-5 min-w-[20px] px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold">
                      {staffRows.length}
                    </span>
                  )}
                </div>
              }
            />
          </Tabs>
        </div>
        <Divider />

        {/* Search + view toggle */}
        <div className="px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-72">
              <Search size={15} className="absolute top-1/2 -translate-y-1/2 right-3 text-gray-400 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={e => { setSearch(e.target.value); setGridPage(1); setListPage(1); }}
                placeholder={`گەڕان لە ${isArchived ? t('archivedEmployees') : t('activeEmployees')}…`}
                className="w-full pr-9 pl-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-gray-50 dark:bg-gray-900 text-right"
                dir="rtl"
              />
            </div>
            {!isDeptHead && (
              <select
                value={selectedDepartment}
                onChange={(e) => { setSelectedDepartment(e.target.value); setGridPage(1); setListPage(1); }}
                className="w-full sm:w-48 px-3 py-2 text-sm border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white dark:bg-gray-800"
                dir="rtl"
              >
                <option value="">هەموو بەشەکان</option>
                {departments.map((d: any) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}
          </div>
          <div className="hidden sm:flex gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg">
            {(['grid', 'list'] as const).map(m => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  viewMode === m ? 'bg-white dark:bg-gray-800 text-indigo-600 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:text-gray-300'
                }`}
              >
                {m === 'grid' ? <LayoutGrid size={16} /> : <ListIcon size={16} />}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Error ─────────────────────────────────────────────────────────── */}
      {error && (
        <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{error}</Alert>
      )}

      {/* ── Content ───────────────────────────────────────────────────────── */}
      {loading ? (
        <LoadingSkeleton />
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeTab}-${viewMode}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
          >

            {/* ══════════════════════════════════════════════════
                LIST VIEW — custom RTL table
            ══════════════════════════════════════════════════ */}
            {viewMode === 'list' && !isMobile && (
              <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden w-full max-w-full">
                <div className="overflow-x-auto w-full">
                  <table className="w-full text-sm" dir="rtl">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 text-right">
                        {[
                          { label: '#',               w: 'w-10'  },
                          { label: 'ناو و ئیمەیڵ',    w: 'min-w-[200px]' },
                          { label: 'ڕۆڵ',             w: 'min-w-[130px]' },
                          { label: 'بەش',             w: 'min-w-[120px]' },
                          { label: 'ژمارەی مۆبایل',   w: 'min-w-[130px]' },
                          { label: 'ئەزموون',         w: 'w-24'  },
                          { label: 'بارودۆخ',         w: 'w-32'  },
                          { label: 'کردارەکان',       w: 'w-32'  },
                        ].map(col => (
                          <th
                            key={col.label}
                            className={`${col.w} px-4 py-3 text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {paginatedListRows.length === 0 ? (
                        <tr>
                          <td colSpan={8}>
                            <EmptyState archived={isArchived} />
                          </td>
                        </tr>
                      ) : (
                        paginatedListRows.map((person, i) => (
                          <tr
                            key={person.id}
                            className="hover:bg-gray-50 dark:bg-gray-900 transition-colors"
                          >
                            {/* # */}
                            <td className="px-4 py-3 text-xs text-gray-400 font-medium">
                              {(listPage - 1) * listPageSize + i + 1}
                            </td>

                            {/* ناو و ئیمەیڵ */}
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <Avatar
                                  src={person.avatar || undefined}
                                  alt={person.name}
                                  sx={{
                                    width: 36, height: 36, flexShrink: 0,
                                    border: '1px solid #e5e7eb',
                                    transition: 'all 0.3s ease',
                                    '&:hover': { transform: 'scale(1.3)', zIndex: 10, boxShadow: 3 },
                                    cursor: person.avatar ? 'pointer' : 'default',
                                    bgcolor: person.avatar ? 'transparent' : 'primary.main',
                                    color: 'white',
                                    fontWeight: 'bold',
                                    fontSize: 16
                                  }}
                                  onClick={(e) => { e.stopPropagation(); if (person.avatar) setEnlargedAvatar(person.avatar); }}
                                >
                                  {!person.avatar && person.firstName ? person.firstName.charAt(0).toUpperCase() : ''}
                                </Avatar>
                                <div>
                                  <p className="font-semibold text-gray-900 dark:text-gray-100 whitespace-nowrap">{person.name}</p>
                                  <p className="text-xs text-gray-400 mt-0.5">{person.email || person.employeeId}</p>
                                </div>
                              </div>
                            </td>

                            {/* ڕۆڵ */}
                            <td className="px-4 py-3 text-gray-700 dark:text-gray-300 whitespace-nowrap">{person.role}</td>

                            {/* بەش */}
                            <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">{person.dept}</td>

                            {/* ژمارەی مۆبایل */}
                            <td className="px-4 py-3">
                              {person.phone && person.phone !== '—' ? (
                                <span className="flex items-center gap-1.5 text-gray-600 dark:text-gray-400 whitespace-nowrap">
                                  <Phone size={12} className="text-gray-400" />
                                  {person.phone}
                                </span>
                              ) : (
                                <span className="text-gray-300">—</span>
                              )}
                            </td>

                            {/* ئەزموون */}
                            <td className="px-4 py-3 text-gray-600 dark:text-gray-400 whitespace-nowrap">{person.exp}</td>

                            {/* بارودۆخ */}
                            <td className="px-4 py-3">
                              <StatusBadge rawStatus={person.rawStatus} />
                            </td>

                            {/* کردارەکان */}
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-0.5">
                                <ActionBtn title="مشاهدەی پرۆفایل" onClick={() => navigate('/profile', { state: { staffMember: person } })}>
                                  <Eye size={15} />
                                </ActionBtn>

                                {canManageArchive && !isArchived && (
                                  <ActionBtn title="دەستکاریکردن" onClick={() => openEdit(person)}>
                                    <Edit2 size={15} />
                                  </ActionBtn>
                                )}

                                {canManageArchive && !isArchived && (
                                  <ActionBtn title={t('deactivateEmployee')} onClick={() => setArchiveTarget(person)} danger>
                                    <Trash2 size={15} />
                                  </ActionBtn>
                                )}

                                {canManageArchive && isArchived && (
                                  <ActionBtn title={t('reactivateEmployee')} onClick={() => restoreMutation.mutate(person.dbId)}>
                                    <RotateCcw size={15} />
                                  </ActionBtn>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* List pagination */}
                {staffRows.length > 0 && (
                  <div className="px-4 pb-4">
                    <PaginationBar
                      total={staffRows.length}
                      page={listPage}
                      pageSize={listPageSize}
                      onPageChange={setListPage}
                      onPageSizeChange={setListPageSize}
                      pageSizeOptions={[10, 25, 50]}
                    />
                  </div>
                )}
              </div>
            )}

            {/* ══════════════════════════════════════════════════
                GRID VIEW — 4-column card grid
            ══════════════════════════════════════════════════ */}
            {(viewMode === 'grid' || isMobile) && (
              <>
                {staffRows.length === 0 ? (
                  <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700">
                    <EmptyState archived={isArchived} />
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                      {paginatedGridRows.map((person, index) => (
                        <EmployeeCard key={person.id} person={person} index={index} />
                      ))}
                    </div>

                    <PaginationBar
                      total={staffRows.length}
                      page={gridPage}
                      pageSize={gridPageSize}
                      onPageChange={setGridPage}
                      onPageSizeChange={setGridPageSize}
                      pageSizeOptions={[12, 24, 48]}
                    />
                  </>
                )}
              </>
            )}

          </motion.div>
        </AnimatePresence>
      )}

      {/* ── Edit Employee Dialog ───────────────────────────────────────────── */}
      <Dialog
        open={Boolean(editTarget)}
        onClose={() => !editLoading && setEditTarget(null)}
        maxWidth="sm" fullWidth
        PaperProps={{ sx: { borderRadius: 4 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ fontWeight: 700, pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ p: 1, bgcolor: 'primary.light', borderRadius: 2, color: 'primary.main', display: 'flex' }}>
            <Edit2 size={18} />
          </Box>
          دەستکاریکردنی کارمەند — {editTarget?.name}
        </DialogTitle>

        <DialogContent dividers sx={{ pt: 2 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <Box sx={{ gridColumn: '1 / -1' }}>
              <TextField select fullWidth label="بەش" value={editForm.departmentId}
                onChange={e => setEditForm(f => ({ ...f, departmentId: e.target.value }))}
                size="small" disabled={isDeptHead}>
                {departments.map(d => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
              </TextField>
            </Box>
            <TextField fullWidth label="ناونیشانی کار" value={editForm.jobTitle}
              onChange={e => setEditForm(f => ({ ...f, jobTitle: e.target.value }))} size="small" />
            <TextField select fullWidth label="بارودۆخ" value={editForm.status}
              onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))} size="small">
              <MenuItem value="ACTIVE">چالاک</MenuItem>
              <MenuItem value="ON_LEAVE">مۆڵەت</MenuItem>
              <MenuItem value="SUSPENDED">هاوەڵداخراو</MenuItem>
            </TextField>
            <TextField select fullWidth label="جۆری دامەزراندن" value={editForm.employmentType}
              onChange={e => setEditForm(f => ({ ...f, employmentType: e.target.value }))} size="small">
              <MenuItem value="FULL_TIME">تەواو کاتژمێر</MenuItem>
              <MenuItem value="PART_TIME">نیوەکاتژمێر</MenuItem>
              <MenuItem value="CONTRACT">گرێبەست</MenuItem>
            </TextField>
            <TextField select fullWidth label="ڕەگەز" value={editForm.gender}
              onChange={e => setEditForm(f => ({ ...f, gender: e.target.value }))} size="small">
              <MenuItem value="MALE">نێر</MenuItem>
              <MenuItem value="FEMALE">مێ</MenuItem>
            </TextField>
            <Box sx={{ gridColumn: '1 / -1' }}>
              <TextField fullWidth label="ژمارەی تەلەفۆن" value={editForm.phone}
                onChange={e => setEditForm(f => ({ ...f, phone: e.target.value }))} size="small" />
            </Box>
            <Box sx={{ gridColumn: '1 / -1' }}>
              <TextField
                fullWidth
                label="ژمارەی پەنجەمۆر / ID"
                placeholder="بۆ نموونە: 101"
                value={editForm.biometricEnrollId}
                onChange={e => setEditForm(f => ({ ...f, biometricEnrollId: e.target.value }))}
                size="small"
                helperText="هەمان ژمارەی PIN لە ناو ئامێری ZKTeco"
              />
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button onClick={() => setEditTarget(null)} variant="outlined" disabled={editLoading} sx={{ flex: 1 }}>
            پاشگەزبوونەوە
          </Button>
          <Button onClick={handleEditSave} variant="contained" disabled={editLoading}
            startIcon={editLoading ? <CircularProgress size={14} color="inherit" /> : <Edit2 size={14} />}
            sx={{ flex: 1, fontWeight: 700 }}>
            {editLoading ? 'پاشەکەوتکردن…' : 'پاشەکەوتکردن'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Archive Confirmation Dialog ────────────────────────────────────── */}
      <Dialog
        open={Boolean(archiveTarget)}
        onClose={() => !archiveLoading && setArchiveTarget(null)}
        maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 4 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5, fontWeight: 700, pb: 1 }}>
          <Box sx={{ p: 1, bgcolor: 'error.light', borderRadius: 2, color: 'error.main', display: 'flex' }}>
            <AlertTriangle size={20} />
          </Box>
          {t('archiveConfirmTitle')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ mb: 2 }}>
            دەتەوێت کارمەندی{' '}
            <Box component="span" sx={{ fontWeight: 800 }}>{archiveTarget?.name}</Box>
            {' '}هاوەڵبداتەوە؟
          </Typography>
          <Alert severity="warning" sx={{ borderRadius: 2 }}>{t('archiveConfirmText')}</Alert>
        </DialogContent>
        <DialogActions sx={{ p: 2.5, gap: 1 }}>
          <Button onClick={() => setArchiveTarget(null)} variant="outlined" disabled={archiveLoading} sx={{ flex: 1 }}>
            پاشگەزبوونەوە
          </Button>
          <Button onClick={handleArchive} variant="contained" color="error" disabled={archiveLoading}
            startIcon={archiveLoading ? <CircularProgress size={16} color="inherit" /> : <Archive size={16} />}
            sx={{ flex: 1, fontWeight: 700 }}>
            {t('confirmArchive')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Enlarged Avatar Lightbox ─────────────────────────────────────── */}
      <Dialog
        open={Boolean(enlargedAvatar)}
        onClose={() => setEnlargedAvatar(null)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 4, bgcolor: 'transparent', boxShadow: 'none' } }}
      >
        <DialogContent sx={{ p: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }} onClick={() => setEnlargedAvatar(null)}>
          {enlargedAvatar && (
            <img
              src={enlargedAvatar}
              alt="Enlarged avatar"
              style={{ width: '100%', height: 'auto', maxHeight: '80vh', objectFit: 'contain', borderRadius: '1rem', cursor: 'pointer' }}
            />
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
}
