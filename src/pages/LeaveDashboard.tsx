import React, { useState, useEffect, useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Box, Typography, Button, Avatar, IconButton,
  Skeleton, Snackbar, Alert, Tooltip,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useLeave, LeaveStatus } from '../contexts/LeaveContext';
import { useAuth } from '../contexts/AuthContext';
import {
  CheckCircle, XCircle, Plus, Download,
  User, Users, Info, RotateCcw,
  ChevronLeft, ChevronRight, Lock, Printer, Calendar,
} from 'lucide-react';
import { leavesApi, departmentsApi } from '../services/api';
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
  SPRINTLY_SECONDARY_BTN_CLS,
  type SprintlyBadgeVariant,
} from '../components/ui/SprintlyTable';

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

function statusVariant(status: string): SprintlyBadgeVariant {
  if (status === 'APPROVED') return 'emerald';
  if (status === 'REJECTED') return 'rose';
  if (status === 'PENDING_HEAD') return 'amber';
  return 'blue';
}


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
        <SprintlyPageShell
          parentLabel="کارمەندان"
          title="مۆڵەتەکان"
          subtitle={
            canSeeTeam && !statsLoading ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">چاوەڕوان: <strong className="text-amber-600 dark:text-amber-400">{stats.pending}</strong></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="tabular-nums">پەسەندکراو: <strong className="text-[#0d6e4f] dark:text-emerald-400">{stats.approved}</strong></span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="tabular-nums">لە مۆڵەتی ئەمڕۆ: <strong className="text-violet-600 dark:text-violet-400">{stats.onLeaveToday}</strong></span>
              </div>
            ) : undefined
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className={SPRINTLY_SECONDARY_BTN_CLS}
              >
                <Printer size={14} />
                چاپکردن
              </button>
              <button
                type="button"
                className={SPRINTLY_SECONDARY_BTN_CLS}
              >
                <Download size={14} />
                {t('exportReport')}
              </button>
              <button
                type="button"
                onClick={() => navigate('/leave')}
                className={SPRINTLY_PRIMARY_BTN_CLS}
              >
                <Plus size={15} />
                {t('applyForLeave')}
              </button>
            </>
          }
        >
          {/* ── Unified Underline Tabs + Compact Filter Bar ────────────── */}
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800">
            <SprintlyUnderlineTabs
              activeTab={tabValue === 0 ? 'my' : 'team'}
              onChange={(k) => setTabValue(k === 'my' ? 0 : 1)}
              tabs={[
                { key: 'my', label: t('myRequests'), icon: <User size={14} />, count: myRequests.length },
                ...(canSeeTeam
                  ? [{ key: 'team', label: 'داواکارییەکانی تیم', icon: <Users size={14} />, count: teamFiltered.length }]
                  : []),
              ]}
            />

            {canSeeTeam && (
              <SprintlyFilterBar className="pb-2.5">
                <input
                  type="date"
                  aria-label="لە بەرواری"
                  value={filterStartDate}
                  onChange={e => setFilterStartDate(e.target.value)}
                  max={filterEndDate || undefined}
                  className={`${SPRINTLY_CONTROL_CLS} w-[132px] tabular-nums`}
                />
                <span className="text-xs text-slate-300 dark:text-slate-700">—</span>
                <input
                  type="date"
                  aria-label="تا بەرواری"
                  value={filterEndDate}
                  onChange={e => setFilterEndDate(e.target.value)}
                  min={filterStartDate || undefined}
                  className={`${SPRINTLY_CONTROL_CLS} w-[132px] tabular-nums`}
                />

                {isAdmin && (
                  <select
                    value={filterDeptId}
                    onChange={e => setFilterDeptId(e.target.value)}
                    className={`${SPRINTLY_CONTROL_CLS} min-w-[130px] cursor-pointer`}
                  >
                    <option value="">هەموو بەشەکان</option>
                    {departments?.map(d => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )}

                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className={`${SPRINTLY_CONTROL_CLS} min-w-[125px] cursor-pointer`}
                >
                  <option value="">هەموو دۆخەکان</option>
                  <option value="PENDING">چاوەڕوانکراو</option>
                  <option value="APPROVED">پەسەندکراو</option>
                  <option value="REJECTED">ڕەتکراوە</option>
                </select>

                {isDeptHead && (
                  <SprintlyDotBadge variant="blue" label={`بەش: ${lockedDeptName}`} />
                )}

                {(hasFilters || filterStatus) && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="h-9 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    پاککردنەوە
                  </button>
                )}
              </SprintlyFilterBar>
            )}
          </div>

          {/* ── Tab 0: My Requests ──────────────────────────────────────── */}
          {tabValue === 0 && (
            <Box>
              {leavesLoading ? (
                <Skeleton height={180} sx={{ borderRadius: 2 }} />
              ) : myRequests.length === 0 ? (
                <div className="py-20 text-center bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                  <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t('noLeaveRequests')}</p>
                </div>
              ) : (
                <>
                  <SprintlyTable minWidthClass="min-w-[580px]">
                    <SprintlyThead>
                      <th className="px-4 pb-1.5 font-medium">{t('typeCol')}</th>
                      <th className="px-4 pb-1.5 font-medium">{t('datesCol')}</th>
                      <th className="px-4 pb-1.5 font-medium">ماوە</th>
                      <th className="px-4 pb-1.5 font-medium">{t('statusCol')}</th>
                      <th className="px-4 pb-1.5 font-medium text-center w-12" />
                    </SprintlyThead>
                    <tbody>
                      {myRequests?.slice((myPage - 1) * MY_PAGE_SIZE, myPage * MY_PAGE_SIZE)?.map(leave => {
                        const isHourly = leave.isHourly || leave.type === 'HOURLY';
                        const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                        const durationText = isHourly ? `${leave.durationHours || 0} کاتژمێر` : `${days} ڕۆژ`;
                        return (
                          <SprintlyRow key={leave.id}>
                            <SprintlyTd first className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {TYPE_LABEL[leave.type] || leave.type}
                            </SprintlyTd>
                            <SprintlyTd className="whitespace-nowrap">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                                <span className="inline-block text-right">{leave?.startDate?.slice(0, 10)}</span>
                              </div>
                              {!isHourly && (
                                <div className="text-[11px] text-slate-400 tabular-nums">تا {leave?.endDate?.slice(0, 10)}</div>
                              )}
                            </SprintlyTd>
                            <SprintlyTd>
                              <SprintlyDotBadge variant="slate" label={durationText} className="tabular-nums" />
                            </SprintlyTd>
                            <SprintlyTd>
                              <SprintlyDotBadge variant={statusVariant(leave.status)} label={STATUS_LABEL[leave.status] || leave.status} />
                            </SprintlyTd>
                            <SprintlyTd last className="text-center">
                              <IconButton size="small" sx={{ color: 'text.secondary' }}><Info size={15} /></IconButton>
                            </SprintlyTd>
                          </SprintlyRow>
                        );
                      }) || []}
                    </tbody>
                  </SprintlyTable>

                  {myRequests.length > MY_PAGE_SIZE && (
                    <div className="flex items-center justify-between pt-2 flex-wrap gap-2">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {(myPage - 1) * MY_PAGE_SIZE + 1}–{Math.min(myPage * MY_PAGE_SIZE, myRequests.length)} لە {myRequests.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="small" variant="outlined"
                          disabled={myPage === 1}
                          onClick={() => setMyPage(p => p - 1)}
                          startIcon={<ChevronRight size={14} />}
                          sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 76 }}
                        >
                          پێشتر
                        </Button>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#0d6e4f] text-white tabular-nums">
                          {myPage} / {Math.ceil(myRequests.length / MY_PAGE_SIZE)}
                        </span>
                        <Button
                          size="small" variant="outlined"
                          disabled={myPage >= Math.ceil(myRequests.length / MY_PAGE_SIZE)}
                          onClick={() => setMyPage(p => p + 1)}
                          endIcon={<ChevronLeft size={14} />}
                          sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 76 }}
                        >
                          دواتر
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </Box>
          )}

          {/* ── Tab 1: Team Requests ────────────────────────────────────── */}
          {tabValue === 1 && canSeeTeam && (
            <Box>
              {teamLoading ? (
                [1,2,3].map(i => <Skeleton key={i} height={60} sx={{ mb: 1, borderRadius: 2 }} />)
              ) : teamFiltered.length === 0 ? (
                <div className="py-20 text-center bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                  <Calendar className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">هیچ داواکارییەک نەدۆزرایەوە</p>
                  <p className="text-xs text-slate-400 mt-1">{hasFilters ? 'فلتەرەکانت بگۆڕە یان پاک بکەرەوە.' : 'تیمەکەت هیچ داواکارییەکی مۆڵەتی نەناردووە.'}</p>
                </div>
              ) : (
                <>
                  <SprintlyTable minWidthClass="min-w-[880px]">
                    <SprintlyThead>
                      <th className="px-4 pb-1.5 font-medium">{t('employeeCol')}</th>
                      <th className="px-4 pb-1.5 font-medium">بەش</th>
                      <th className="px-4 pb-1.5 font-medium">{t('typeCol')}</th>
                      <th className="px-4 pb-1.5 font-medium">{t('datesCol')}</th>
                      <th className="px-4 pb-1.5 font-medium">{t('reasonCol')}</th>
                      <th className="px-4 pb-1.5 font-medium">{t('statusCol')}</th>
                      <th className="px-4 pb-1.5 font-medium text-center">{t('actionsCol')}</th>
                    </SprintlyThead>
                    <tbody>
                      {teamFiltered?.slice((teamPage - 1) * TEAM_PAGE_SIZE, teamPage * TEAM_PAGE_SIZE)?.map(leave => {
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
                          <SprintlyRow key={leave.id}>
                            <SprintlyTd first className="whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                <Avatar sx={{ width: 32, height: 32, bgcolor: '#0d6e4f', color: 'white', fontWeight: 700, fontSize: 12 }}>
                                  {leave?.employee?.firstName?.[0]}{leave?.employee?.lastName?.[0]}
                                </Avatar>
                                <div className="leading-snug">
                                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {leave?.employee?.firstName} {leave?.employee?.lastName}
                                  </div>
                                  <div className="text-[11px] text-slate-400">{leave?.employee?.jobTitle}</div>
                                </div>
                              </div>
                            </SprintlyTd>
                            <SprintlyTd className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {leave?.employee?.department?.name || '—'}
                            </SprintlyTd>
                            <SprintlyTd className="whitespace-nowrap">
                              <SprintlyDotBadge variant="slate" label={TYPE_LABEL[leave.type] || leave.type} />
                            </SprintlyTd>
                            <SprintlyTd className="whitespace-nowrap">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 tabular-nums" dir="ltr">
                                {leave?.startDate?.slice(0, 10)}
                              </div>
                              <div className="text-[11px] text-slate-400 tabular-nums">
                                {isHourly ? durationText : `تا ${leave?.endDate?.slice(0, 10)} · ${durationText}`}
                              </div>
                            </SprintlyTd>
                            <SprintlyTd className="max-w-[180px] text-xs text-slate-600 dark:text-slate-300">
                              <div className="truncate" title={displayReason}>{displayReason || '—'}</div>
                            </SprintlyTd>
                            <SprintlyTd className="whitespace-nowrap">
                              <SprintlyDotBadge variant={statusVariant(leave.status)} label={STATUS_LABEL[leave.status] || leave.status} />
                            </SprintlyTd>
                            <SprintlyTd last className="text-center whitespace-nowrap">
                              {canApprove ? (
                                <div className="inline-flex items-center gap-1">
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
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">{t('processed')}</span>
                              )}
                            </SprintlyTd>
                          </SprintlyRow>
                        );
                      }) || []}
                    </tbody>
                  </SprintlyTable>

                  {teamFiltered.length > TEAM_PAGE_SIZE && (
                    <div className="flex items-center justify-between pt-2 flex-wrap gap-2">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {(teamPage - 1) * TEAM_PAGE_SIZE + 1}–{Math.min(teamPage * TEAM_PAGE_SIZE, teamFiltered.length)} لە {teamFiltered.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="small" variant="outlined"
                          disabled={teamPage === 1}
                          onClick={() => setTeamPage(p => p - 1)}
                          startIcon={<ChevronRight size={14} />}
                          sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 76 }}
                        >
                          پێشتر
                        </Button>
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-[#0d6e4f] text-white tabular-nums">
                          {teamPage} / {Math.ceil(teamFiltered.length / TEAM_PAGE_SIZE)}
                        </span>
                        <Button
                          size="small" variant="outlined"
                          disabled={teamPage >= Math.ceil(teamFiltered.length / TEAM_PAGE_SIZE)}
                          onClick={() => setTeamPage(p => p + 1)}
                          endIcon={<ChevronLeft size={14} />}
                          sx={{ borderRadius: 2, fontSize: 11, fontWeight: 700, px: 1.5, minWidth: 76 }}
                        >
                          دواتر
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </Box>
          )}
        </SprintlyPageShell>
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
