import React, { useState, useEffect, useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box, Typography, Card, CardContent, Grid, Button, Avatar, Chip, IconButton,
  Tab, Tabs, LinearProgress, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Skeleton, Snackbar, Alert, Paper, Stack,
  TextField, FormControl, InputLabel, Select, MenuItem, Tooltip,
  Divider,
} from '@mui/material';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useLeave, LeaveStatus } from '../contexts/LeaveContext';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import {
  Calendar, Clock, CheckCircle, XCircle, Plus, Download, MoreVertical,
  User, Users, Info, Filter, KeyRound, RotateCcw, Building2,
  ChevronLeft, ChevronRight, Lock, Printer,
} from 'lucide-react';
import { leavesApi, departmentsApi } from '../services/api';
import AnimatedState from '../components/AnimatedState';
import emptyImg from '@assets/empty.png';

const COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

const STATUS_LABEL: Record<string, string> = {
  PENDING_HEAD: 'چاوەڕوانی سەرۆکی بەش',
  PENDING_HR:   'چاوەڕوانی HR',
  APPROVED:     'پەسەندکراو',
  REJECTED:     'ڕەتکراوەتەوە',
};

const TYPE_LABEL: Record<string, string> = {
  ANNUAL:    'مۆڵەتی ساڵانە',
  SICK:      'مۆڵەتی نەخۆشی',
  MATERNITY: 'مۆڵەتی ئەنجوومان',
  EMERGENCY: 'مۆڵەتی فریاکەوتن',
  UNPAID:    'مۆڵەتی بێ مووچە',
  HOURLY:    'کاتی',
};

function statusColor(status: string) {
  if (status === 'APPROVED') return { bg: '#dcfce7', text: '#16a34a' };
  if (status === 'REJECTED') return { bg: '#fee2e2', text: '#dc2626' };
  if (status === 'PENDING_HEAD') return { bg: '#fef3c7', text: '#d97706' };
  return { bg: '#dbeafe', text: '#2563eb' };
}

// ── Premium Tailwind KPI Card ─────────────────────────────────────────────
const StatCard = ({
  title, value, icon: Icon, color, bg, badge, loading,
}: {
  title: string; value: number; icon: any; color: string; bg: string;
  badge?: string; loading?: boolean;
}) => (
  <div className={`relative overflow-hidden rounded-[22px] p-5 bg-white dark:bg-gray-800 border shadow-[0_2px_8px_rgba(15,23,42,0.05),_0_8px_24px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgba(15,23,42,0.1)]`} style={{ borderColor: color + '22' }}>
    <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full blur-xl pointer-events-none" style={{ backgroundColor: color + '18' }} />
    <div className="relative">
      <div className="flex items-center justify-between mb-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center ring-1" style={{ backgroundColor: color + '18', color, '--tw-ring-color': color + '33' } as React.CSSProperties}>
          <Icon size={20} style={{ color }} />
        </div>
        {badge && (
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border" style={{ color, backgroundColor: color + '12', borderColor: color + '33' }}>
            {badge}
          </span>
        )}
      </div>
      {loading ? (
        <div className="h-8 rounded-lg animate-pulse w-20 mb-1" style={{ backgroundColor: color + '18' }} />
      ) : (
        <p className="text-3xl font-black tracking-tight tabular-nums" style={{ color }} dir="ltr">{value}</p>
      )}
      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">{title}</p>
    </div>
  </div>
);


export default function LeaveDashboard() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { leaveRequests, loading: leavesLoading, updateLeaveStatus } = useLeave();
  const { user, hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const [tabValue, setTabValue] = useState(0);
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, onLeaveToday: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });

  // ── Filter state ─────────────────────────────────────────────────────────
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterDeptId, setFilterDeptId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [departments, setDepartments] = useState<any[]>([]);
  const [teamLeaves, setTeamLeaves] = useState<any[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);

  // ── Pagination ───────────────────────────────────────────────────────────
  const MY_PAGE_SIZE   = 8;
  const TEAM_PAGE_SIZE = 8;
  const [myPage,   setMyPage]   = useState(1);
  const [teamPage, setTeamPage] = useState(1);

  // ── RBAC helpers ────────────────────────────────────────────────────────
  const safeRole = (typeof user?.role === 'string' ? user.role : (user?.role as any)?.name || user?.roleName || '').toUpperCase();
  const isAdmin = safeRole === 'SUPER_ADMIN' || safeRole === 'ADMIN' || safeRole === 'HR_MANAGER' || safeRole === 'ACCOUNTING';
  const isDeptHead = safeRole === 'DEPT_HEAD' || safeRole === 'DEPARTMENT_HEAD';
  const canSeeTeam = isAdmin || isDeptHead;

  // ── Fetch departments (admins only) ─────────────────────────────────────
  useEffect(() => {
    if (isAdmin) {
      departmentsApi.getAll()
        .then(data => setDepartments(data))
        .catch(() => {});
    }
  }, [isAdmin]);

  // ── Auto-lock dept for DEPT_HEAD ────────────────────────────────────────
  useEffect(() => {
    if (isDeptHead && user?.departmentId) {
      setFilterDeptId(user.departmentId);
    }
  }, [isDeptHead, user?.departmentId]);

  // ── Fetch team leaves with active filters ───────────────────────────────
  const fetchTeamLeaves = useCallback(async () => {
    if (!canSeeTeam) return;
    setTeamLoading(true);
    try {
      const params: Record<string, string> = {};
      if (filterStartDate) params.startDate = filterStartDate;
      if (filterEndDate)   params.endDate   = filterEndDate;
      if (filterDeptId)    params.departmentId = filterDeptId;
      const data = await leavesApi.getAll(params);
      setTeamLeaves(data);
    } catch (err) {
      console.error('fetchTeamLeaves error:', err);
    } finally {
      setTeamLoading(false);
    }
  }, [filterStartDate, filterEndDate, filterDeptId, canSeeTeam]);

  useEffect(() => { fetchTeamLeaves(); }, [fetchTeamLeaves]);

  // ── Stats ────────────────────────────────────────────────────────────────
  const refreshStats = useCallback(async () => {
    if (!canSeeTeam) {
      setStatsLoading(false);
      return;
    }
    try {
      const data = await leavesApi.getStats();
      setStats(data);
    } finally {
      setStatsLoading(false);
    }
  }, [canSeeTeam]);

  useEffect(() => { void refreshStats(); }, [leaveRequests, refreshStats]);

  const myRequests = leaveRequests.filter(r => r.employeeId === user?.id);

  let teamFiltered = isDeptHead
    ? teamLeaves
    : teamLeaves.filter(r => r.status === 'PENDING_HR' || r.status === 'APPROVED' || r.status === 'REJECTED' || r.status === 'PENDING_HEAD');

  if (filterStatus) {
    if (filterStatus === 'PENDING') {
      teamFiltered = teamFiltered.filter(r => r.status === 'PENDING_HEAD' || r.status === 'PENDING_HR');
    } else {
      teamFiltered = teamFiltered.filter(r => r.status === filterStatus);
    }
  }

  // ── Reset pages when filtered data changes ───────────────────────────────
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setMyPage(1);   }, [myRequests.length]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setTeamPage(1); }, [teamFiltered.length]);

  // ── Actions (mutations) ──────────────────────────────────────────────────
  // After any approve/reject we invalidate every leaves-derived query so the
  // UI updates instantly without a page reload, refresh the LeaveContext for
  // its in-memory list, and re-pull the freshly filtered team list + stats.
  const decisionMutation = useMutation({
    mutationFn: (vars: { id: string; status: LeaveStatus }) =>
      updateLeaveStatus(vars.id, vars.status, { approvedById: user?.id }),
    onSuccess: async (_data, vars) => {
      setSnackbar({
        open: true,
        message: vars.status === 'REJECTED' ? 'داواکاری ڕەتکرایەوە.' : 'داواکاری پەسەندکرا.',
        severity: 'success',
      });
      // Invalidate every leaves-related cache key (list/stats/analytics/balance)
      // so any future React Query consumers refetch automatically.
      queryClient.invalidateQueries({ queryKey: ['leaves'] });
      // LeaveContext.updateLeaveStatus already refreshes the in-memory list,
      // so we only refetch the screen-specific filtered team list + stats.
      await Promise.all([fetchTeamLeaves(), refreshStats()]);
    },
    onError: () => {
      setSnackbar({ open: true, message: 'هەڵە ڕوویدا. دووبارە هەوڵبدەرەوە.', severity: 'error' });
    },
  });

  const actionLoadingId = decisionMutation.isPending ? decisionMutation.variables?.id ?? null : null;

  const handleApprove = (id: string, currentStatus: LeaveStatus) => {
    const nextStatus: LeaveStatus = currentStatus === 'PENDING_HEAD' ? 'PENDING_HR' : 'APPROVED';
    decisionMutation.mutate({ id, status: nextStatus });
  };

  const handleReject = (id: string) => {
    decisionMutation.mutate({ id, status: 'REJECTED' });
  };

  // ── Chart data ───────────────────────────────────────────────────────────
  const pendingLeaves = leaveRequests.filter(r => r.status === 'PENDING_HEAD' || r.status === 'PENDING_HR');

  const hasFilters = !!(filterStartDate || filterEndDate || (isAdmin && filterDeptId));
  const lockedDeptName = isDeptHead ? (departments.find(d => d.id === filterDeptId)?.name || 'بەشەکەت') : null;

  const clearFilters = () => {
    setFilterStartDate('');
    setFilterEndDate('');
    setFilterStatus('');
    if (isAdmin) setFilterDeptId('');
  };

  const reportData = canSeeTeam ? teamFiltered : myRequests;
  const printHeaderImage = localStorage.getItem('shahd_hr_header');
  const printFooterImage = localStorage.getItem('shahd_hr_footer');

  return (
    <div className="w-full font-sans min-h-screen bg-gradient-to-b from-slate-50/60 to-transparent px-4 sm:px-6 lg:px-8 py-8" dir="rtl">
      <style>{`
        @media print {
          header, nav, aside, .sidebar { display: none !important; }
          .no-print { display: none !important; }
          .print-only { display: block !important; }
          html, body, #root { height: auto !important; min-height: auto !important; background-color: white; margin: 0; padding: 0; }
          @page { size: portrait; margin: 10mm; }
        }
        .print-only { display: none; }
        
        .print-table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
        .print-table th, .print-table td { border: 1px solid #ddd; padding: 8px; text-align: right; }
        .print-table th { background-color: #f3f4f6; font-weight: bold; }
      `}</style>

      {/* ── Print Only Layout ────────────────────────────────────────────── */}
      <Box className="print-only">
        {printHeaderImage ? (
          <img src={printHeaderImage} alt="Header" style={{ width: '100%', objectFit: 'cover', display: 'block', marginBottom: '24px' }} />
        ) : (
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', borderBottom: '2px solid #111', pb: 1, mb: 2 }} dir="ltr">
            <Box sx={{ textAlign: 'left' }}>
              <Typography variant="h4" sx={{ fontWeight: 900, color: '#111', letterSpacing: '0.05em', lineHeight: 1 }}>AL-SHAHD</Typography>
              <Typography variant="caption" sx={{ color: '#555', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Hospital HRIS</Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }} dir="rtl">
              <Typography variant="caption" sx={{ color: '#555', fontWeight: 600, display: 'block' }}>
                ڕێکەوتی چاپ: {new Date().toLocaleDateString('en-GB')}
              </Typography>
            </Box>
          </Box>
        )}

        <Box sx={{ textAlign: 'center', mb: 3 }} dir="rtl">
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 0.5, color: '#111' }}>ڕاپۆرتی مۆڵەتەکان</Typography>
          <Typography variant="body2" sx={{ color: '#444', fontWeight: 600 }}>
            بەروار: {(!filterStartDate && !filterEndDate) ? 'هەموو کاتەکان' : `${filterStartDate || 'سەرەتا'} تا ${filterEndDate || 'کۆتایی'}`}
          </Typography>
        </Box>
        <table className="print-table" dir="rtl">
          <thead>
            <tr>
              <th>ناوی کارمەند</th>
              <th>جۆری مۆڵەت</th>
              <th>لە بەرواری</th>
              <th>تا بەرواری</th>
              <th>ماوە (ڕۆژ)</th>
              <th>دۆخ</th>
            </tr>
          </thead>
          <tbody>
            {reportData.map(leave => {
              const isHourly = leave.isHourly || leave.type === 'HOURLY';
              const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
              const durationText = isHourly ? `${leave.durationHours || 0} کاتژمێر` : `${days} ڕۆژ`;
              return (
                <tr key={leave.id}>
                  <td>{leave?.employee?.firstName || '-'} {leave?.employee?.lastName || ''}</td>
                  <td>{TYPE_LABEL[leave.type] || leave.type}</td>
                  <td>{leave?.startDate?.slice(0, 10) || '-'}</td>
                  <td>{leave?.endDate?.slice(0, 10) || '-'}</td>
                  <td>{durationText}</td>
                  <td>{STATUS_LABEL[leave.status] || leave.status}</td>
                </tr>
              );
            })}
            {reportData.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: 'center' }}>هیچ داتایەک بوونی نییە</td></tr>
            )}
          </tbody>
        </table>

        {printFooterImage && (
          <img src={printFooterImage} alt="Footer" style={{ width: '100%', objectFit: 'cover', display: 'block', marginTop: '30px' }} />
        )}
      </Box>

      <div className="no-print">

      {/* ── Page Header ────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-[0_4px_14px_rgba(16,185,129,0.3)]">
            <Calendar size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">مۆڵەت</h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">داواکارییەکانی مۆڵەت &bull; {t('leaveOverview')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm transition-all cursor-pointer"
          >
            <Printer size={15} />
            چاپکردن
          </button>
          <button
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm transition-all cursor-pointer"
          >
            <Download size={15} />
            {t('exportReport')}
          </button>
          <button
            onClick={() => navigate('/leave')}
            className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600 shadow-[0_4px_14px_rgba(16,185,129,0.25)] hover:shadow-[0_6px_20px_rgba(16,185,129,0.35)] transition-all transform hover:-translate-y-0.5 cursor-pointer"
          >
            <Plus size={16} />
            {t('applyForLeave')}
          </button>
        </div>
      </div>

      {/* ── Filter Bar (managers only) ──────────────────────────────────── */}
      {canSeeTeam && (
        <div className="mb-6 bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.04),_0_4px_12px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-5 py-4 flex flex-wrap items-center gap-3">
            {/* Label */}
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 flex-shrink-0">
              <Filter size={15} />
              <span className="text-[11px] font-black uppercase tracking-wider">فلتەرەکان</span>
            </div>

            <div className="w-px h-6 bg-slate-200 hidden sm:block" />

            {/* Date From */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400">لە:</span>
              <input
                type="date"
                value={filterStartDate}
                onChange={e => setFilterStartDate(e.target.value)}
                max={filterEndDate || undefined}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-sm transition-all"
              />
            </div>

            {/* Date To */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400">تا:</span>
              <input
                type="date"
                value={filterEndDate}
                onChange={e => setFilterEndDate(e.target.value)}
                min={filterStartDate || undefined}
                className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-sm transition-all"
              />
            </div>

            {/* Department — admin only */}
            {isAdmin && (
              <>
                <div className="w-px h-6 bg-slate-200 hidden sm:block" />
                <select
                  value={filterDeptId}
                  onChange={e => setFilterDeptId(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-sm transition-all cursor-pointer"
                >
                  <option value="">هەموو بەشەکان</option>
                  {departments?.map(d => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </>
            )}

            {/* Status Filter */}
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-sm transition-all cursor-pointer"
            >
              <option value="">هەموو دۆخەکان</option>
              <option value="PENDING">چاوەڕوانکراو</option>
              <option value="APPROVED">پەسەندکراو</option>
              <option value="REJECTED">ڕەتکراوە</option>
            </select>

            {/* DEPT_HEAD locked chip */}
            {isDeptHead && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                <Lock size={11} />
                بەش: {lockedDeptName}
              </span>
            )}

            {/* Counts & Clear */}
            <div className="flex items-center gap-2 mr-auto">
              {hasFilters && (
                <button
                  onClick={clearFilters}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-all cursor-pointer"
                >
                  <RotateCcw size={11} /> پاككردنەوە
                </button>
              )}
              <span className="text-[11px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                {teamFiltered.length} داواکاری
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ── KPI Summary Cards ───────────────────────────────────────────── */}
      {canSeeTeam && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {/* 1. Dark Feature Card — Total */}
          <div className="relative overflow-hidden rounded-[22px] p-5 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white shadow-[0_8px_32px_rgba(15,23,42,0.22),_0_1px_0_rgba(255,255,255,0.05)_inset]">
            <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />
            <div className="absolute -bottom-8 -right-8 w-28 h-28 rounded-full bg-teal-500/15 blur-2xl pointer-events-none" />
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center ring-1 ring-white/20 shadow-inner">
                  <Calendar size={20} className="text-emerald-300" />
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 bg-emerald-500/20 px-2.5 py-1 rounded-full flex items-center gap-1 ring-1 ring-emerald-400/20">
                  TOTAL
                </span>
              </div>
              {leavesLoading
                ? <div className="h-9 bg-white/10 rounded-lg animate-pulse w-20 mb-1" />
                : <p className="text-3xl font-black tracking-tight tabular-nums" dir="ltr">{leaveRequests?.length || 0}</p>
              }
              <p className="text-xs font-semibold text-slate-400 mt-1">{t('totalRequests')}</p>
            </div>
          </div>

          {/* 2. Approved — Emerald */}
          <StatCard
            title={t('approvedLabel')}
            value={stats?.approved || 0}
            icon={CheckCircle}
            color="#059669"
            bg="#ecfdf5"
            badge="پەسەندکراو"
            loading={statsLoading}
          />

          {/* 3. Pending — Amber */}
          <StatCard
            title={t('pendingApproval')}
            value={stats?.pending || 0}
            icon={Clock}
            color="#d97706"
            bg="#fffbeb"
            badge="چاوەڕوان"
            loading={statsLoading}
          />

          {/* 4. On Leave Today — Purple */}
          <StatCard
            title={t('onLeaveToday2')}
            value={stats?.onLeaveToday || 0}
            icon={Users}
            color="#7c3aed"
            bg="#f5f3ff"
            badge="ئەمڕۆ"
            loading={statsLoading}
          />
        </div>
      )}

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      {/* ── Pending List (Always visible for managers) ──────────────────── */}
      {canSeeTeam && (
        <div className="mb-8 bg-white dark:bg-gray-800 rounded-[22px] border border-slate-200 dark:border-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.05),_0_8px_24px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 dark:text-slate-100">داواکارییەکانی چاوەڕوان</h3>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
              {pendingLeaves?.length || 0} چاوەڕوان
            </span>
          </div>
          <div className="px-6 py-4">
            {leavesLoading ? (
              [1,2,3].map(i => <div key={i} className="h-14 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse mb-2" />)
            ) : pendingLeaves?.length === 0 ? (
              <AnimatedState imageSrc={emptyImg} animationType="float" imageSize={120} title="هیچ داواکارییەکی چاوەڕوان نییە" py={4} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingLeaves?.map(leave => {
                  const initials = `${leave?.employee?.firstName?.[0] || ''}${leave?.employee?.lastName?.[0] || ''}`;
                  const isHourly = leave.isHourly || leave.type === 'HOURLY';
                  const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                  const durationText = isHourly ? `${leave.durationHours || 0} کاتژمێر` : `${days} ڕۆژ`;
                  const sc = statusColor(leave.status);
                  return (
                    <div key={leave.id} className="flex items-center justify-between p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900/60 transition-all group">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                          {initials}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                            {leave?.employee?.firstName} {leave?.employee?.lastName}
                          </p>
                          <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                            {TYPE_LABEL[leave.type] || leave.type} · {durationText} · {leave?.employee?.department?.name}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border" style={{ backgroundColor: sc.bg, color: sc.text, borderColor: sc.bg }}>
                        {STATUS_LABEL[leave.status] || leave.status}
                      </span>
                    </div>
                  );
                }) || []}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <div className="mb-6">
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs value={tabValue} onChange={(_, v) => setTabValue(v)} sx={{ '& .MuiTab-root': { fontWeight: 600, textTransform: 'none', minHeight: 48 } }}>
            <Tab label={t('myRequests')} icon={<User size={16} />} iconPosition="start" />
            {canSeeTeam && (
              <Tab
                label={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    داواکارییەکانی تیم
                  </Box>
                }
                icon={<Filter size={16} />}
                iconPosition="start"
              />
            )}
          </Tabs>
        </Box>
      </div>

      {/* ── Tab 0: My Requests ──────────────────────────────────────── */}
      {tabValue === 0 && (
        <Box>
          <Typography variant="h6" sx={{ mb: 2.5, fontWeight: 700 }}>{t('myRequests')}</Typography>
          {leavesLoading ? (
            <Skeleton height={200} sx={{ borderRadius: 2 }} />
          ) : myRequests.length === 0 ? (
            <AnimatedState imageSrc={emptyImg} animationType="float" imageSize={160} title={t('noLeaveRequests')} py={6} />
          ) : (
            <Card sx={{ overflow: 'hidden' }}>
              <TableContainer sx={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                <Table sx={{ minWidth: 520 }}>
                  <TableHead>
                    <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'text.secondary', bgcolor: 'action.hover', whiteSpace: 'nowrap' } }}>
                      <TableCell>{t('typeCol')}</TableCell>
                      <TableCell>{t('datesCol')}</TableCell>
                      <TableCell>ئەنجام</TableCell>
                      <TableCell>{t('statusCol')}</TableCell>
                      <TableCell align="right"></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {myRequests?.slice((myPage - 1) * MY_PAGE_SIZE, myPage * MY_PAGE_SIZE)?.map(leave => {
                      const sc = statusColor(leave.status);
                      const isHourly = leave.isHourly || leave.type === 'HOURLY';
                      const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                      const durationText = isHourly ? `${leave.durationHours || 0} کاتژمێر` : `${days} ڕۆژ`;
                      return (
                        <TableRow key={leave.id} hover>
                          <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{TYPE_LABEL[leave.type] || leave.type}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>{leave?.startDate?.slice(0, 10)}</Typography>
                            {isHourly ? null : <Typography variant="caption" color="text.secondary">تا {leave?.endDate?.slice(0, 10)}</Typography>}
                          </TableCell>
                          <TableCell>
                            <Chip label={durationText} size="small" variant="outlined" sx={{ fontSize: 11, fontWeight: 600 }} />
                          </TableCell>
                          <TableCell>
                            <Chip label={STATUS_LABEL[leave.status] || leave.status} size="small" sx={{ fontWeight: 700, fontSize: 10, bgcolor: sc.bg, color: sc.text }} />
                          </TableCell>
                          <TableCell align="right">
                            <IconButton size="small" sx={{ color: 'text.secondary' }}><Info size={15} /></IconButton>
                          </TableCell>
                        </TableRow>
                      );
                    }) || []}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Pagination bar */}
              {myRequests.length > MY_PAGE_SIZE && (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap', gap: 1 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
                    {(myPage - 1) * MY_PAGE_SIZE + 1}–{Math.min(myPage * MY_PAGE_SIZE, myRequests.length)} لە {myRequests.length}
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                    <Button
                      size="small" variant="outlined"
                      disabled={myPage === 1}
                      onClick={() => setMyPage(p => p - 1)}
                      startIcon={<ChevronRight size={14} />}
                      sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 80 }}
                    >
                      پێشتر
                    </Button>
                    <Chip
                      label={`${myPage} / ${Math.ceil(myRequests.length / MY_PAGE_SIZE)}`}
                      size="small"
                      sx={{ fontWeight: 700, fontSize: 11, borderRadius: 2 }}
                    />
                    <Button
                      size="small" variant="outlined"
                      disabled={myPage >= Math.ceil(myRequests.length / MY_PAGE_SIZE)}
                      onClick={() => setMyPage(p => p + 1)}
                      endIcon={<ChevronLeft size={14} />}
                      sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 80 }}
                    >
                      دواتر
                    </Button>
                  </Box>
                </Box>
              )}
            </Card>
          )}
        </Box>
      )}

      {/* ── Tab 1: Team Requests ────────────────────────────────────── */}
      {tabValue === 1 && canSeeTeam && (
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2.5 }}>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>داواکارییەکانی تیم</Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              {isDeptHead && (
                <Chip
                  icon={<Lock size={12} />}
                  label={`دەستەی: ${lockedDeptName}`}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ fontWeight: 600 }}
                />
              )}
              {hasFilters && (
                <Chip
                  label="فلتەر چالاکە"
                  size="small"
                  color="info"
                  sx={{ fontWeight: 600, fontSize: 11 }}
                  onDelete={clearFilters}
                />
              )}
            </Stack>
          </Box>

          {teamLoading ? (
            [1,2,3].map(i => <Skeleton key={i} height={64} sx={{ mb: 1, borderRadius: 2 }} />)
          ) : teamFiltered.length === 0 ? (
            <AnimatedState imageSrc={emptyImg} animationType="float" imageSize={160} title="هیچ داواکارییەک نەدۆزرایەوە" description={hasFilters ? 'فلتەرەکانت بگۆڕە یان پاک بکەرەوە.' : 'تیمەکەت هیچ داواکارییەکی مۆڵەتی نەناردووە.'} py={6} />
          ) : (
            <Card sx={{ overflow: 'hidden' }}>
              <TableContainer sx={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                <Table sx={{ minWidth: 700 }}>
                  <TableHead>
                    <TableRow sx={{ '& th': { fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'text.secondary', bgcolor: 'action.hover', whiteSpace: 'nowrap' } }}>
                      <TableCell>{t('employeeCol')}</TableCell>
                      <TableCell>بەش</TableCell>
                      <TableCell>{t('typeCol')}</TableCell>
                      <TableCell>{t('datesCol')}</TableCell>
                      <TableCell>{t('reasonCol')}</TableCell>
                      <TableCell>{t('statusCol')}</TableCell>
                      <TableCell align="right">{t('actionsCol')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {teamFiltered?.slice((teamPage - 1) * TEAM_PAGE_SIZE, teamPage * TEAM_PAGE_SIZE)?.map(leave => {
                      const sc = statusColor(leave.status);
                      const isHourly = leave.isHourly || leave.type === 'HOURLY';
                      const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                      const durationText = isHourly ? `${leave.durationHours || 0} کاتژمێر` : `${days} ڕۆژ`;
                      const canApprove =
                        (leave.status === 'PENDING_HEAD' && hasPermission('action:leave:approve_head')) ||
                        (leave.status === 'PENDING_HR'   && hasPermission('action:leave:approve_hr'));
                      const isActing = actionLoadingId === leave.id;
                      
                      const displayReason = leave.reason === 'Converted from Early Leave (Approved)' 
                        ? 'گۆڕدراوە لە دەرچوونی پێشوەختە (پەسەندکراو)' 
                        : leave.reason;

                      return (
                        <TableRow key={leave.id} hover>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                              <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.light', color: 'primary.main', fontWeight: 700, fontSize: 12 }}>
                                {leave?.employee?.firstName?.[0]}{leave?.employee?.lastName?.[0]}
                              </Avatar>
                              <Box>
                                <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                                  {leave?.employee?.firstName} {leave?.employee?.lastName}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">{leave?.employee?.jobTitle}</Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary' }}>
                              {leave?.employee?.department?.name || '—'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Chip label={TYPE_LABEL[leave.type] || leave.type} size="small" variant="outlined" sx={{ fontWeight: 600, fontSize: 10 }} />
                          </TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>{leave?.startDate?.slice(0,10)}</Typography>
                            {isHourly ? (
                               <Typography variant="caption" color="text.secondary">
                                  {durationText}
                               </Typography>
                            ) : (
                               <Typography variant="caption" color="text.secondary">
                                 تا {leave?.endDate?.slice(0,10)} · {durationText}
                               </Typography>
                            )}
                          </TableCell>
                          <TableCell sx={{ maxWidth: 180 }}>
                            <Typography variant="body2" noWrap title={displayReason}>{displayReason}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip label={STATUS_LABEL[leave.status] || leave.status} size="small" sx={{ fontWeight: 700, fontSize: 10, bgcolor: sc.bg, color: sc.text }} />
                          </TableCell>
                          <TableCell align="right">
                            {canApprove ? (
                              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.5 }}>
                                <Tooltip title="پەسەندکردن">
                                  <span>
                                    <IconButton size="small" color="success" disabled={isActing} onClick={() => handleApprove(leave.id, leave.status)}>
                                      <CheckCircle size={17} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                                <Tooltip title="ڕەتکردنەوە">
                                  <span>
                                    <IconButton size="small" color="error" disabled={isActing} onClick={() => handleReject(leave.id)}>
                                      <XCircle size={17} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                              </Box>
                            ) : (
                              <Typography variant="caption" color="text.secondary">{t('processed')}</Typography>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    }) || []}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Pagination bar */}
              {teamFiltered.length > TEAM_PAGE_SIZE && (
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider', flexWrap: 'wrap', gap: 1 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
                    {(teamPage - 1) * TEAM_PAGE_SIZE + 1}–{Math.min(teamPage * TEAM_PAGE_SIZE, teamFiltered.length)} لە {teamFiltered.length}
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                    <Button
                      size="small" variant="outlined"
                      disabled={teamPage === 1}
                      onClick={() => setTeamPage(p => p - 1)}
                      startIcon={<ChevronRight size={14} />}
                      sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 80 }}
                    >
                      پێشتر
                    </Button>
                    <Chip
                      label={`${teamPage} / ${Math.ceil(teamFiltered.length / TEAM_PAGE_SIZE)}`}
                      size="small"
                      sx={{ fontWeight: 700, fontSize: 11, borderRadius: 2 }}
                    />
                    <Button
                      size="small" variant="outlined"
                      disabled={teamPage >= Math.ceil(teamFiltered.length / TEAM_PAGE_SIZE)}
                      onClick={() => setTeamPage(p => p + 1)}
                      endIcon={<ChevronLeft size={14} />}
                      sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 80 }}
                    >
                      دواتر
                    </Button>
                  </Box>
                </Box>
              )}
            </Card>
          )}
        </Box>
      )}

      </div>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity={snackbar.severity} variant="filled" sx={{ width: '100%', fontWeight: 600 }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </div>
  );
}
