import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box, Avatar, Button,
  TextField, CircularProgress, Alert, Dialog, DialogTitle, DialogContent,
  DialogActions, Tooltip, Skeleton, MenuItem, Typography, Menu, useMediaQuery, useTheme,
} from '@mui/material';
import {
  Search, LayoutGrid, List as ListIcon, Briefcase, Clock,
  Archive, RotateCcw, AlertTriangle, Users, UserX, Edit2,
  Eye, Trash2, Phone, ChevronLeft, ChevronRight, UserCircle2, MoreVertical, UserPlus
} from 'lucide-react';
import {
  SprintlyPageShell,
  SprintlyUnderlineTabs,
  SprintlyFilterBar,
  SprintlyTable,
  SprintlyThead,
  SprintlyRow,
  SprintlyTd,
  SprintlyDotBadge,
  SPRINTLY_CONTROL_CLS,
  SPRINTLY_PRIMARY_BTN_CLS,
  type SprintlyBadgeVariant,
} from '../components/ui/SprintlyTable';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { employeesApi, departmentsApi } from '../services/api';
import { UserRole } from '../types';
import { toast } from '../lib/toast';

// ── Status badge (pure Tailwind, fully Kurdish) ──────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; variant: SprintlyBadgeVariant }> = {
  ACTIVE:    { label: 'چالاک',        variant: 'emerald' },
  ON_LEAVE:  { label: 'مۆڵەت',        variant: 'amber'   },
  SUSPENDED: { label: 'هاوەڵداخراو',  variant: 'rose'    },
  PART_TIME: { label: 'نیوەکاتژمێر', variant: 'violet'  },
};
function StatusBadge({ rawStatus }: { rawStatus: string }) {
  const cfg = STATUS_CONFIG[rawStatus] ?? { label: rawStatus, variant: 'slate' as SprintlyBadgeVariant };
  return <SprintlyDotBadge variant={cfg.variant} label={cfg.label} />;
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

  const btnBase = 'inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer tabular-nums';
  const btnActive = 'bg-[#0d6e4f] text-white';
  const btnIdle   = 'border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800';
  const btnDisabled = 'border border-slate-200/60 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed';

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2" dir="rtl">
      {/* Right: rows-per-page selector */}
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="font-medium">پیشاندان:</span>
        <select
          value={pageSize}
          onChange={e => { onPageSizeChange(Number(e.target.value)); onPageChange(1); }}
          className="h-8 border border-slate-200/80 dark:border-slate-700 rounded-lg px-2 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 focus:outline-none focus:border-[#0d6e4f] tabular-nums"
        >
          {pageSizeOptions.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {/* Center: summary */}
      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        <span className="font-semibold text-slate-700 dark:text-slate-200">{start}–{end}</span>
        {' '}لە{' '}
        <span className="font-semibold text-slate-700 dark:text-slate-200">{total}</span>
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
        <div className={`relative bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 h-full flex flex-col p-4 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:border-emerald-200 dark:hover:border-emerald-800/70 transition-colors ${isArchived ? 'opacity-80' : ''}`}>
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
    <SprintlyPageShell
      parentLabel="کارمەندان"
      title={t('staffDirectory')}
      actions={
        !isArchived && canAddEmployee ? (
          <button
            type="button"
            onClick={() => navigate('/staff/add')}
            className={SPRINTLY_PRIMARY_BTN_CLS}
          >
            <UserPlus size={16} />
            {t('addNewEmployee')}
          </button>
        ) : undefined
      }
    >
      {/* ── Underline Tabs + Compact Filter Toolbar ──────────────────────── */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800">
        <SprintlyUnderlineTabs
          activeTab={activeTab === 0 ? 'active' : 'archived'}
          onChange={(k) => setActiveTab(k === 'active' ? 0 : 1)}
          tabs={[
            {
              key: 'active',
              label: t('activeEmployees'),
              icon: <Users size={15} />,
              count: !loading && activeTab === 0 ? staffRows.length : undefined,
            },
            {
              key: 'archived',
              label: t('archivedEmployees'),
              icon: <UserX size={15} />,
              count: !loading && activeTab === 1 ? staffRows.length : undefined,
            },
          ]}
        />

        <SprintlyFilterBar className="pb-2.5">
          <div className="relative w-full sm:w-56">
            <Search size={14} className="absolute top-1/2 -translate-y-1/2 right-2.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={e => { setSearch(e.target.value); setGridPage(1); setListPage(1); }}
              placeholder={`گەڕان لە ${isArchived ? t('archivedEmployees') : t('activeEmployees')}…`}
              className={`${SPRINTLY_CONTROL_CLS} w-full pr-8 pl-2.5`}
              dir="rtl"
            />
          </div>

          {!isDeptHead && (
            <select
              value={selectedDepartment}
              onChange={(e) => { setSelectedDepartment(e.target.value); setGridPage(1); setListPage(1); }}
              className={`${SPRINTLY_CONTROL_CLS} min-w-[140px] cursor-pointer`}
              dir="rtl"
            >
              <option value="">هەموو بەشەکان</option>
              {departments.map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          )}

          <div className="hidden sm:inline-flex items-center p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900">
            {(['grid', 'list'] as const).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                aria-label={m === 'grid' ? 'کارت' : 'خشتە'}
                className={`h-8 w-8 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
                  viewMode === m
                    ? 'bg-[#0d6e4f] text-white'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {m === 'grid' ? <LayoutGrid size={15} /> : <ListIcon size={15} />}
              </button>
            ))}
          </div>
        </SprintlyFilterBar>
      </div>

      {/* ── Error ─────────────────────────────────────────────────────────── */}
      {error && (
        <Alert severity="error" sx={{ borderRadius: 2 }}>{error}</Alert>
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
                LIST VIEW — Sprintly floating row cards
            ══════════════════════════════════════════════════ */}
            {viewMode === 'list' && !isMobile && (
              <>
                {paginatedListRows.length === 0 ? (
                  <div className="bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                    <EmptyState archived={isArchived} />
                  </div>
                ) : (
                  <SprintlyTable minWidthClass="min-w-[920px]">
                    <SprintlyThead>
                      <th className="px-4 pb-1.5 font-medium w-10">#</th>
                      <th className="px-4 pb-1.5 font-medium">ناو و ئیمەیڵ</th>
                      <th className="px-4 pb-1.5 font-medium">ڕۆڵ</th>
                      <th className="px-4 pb-1.5 font-medium">بەش</th>
                      <th className="px-4 pb-1.5 font-medium">ژمارەی مۆبایل</th>
                      <th className="px-4 pb-1.5 font-medium">ئەزموون</th>
                      <th className="px-4 pb-1.5 font-medium">بارودۆخ</th>
                      <th className="px-4 pb-1.5 font-medium">کردارەکان</th>
                    </SprintlyThead>
                    <tbody>
                      {paginatedListRows.map((person, i) => (
                        <SprintlyRow key={person.id}>
                          <SprintlyTd first className="text-xs text-slate-400 font-medium tabular-nums">
                            {(listPage - 1) * listPageSize + i + 1}
                          </SprintlyTd>

                          <SprintlyTd className="whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <Avatar
                                src={person.avatar || undefined}
                                alt={person.name}
                                sx={{
                                  width: 36, height: 36, flexShrink: 0,
                                  border: '1px solid #e5e7eb',
                                  cursor: person.avatar ? 'pointer' : 'default',
                                  bgcolor: person.avatar ? 'transparent' : '#0d6e4f',
                                  color: 'white',
                                  fontWeight: 'bold',
                                  fontSize: 15,
                                }}
                                onClick={(e) => { e.stopPropagation(); if (person.avatar) setEnlargedAvatar(person.avatar); }}
                              >
                                {!person.avatar && person.firstName ? person.firstName.charAt(0).toUpperCase() : ''}
                              </Avatar>
                              <div>
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{person.name}</p>
                                <p className="text-[11px] text-slate-400 mt-0.5">{person.email || person.employeeId}</p>
                              </div>
                            </div>
                          </SprintlyTd>

                          <SprintlyTd className="text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">{person.role}</SprintlyTd>

                          <SprintlyTd className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{person.dept}</SprintlyTd>

                          <SprintlyTd className="text-xs">
                            {person.phone && person.phone !== '—' ? (
                              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums" dir="ltr">
                                <Phone size={12} className="text-slate-400" />
                                {person.phone}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </SprintlyTd>

                          <SprintlyTd className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{person.exp}</SprintlyTd>

                          <SprintlyTd className="whitespace-nowrap">
                            <StatusBadge rawStatus={person.rawStatus} />
                          </SprintlyTd>

                          <SprintlyTd last className="whitespace-nowrap">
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
                          </SprintlyTd>
                        </SprintlyRow>
                      ))}
                    </tbody>
                  </SprintlyTable>
                )}

                {staffRows.length > 0 && (
                  <PaginationBar
                    total={staffRows.length}
                    page={listPage}
                    pageSize={listPageSize}
                    onPageChange={setListPage}
                    onPageSizeChange={setListPageSize}
                    pageSizeOptions={[10, 25, 50]}
                  />
                )}
              </>
            )}

            {/* ══════════════════════════════════════════════════
                GRID VIEW — 4-column card grid
            ══════════════════════════════════════════════════ */}
            {(viewMode === 'grid' || isMobile) && (
              <>
                {staffRows.length === 0 ? (
                  <div className="bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                    <EmptyState archived={isArchived} />
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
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
    </SprintlyPageShell>
  );
}
