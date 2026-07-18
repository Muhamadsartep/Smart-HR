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
  User, PieChart, Users, Info, Filter, KeyRound, RotateCcw, Building2,
  ChevronLeft, ChevronRight, Lock,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartTooltip, ResponsiveContainer,
  PieChart as RePieChart, Pie, Cell, Legend,
} from 'recharts';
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
};

function statusColor(status: string) {
  if (status === 'APPROVED') return { bg: '#dcfce7', text: '#16a34a' };
  if (status === 'REJECTED') return { bg: '#fee2e2', text: '#dc2626' };
  if (status === 'PENDING_HEAD') return { bg: '#fef3c7', text: '#d97706' };
  return { bg: '#dbeafe', text: '#2563eb' };
}

const StatCard = ({
  title, value, total, icon: Icon, color, loading,
}: {
  title: string; value: number; total?: number; icon: any; color: string; loading?: boolean;
}) => (
  <Card sx={{ height: '100%' }}>
    <CardContent>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: `${color}18`, color }}>
          <Icon size={22} />
        </Box>
        {total !== undefined && (
          <Chip label={`${value}/${total}`} size="small" sx={{ bgcolor: `${color}12`, color, fontWeight: 700, fontSize: 11 }} />
        )}
      </Box>
      {loading ? (
        <Skeleton width="55%" height={38} />
      ) : (
        <Typography variant="h4" sx={{ fontWeight: 800, mb: 0.5 }}>{value}</Typography>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>{title}</Typography>
      {total !== undefined && (
        <Box sx={{ mt: 2 }}>
          <LinearProgress
            variant="determinate"
            value={total > 0 ? Math.min(100, (value / total) * 100) : 0}
            sx={{
              height: 5, borderRadius: 3, bgcolor: `${color}18`,
              '& .MuiLinearProgress-bar': { bgcolor: color, borderRadius: 3 },
            }}
          />
        </Box>
      )}
    </CardContent>
  </Card>
);

export default function LeaveDashboard() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { leaveRequests, loading: leavesLoading, updateLeaveStatus } = useLeave();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [tabValue, setTabValue] = useState(0);
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, onLeaveToday: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });

  // ── Filter state ─────────────────────────────────────────────────────────
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterDeptId, setFilterDeptId] = useState('');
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

  const teamFiltered = isDeptHead
    ? teamLeaves
    : teamLeaves.filter(r => r.status === 'PENDING_HR' || r.status === 'APPROVED' || r.status === 'REJECTED' || r.status === 'PENDING_HEAD');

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

  const typeChartData = Object.entries(
    leaveRequests.reduce<Record<string, number>>((acc, r) => {
      acc[r.type] = (acc[r.type] || 0) + 1;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name: TYPE_LABEL[name] || name, value }));

  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const trendData = MONTHS.map((month, idx) => {
    const inMonth = leaveRequests.filter(r => new Date(r.startDate).getMonth() === idx);
    return {
      name: month,
      sick: inMonth.filter(r => r.type === 'SICK').length,
      annual: inMonth.filter(r => r.type === 'ANNUAL').length,
      emergency: inMonth.filter(r => r.type === 'EMERGENCY').length,
    };
  });

  const hasFilters = !!(filterStartDate || filterEndDate || (isAdmin && filterDeptId));
  const lockedDeptName = isDeptHead ? (departments.find(d => d.id === filterDeptId)?.name || 'بەشەکەت') : null;

  const clearFilters = () => {
    setFilterStartDate('');
    setFilterEndDate('');
    if (isAdmin) setFilterDeptId('');
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1600, mx: 'auto' }}>

      {/* ── Page Header ─────────────────────────────────────────────── */}
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, mb: 3, gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 0.5, color: 'primary.main' }}>
            {t('leaveDashboard')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
            داواکارییەکانی مۆڵەت · {t('leaveOverview')}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5 }}>
          <Button
            variant="outlined"
            startIcon={<Download size={16} />}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: '0.85rem' }}
          >
            {t('exportReport')}
          </Button>
          <Button
            variant="contained"
            startIcon={<Plus size={16} />}
            onClick={() => navigate('/leave')}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: '0.85rem' }}
          >
            {t('applyForLeave')}
          </Button>
        </Box>
      </Box>

      {/* ── Filter Bar (managers only) ───────────────────────────────── */}
      {canSeeTeam && (
        <Paper
          elevation={1}
          sx={{ mb: 3, p: 2, borderRadius: 3 }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ xs: 'stretch', sm: 'center' }}
            flexWrap="wrap"
          >
            {/* Filter icon + label */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary', flexShrink: 0 }}>
              <Filter size={16} />
              <Typography variant="caption" sx={{ fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                فلتەرەکان
              </Typography>
            </Box>

            <Divider orientation="vertical" flexItem sx={{ display: { xs: 'none', sm: 'block' } }} />

            {/* Start Date */}
            <TextField
              type="date"
              size="small"
              label="لە بەرواری"
              value={filterStartDate}
              onChange={e => setFilterStartDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: filterEndDate || undefined }}
              sx={{ minWidth: 160 }}
            />

            {/* End Date */}
            <TextField
              type="date"
              size="small"
              label="تا بەرواری"
              value={filterEndDate}
              onChange={e => setFilterEndDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: filterStartDate || undefined }}
              sx={{ minWidth: 160 }}
            />

            {/* Department — admin only */}
            {isAdmin && (
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel>بەش</InputLabel>
                <Select
                  value={filterDeptId}
                  label="بەش"
                  onChange={e => setFilterDeptId(e.target.value)}
                  startAdornment={<Building2 size={15} style={{ marginLeft: 6, opacity: 0.5 }} />}
                >
                  <MenuItem value=""><em>هەموو بەشەکان</em></MenuItem>
                  {departments?.map(d => (
                    <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                  )) || []}
                </Select>
              </FormControl>
            )}

            {/* DEPT_HEAD: locked department chip */}
            {isDeptHead && (
              <Tooltip title="تەنها دەتوانیت داواکارییەکانی بەشی خۆت ببینیت">
                <Chip
                  icon={<Lock size={13} />}
                  label={`بەش: ${lockedDeptName}`}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ fontWeight: 600, borderRadius: 2, cursor: 'default' }}
                />
              </Tooltip>
            )}

            {/* Result count */}
            {canSeeTeam && (
              <Chip
                label={`${teamFiltered.length} داواکاری`}
                size="small"
                variant="outlined"
                sx={{ fontWeight: 600, color: 'text.secondary', borderColor: 'divider', ml: 'auto !important' }}
              />
            )}

            {/* Clear filters */}
            {hasFilters && (
              <Tooltip title="سڕینەوەی هەموو فلتەرەکان">
                <IconButton
                  size="small"
                  onClick={clearFilters}
                  sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                >
                  <RotateCcw size={16} />
                </IconButton>
              </Tooltip>
            )}
          </Stack>
        </Paper>
      )}

      {/* ── Stat Cards ──────────────────────────────────────────────── */}
      {canSeeTeam && (
        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard title={t('totalRequests')} value={leaveRequests?.length || 0} icon={Calendar} color="#2563eb" loading={leavesLoading} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard title={t('approvedLabel')} value={stats?.approved || 0} icon={CheckCircle} color="#16a34a" loading={statsLoading} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard title={t('pendingApproval')} value={stats?.pending || 0} icon={Clock} color="#d97706" loading={statsLoading} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <StatCard title={t('onLeaveToday2')} value={stats?.onLeaveToday || 0} icon={Users} color="#7c3aed" loading={statsLoading} />
          </Grid>
        </Grid>
      )}

      {/* ── Tabs ────────────────────────────────────────────────────── */}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tabValue} onChange={(_, v) => setTabValue(v)} sx={{ '& .MuiTab-root': { fontWeight: 600, textTransform: 'none', minHeight: 48 } }}>
          {canSeeTeam && <Tab label={t('leaveOverview')} icon={<PieChart size={16} />} iconPosition="start" />}
          <Tab label={t('myRequests')} icon={<User size={16} />} iconPosition="start" />
          {canSeeTeam && (
            <Tab
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  داواکارییەکانی تیم
                  {teamFiltered.some(r => r.status === 'PENDING_HEAD' || r.status === 'PENDING_HR') && (
                    <Chip
                      label={teamFiltered.filter(r => r.status === 'PENDING_HEAD' || r.status === 'PENDING_HR').length}
                      size="small"
                      color="warning"
                      sx={{ height: 18, fontSize: 11, fontWeight: 700, '& .MuiChip-label': { px: 0.75 } }}
                    />
                  )}
                </Box>
              }
              icon={<Filter size={16} />}
              iconPosition="start"
            />
          )}
        </Tabs>
      </Box>

      {/* ── Tab 0: Overview ─────────────────────────────────────────── */}
      {tabValue === 0 && canSeeTeam && (
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 8 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('leaveTrends')}</Typography>
                  <IconButton size="small"><MoreVertical size={16} /></IconButton>
                </Box>
                <Box sx={{ height: 340 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,23,42,0.06)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11 }} dy={8} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11 }} allowDecimals={false} />
                      <RechartTooltip cursor={{ fill: 'rgba(15,23,42,0.03)' }} contentStyle={{ borderRadius: 10, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)', fontSize: 12 }} />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="sick" name={t('sickLeave')} stackId="a" fill="#ef4444" radius={[0,0,4,4]} barSize={18} />
                      <Bar dataKey="emergency" name={t('emergency')} stackId="a" fill="#f59e0b" barSize={18} />
                      <Bar dataKey="annual" name={t('annualLeave')} stackId="a" fill="#10b981" radius={[4,4,0,0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, md: 4 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('leaveTypeDistribution')}</Typography>
                  <IconButton size="small"><MoreVertical size={16} /></IconButton>
                </Box>
                <Box sx={{ height: 290, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                  {typeChartData?.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <RePieChart>
                        <Pie data={typeChartData} cx="50%" cy="50%" innerRadius={52} outerRadius={78} paddingAngle={4} dataKey="value">
                          {typeChartData?.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />) || []}
                        </Pie>
                        <RechartTooltip />
                        <Legend verticalAlign="bottom" height={36} iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                      </RePieChart>
                    </ResponsiveContainer>
                  ) : (
                    <Typography color="text.secondary" variant="body2">هیچ داتایەک نییە</Typography>
                  )}
                </Box>
              </CardContent>
            </Card>
          </Grid>

          {canSeeTeam && (
            <Grid size={{ xs: 12 }}>
              <Card>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.5 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700 }}>داواکارییەکانی چاوەڕوان</Typography>
                    <Chip label={`${pendingLeaves?.length || 0} چاوەڕوان`} size="small" color="warning" sx={{ fontWeight: 700 }} />
                  </Box>
                  {leavesLoading ? (
                    [1,2,3].map(i => <Skeleton key={i} height={58} sx={{ mb: 1, borderRadius: 2 }} />)
                  ) : pendingLeaves?.length === 0 ? (
                    <AnimatedState imageSrc={emptyImg} animationType="float" imageSize={120} title="هیچ داواکارییەکی چاوەڕوان نییە" py={4} />
                  ) : (
                    <Stack spacing={1.25}>
                      {pendingLeaves?.map(leave => {
                        const initials = `${leave?.employee?.firstName?.[0] || ''}${leave?.employee?.lastName?.[0] || ''}`;
                        const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                        const sc = statusColor(leave.status);
                        return (
                          <Box key={leave.id} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', p: 1.75, bgcolor: 'action.hover', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                              <Avatar src={leave?.employee?.avatar || undefined} sx={{ width: 36, height: 36, bgcolor: 'primary.light', color: 'primary.main', fontWeight: 700, fontSize: 13 }}>
                                {initials}
                              </Avatar>
                              <Box>
                                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                  {leave?.employee?.firstName} {leave?.employee?.lastName}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {TYPE_LABEL[leave.type] || leave.type} · {days} ڕۆژ · {leave?.employee?.department?.name}
                                </Typography>
                              </Box>
                            </Box>
                            <Chip label={STATUS_LABEL[leave.status] || leave.status} size="small" sx={{ fontWeight: 700, fontSize: 10, bgcolor: sc.bg, color: sc.text }} />
                          </Box>
                        );
                      }) || []}
                    </Stack>
                  )}
                </CardContent>
              </Card>
            </Grid>
          )}
        </Grid>
      )}

      {/* ── Tab 1: My Requests ──────────────────────────────────────── */}
      {((!canSeeTeam && tabValue === 0) || tabValue === 1) && (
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
                      const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                      return (
                        <TableRow key={leave.id} hover>
                          <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{TYPE_LABEL[leave.type] || leave.type}</TableCell>
                          <TableCell sx={{ whiteSpace: 'nowrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>{leave?.startDate?.slice(0, 10)}</Typography>
                            <Typography variant="caption" color="text.secondary">تا {leave?.endDate?.slice(0, 10)}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip label={`${days} ڕۆژ`} size="small" variant="outlined" sx={{ fontSize: 11, fontWeight: 600 }} />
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

      {/* ── Tab 2: Team Requests ────────────────────────────────────── */}
      {tabValue === 2 && canSeeTeam && (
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
                      const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                      const canApprove =
                        (leave.status === 'PENDING_HEAD' && user?.role === UserRole.DEPT_HEAD) ||
                        (leave.status === 'PENDING_HR'   && (user?.role === UserRole.HR_MANAGER || user?.role === UserRole.SUPER_ADMIN));
                      const isActing = actionLoadingId === leave.id;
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
                            <Typography variant="caption" color="text.secondary">
                              تا {leave?.endDate?.slice(0,10)} · {days} ڕۆژ
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ maxWidth: 180 }}>
                            <Typography variant="body2" noWrap title={leave.reason}>{leave.reason}</Typography>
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
    </Box>
  );
}
