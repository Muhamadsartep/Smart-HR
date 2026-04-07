import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Avatar, Chip, IconButton,
  Tab, Tabs, LinearProgress, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Skeleton, Snackbar, Alert
} from '@mui/material';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../contexts/LanguageContext';
import { useLeave, LeaveStatus } from '../contexts/LeaveContext';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import {
  Calendar, Clock, CheckCircle, XCircle, Plus, Download, MoreVertical,
  User, PieChart, Activity, Info
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart as RePieChart, Pie, Cell, Legend
} from 'recharts';
import { leavesApi } from '../services/api';

const COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

const STATUS_LABEL: Record<string, string> = {
  PENDING_HEAD: 'Pending Head',
  PENDING_HR: 'Pending HR',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

const TYPE_LABEL: Record<string, string> = {
  ANNUAL: 'Annual Leave',
  SICK: 'Sick Leave',
  MATERNITY: 'Maternity Leave',
  EMERGENCY: 'Emergency Leave',
  UNPAID: 'Unpaid Leave',
};

function statusColor(status: string) {
  if (status === 'APPROVED') return { bg: 'success.light', text: 'success.main' };
  if (status === 'REJECTED') return { bg: 'error.light', text: 'error.main' };
  return { bg: 'warning.light', text: 'warning.main' };
}

const StatCard = ({
  title, value, total, icon: Icon, color, loading,
}: {
  title: string; value: number; total?: number; icon: any; color: string; loading?: boolean;
}) => (
  <Card sx={{ height: '100%', borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)' }}>
    <CardContent>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
        <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: `${color}15`, color }}>
          <Icon size={24} />
        </Box>
        {total !== undefined && (
          <Chip label={`${value}/${total}`} size="small" sx={{ bgcolor: `${color}10`, color, fontWeight: 600 }} />
        )}
      </Box>
      {loading ? (
        <Skeleton width="60%" height={40} />
      ) : (
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>{value}</Typography>
      )}
      <Typography variant="body2" color="text.secondary">{title}</Typography>
      {total !== undefined && (
        <Box sx={{ mt: 2 }}>
          <LinearProgress
            variant="determinate"
            value={total > 0 ? Math.min(100, (value / total) * 100) : 0}
            sx={{
              height: 6, borderRadius: 3, bgcolor: `${color}15`,
              '& .MuiLinearProgress-bar': { bgcolor: color, borderRadius: 3 }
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
  const [tabValue, setTabValue] = useState(0);
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, onLeaveToday: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    leavesApi.getStats().then(data => {
      setStats(data);
      setStatsLoading(false);
    }).catch(() => setStatsLoading(false));
  }, [leaveRequests]);

  const myRequests = leaveRequests.filter(r => r.employeeId === user?.id);

  const teamRequests = leaveRequests.filter(req => {
    if (user?.role === UserRole.DEPT_HEAD) return true;
    if (user?.role === UserRole.HR_MANAGER || user?.role === UserRole.SUPER_ADMIN) {
      return req.status === 'PENDING_HR' || req.status === 'APPROVED' || req.status === 'REJECTED';
    }
    return false;
  });

  const handleApprove = async (id: string, currentStatus: LeaveStatus) => {
    setActionLoading(id);
    try {
      const nextStatus: LeaveStatus = currentStatus === 'PENDING_HEAD' ? 'PENDING_HR' : 'APPROVED';
      await updateLeaveStatus(id, nextStatus, { approvedById: user?.id });
      setStats(s => ({ ...s, pending: Math.max(0, s.pending - 1) }));
      setSnackbar({ open: true, message: 'Leave request approved.', severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'Failed to approve. Please try again.', severity: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id: string) => {
    setActionLoading(id);
    try {
      await updateLeaveStatus(id, 'REJECTED', { approvedById: user?.id });
      setStats(s => ({ ...s, pending: Math.max(0, s.pending - 1), rejected: s.rejected + 1 }));
      setSnackbar({ open: true, message: 'Leave request rejected.', severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'Failed to reject. Please try again.', severity: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  // Chart data from real leave requests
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

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1600, mx: 'auto' }}>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, mb: 4, gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 1, background: 'linear-gradient(45deg, #2b7cee, #2563eb)', backgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
            {t('leaveDashboard')}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {t('leaveOverview')} & {t('leaveReports')} · Live database
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2 }}>
          <Button variant="outlined" startIcon={<Download size={18} />} sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}>
            {t('exportReport')}
          </Button>
          <Button variant="contained" startIcon={<Plus size={18} />} onClick={() => navigate('/leave')} sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, bgcolor: 'primary.main', boxShadow: '0 4px 14px rgba(43, 124, 238, 0.3)' }}>
            {t('applyForLeave')}
          </Button>
        </Box>
      </Box>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title={t('totalRequests')} value={leaveRequests.length} icon={Calendar} color="#2b7cee" loading={leavesLoading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title={t('approvedLabel')} value={stats.approved} icon={CheckCircle} color="#10b981" loading={statsLoading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title={t('pendingApproval')} value={stats.pending} icon={Clock} color="#f59e0b" loading={statsLoading} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <StatCard title={t('onLeaveToday2')} value={stats.onLeaveToday} icon={Activity} color="#8b5cf6" loading={statsLoading} />
        </Grid>
      </Grid>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tabValue} onChange={(_, v) => setTabValue(v)}>
          <Tab label={t('leaveOverview')} icon={<PieChart size={18} />} iconPosition="start" sx={{ textTransform: 'none', fontWeight: 600, minHeight: 48 }} />
          <Tab label={t('myRequests')} icon={<User size={18} />} iconPosition="start" sx={{ textTransform: 'none', fontWeight: 600, minHeight: 48 }} />
          {(user?.role !== UserRole.STAFF) && (
            <Tab label={t('teamRequests')} icon={<User size={18} />} iconPosition="start" sx={{ textTransform: 'none', fontWeight: 600, minHeight: 48 }} />
          )}
        </Tabs>
      </Box>

      {tabValue === 0 && (
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 8 }}>
            <Card sx={{ borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', height: '100%' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('leaveTrends')} (This Year)</Typography>
                  <IconButton size="small"><MoreVertical size={18} /></IconButton>
                </Box>
                <Box sx={{ height: 350 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} dy={10} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 12 }} allowDecimals={false} />
                      <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 8, border: 'none', boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }} />
                      <Legend iconType="circle" />
                      <Bar dataKey="sick" name={t('sickLeave')} stackId="a" fill="#ef4444" radius={[0,0,4,4]} barSize={20} />
                      <Bar dataKey="emergency" name={t('emergency')} stackId="a" fill="#f59e0b" barSize={20} />
                      <Bar dataKey="annual" name={t('annualLeave')} stackId="a" fill="#10b981" radius={[4,4,0,0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, md: 4 }}>
            <Card sx={{ borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)', height: '100%' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('leaveTypeDistribution')}</Typography>
                  <IconButton size="small"><MoreVertical size={18} /></IconButton>
                </Box>
                <Box sx={{ height: 300, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                  {typeChartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <RePieChart>
                        <Pie data={typeChartData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={5} dataKey="value">
                          {typeChartData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend verticalAlign="bottom" height={36} />
                      </RePieChart>
                    </ResponsiveContainer>
                  ) : (
                    <Typography color="text.secondary" variant="body2">No data yet</Typography>
                  )}
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12 }}>
            <Card sx={{ borderRadius: 3, boxShadow: '0 4px 20px rgba(0,0,0,0.05)' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('recentActivity')} — Pending Requests</Typography>
                  <Chip label={`${pendingLeaves.length} pending`} size="small" color="warning" sx={{ fontWeight: 600 }} />
                </Box>
                {leavesLoading ? (
                  [1,2,3].map(i => <Skeleton key={i} height={60} sx={{ mb: 1, borderRadius: 2 }} />)
                ) : pendingLeaves.length === 0 ? (
                  <Typography color="text.secondary" variant="body2" sx={{ textAlign: 'center', py: 3 }}>
                    No pending leave requests.
                  </Typography>
                ) : (
                  <Grid container spacing={2}>
                    {pendingLeaves.map(leave => {
                      const initials = `${leave.employee.firstName[0]}${leave.employee.lastName[0]}`;
                      const days = Math.max(1, Math.ceil((new Date(leave.endDate).getTime() - new Date(leave.startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1);
                      return (
                        <Grid size={{ xs: 12 }} key={leave.id}>
                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', p: 2, bgcolor: 'grey.50', borderRadius: 2 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                              <Avatar src={leave.employee.avatar || undefined} sx={{ bgcolor: 'primary.light', color: 'primary.main', fontWeight: 700 }}>
                                {initials}
                              </Avatar>
                              <Box>
                                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                                  {leave.employee.firstName} {leave.employee.lastName}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {TYPE_LABEL[leave.type] || leave.type} · {days} day{days !== 1 ? 's' : ''} · {leave.employee.department?.name}
                                </Typography>
                              </Box>
                            </Box>
                            <Chip
                              label={STATUS_LABEL[leave.status] || leave.status}
                              size="small"
                              color="warning"
                              sx={{ fontWeight: 600, borderRadius: 1 }}
                            />
                          </Box>
                        </Grid>
                      );
                    })}
                  </Grid>
                )}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      {tabValue === 1 && (
        <Box>
          <Typography variant="h6" sx={{ mb: 2 }}>{t('myRequests')}</Typography>
          {leavesLoading ? (
            <Skeleton height={200} sx={{ borderRadius: 2 }} />
          ) : myRequests.length === 0 ? (
            <Typography color="text.secondary">{t('noLeaveRequests')}</Typography>
          ) : (
            <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('typeCol')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('datesCol')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('statusCol')}</TableCell>
                      <TableCell align="right"></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {myRequests.map(leave => {
                      const sc = statusColor(leave.status);
                      return (
                        <TableRow key={leave.id} hover>
                          <TableCell sx={{ fontWeight: 600 }}>{TYPE_LABEL[leave.type] || leave.type}</TableCell>
                          <TableCell>
                            <Typography variant="body2">{leave.startDate.slice(0, 10)}</Typography>
                            <Typography variant="caption" color="text.secondary">to {leave.endDate.slice(0, 10)}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={STATUS_LABEL[leave.status] || leave.status}
                              size="small"
                              sx={{ fontWeight: 700, fontSize: 10, bgcolor: sc.bg, color: sc.text }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <IconButton size="small"><Info size={16} /></IconButton>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Card>
          )}
        </Box>
      )}

      {tabValue === 2 && (
        <Box>
          <Typography variant="h6" sx={{ mb: 2 }}>{t('teamRequests')}</Typography>
          {leavesLoading ? (
            <Skeleton height={200} sx={{ borderRadius: 2 }} />
          ) : teamRequests.length === 0 ? (
            <Typography color="text.secondary">{t('noLeaveRequests')}</Typography>
          ) : (
            <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('employeeCol')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('typeCol')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('datesCol')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('reasonCol')}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: 12 }}>{t('statusCol')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600, fontSize: 12 }}>{t('actionsCol')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {teamRequests.map(leave => {
                      const sc = statusColor(leave.status);
                      const canApprove =
                        (leave.status === 'PENDING_HEAD' && user?.role === UserRole.DEPT_HEAD) ||
                        (leave.status === 'PENDING_HR' && (user?.role === UserRole.HR_MANAGER || user?.role === UserRole.SUPER_ADMIN));
                      const isActing = actionLoading === leave.id;
                      return (
                        <TableRow key={leave.id} hover>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                              <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.light', color: 'primary.main', fontWeight: 700, fontSize: 14 }}>
                                {leave.employee.firstName[0]}{leave.employee.lastName[0]}
                              </Avatar>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {leave.employee.firstName} {leave.employee.lastName}
                              </Typography>
                            </Box>
                          </TableCell>
                          <TableCell sx={{ fontWeight: 600 }}>{TYPE_LABEL[leave.type] || leave.type}</TableCell>
                          <TableCell>
                            <Typography variant="body2">{leave.startDate.slice(0, 10)}</Typography>
                            <Typography variant="caption" color="text.secondary">to {leave.endDate.slice(0, 10)}</Typography>
                          </TableCell>
                          <TableCell sx={{ maxWidth: 200 }}>
                            <Typography variant="body2" noWrap title={leave.reason}>{leave.reason}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={STATUS_LABEL[leave.status] || leave.status}
                              size="small"
                              sx={{ fontWeight: 700, fontSize: 10, bgcolor: sc.bg, color: sc.text }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            {canApprove ? (
                              <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
                                <IconButton
                                  size="small"
                                  color="success"
                                  disabled={isActing}
                                  onClick={() => handleApprove(leave.id, leave.status)}
                                >
                                  <CheckCircle size={18} />
                                </IconButton>
                                <IconButton
                                  size="small"
                                  color="error"
                                  disabled={isActing}
                                  onClick={() => handleReject(leave.id)}
                                >
                                  <XCircle size={18} />
                                </IconButton>
                              </Box>
                            ) : (
                              <Typography variant="caption" color="text.secondary">{t('processed')}</Typography>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Card>
          )}
        </Box>
      )}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} variant="filled" sx={{ width: '100%', fontWeight: 600 }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
