import React, { useState, useMemo, useCallback } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Chip, Avatar,
  Tab, Tabs, TextField, MenuItem, Alert, CircularProgress,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Paper, Stack, Divider, Tooltip, LinearProgress, Dialog,
  DialogTitle, DialogContent, DialogActions, IconButton, Checkbox, FormControlLabel,
} from '@mui/material';
import { motion, AnimatePresence } from 'motion/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Calendar, Clock, CheckCircle, XCircle, Plus, Umbrella,
  Stethoscope, AlertTriangle, Info, ChevronDown, X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { toast as libToast } from '../lib/toast';
import AnimatedState from '../components/AnimatedState';
import emptyImg from '@assets/empty.png';
import { useLeavesData } from '../hooks/useLeavesData';

// ── Constants ────────────────────────────────────────────────────────────────

const TYPE_OPTIONS = [
  { value: 'ANNUAL',    label: 'مۆڵەتی ساڵانە',     icon: Umbrella,      color: '#10b981' },
  { value: 'SICK',      label: 'مۆڵەتی نەخۆشی',     icon: Stethoscope,   color: '#ef4444' },
  { value: 'MATERNITY', label: 'مۆڵەتی ئەنجوومان',  icon: Calendar,      color: '#8b5cf6' },
  { value: 'EMERGENCY', label: 'مۆڵەتی فریاکەوتن',  icon: AlertTriangle, color: '#f59e0b' },
  { value: 'UNPAID',    label: 'مۆڵەتی بێ مووچە',   icon: Calendar,      color: '#64748b' },
];

const TYPE_LABEL: Record<string, string> = {
  ANNUAL: 'مۆڵەتی ساڵانە', SICK: 'مۆڵەتی نەخۆشی',
  MATERNITY: 'مۆڵەتی ئەنجوومان', EMERGENCY: 'مۆڵەتی فریاکەوتن', UNPAID: 'مۆڵەتی بێ مووچە',
};

const STATUS_LABEL: Record<string, string> = {
  PENDING_HEAD: 'چاوەڕوانی سەرۆکی بەش',
  PENDING_HR:   'چاوەڕوانی HR',
  APPROVED:     'پەسەندکراو',
  REJECTED:     'ڕەتکراوەتەوە',
};

function statusColor(status: string) {
  if (status === 'APPROVED')     return { bg: '#dcfce7', text: '#16a34a' };
  if (status === 'REJECTED')     return { bg: '#fee2e2', text: '#dc2626' };
  if (status === 'PENDING_HEAD') return { bg: '#fef3c7', text: '#d97706' };
  return { bg: '#dbeafe', text: '#2563eb' };
}

function formatDate(d: string | Date) {
  return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysBetween(start: string | Date, end: string | Date): number {
  const s = new Date(start), e = new Date(end);
  return Math.max(1, Math.ceil((e.getTime() - s.getTime()) / 86_400_000) + 1);
}

// ── Balance Card ──────────────────────────────────────────────────────────────
function BalanceCard({
  label, icon: Icon, color, balance, total, loading,
}: { label: string; icon: any; color: string; balance: number; total: number; loading: boolean }) {
  const pct = total > 0 ? Math.min(100, (balance / total) * 100) : 0;
  return (
    <Card sx={{ height: '100%', border: `1.5px solid ${color}22` }}>
      <CardContent>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
          <Box sx={{ p: 1, borderRadius: 2, bgcolor: `${color}18`, color, display: 'flex' }}>
            <Icon size={20} />
          </Box>
          <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>
        </Box>
        {loading ? (
          <CircularProgress size={22} />
        ) : (
          <>
            <Typography variant="h4" sx={{ fontWeight: 800, color, mb: 0.5 }}>{balance}</Typography>
            <Typography variant="caption" color="text.secondary">ڕۆژی ماوە لە {total} ڕۆژ</Typography>
            <LinearProgress
              variant="determinate"
              value={pct}
              sx={{
                mt: 1.5, height: 6, borderRadius: 3,
                bgcolor: `${color}18`,
                '& .MuiLinearProgress-bar': { bgcolor: color, borderRadius: 3 },
              }}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Leave Row ─────────────────────────────────────────────────────────────────
function LeaveRow({
  leave, showEmployee = false, onApprove, onReject, actionLoadingId, viewerIsAdmin = true,
}: {
  leave: any;
  showEmployee?: boolean;
  onApprove?: (leave: any) => void;
  onReject?: (leave: any) => void;
  actionLoadingId?: string | null;
  /** Pass false when the viewer is a DEPT_HEAD (not HR/Admin). Hides action
   *  buttons for leaves submitted by other Dept Heads (peer-approval blocked). */
  viewerIsAdmin?: boolean;
}) {
  const sc = statusColor(leave.status);
  const days = daysBetween(leave.startDate, leave.endDate);
  const isLoading = actionLoadingId === leave.id;

  // Determine if the target employee is themselves a DEPT_HEAD.
  // The backend blocks peer-approval; the frontend mirrors this for UX clarity.
  const targetRoleName = (
    leave.employee?.role?.name ||
    leave.employee?.roleName ||
    ''
  ).toUpperCase();
  const targetIsDeptHead = targetRoleName === 'DEPT_HEAD' || targetRoleName === 'DEPARTMENT_HEAD';
  // A non-admin viewer (DEPT_HEAD themselves) cannot approve/reject peer DEPT_HEAD leaves.
  const actionsBlocked = !viewerIsAdmin && targetIsDeptHead;

  return (
    <TableRow hover sx={{ '&:last-child td': { border: 0 } }}>
      {showEmployee && (
        <TableCell>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Avatar sx={{ width: 34, height: 34, fontSize: 13, bgcolor: 'primary.main' }}>
              {leave.employee?.firstName?.[0]}{leave.employee?.lastName?.[0]}
            </Avatar>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                {leave.employee?.firstName} {leave.employee?.lastName}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {leave.employee?.department?.name}
              </Typography>
            </Box>
          </Box>
        </TableCell>
      )}
      <TableCell>
        <Chip
          label={TYPE_LABEL[leave.type] || leave.type}
          size="small"
          sx={{ fontWeight: 700, fontSize: 11, bgcolor: '#f1f5f9', color: '#475569' }}
        />
      </TableCell>
      <TableCell>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{formatDate(leave.startDate)}</Typography>
        <Typography variant="caption" color="text.secondary">تا {formatDate(leave.endDate)}</Typography>
      </TableCell>
      <TableCell>
        <Chip label={`${days} ڕۆژ`} size="small" variant="outlined" sx={{ fontWeight: 700, fontSize: 11 }} />
      </TableCell>
      <TableCell>
        <Chip
          label={STATUS_LABEL[leave.status] || leave.status}
          size="small"
          sx={{ fontWeight: 700, fontSize: 11, bgcolor: sc.bg, color: sc.text }}
        />
      </TableCell>
      {(onApprove || onReject) && (
        <TableCell align="right">
          {actionsBlocked ? (
            // Viewer is a DEPT_HEAD; target is also a DEPT_HEAD — peer approval blocked.
            <Tooltip title="تەنها ADMIN یان HR_MANAGER دەتوانن مۆڵەتی سەرۆکی بەش پەسەند بکەن">
              <Chip
                label="دەسەڵات نییە"
                size="small"
                sx={{
                  fontSize: 11, fontWeight: 700,
                  bgcolor: 'rgba(148,163,184,0.15)',
                  color: 'text.disabled',
                  border: '1px solid rgba(148,163,184,0.3)',
                }}
              />
            </Tooltip>
          ) : leave.status !== 'APPROVED' && leave.status !== 'REJECTED' ? (
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              {onApprove && (
                <Tooltip title="پێشکەوتن / پەسەندکردن">
                  <span>
                    <Button
                      size="small"
                      variant="contained"
                      color="success"
                      disabled={isLoading}
                      onClick={() => onApprove(leave)}
                      startIcon={isLoading ? <CircularProgress size={12} color="inherit" /> : <CheckCircle size={14} />}
                      sx={{ textTransform: 'none', fontWeight: 700, fontSize: 12, minWidth: 80 }}
                    >
                      {leave.status === 'PENDING_HEAD' ? 'ناردن بۆ HR' : 'پەسەند'}
                    </Button>
                  </span>
                </Tooltip>
              )}
              {onReject && (
                <Tooltip title="ڕەتکردنەوە">
                  <span>
                    <Button
                      size="small"
                      variant="outlined"
                      color="error"
                      disabled={isLoading}
                      onClick={() => onReject(leave)}
                      startIcon={isLoading ? <CircularProgress size={12} color="inherit" /> : <XCircle size={14} />}
                      sx={{ textTransform: 'none', fontWeight: 700, fontSize: 12, minWidth: 70 }}
                    >
                      ڕەتکردن
                    </Button>
                  </span>
                </Tooltip>
              )}
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">کۆتای گەیشتووە</Typography>
          )}
        </TableCell>
      )}
    </TableRow>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Leaves() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // ── Pagination state ──────────────────────────────────────────────────────
  const [myPage,   setMyPage]   = useState(0);
  const [teamPage, setTeamPage] = useState(0);

  // ── Data layer (React Query — no manual useEffect, no LeaveContext) ───────
  const {
    isHR, isDeptHead, canApproveHead, canApproveHR,
    myLeaves, myLeavesLoading,
    pendingHead, pendingHR, teamLeavesLoading,
    balance, balanceLoading,
    submitMutation: hookSubmit,
    decisionMutation,
  } = useLeavesData({ myPage, teamPage });

  // ── Tab state ─────────────────────────────────────────────────────────────
  const TAB_DEPT = canApproveHead ? 1 : -1;
  const TAB_HR   = canApproveHR   ? (canApproveHead ? 2 : 1) : -1;
  const [tab, setTab] = useState(0);

  // ── Form state ────────────────────────────────────────────────────────────
  const [formOpen,   setFormOpen]   = useState(false);
  const [leaveType,  setLeaveType]  = useState('ANNUAL');
  const [startDate,  setStartDate]  = useState('');
  const [endDate,    setEndDate]    = useState('');
  const [isHourly,   setIsHourly]   = useState(false);
  const [startTime,  setStartTime]  = useState('');
  const [endTime,    setEndTime]    = useState('');
  const [reason,     setReason]     = useState('');

  const todayStr  = useMemo(() => new Date().toISOString().split('T')[0], []);
  const totalDays = useMemo(() => {
    if (!startDate || !endDate) return 0;
    return daysBetween(startDate, endDate);
  }, [startDate, endDate]);
  const dateError = startDate !== '' && endDate !== '' && new Date(endDate) < new Date(startDate);
  
  const durationHours = useMemo(() => {
    if (!isHourly || !startTime || !endTime) return 0;
    const [startH, startM] = startTime.split(':').map(Number);
    const [endH, endM] = endTime.split(':').map(Number);
    let diff = (endH + endM / 60) - (startH + startM / 60);
    if (diff < 0) diff += 24; 
    return Math.round(diff * 100) / 100;
  }, [isHourly, startTime, endTime]);

  const submitMutation = {
    ...hookSubmit,
    mutate: () =>
      hookSubmit.mutate(
        { employeeId: user!.id, type: leaveType, startDate, endDate, reason, isHourly, startTime, endTime, durationHours } as any,
        {
          onSuccess: () => {
            libToast.show('success', 'داواکاری مۆڵەت نێردرا.', 'Leave request submitted');
            setFormOpen(false);
            setLeaveType('ANNUAL'); setStartDate(''); setEndDate(''); setReason('');
            setIsHourly(false); setStartTime(''); setEndTime('');
          },
          onError: (err: any) => {
            libToast.show('error', err?.message || 'هەڵەیەک ڕوویدا.', 'Error occurred');
          },
        },
      ),
  };

  // ── Approve / Reject handler ──────────────────────────────────────────────
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const doAction = useCallback(async (leaveId: string, nextStatus: string) => {
    setActionLoadingId(leaveId);
    try {
      await decisionMutation.mutateAsync({ leaveId, status: nextStatus, approvedById: user?.id });
      if (nextStatus === 'REJECTED') {
        libToast.show('error', 'داواکاری ڕەتکرایەوە.', 'Request rejected');
      } else if (nextStatus === 'APPROVED') {
        libToast.show('success', 'داواکاری پەسەندکرا و مۆڵەت کەمکرایەوە.', 'Request approved');
      } else {
        libToast.show('success', 'داواکاری پێشکەوت.', 'Request advanced');
      }
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('INSUFFICIENT_BALANCE') || err?.code === 'INSUFFICIENT_BALANCE') {
        libToast.show('error', `موازنەی مۆڵەت ناکافییە. ${err?.message || ''}`, 'Insufficient leave balance');
      } else if (msg.includes('Invalid transition')) {
        libToast.show('error', 'ئەم گواستنەوەیە ڕێگە پێنەدراوە لەگەڵ حالەتی ئێستا.', 'Invalid state transition');
      } else {
        libToast.show('error', 'هەڵەیەک ڕوویدا. دووبارە هەوڵبدەرەوە.', 'Error occurred');
      }
    } finally {
      setActionLoadingId(null);
    }
  }, [decisionMutation, user]);

  const handleApprove = useCallback((leave: any) => {
    const nextStatus = leave.status === 'PENDING_HEAD' ? 'PENDING_HR' : 'APPROVED';
    doAction(leave.id, nextStatus);
  }, [doAction]);

  const handleReject = useCallback((leave: any) => {
    doAction(leave.id, 'REJECTED');
  }, [doAction]);

  // ── Balance helpers ───────────────────────────────────────────────────────
  const annualBalance = balance?.annualLeaveBalance ?? (user?.annualLeaveBalance ?? 0);
  const sickBalance   = balance?.sickLeaveBalance   ?? (user?.sickLeaveBalance   ?? 0);
  const ANNUAL_TOTAL  = 20;
  const SICK_TOTAL    = 10;

  // ── Aliases for template compatibility ───────────────────────────────────
  const leavesLoading = myLeavesLoading;
  const myRequests    = myLeaves;

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, maxWidth: 1400, mx: 'auto' }}>

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3, gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800, mb: 0.5, color: 'primary.main' }}>
            داواکارییەکانی مۆڵەت
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
            بینینی موازنە · داوا کردن · پشکنینی حالەت
          </Typography>
        </Box>
        {/* The Request Leave button is intentionally NOT wrapped in any role-based conditional rendering (e.g., if (isAdmin)). It is visible to all authenticated users as a self-service feature. */}
        <Button
          variant="contained"
          startIcon={<Plus size={16} />}
          onClick={() => setFormOpen(true)}
          sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 700, px: 2.5 }}
        >
          داواکردنی مۆڵەت
        </Button>
      </Box>

      {/* ── Balance Cards ───────────────────────────────────────────────── */}
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BalanceCard
            label="مۆڵەتی ساڵانەی ماوە"
            icon={Umbrella}
            color="#10b981"
            balance={annualBalance}
            total={ANNUAL_TOTAL}
            loading={balanceLoading}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <BalanceCard
            label="مۆڵەتی نەخۆشیی ماوە"
            icon={Stethoscope}
            color="#ef4444"
            balance={sickBalance}
            total={SICK_TOTAL}
            loading={balanceLoading}
          />
        </Grid>
      </Grid>

      {/* ── Tabs ────────────────────────────────────────────────────────── */}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{ '& .MuiTab-root': { fontWeight: 700, textTransform: 'none', minHeight: 48, fontSize: '0.9rem' } }}
        >
          <Tab
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                داواکارییەکانم
                <Chip label={myRequests.length} size="small" sx={{ height: 18, fontSize: 11, fontWeight: 800, '& .MuiChip-label': { px: 0.75 } }} />
              </Box>
            }
          />
          {canApproveHead && (
            <Tab
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  چاوەڕوانی سەرۆکی بەش
                  {pendingHead.length > 0 && (
                    <Chip label={pendingHead.length} size="small" color="warning" sx={{ height: 18, fontSize: 11, fontWeight: 800, '& .MuiChip-label': { px: 0.75 } }} />
                  )}
                </Box>
              }
            />
          )}
          {canApproveHR && (
            <Tab
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  چاوەڕوانی HR
                  {pendingHR.length > 0 && (
                    <Chip label={pendingHR.length} size="small" color="info" sx={{ height: 18, fontSize: 11, fontWeight: 800, '& .MuiChip-label': { px: 0.75 } }} />
                  )}
                </Box>
              }
            />
          )}
        </Tabs>
      </Box>

      {/* ── Tab 0: My Requests ──────────────────────────────────────────── */}
      {tab === 0 && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          <Card>
            <CardContent sx={{ p: 0 }}>
              {leavesLoading ? (
                <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
              ) : myRequests.length === 0 ? (
                <AnimatedState
                  imageSrc={emptyImg}
                  animationType="float"
                  imageSize={120}
                  title="هیچ داواکارییەکت نەکراوە"
                  subtitle="دوگمەی سەرووەوە بەکاربهێنە بۆ داواکردنی مۆڵەتی یەکەم"
                  py={5}
                />
              ) : (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>جۆری مۆڵەت</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>بەروار</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>ژمارەی ڕۆژ</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>حالەت</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {myRequests.map(l => (
                        <LeaveRow key={l.id} leave={l} />
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* ── Tab 1: Dept Head Queue ───────────────────────────────────────── */}
      {tab === TAB_DEPT && canApproveHead && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          <Alert severity="info" icon={<Info size={16} />} sx={{ mb: 2, borderRadius: 2 }}>
            داواکارییەکانی خوارەوە چاوەڕوانی پەسەندکردنت هەیە بۆ ناردنیان بۆ HR. هەر ڕەتکردنەوەیەک داواکاری دادەخات.
          </Alert>
          <Card>
            <CardContent sx={{ p: 0 }}>
              {leavesLoading ? (
                <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
              ) : pendingHead.length === 0 ? (
                <AnimatedState
                  imageSrc={emptyImg}
                  animationType="float"
                  imageSize={120}
                  title="هیچ داواکارییەکی چاوەڕوان نییە"
                  subtitle="هەموو داواکارییەکان پشکنراون"
                  py={5}
                />
              ) : (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>کارمەند</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>جۆری مۆڵەت</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>بەروار</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>ژمارەی ڕۆژ</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>حالەت</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>کردار</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {pendingHead.map(l => (
                        <LeaveRow
                          key={l.id}
                          leave={l}
                          showEmployee
                          onApprove={handleApprove}
                          onReject={handleReject}
                          actionLoadingId={actionLoadingId}
                          viewerIsAdmin={isHR}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* ── Tab 2: HR Queue ──────────────────────────────────────────────── */}
      {tab === TAB_HR && canApproveHR && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
          <Alert severity="warning" icon={<AlertTriangle size={16} />} sx={{ mb: 2, borderRadius: 2 }}>
            پەسەندکردنی HR گواستنەوەی کۆتاییە. سیستەم بە شێوەی ئۆتۆماتیکی ڕۆژەکان لە موازنەی کارمەند دەکەمەوە.
            ئەگەر موازنە ناکافی بوو، داواکاری دادەخرێت.
          </Alert>
          <Card>
            <CardContent sx={{ p: 0 }}>
              {leavesLoading ? (
                <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
              ) : pendingHR.length === 0 ? (
                <AnimatedState
                  imageSrc={emptyImg}
                  animationType="float"
                  imageSize={120}
                  title="هیچ داواکارییەکی چاوەڕوان نییە"
                  subtitle="هەموو داواکارییەکان پشکنراون"
                  py={5}
                />
              ) : (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>کارمەند</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>جۆری مۆڵەت</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>بەروار</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>ژمارەی ڕۆژ</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>حالەت</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700, fontSize: 12, color: 'text.secondary' }}>کردار</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {pendingHR.map(l => (
                        <LeaveRow
                          key={l.id}
                          leave={l}
                          showEmployee
                          onApprove={handleApprove}
                          onReject={handleReject}
                          actionLoadingId={actionLoadingId}
                          viewerIsAdmin={isHR}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* ── Leave Request Dialog ─────────────────────────────────────────── */}
      <Dialog
        open={formOpen}
        onClose={() => !submitMutation.isPending && setFormOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 }, className: "w-[95%] sm:w-full max-h-[90vh] overflow-y-auto" }}
      >
        <DialogTitle sx={{ fontWeight: 800, pb: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          داوا کردنی مۆڵەتی نوێ
          <IconButton onClick={() => setFormOpen(false)} size="small" disabled={submitMutation.isPending}>
            <X size={18} />
          </IconButton>
        </DialogTitle>
        <Divider />
        <DialogContent sx={{ pt: 3 }}>
          <Stack spacing={2.5}>

            {/* Type selector */}
            <TextField
              select
              fullWidth
              label="جۆری مۆڵەت"
              value={leaveType}
              onChange={e => setLeaveType(e.target.value)}
              size="small"
            >
              {TYPE_OPTIONS.map(opt => (
                <MenuItem key={opt.value} value={opt.value}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ color: opt.color, display: 'flex' }}><opt.icon size={16} /></Box>
                    <span>{opt.label}</span>
                  </Box>
                </MenuItem>
              ))}
            </TextField>

            {/* Balance hint for deductible types */}
            {(leaveType === 'ANNUAL' || leaveType === 'SICK') && (
              <Alert
                severity={
                  leaveType === 'ANNUAL'
                    ? (annualBalance > 0 ? 'success' : 'error')
                    : (sickBalance > 0 ? 'success' : 'error')
                }
                icon={<Info size={16} />}
                sx={{ py: 0.5, borderRadius: 2 }}
              >
                موازنەی ماوە:{' '}
                <strong>
                  {leaveType === 'ANNUAL' ? annualBalance : sickBalance} ڕۆژ
                </strong>
                {totalDays > 0 && (
                  <span>
                    {' '}— داوات کرد:{' '}
                    <strong style={{ color: totalDays > (leaveType === 'ANNUAL' ? annualBalance : sickBalance) ? '#dc2626' : 'inherit' }}>
                      {totalDays} ڕۆژ
                    </strong>
                  </span>
                )}
              </Alert>
            )}

            {/* Dates */}
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 6 }}>
                <TextField
                  type="date"
                  fullWidth
                  size="small"
                  label="بەرواری دەستپێک"
                  value={startDate}
                  onChange={e => { setStartDate(e.target.value); if (endDate && e.target.value > endDate) setEndDate(''); }}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: todayStr }}
                />
              </Grid>
              <Grid size={{ xs: 6 }}>
                <TextField
                  type="date"
                  fullWidth
                  size="small"
                  label="بەرواری کۆتایی"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: startDate || todayStr }}
                  error={dateError}
                  helperText={dateError ? 'بەروار هەڵەیە' : ''}
                />
              </Grid>
            </Grid>

            {/* Hourly Leave Checkbox */}
            <FormControlLabel
              control={
                <Checkbox
                  checked={isHourly}
                  onChange={(e) => {
                    setIsHourly(e.target.checked);
                    if (e.target.checked && startDate) {
                      setEndDate(startDate); // Same day for hourly leaves usually
                    }
                  }}
                  color="primary"
                />
              }
              label="مۆڵەتی کاتی (Hourly Leave)"
            />

            {isHourly && (
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 6 }}>
                  <TextField
                    type="time"
                    fullWidth
                    size="small"
                    label="کاتی دەستپێکردن"
                    value={startTime}
                    onChange={e => setStartTime(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />
                </Grid>
                <Grid size={{ xs: 6 }}>
                  <TextField
                    type="time"
                    fullWidth
                    size="small"
                    label="کاتی کۆتایی"
                    value={endTime}
                    onChange={e => setEndTime(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />
                </Grid>
              </Grid>
            )}

            {!isHourly && totalDays > 0 && !dateError && (
              <Chip
                label={`کۆی ڕۆژ: ${totalDays} ڕۆژ`}
                color="primary"
                variant="outlined"
                icon={<Clock size={14} />}
                sx={{ fontWeight: 700, alignSelf: 'flex-start' }}
              />
            )}

            {isHourly && durationHours > 0 && (
              <Chip
                label={`کۆی کاتژمێر: ${durationHours} کاتژمێر`}
                color="primary"
                variant="outlined"
                icon={<Clock size={14} />}
                sx={{ fontWeight: 700, alignSelf: 'flex-start' }}
              />
            )}

            {/* Reason */}
            <TextField
              fullWidth
              multiline
              rows={3}
              size="small"
              label="هۆکاری مۆڵەت"
              placeholder="هۆکاری داواکاریت ڕوون بکەرەوە..."
              value={reason}
              onChange={e => setReason(e.target.value)}
              inputProps={{ maxLength: 500 }}
              helperText={`${reason.length}/500`}
            />
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <Button
            onClick={() => setFormOpen(false)}
            disabled={submitMutation.isPending}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            پاشگەزبوونەوە
          </Button>
          <Button
            variant="contained"
            disabled={
              !leaveType || !startDate || !endDate || !reason.trim() ||
              dateError || submitMutation.isPending || (isHourly && (!startTime || !endTime))
            }
            onClick={() => submitMutation.mutate()}
            startIcon={submitMutation.isPending ? <CircularProgress size={14} color="inherit" /> : <Plus size={16} />}
            sx={{ textTransform: 'none', fontWeight: 700, px: 3 }}
          >
            {submitMutation.isPending ? 'دەنێرێت...' : 'ناردنی داواکاری'}
          </Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}
