import React, { useState, useRef, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, TextField, MenuItem, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Chip,
  IconButton, Snackbar, Alert, Avatar, CircularProgress
} from '@mui/material';
import { FileUp, Send, History, Info, CheckCircle, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLeave, LeaveStatus } from '../../contexts/LeaveContext';
import { UserRole } from '../../types';

const TYPE_LABEL: Record<string, string> = {
  ANNUAL: 'Annual Leave', SICK: 'Sick Leave',
  MATERNITY: 'Maternity Leave', EMERGENCY: 'Emergency Leave', UNPAID: 'Unpaid Leave',
};
const STATUS_LABEL: Record<string, string> = {
  PENDING_HEAD: 'Pending Head', PENDING_HR: 'Pending HR',
  APPROVED: 'Approved', REJECTED: 'Rejected',
};

function statusStyle(status: string) {
  if (status === 'APPROVED') return { bgcolor: 'success.light', color: 'success.main' };
  if (status === 'REJECTED') return { bgcolor: 'error.light', color: 'error.main' };
  return { bgcolor: 'warning.light', color: 'warning.main' };
}

export default function LeaveManagement() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { leaveRequests, loading, addLeaveRequest, updateLeaveStatus } = useLeave();

  const [leaveType, setLeaveType] = useState('ANNUAL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });

  // Today's date as "YYYY-MM-DD" — used as the `min` constraint on both date pickers
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Inclusive day count between the two selected dates
  const totalDays = useMemo(() => {
    if (!startDate || !endDate) return 0;
    const start = new Date(startDate);
    const end   = new Date(endDate);
    const diff  = end.getTime() - start.getTime();
    return Math.round(diff / (1000 * 60 * 60 * 24)) + 1; // +1 to include start day
  }, [startDate, endDate]);

  // True when the user has filled both dates but end is before start
  const dateError = startDate !== '' && endDate !== '' && totalDays <= 0;

  // Per-employee base allocations (from JWT; fall back to system defaults)
  const annualBase = user?.annualLeaveBalance ?? 14;
  const sickBase   = user?.sickLeaveBalance   ?? 7;

  // Days already consumed (APPROVED requests only, current calendar year)
  const thisYear = new Date().getFullYear();
  const annualUsed = useMemo(() => {
    return leaveRequests
      .filter(r => r.employeeId === user?.id &&
                   r.type === 'ANNUAL' &&
                   r.status === 'APPROVED' &&
                   new Date(r.startDate).getFullYear() === thisYear)
      .reduce((sum, r) => {
        const d = Math.round((new Date(r.endDate).getTime() - new Date(r.startDate).getTime()) / 86400000) + 1;
        return sum + d;
      }, 0);
  }, [leaveRequests, user?.id, thisYear]);

  const sickUsed = useMemo(() => {
    return leaveRequests
      .filter(r => r.employeeId === user?.id &&
                   r.type === 'SICK' &&
                   r.status === 'APPROVED' &&
                   new Date(r.startDate).getFullYear() === thisYear)
      .reduce((sum, r) => {
        const d = Math.round((new Date(r.endDate).getTime() - new Date(r.startDate).getTime()) / 86400000) + 1;
        return sum + d;
      }, 0);
  }, [leaveRequests, user?.id, thisYear]);

  const annualRemaining = Math.max(0, annualBase - annualUsed);
  const sickRemaining   = Math.max(0, sickBase   - sickUsed);

  const isAdmin = user?.role === UserRole.SUPER_ADMIN ||
                  user?.role === UserRole.HR_MANAGER ||
                  user?.role === UserRole.DEPT_HEAD;

  const handleSubmit = async () => {
    if (!startDate || !endDate || !reason) {
      setSnackbar({ open: true, message: t('fillRequiredFields'), severity: 'error' });
      return;
    }
    if (startDate < todayStr) {
      setSnackbar({ open: true, message: 'بەرواری دەستپێکردن نابێت لە ئەمڕۆ پێش بێت', severity: 'error' });
      return;
    }
    if (dateError || totalDays <= 0) {
      setSnackbar({ open: true, message: 'بەرواری کۆتایی هەڵەیە — دەبێت لە بەرواری دەستپێکردن دواتر بێت', severity: 'error' });
      return;
    }
    if (!user) {
      setSnackbar({ open: true, message: 'Not logged in.', severity: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      await addLeaveRequest({
        employeeId: user.id,
        type: leaveType,
        startDate,
        endDate,
        reason,
      });
      setStartDate('');
      setEndDate('');
      setReason('');
      setSelectedFile(null);
      setSnackbar({ open: true, message: t('leaveSubmitted'), severity: 'success' });
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to submit leave request.', severity: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (id: string, currentStatus: LeaveStatus) => {
    setActionLoading(id);
    try {
      const next: LeaveStatus = currentStatus === 'PENDING_HEAD' ? 'PENDING_HR' : 'APPROVED';
      await updateLeaveStatus(id, next, { approvedById: user?.id });
      setSnackbar({ open: true, message: t('leaveApproved'), severity: 'success' });
    } catch {
      setSnackbar({ open: true, message: 'Failed to approve.', severity: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id: string) => {
    setActionLoading(id);
    try {
      await updateLeaveStatus(id, 'REJECTED', { approvedById: user?.id });
      setSnackbar({ open: true, message: t('leaveRejected'), severity: 'error' });
    } catch {
      setSnackbar({ open: true, message: 'Failed to reject.', severity: 'error' });
    } finally {
      setActionLoading(null);
    }
  };

  // ─── ADMIN VIEW ───────────────────────────────────────────────────────────
  if (isAdmin) {
    const visibleRequests = leaveRequests.filter(req => {
      if (user?.role === UserRole.DEPT_HEAD) return true;
      if (user?.role === UserRole.HR_MANAGER || user?.role === UserRole.SUPER_ADMIN) {
        return req.status === 'PENDING_HR' || req.status === 'APPROVED' || req.status === 'REJECTED';
      }
      return false;
    });

    const totalLeaves   = visibleRequests.length;
    const approvedLeaves = visibleRequests.filter(l => l.status === 'APPROVED').length;
    const rejectedLeaves = visibleRequests.filter(l => l.status === 'REJECTED').length;
    const pendingLeaves  = visibleRequests.filter(l => l.status === 'PENDING_HEAD' || l.status === 'PENDING_HR').length;

    return (
      <Box sx={{ p: { xs: 2, md: 4 }, pb: { xs: 10, md: 4 } }}>
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('leaveRequests')}</Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>{t('reviewLeaveRequests')}</Typography>

        <Grid container spacing={3} sx={{ mb: 4 }}>
          {[
            { label: t('totalLeaves'), value: totalLeaves, color: 'primary' },
            { label: t('approvedLeaves'), value: approvedLeaves, color: 'success' },
            { label: t('rejectedLeaves'), value: rejectedLeaves, color: 'error' },
            { label: t('pendingLeaves'), value: pendingLeaves, color: 'warning' },
          ].map(({ label, value, color }) => (
            <Grid size={{ xs: 12, sm: 6, md: 3 }} key={label}>
              <Card sx={{ p: 3, borderRadius: 4, display: 'flex', alignItems: 'center', gap: 2 }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 700 }}>{value}</Typography>
                  <Typography variant="body2" color="text.secondary">{label}</Typography>
                </Box>
              </Card>
            </Grid>
          ))}
        </Grid>

        <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
          <TableContainer>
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
                {visibleRequests.map(leave => {
                  const ss = statusStyle(leave.status);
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
                        <Chip label={STATUS_LABEL[leave.status] || leave.status} size="small"
                          sx={{ fontWeight: 700, fontSize: 10, ...ss }} />
                      </TableCell>
                      <TableCell align="right">
                        {canApprove ? (
                          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
                            <IconButton size="small" color="success" disabled={isActing}
                              onClick={() => handleApprove(leave.id, leave.status)}>
                              {isActing ? <CircularProgress size={16} /> : <CheckCircle size={18} />}
                            </IconButton>
                            <IconButton size="small" color="error" disabled={isActing}
                              onClick={() => handleReject(leave.id)}>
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
                {!loading && visibleRequests.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} sx={{ textAlign: 'center', py: 4, color: 'text.secondary' }}>
                      No leave requests to display.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </Card>

        <Snackbar open={snackbar.open} autoHideDuration={6000}
          onClose={() => setSnackbar(s => ({ ...s, open: false }))}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
          <Alert severity={snackbar.severity} sx={{ width: '100%' }}>{snackbar.message}</Alert>
        </Snackbar>
      </Box>
    );
  }

  // ─── STAFF VIEW ───────────────────────────────────────────────────────────
  const myRequests = leaveRequests.filter(r => r.employeeId === user?.id);

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, pb: { xs: 10, md: 4 } }}>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('applyLeave')}</Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>{t('submitTrackLeave')}</Typography>

      {/* ── Leave Balance Cards ──────────────────────────────────────── */}
      <Grid container spacing={2} sx={{ mb: 4 }}>
        {[
          {
            label: 'مۆڵەتی ساڵانە',
            used: annualUsed,
            base: annualBase,
            remaining: annualRemaining,
            color: '#2b7cee',
            bgColor: 'rgba(43,124,238,0.08)',
          },
          {
            label: 'مۆڵەتی نەخۆشی',
            used: sickUsed,
            base: sickBase,
            remaining: sickRemaining,
            color: '#0ea5e9',
            bgColor: 'rgba(14,165,233,0.08)',
          },
        ].map(({ label, used, base, remaining, color, bgColor }) => (
          <Grid size={{ xs: 12, sm: 6 }} key={label}>
            <Card sx={{ borderRadius: 3, border: '1px solid', borderColor: 'divider' }}>
              <CardContent sx={{ p: 2.5 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {label}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mt: 0.5, mb: 1.5 }}>
                  <Typography variant="h3" sx={{ fontWeight: 800, color }}>{remaining}</Typography>
                  <Typography variant="body2" color="text.secondary">/ {base} ڕۆژ</Typography>
                </Box>
                {/* Progress bar */}
                <Box sx={{ height: 6, borderRadius: 3, bgcolor: bgColor, overflow: 'hidden' }}>
                  <Box sx={{
                    height: '100%',
                    borderRadius: 3,
                    bgcolor: color,
                    width: `${base > 0 ? Math.round((remaining / base) * 100) : 0}%`,
                    transition: 'width 0.4s ease',
                  }} />
                </Box>
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75, display: 'block' }}>
                  {used} ڕۆژ بەکارهێنراوە · {remaining} ڕۆژ ماوە
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={4}>
        <Grid size={{ xs: 12, lg: 5 }}>
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
            <CardContent sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <TextField select fullWidth label={t('leaveType')} value={leaveType}
                  onChange={e => setLeaveType(e.target.value)}>
                  <MenuItem value="ANNUAL">{t('annualLeave')}</MenuItem>
                  <MenuItem value="SICK">{t('sickLeave')}</MenuItem>
                  <MenuItem value="MATERNITY">{t('maternityLeave')}</MenuItem>
                  <MenuItem value="EMERGENCY">Emergency Leave</MenuItem>
                  <MenuItem value="UNPAID">{t('unpaidLeave')}</MenuItem>
                </TextField>

                <Grid container spacing={2}>
                  <Grid size={{ xs: 6 }}>
                    <TextField
                      fullWidth label={t('startDate')} type="date"
                      InputLabelProps={{ shrink: true }}
                      inputProps={{ min: todayStr }}
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                    />
                  </Grid>
                  <Grid size={{ xs: 6 }}>
                    <TextField
                      fullWidth label={t('endDate')} type="date"
                      InputLabelProps={{ shrink: true }}
                      inputProps={{ min: startDate || todayStr }}
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      error={dateError}
                      helperText={dateError ? 'بەرواری کۆتایی هەڵەیە' : ''}
                    />
                  </Grid>
                </Grid>

                {/* Total days badge — only shown when both dates are valid */}
                {totalDays > 0 && !dateError && (
                  <Box sx={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    px: 2, py: 1.5, borderRadius: 3,
                    background: 'linear-gradient(135deg, rgba(43,124,238,0.08) 0%, rgba(14,165,233,0.08) 100%)',
                    border: '1px solid rgba(43,124,238,0.2)',
                  }}>
                    <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                      کۆی ڕۆژەکانی مۆڵەت
                    </Typography>
                    <Box sx={{
                      px: 2, py: 0.5, borderRadius: 99,
                      background: 'linear-gradient(135deg, #2b7cee 0%, #0ea5e9 100%)',
                      boxShadow: '0 2px 8px rgba(43,124,238,0.3)',
                    }}>
                      <Typography variant="body2" sx={{ fontWeight: 900, color: 'white', fontSize: 14 }}>
                        {totalDays} ڕۆژ
                      </Typography>
                    </Box>
                  </Box>
                )}

                <TextField fullWidth label={t('reason')} multiline rows={3}
                  placeholder={t('brieflyExplain')} value={reason}
                  onChange={e => setReason(e.target.value)} />

                <Box onClick={() => fileInputRef.current?.click()}
                  sx={{
                    p: 3, border: '2px dashed',
                    borderColor: selectedFile ? 'primary.main' : 'divider',
                    background: selectedFile ? 'rgba(99,102,241,0.1)' : 'rgba(255,255,255,0.05)',
                    backdropFilter: 'blur(10px)', borderRadius: 3, textAlign: 'center', cursor: 'pointer',
                    transition: 'all 0.2s',
                    '&:hover': { background: 'rgba(255,255,255,0.1)', borderColor: 'primary.main' }
                  }}>
                  <input type="file" ref={fileInputRef} style={{ display: 'none' }}
                    onChange={e => e.target.files?.[0] && setSelectedFile(e.target.files[0])}
                    accept=".pdf,.jpg,.jpeg,.png" />
                  <FileUp size={32} color={selectedFile ? '#2b7cee' : '#94a3b8'} style={{ marginBottom: 8 }} />
                  <Typography variant="body2" color={selectedFile ? 'primary.main' : 'text.secondary'}
                    sx={{ fontWeight: selectedFile ? 700 : 400 }}>
                    {selectedFile ? selectedFile.name : t('uploadReport')}
                  </Typography>
                  {!selectedFile && <Typography variant="caption" color="text.disabled">{t('pdfJpgLimit')}</Typography>}
                </Box>

                <Button variant="contained" fullWidth size="large"
                  startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : <Send size={18} />}
                  sx={{ py: 1.5 }}
                  onClick={handleSubmit}
                  disabled={submitting || dateError || (startDate !== '' && endDate !== '' && totalDays <= 0)}>
                  {submitting ? 'Submitting…' : t('submitRequest')}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, lg: 7 }}>
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
            <Box sx={{ p: 3, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <History size={20} color="#2b7cee" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('leaveHistory')}</Typography>
            </Box>
            <TableContainer>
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
                    const ss = statusStyle(leave.status);
                    return (
                      <TableRow key={leave.id} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{TYPE_LABEL[leave.type] || leave.type}</TableCell>
                        <TableCell>
                          <Typography variant="body2">{leave.startDate.slice(0, 10)}</Typography>
                          <Typography variant="caption" color="text.secondary">to {leave.endDate.slice(0, 10)}</Typography>
                        </TableCell>
                        <TableCell>
                          <Chip label={STATUS_LABEL[leave.status] || leave.status} size="small"
                            sx={{ fontWeight: 700, fontSize: 10, ...ss }} />
                        </TableCell>
                        <TableCell align="right">
                          <IconButton size="small"><Info size={16} /></IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {!loading && myRequests.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} sx={{ textAlign: 'center', py: 4, color: 'text.secondary' }}>
                        {t('noLeaveRequests')}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>
        </Grid>
      </Grid>

      <Snackbar open={snackbar.open} autoHideDuration={6000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
        <Alert severity={snackbar.severity} sx={{ width: '100%' }}>{snackbar.message}</Alert>
      </Snackbar>
    </Box>
  );
}
