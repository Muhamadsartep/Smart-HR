import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Tab, Tabs, Avatar, Chip, Button,
  CircularProgress, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField,
} from '@mui/material';
import { ArrowLeftRight, Clock, CheckCircle2, XCircle, AlertCircle, RefreshCw, Search } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { shiftSwapsApi } from '../services/api';
import { toast } from '../lib/toast';
import { useNotifications } from '../contexts/NotificationContext';

const MotionBox = motion.create(Box);

// ── Status config ─────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; labelKu: string; color: string; bg: string; darkBg: string }> = {
  PENDING_COLLEAGUE: {
    label: 'Pending Colleague',  labelKu: 'چاوەڕوانی هاوکار',
    color: '#D97706', bg: 'rgba(217,119,6,0.12)', darkBg: 'rgba(217,119,6,0.2)',
  },
  PENDING_DEPT_HEAD: {
    label: 'Pending Dept Head',  labelKu: 'چاوەڕوانی سەرۆک بەش',
    color: '#EA580C', bg: 'rgba(234,88,12,0.12)', darkBg: 'rgba(234,88,12,0.2)',
  },
  PENDING_HR: {
    label: 'Pending HR',         labelKu: 'چاوەڕوانی HR',
    color: '#2563EB', bg: 'rgba(37,99,235,0.1)',  darkBg: 'rgba(37,99,235,0.2)',
  },
  APPROVED: {
    label: 'Approved',           labelKu: 'پەسەندکراو',
    color: '#059669', bg: 'rgba(5,150,105,0.1)', darkBg: 'rgba(5,150,105,0.2)',
  },
  REJECTED: {
    label: 'Rejected',           labelKu: 'ڕەتکراوە',
    color: '#DC2626', bg: 'rgba(220,38,38,0.1)', darkBg: 'rgba(220,38,38,0.2)',
  },
};

const KU_DAYS   = ['یەکشەممە','دووشەممە','سێشەممە','چوارشەممە','پێنجشەممە','هەینی','شەممە'];
const KU_MONTHS = ['کانوونی دووەم','شوبات','ئازار','نیسان','ئایار','حوزەیران','تەمموز','ئاب','ئەیلوول','تشرینی یەکەم','تشرینی دووەم','کانوونی یەکەم'];

function kuDate(iso: string) {
  const d = new Date(iso);
  return `${KU_DAYS[d.getDay()]} ${d.getDate()} ${KU_MONTHS[d.getMonth()]}`;
}

function empName(emp: any) {
  return emp ? `${emp.firstName} ${emp.lastName}` : '—';
}

// ── Status badge ──────────────────────────────────────────────────────────────
function StatusBadge({ status, isDark }: { status: string; isDark: boolean }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG['PENDING_COLLEAGUE'];
  return (
    <Box sx={{
      display: 'inline-flex', alignItems: 'center', gap: 0.6,
      px: 1.25, py: 0.4,
      borderRadius: '20px',
      bgcolor: isDark ? cfg.darkBg : cfg.bg,
      border: `1px solid ${cfg.color}30`,
    }}>
      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: cfg.color }} />
      <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: cfg.color }}>
        {cfg.labelKu}
      </Typography>
    </Box>
  );
}

// ── Swap card ─────────────────────────────────────────────────────────────────
interface SwapCardProps {
  swap: any;
  isDark: boolean;
  actionLabel1?: string;
  actionLabel2?: string;
  onAction1?: () => void;
  onAction2?: () => void;
  loadingId?: string;
}

function SwapCard({ swap, isDark, actionLabel1, actionLabel2, onAction1, onAction2, loadingId }: SwapCardProps) {
  const isLoading = loadingId === swap.id;
  const surface = isDark ? '#1C1F26' : '#FFFFFF';
  const border  = isDark ? 'rgba(255,255,255,0.08)' : '#E5E7EB';

  return (
    <MotionBox
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25 }}
      sx={{
        background: surface,
        border: `1px solid ${border}`,
        borderRadius: '16px',
        p: { xs: 2, sm: 2.5 },
        boxShadow: isDark ? 'none' : '0 1px 4px rgba(0,0,0,0.05)',
      }}
    >
      {/* Header row */}
      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 40, height: 40, borderRadius: '10px',
            background: 'linear-gradient(135deg, #8B5CF6, #6366f1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <ArrowLeftRight size={18} color="#fff" />
          </Box>
          <Box>
            <Typography sx={{ fontSize: '0.85rem', fontWeight: 700, color: isDark ? '#F1F5F9' : '#111827', mb: 0.2 }}>
              {empName(swap.requester)} → {empName(swap.targetEmployee)}
            </Typography>
            <Typography sx={{ fontSize: '0.72rem', color: isDark ? '#64748B' : '#9CA3AF' }}>
              {swap.requester?.department?.name || '—'}
            </Typography>
          </Box>
        </Box>
        <StatusBadge status={swap.status} isDark={isDark} />
      </Box>

      {/* Details */}
      {(() => {
        const formatShift = (s: any) => {
          if (!s) return 'شفت نەزانراوە';
          const tpl = s.template;
          const label = tpl?.label || tpl?.name || s.type || 'شفت';
          const time  = tpl?.startTime && tpl?.endTime ? ` (${tpl.startTime} - ${tpl.endTime})` : '';
          const date  = s.date ? ` — ${kuDate(s.date)}` : '';
          return `${label}${time}${date}`;
        };
        const reqShiftColor = swap.requestedShift?.template?.color  || (isDark ? '#CBD5E1' : '#374151');
        const tgtShiftColor = swap.targetShift?.template?.color     || (isDark ? '#CBD5E1' : '#374151');

        return (
          <Box sx={{
            display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1,
            p: 1.5, borderRadius: '10px',
            bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
            mb: swap.reason ? 1.5 : 0,
          }}>
            <Box>
              <Typography sx={{ fontSize: '0.65rem', color: isDark ? '#475569' : '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', mb: 0.4 }}>
                شفتی داواکار
              </Typography>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: reqShiftColor }}>
                {formatShift(swap.requestedShift)}
              </Typography>
            </Box>
            <Box>
              <Typography sx={{ fontSize: '0.65rem', color: isDark ? '#475569' : '#9CA3AF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', mb: 0.4 }}>
                {swap.targetShift ? 'شفتی هاوکار' : 'بەرواری داواکاری'}
              </Typography>
              <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: swap.targetShift ? tgtShiftColor : (isDark ? '#CBD5E1' : '#374151') }}>
                {swap.targetShift
                  ? formatShift(swap.targetShift)
                  : (swap.createdAt ? kuDate(swap.createdAt) : '—')}
              </Typography>
            </Box>
          </Box>
        );
      })()}

      {swap.reason && (
        <Box sx={{
          mt: 0, mb: (actionLabel1 || actionLabel2) ? 1.5 : 0,
          p: 1.25, borderRadius: '8px',
          bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F0F9FF',
          border: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#BFDBFE'}`,
        }}>
          <Typography sx={{ fontSize: '0.72rem', color: isDark ? '#93C5FD' : '#1D4ED8', fontStyle: 'italic' }}>
            "{swap.reason}"
          </Typography>
        </Box>
      )}

      {(actionLabel1 || actionLabel2) && (
        <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
          {actionLabel2 && onAction2 && (
            <Button
              size="small"
              onClick={onAction2}
              disabled={isLoading}
              sx={{
                borderRadius: '8px', fontWeight: 700, fontSize: '0.78rem',
                px: 2, py: 0.75, textTransform: 'none',
                color: '#DC2626',
                bgcolor: isDark ? 'rgba(220,38,38,0.1)' : 'rgba(220,38,38,0.06)',
                border: '1px solid rgba(220,38,38,0.25)',
                '&:hover': { bgcolor: isDark ? 'rgba(220,38,38,0.18)' : 'rgba(220,38,38,0.12)' },
              }}
            >
              <XCircle size={14} style={{ marginInlineEnd: 4 }} />
              {actionLabel2}
            </Button>
          )}
          {actionLabel1 && onAction1 && (
            <Button
              size="small"
              onClick={onAction1}
              disabled={isLoading}
              sx={{
                borderRadius: '8px', fontWeight: 700, fontSize: '0.78rem',
                px: 2, py: 0.75, textTransform: 'none',
                color: '#059669',
                bgcolor: isDark ? 'rgba(5,150,105,0.15)' : 'rgba(5,150,105,0.08)',
                border: '1px solid rgba(5,150,105,0.3)',
                '&:hover': { bgcolor: isDark ? 'rgba(5,150,105,0.22)' : 'rgba(5,150,105,0.15)' },
              }}
            >
              {isLoading
                ? <CircularProgress size={12} sx={{ color: '#059669', mr: 0.5 }} />
                : <CheckCircle2 size={14} style={{ marginInlineEnd: 4 }} />}
              {actionLabel1}
            </Button>
          )}
        </Box>
      )}
    </MotionBox>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────
function EmptyState({ isDark }: { isDark: boolean }) {
  return (
    <Box sx={{ textAlign: 'center', py: 8 }}>
      <div className="w-20 h-20 bg-indigo-50 text-indigo-500 rounded-full mx-auto mb-4 flex items-center justify-center dark:bg-indigo-500/10 dark:text-indigo-400">
        <ArrowLeftRight size={32} />
      </div>
      <Typography sx={{ fontSize: '1rem', fontWeight: 600, color: isDark ? '#475569' : '#9CA3AF' }}>
        هیچ داواکارییەکی گۆڕینەوەی شفت نەدۆزرایەوە
      </Typography>
    </Box>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ShiftSwaps() {
  const { user } = useAuth();
  const { mode } = useThemeMode();
  const { addNotification } = useNotifications();
  const isDark = mode === 'dark';

  const [tab, setTab]         = useState(0);
  const [swaps, setSwaps]     = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingId, setLoadingId] = useState('');
  
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Reject dialog
  // `asColleague` toggles the reject dialog into the self-service code path
  // (PATCH /respond-colleague) instead of the admin status route, which
  // would 403 a regular staff member trying to reject a request directed
  // at them.
  const [rejectDialog, setRejectDialog] = useState<{ open: boolean; id: string; nextStatus: string; asColleague: boolean }>({ open: false, id: '', nextStatus: 'REJECTED', asColleague: false });
  const [rejectReason, setRejectReason] = useState('');

  const isAdmin    = user?.roleName === 'ADMIN' || user?.roleName === 'SUPER_ADMIN' || user?.roleName === 'HR_MANAGER';
  const isDeptHead = user?.roleName === 'DEPT_HEAD' || isAdmin;

  const surface = isDark ? '#111318' : '#F8FAFC';
  const border  = isDark ? 'rgba(255,255,255,0.07)' : '#E5E7EB';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await shiftSwapsApi.getAll();
      setSwaps(data || []);
    } catch {
      toast.error('Failed to load shift swap requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Target-colleague self-service: accept or reject a swap that names the
  // current user as the target. Hits the non-admin /respond-colleague route.
  const respondAsColleague = async (id: string, action: 'ACCEPT' | 'REJECT', rejectionReason?: string) => {
    setLoadingId(id);
    try {
      await shiftSwapsApi.respondAsColleague(id, action, rejectionReason);
      if (action === 'ACCEPT') {
        toast.show('success', 'داواکاری قبووڵکرا و بۆ سەرپەرشتیار نێردرا', 'Request accepted & forwarded');
        addNotification({
          title: 'داواکاری قبووڵکرا',
          message: 'تۆ داواکاری گۆڕینەوەی شفت قبووڵکرد و بۆ قۆناغی داهاتوو نێردرا.',
          type: 'info',
          link: '/shift-swaps',
        });
      } else {
        toast.show('error', 'داواکاری ڕەتکرایەوە', 'Request rejected');
        addNotification({
          title: 'داواکاری ڕەتکرایەوە',
          message: 'تۆ داواکاری گۆڕینەوەی شفتت ڕەتکردەوە.',
          type: 'error',
          link: '/shift-swaps',
        });
      }
      await load();
    } catch (err: any) {
      toast.show('error', err?.message || 'کارپێکردن سەرکەوتوو نەبوو', 'Action failed');
    } finally {
      setLoadingId('');
    }
  };

  const act = async (id: string, status: string, rejectionReason?: string) => {
    setLoadingId(id);
    try {
      await shiftSwapsApi.updateStatus(id, status, rejectionReason);
      if (status === 'APPROVED') {
        toast.show('success', 'گۆڕینەوە پەسەندکرا — خشتەکان نوێکرایەوە!', 'Swap approved — schedules updated');
        addNotification({
          title: 'گۆڕینەوەی شفت پەسەندکرا',
          message: 'داواکاری گۆڕینەوەی شفت کۆتایی پەسەندکرا و خشتەکان نوێکرایەوە.',
          type: 'success',
          link: '/shift-swaps',
        });
      } else if (status === 'REJECTED') {
        toast.show('error', 'داواکاری ڕەتکرایەوە', 'Request rejected');
        addNotification({
          title: 'داواکاری ڕەتکرایەوە',
          message: 'داواکاری گۆڕینەوەی شفت ڕەتکرایەوە.',
          type: 'error',
          link: '/shift-swaps',
        });
      } else {
        toast.show('success', 'داواکاری پەسەندکرا و بۆ پێشکەوتراوە', 'Request advanced');
        addNotification({
          title: 'داواکاری پەسەندکرا',
          message: 'داواکاری گۆڕینەوەی شفت پەسەندکرا و بۆ قۆناغی داهاتوو نێردراوە.',
          type: 'info',
          link: '/shift-swaps',
        });
      }
      await load();
    } catch {
      toast.show('error', 'کارپێکردن سەرکەوتوو نەبوو', 'Action failed');
    } finally {
      setLoadingId('');
    }
  };

  const openReject = (id: string, asColleague = false) => {
    setRejectReason('');
    setRejectDialog({ open: true, id, nextStatus: 'REJECTED', asColleague });
  };
  const confirmReject = () => {
    if (rejectDialog.asColleague) {
      respondAsColleague(rejectDialog.id, 'REJECT', rejectReason);
    } else {
      act(rejectDialog.id, 'REJECTED', rejectReason);
    }
    setRejectDialog({ open: false, id: '', nextStatus: 'REJECTED', asColleague: false });
  };

  // Derived lists
  const filteredSwaps = swaps.filter(s => {
    if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
    const q = searchQuery.toLowerCase();
    if (q) {
      const reqName = empName(s.requester).toLowerCase();
      const tgtName = empName(s.targetEmployee).toLowerCase();
      if (!reqName.includes(q) && !tgtName.includes(q)) return false;
    }
    return true;
  });

  const myRequests  = filteredSwaps.filter(s => s.requesterId      === user?.id);
  const forMe       = filteredSwaps.filter(s => s.targetEmployeeId === user?.id && s.status === 'PENDING_COLLEAGUE');
  const deptPending = filteredSwaps.filter(s => s.status === 'PENDING_DEPT_HEAD');
  const hrPending   = filteredSwaps.filter(s => s.status === 'PENDING_HR');

  // Visible tabs based on role
  const tabs: { label: string; count: number }[] = [
    { label: 'داواکارییەکانم',       count: myRequests.length },
    { label: 'داواکارییە هاتووەکان', count: forMe.length },
    ...(isDeptHead ? [{ label: 'ڕەزامەندییەکانی بەش', count: deptPending.length }] : []),
    ...(isAdmin    ? [{ label: 'بڕیاری کۆتایی HR',    count: hrPending.length   }] : []),
  ];

  // Clamp tab index on role change
  const safeTab = Math.min(tab, tabs.length - 1);

  function getList() {
    if (safeTab === 0) return myRequests;
    if (safeTab === 1) return forMe;
    if (safeTab === 2 && isDeptHead) return deptPending;
    if ((safeTab === 3 && isAdmin) || (safeTab === 2 && isAdmin && !isDeptHead)) return hrPending;
    return [];
  }

  function getActions(swap: any): { label1?: string; label2?: string; onAction1?: () => void; onAction2?: () => void } {
    if (safeTab === 1) {
      // Target-colleague tab: must use the dedicated self-service route,
      // not the admin-only /status route (which would 403 staff users).
      return {
        label1: '✅ قبووڵکردن',
        label2: '❌ ڕەتکردنەوە',
        onAction1: () => respondAsColleague(swap.id, 'ACCEPT'),
        onAction2: () => openReject(swap.id, true),
      };
    }

    // Admins cannot approve/reject their own requests
    if (swap.requesterId === user?.id || swap.targetEmployeeId === user?.id) {
      return {};
    }

    if (safeTab === 2 && isDeptHead && !isAdmin) {
      return {
        label1: 'بۆ HR بنێرە',
        label2: 'ڕەتکردنەوە',
        onAction1: () => act(swap.id, 'PENDING_HR'),
        onAction2: () => openReject(swap.id),
      };
    }
    if (isAdmin && swap.status === 'PENDING_HR') {
      return {
        label1: 'پەسەندکردنی کۆتایی',
        label2: 'ڕەتکردنەوە',
        onAction1: () => act(swap.id, 'APPROVED'),
        onAction2: () => openReject(swap.id),
      };
    }
    if (isDeptHead && !isAdmin && swap.status === 'PENDING_DEPT_HEAD') {
      return {
        label1: 'بۆ HR بنێرە',
        label2: 'ڕەتکردنەوە',
        onAction1: () => act(swap.id, 'PENDING_HR'),
        onAction2: () => openReject(swap.id),
      };
    }
    return {};
  }

  const list = getList();

  return (
    <Box dir="rtl" sx={{ minHeight: '100vh', bgcolor: surface, p: { xs: 2, sm: 3, md: 4 } }}>

      {/* ── Page header ────────────────────────────────────────────── */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{
            width: 42, height: 42, borderRadius: '12px',
            background: 'linear-gradient(135deg, #8B5CF6, #6366f1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 16px rgba(99,102,241,0.3)',
          }}>
            <ArrowLeftRight size={20} color="#fff" />
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 800, fontSize: { xs: '1.1rem', sm: '1.25rem' }, color: isDark ? '#F1F5F9' : '#111827', lineHeight: 1.2 }}>
              گۆڕینەوەی شفتەکان
            </Typography>
            <Typography sx={{ fontSize: '0.75rem', color: isDark ? '#64748B' : '#9CA3AF', fontWeight: 500 }}>
              بەڕێوەبردنی داواکارییەکانی گۆڕینەوەی شفت
            </Typography>
          </Box>
        </Box>
        <Button
          size="small"
          onClick={load}
          disabled={loading}
          startIcon={loading ? <CircularProgress size={13} /> : <RefreshCw size={14} />}
          sx={{
            borderRadius: '10px', textTransform: 'none', fontWeight: 600, fontSize: '0.8rem',
            color: isDark ? '#94A3B8' : '#6B7280',
            border: `1px solid ${border}`,
            px: 1.5, py: 0.75,
            '&:hover': { bgcolor: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' },
          }}
        >
          نوێکردنەوە
        </Button>
      </Box>

      {/* ── Status summary chips ───────────────────────────────────── */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2.5 }}>
        {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
          const count = swaps.filter(s => s.status === key).length;
          if (count === 0) return null;
          return (
            <Box key={key} sx={{
              display: 'flex', alignItems: 'center', gap: 0.75,
              px: 1.25, py: 0.5, borderRadius: '20px',
              bgcolor: isDark ? cfg.darkBg : cfg.bg,
              border: `1px solid ${cfg.color}30`,
            }}>
              <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: cfg.color }} />
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 700, color: cfg.color }}>
                {cfg.labelKu}: {count}
              </Typography>
            </Box>
          );
        })}
      </Box>

      {/* ── Filter bar ─────────────────────────────────────────────── */}
      <div className={`rounded-2xl shadow-sm border p-4 mb-6 flex flex-wrap gap-4 items-center ${isDark ? 'bg-[#1C1F26] border-white/10' : 'bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-800'}`}>
        <div className="relative flex-1 min-w-[200px]">
          <Search size={18} className={`absolute right-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-gray-400' : 'text-gray-400'}`} />
          <input 
            type="text" 
            placeholder="گەڕان بەپێی ناو..." 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className={`w-full py-2 pr-10 pl-4 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow ${isDark ? 'bg-white/5 border-white/10 text-white placeholder-gray-500' : 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400'} border`}
          />
        </div>
        <div className="min-w-[160px]">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className={`w-full py-2 px-4 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow appearance-none ${isDark ? 'bg-white/5 border-white/10 text-white' : 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100'} border`}
            style={{ backgroundPosition: 'left 12px center', backgroundSize: '16px', backgroundRepeat: 'no-repeat', backgroundImage: `url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e")` }}
          >
            <option value="ALL">هەمووی (All)</option>
            <option value="PENDING_COLLEAGUE">چاوەڕوانی هاوکار</option>
            <option value="PENDING_DEPT_HEAD">چاوەڕوانی سەرۆک بەش</option>
            <option value="PENDING_HR">چاوەڕوانی HR</option>
            <option value="APPROVED">پەسەندکراو</option>
            <option value="REJECTED">ڕەتکراوە</option>
          </select>
        </div>
      </div>

      {/* ── Tabs ───────────────────────────────────────────────────── */}
      <Box sx={{
        bgcolor: isDark ? '#1C1F26' : '#fff',
        border: `1px solid ${border}`,
        borderRadius: '16px',
        overflow: 'hidden',
      }}>
        <Box sx={{
          overflowX: 'auto',
          '&::-webkit-scrollbar': { display: 'none' },
          msOverflowStyle: 'none',
          scrollbarWidth: 'none',
        }}>
          <div className="flex gap-2 p-2 border-b border-gray-100 dark:border-white/10 w-max">
            {tabs.map((t, i) => {
              const active = safeTab === i;
              return (
                <button
                  key={t.label}
                  onClick={() => setTab(i)}
                  className={`flex items-center gap-2 px-4 py-2 text-sm transition-colors whitespace-nowrap ${
                    active 
                      ? 'bg-blue-50 text-blue-700 font-semibold rounded-lg dark:bg-blue-900/30 dark:text-blue-300' 
                      : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:bg-gray-900 rounded-lg dark:text-gray-400 dark:hover:bg-white/5'
                  }`}
                >
                  {t.label}
                  {t.count > 0 && (
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                      active ? 'bg-blue-600 text-white dark:bg-blue-500' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 dark:bg-white/10 dark:text-gray-300'
                    }`}>
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Box>

        {/* ── Tab content ──────────────────────────────────────────── */}
        <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress size={32} sx={{ color: '#6366f1' }} />
            </Box>
          ) : list.length === 0 ? (
            <EmptyState isDark={isDark} />
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <AnimatePresence mode="popLayout">
                {list.map(swap => {
                  const actions = getActions(swap);
                  return (
                    <SwapCard
                      key={swap.id}
                      swap={swap}
                      isDark={isDark}
                      actionLabel1={actions.label1}
                      actionLabel2={actions.label2}
                      onAction1={actions.onAction1}
                      onAction2={actions.onAction2}
                      loadingId={loadingId}
                    />
                  );
                })}
              </AnimatePresence>
            </Box>
          )}
        </Box>
      </Box>

      {/* ── Reject reason dialog ────────────────────────────────────── */}
      <Dialog
        open={rejectDialog.open}
        onClose={() => setRejectDialog(p => ({ ...p, open: false }))}
        maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: '20px', bgcolor: isDark ? '#1C1F26' : '#fff' } }}
      >
        <DialogTitle sx={{ fontWeight: 800, color: isDark ? '#F1F5F9' : '#111827', pb: 1, direction: 'rtl' }}>
          هۆکاری ڕەتکردنەوە
        </DialogTitle>
        <DialogContent sx={{ direction: 'rtl' }}>
          <Typography sx={{ fontSize: '0.83rem', color: isDark ? '#64748B' : '#6B7280', mb: 2 }}>
            بە خۆی ئەوەی مافی ئەوەتە بنووسیت، هۆکاری ڕەتکردنەوە بۆ داواکار دەنێردرێت.
          </Typography>
          <TextField
            multiline
            rows={3}
            fullWidth
            placeholder="هۆکار بنووسە (ئارەزوومەندانە)..."
            value={rejectReason}
            onChange={e => setRejectReason(e.target.value)}
            inputProps={{ dir: 'rtl' }}
            sx={{
              '& .MuiOutlinedInput-root': {
                borderRadius: '12px',
                bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
              },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button
            onClick={() => setRejectDialog(p => ({ ...p, open: false }))}
            sx={{ borderRadius: '10px', textTransform: 'none', fontWeight: 600, color: isDark ? '#64748B' : '#6B7280' }}
          >
            پاشگەزبوونەوە
          </Button>
          <Button
            onClick={confirmReject}
            variant="contained"
            sx={{
              borderRadius: '10px', textTransform: 'none', fontWeight: 700,
              bgcolor: '#DC2626', '&:hover': { bgcolor: '#B91C1C' },
              boxShadow: 'none',
            }}
          >
            ڕەتکردنەوە
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
