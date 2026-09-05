import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Box, Typography, Button, CircularProgress, Snackbar, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Pagination
} from '@mui/material';
import {
  MapPin, LogIn, LogOut, CheckCircle2,
  History, Upload, FileText, X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { attendanceApi } from '../../services/api';
import { useOfflineClock } from '../../hooks/useOfflineClock';
import { getAuthEpoch } from '../../services/syncService';
import { Users } from 'lucide-react';

// ── Glass card style ───────────────────────────────────────────
const glass = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};



/** The history card covers one week, five rows to a page. */
const HISTORY_DAYS = 7;
const LOGS_PER_PAGE = 5;

// ── Format helpers ─────────────────────────────────────────────
function fmtSecs(secs: number) {
  const h = String(Math.floor(secs / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function fmtClockTime(dt: Date | null) {
  if (!dt) return '--:-- --';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hour12: true }).format(dt);
}

/** e.g. "03 Sept 2026" */
function fmtLogDate(dt: string | Date) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baghdad', day: '2-digit', month: 'short', year: 'numeric',
  }).format(new Date(dt));
}

/** e.g. "10:23 AM — 02:29 PM" */
function fmtClockRange(checkIn?: string | null, checkOut?: string | null) {
  const from = checkIn  ? fmtClockTime(new Date(checkIn))  : '--:-- --';
  const to   = checkOut ? fmtClockTime(new Date(checkOut)) : '--:-- --';
  return `${from} — ${to}`;
}

/** Calendar day in Baghdad as YYYY-MM-DD, which sorts and compares as text. */
function baghdadDayKey(dt: string | Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date(dt));
}

function dbStatusToKu(status: string, hoursWorked?: number | null) {
  if (status === 'DAY_OFF') return 'پشووی هەفتانە';
  if (status === 'OVERTIME') return 'کاری زیادە';
  if (status === 'COMPLETED') return 'کاتەکەی تەواو کردووە';
  if (status === 'EARLY_LEAVE') return 'زوو ڕۆیشتووە';
  if (status === 'LATE_AND_EARLY_LEAVE') return 'درەنگ هاتووە - زوو ڕۆیشتووە';
  if (status === 'ABSENT') return 'نەهاتووە';
  if (status === 'PRESENT' || status === 'ON_TIME') return 'لە دەوامە';
  if (status === 'LATE') return 'درەنگ';
  if (status === 'EARLY') return 'زوو هاتووە';
  
  if (hoursWorked && hoursWorked > 0) {
    return 'لە دەوامە';
  }
  return 'نەهاتووە';
}

function dbStatusColor(status: string, hoursWorked?: number | null) {
  const green = { bg: 'rgba(220,252,231,0.8)', border: 'rgba(134,239,172,0.5)', text: '#059669' };
  const yellow = { bg: 'rgba(254,243,199,0.8)', border: 'rgba(253,230,138,0.5)', text: '#d97706' };
  const blue = { bg: 'rgba(224,242,254,0.8)', border: 'rgba(186,230,253,0.5)', text: '#0284c7' };
  const red = { bg: 'rgba(254,226,226,0.8)', border: 'rgba(252,165,165,0.5)', text: '#dc2626' };

  if (status === 'DAY_OFF') return { bg: 'rgba(241,245,249,0.8)', border: 'rgba(203,213,225,0.5)', text: '#64748b' };
  if (status === 'OVERTIME') return { bg: 'rgba(237,233,254,0.8)', border: 'rgba(196,181,253,0.5)', text: '#7c3aed' };
  if (status === 'COMPLETED') return green;
  if (status === 'PRESENT' || status === 'ON_TIME') return green;
  if (status === 'EARLY_LEAVE') return yellow; // Yellow/Amber for early departure warning
  if (status === 'LATE_AND_EARLY_LEAVE') return yellow;
  if (status === 'LATE') return yellow;
  if (status === 'EARLY') return green;
  if (status === 'ABSENT') return red;

  if (hoursWorked && hoursWorked > 0) {
    return green;
  }
  return red;
}

export default function StaffAttendance() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isManagement = ['MANAGER', 'ADMIN', 'DEPT_HEAD', 'HR_MANAGER'].includes(user?.roleName || '');

  // ── Attendance state ──────────────────────────────────────
  const [isClockedIn, setIsClockedIn]       = useState(false);
  const [isOnBreak, setIsOnBreak]           = useState(false);
  const [clockInTime, setClockInTime]       = useState<Date | null>(null);   // DB timestamp
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [attendanceId, setAttendanceId]     = useState<string | null>(null); // DB record id
  const [actionLoading, setActionLoading]   = useState(false);
  const [gpsPromptOpen, setGpsPromptOpen]   = useState(false); // GPS modal state
  const [recentLogs, setRecentLogs]         = useState<any[]>([]);
  const [logsLoading, setLogsLoading]       = useState(true);
  const [logPage, setLogPage]               = useState(1);



  // ── Toast ─────────────────────────────────────────────────
  const [showToast, setShowToast]           = useState(false);
  const [toastMsg, setToastMsg]             = useState('');
  const [toastSev, setToastSev]             = useState<'success' | 'error'>('success');

  // ── Dialogs ───────────────────────────────────────────────
  const [confirmClockOutOpen, setConfirmClockOutOpen] = useState(false);
  const { clockIn: offlineClockIn, clockOut: offlineClockOut, pause: offlinePause, resume: offlineResume } = useOfflineClock();

  // ── Doc upload ────────────────────────────────────────────
  const [uploadOpen, setUploadOpen]             = useState(false);
  // Keyed by record id, not row index: the list is paged, so an index would
  // point at the wrong day once the worker turns the page.
  const [uploadLogId, setUploadLogId]           = useState<string | null>(null);
  const [selectedFile, setSelectedFile]         = useState<File | null>(null);
  const [uploadedIds, setUploadedIds]           = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── History window — the card promises 7 days, so show 7 days ──
  // The endpoint hands back up to 90 records; trim to the last week of
  // Baghdad calendar days, today inclusive.
  const weekLogs = useMemo(() => {
    const cutoff = baghdadDayKey(new Date(Date.now() - (HISTORY_DAYS - 1) * 86_400_000));
    return recentLogs.filter(log => baghdadDayKey(log.date) >= cutoff);
  }, [recentLogs]);

  const pageCount = Math.max(1, Math.ceil(weekLogs.length / LOGS_PER_PAGE));
  const pagedLogs = useMemo(
    () => weekLogs.slice((logPage - 1) * LOGS_PER_PAGE, logPage * LOGS_PER_PAGE),
    [weekLogs, logPage],
  );

  // A reload can shorten the list out from under the current page.
  useEffect(() => {
    if (logPage > pageCount) setLogPage(pageCount);
  }, [logPage, pageCount]);

  // ── Toast helper ──────────────────────────────────────────
  const toast = (msg: string, sev: 'success' | 'error' = 'success') => {
    setToastMsg(msg); setToastSev(sev); setShowToast(true);
  };

  // ── 1. Load today's attendance record on mount ────────────
  useEffect(() => {
    loadTodayRecord();
    loadHistory();
  }, [user?.id]);

  const loadTodayRecord = async () => {
    if (!user?.id) return;
    try {
      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
      const records = await attendanceApi.getAll({ employeeId: user.id, date: todayStr });
      if (records.length > 0) {
        const rec = records[0];
        setAttendanceId(rec.id);
        if (rec.checkIn && !rec.checkOut) {
          setIsClockedIn(true);
          setClockInTime(new Date(rec.checkIn));
          
          if (rec.breaks && Array.isArray(rec.breaks)) {
            const activeBreak = rec.breaks.find((b: any) => !b.endTime);
            setIsOnBreak(!!activeBreak);
          }
        }
      }
    } catch (e) {
      console.error('Failed to load today record', e);
    }
  };

  const loadHistory = async () => {
    if (!user?.id) return;
    setLogsLoading(true);
    try {
      const records = await attendanceApi.getHistory(user.id);
      setRecentLogs(records);
    } catch (e) {
      console.error('Failed to load history', e);
    } finally {
      setLogsLoading(false);
    }
  };

  // ── 2. Elapsed timer — calculated from DB clockInTime ─────
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (clockInTime) {
      const tick = () => setElapsedSeconds(Math.floor((Date.now() - clockInTime.getTime()) / 1000));
      tick();
      interval = setInterval(tick, 1000);
    } else {
      setElapsedSeconds(0);
    }
    return () => clearInterval(interval);
  }, [clockInTime]);



  // ── 5. Clock In / Out ─────────────────────────────────────
  const handleClockAction = () => {
    if (isClockedIn) setConfirmClockOutOpen(true);
    else performClockIn();
  };

  const performClockIn = async () => {
    if (!user?.id) return;

    // GPS coordinates are acquired FIRST so that if the device is offline,
    // the action (with its location) can be saved to the offline queue.
    // Never make a network call first — that fails immediately when offline
    // and prevents the fallback from capturing valid coords.
    if (!navigator.geolocation) {
      toast('بەداخەوە تەلەفۆنەکەت پشتگیری GPS ناکات.', 'error');
      return;
    }

    // Snapshot the auth epoch before the async GPS call so we can detect
    // any session change (logout / re-login) that occurs during GPS acquisition.
    const epochAtStart = getAuthEpoch();
    setActionLoading(true);
    setGpsPromptOpen(true);

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        // Abort if the authenticated user changed while GPS was acquiring
        if (getAuthEpoch() !== epochAtStart) {
          toast('تۆمارکردن بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
          setActionLoading(false);
          setGpsPromptOpen(false);
          return;
        }
        try {
          const clockResult = await offlineClockIn({
            latitude:  coords.latitude,
            longitude: coords.longitude,
          });
          if (clockResult.status === 'queued') {
            // Optimistically update UI so the worker can then queue their clock-out
            setIsClockedIn(true);
            setClockInTime(new Date()); // approximate — corrected after sync
            toast(clockResult.message, 'success');
          } else {
            const rec = clockResult.record;
            setAttendanceId(rec.id);
            setIsClockedIn(true);
            setClockInTime(new Date(rec.checkIn));
            toast(t('attendanceLogged'), 'success');
            loadHistory();
          }
        } catch (err: any) {
          // ApiError.message is already translated by the api layer.
          toast(err?.message || 'تۆمارکردن سەرکەوتوو نەبوو', 'error');
        } finally {
          setActionLoading(false);
          setGpsPromptOpen(false);
        }
      },
      () => {
        toast('ناتوانیت دەوام دەستپێبکەیت — شوێنگەی GPS نەدۆزرایەوە.', 'error');
        setActionLoading(false);
        setGpsPromptOpen(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const performClockOut = async () => {
    if (!user?.id) return;
    setActionLoading(true);
    setConfirmClockOutOpen(false);

    // GPS is required by the backend for clock-out geofence validation.
    if (!navigator.geolocation) {
      toast('بەداخەوە تەلەفۆنەکەت پشتگیری GPS ناکات.', 'error');
      setActionLoading(false);
      return;
    }

    const epochAtStart = getAuthEpoch();

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        if (getAuthEpoch() !== epochAtStart) {
          toast('تۆمارکردن بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
          setActionLoading(false);
          return;
        }
        try {
          const result = await offlineClockOut({
            latitude:  coords.latitude,
            longitude: coords.longitude,
          });
          setIsClockedIn(false);
          setClockInTime(null);
          setAttendanceId(null);
          toast(
            result.status === 'queued'
              ? result.message
              : 'شیفتەکەت تۆمار کرا — کۆتایی هاتووە',
            'success',
          );
          if (result.status === 'synced') loadHistory();
        } catch (e: any) {
          toast(e?.message || 'Clock-out failed', 'error');
        } finally {
          setActionLoading(false);
        }
      },
      () => {
        toast('ناتوانیت دەوام دەستپێبکەیت — شوێنگەی GPS نەدۆزرایەوە.', 'error');
        setActionLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  // ── 6. Doc upload (local state only — no backend yet) ─────
  const handleUploadSubmit = () => {
    if (uploadLogId && selectedFile) {
      setUploadedIds(prev => new Set(prev).add(uploadLogId));
      setUploadOpen(false);
      toast('Supporting document uploaded');
    }
  };

  const handlePauseToggle = () => {
    if (isOnBreak) performResume();
    else performPause();
  };

  const performPause = async () => {
    if (!user?.id) return;
    if (!navigator.geolocation) {
      toast('بەداخەوە تەلەفۆنەکەت پشتگیری GPS ناکات.', 'error');
      return;
    }

    const epochAtStart = getAuthEpoch();
    setActionLoading(true);
    setGpsPromptOpen(true);

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        if (getAuthEpoch() !== epochAtStart) {
          toast('بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
          setActionLoading(false);
          setGpsPromptOpen(false);
          return;
        }
        try {
          const res = await offlinePause({
            latitude: coords.latitude,
            longitude: coords.longitude,
          });
          if (res.status === 'queued') {
            setIsOnBreak(true);
            toast(res.message, 'success');
          } else {
            setIsOnBreak(true);
            toast('Break started successfully', 'success');
            loadHistory();
          }
        } catch (err: any) {
          toast(err?.message || err?.rawMessage || 'Failed to start break', 'error');
        } finally {
          setActionLoading(false);
          setGpsPromptOpen(false);
        }
      },
      () => {
        toast('Failed to get GPS location.', 'error');
        setActionLoading(false);
        setGpsPromptOpen(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const performResume = async () => {
    if (!user?.id) return;
    if (!navigator.geolocation) {
      toast('بەداخەوە تەلەفۆنەکەت پشتگیری GPS ناکات.', 'error');
      return;
    }

    const epochAtStart = getAuthEpoch();
    setActionLoading(true);
    setGpsPromptOpen(true);

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        if (getAuthEpoch() !== epochAtStart) {
          toast('بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
          setActionLoading(false);
          setGpsPromptOpen(false);
          return;
        }
        try {
          const res = await offlineResume({
            latitude: coords.latitude,
            longitude: coords.longitude,
          });
          if (res.status === 'queued') {
            setIsOnBreak(false);
            toast(res.message, 'success');
          } else {
            setIsOnBreak(false);
            toast('Resumed shift successfully', 'success');
            loadHistory();
          }
        } catch (err: any) {
          toast(err?.message || err?.rawMessage || 'Failed to resume shift', 'error');
        } finally {
          setActionLoading(false);
          setGpsPromptOpen(false);
        }
      },
      () => {
        toast('Failed to get GPS location.', 'error');
        setActionLoading(false);
        setGpsPromptOpen(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  // ── Render ─────────────────────────────────────────────────
  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>
      {isManagement && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
          <Button
            size="small"
            startIcon={<Users size={16} />}
            onClick={() => navigate('/attendance?view=team')}
            sx={{
              fontWeight: 700,
              borderRadius: 3,
              bgcolor: 'rgba(59, 130, 246, 0.08)',
              color: '#2563eb',
              '&:hover': { bgcolor: 'rgba(59, 130, 246, 0.15)' },
              textTransform: 'none',
              px: 2,
            }}
          >
            بۆچوون بۆ لیستی ئامادەبوونی تیم
          </Button>
        </Box>
      )}

      {/* ── Hero Clock ──────────────────────────────────────── */}
      <Box sx={{ textAlign: 'center', mb: 3, pt: 1, pb: 2 }}>
        <motion.div
          animate={isClockedIn ? { scale: [1, 1.04, 1] } : { scale: 1 }}
          transition={{ repeat: Infinity, duration: 2.5, ease: 'easeInOut' }}
          style={{ display: 'inline-flex', marginBottom: 12 }}
        >
          <Box sx={{
            width: 110, height: 110, borderRadius: '50%',
            background: isClockedIn
              ? 'linear-gradient(135deg, rgba(16,185,129,0.12) 0%, rgba(14,165,233,0.12) 100%)'
              : 'rgba(239,246,255,0.8)',
            border: '2px solid',
            borderColor: isClockedIn ? 'rgba(16,185,129,0.3)' : 'rgba(147,197,253,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...glass,
          }}>
            <Box sx={{ textAlign: 'center' }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '50%', mx: 'auto', mb: 0.5,
                bgcolor: isClockedIn ? '#10b981' : '#94a3b8',
                boxShadow: isClockedIn ? '0 0 0 4px rgba(16,185,129,0.2)' : 'none' }} />
              <Typography variant="caption" sx={{ fontWeight: 800, fontSize: 9,
                textTransform: 'uppercase', letterSpacing: '0.08em',
                color: isClockedIn ? '#10b981' : '#94a3b8' }}>
                {isClockedIn ? 'بەردەوامە' : 'ئامادە'}
              </Typography>
            </Box>
          </Box>
        </motion.div>

        {/* Massive timer */}
        <Typography sx={{
          fontSize: { xs: '3.8rem', md: '4.5rem' }, fontWeight: 900,
          letterSpacing: '-0.04em', fontVariantNumeric: 'tabular-nums', lineHeight: 1, mb: 0.5,
          background: isOnBreak
            ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
            : isClockedIn
            ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
            : 'linear-gradient(135deg, #334155 0%, #64748b 100%)',
          backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          animation: isOnBreak ? 'btnPulse 2s infinite' : 'none',
        }}>
          {fmtSecs(elapsedSeconds)}
        </Typography>

        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 700,
          textTransform: 'uppercase', letterSpacing: '0.1em', fontSize: 11 }}>
          {isOnBreak ? 'ON BREAK (PAUSED)' : isClockedIn ? 'شیفت بەردەوامە' : 'ئامادەی دەستپێکردن'}
        </Typography>
        {new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Baghdad', weekday: 'short' }).format(new Date()) === 'Fri' && (
          <Typography variant="caption" sx={{ color: '#d97706', fontWeight: 700, fontSize: 11, display: 'block', mt: 0.75 }}>
            ئەمڕۆ هەینییە — پشووی هەفتانە. دەوامی ئەمڕۆ وەک زیادەکات تۆمار دەکرێت.
          </Typography>
        )}

        {/* Clock-in time badge */}
        {clockInTime && (
          <Typography variant="caption" sx={{ color: '#10b981', fontWeight: 700, fontSize: 11, display: 'block', mt: 0.5 }}>
            دەستپێکردن: {fmtClockTime(clockInTime)}
          </Typography>
        )}
      </Box>



      {/* ── Clock In / Out Button ────────────────────────────── */}
      <Box sx={{ mb: 3 }}>
        <Button fullWidth size="large"
          disabled={actionLoading}
          onClick={handleClockAction}
          startIcon={actionLoading ? undefined : isClockedIn ? <LogOut size={22} /> : <LogIn size={22} />}
          sx={{
            py: 2.2, borderRadius: '18px', fontWeight: 900, fontSize: 17,
            letterSpacing: '0.02em', textTransform: 'none', color: 'white', border: 'none',
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            background: isClockedIn
              ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
              : 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)',
            ...(!isClockedIn ? {
              '@keyframes btnPulse': {
                '0%':   { boxShadow: '0 0 0 0 rgba(16,185,129,0.5)' },
                '60%':  { boxShadow: '0 0 0 18px rgba(16,185,129,0)' },
                '100%': { boxShadow: '0 0 0 0 rgba(16,185,129,0)' },
              },
              animation: 'btnPulse 2.4s ease-out infinite',
            } : {}),
            '&:hover': { transform: 'translateY(-2px) scale(1.01)' },
            '&.Mui-disabled': { color: '#94a3b8', background: 'rgba(203,213,225,0.5)', boxShadow: 'none' },
          }}>
          {actionLoading
            ? <CircularProgress size={22} sx={{ color: 'white' }} />
            : isClockedIn
            ? t('clockOut')
            : '📍 GPS Check-In'}
        </Button>

        {isClockedIn && (
          <Button fullWidth size="large"
            disabled={actionLoading}
            onClick={handlePauseToggle}
            sx={{
              mt: 1.5,
              py: 1.8, borderRadius: '14px', fontWeight: 800, fontSize: 15,
              textTransform: 'none', color: isOnBreak ? '#fff' : '#d97706', 
              border: isOnBreak ? 'none' : '1px solid rgba(217,119,6,0.3)',
              background: isOnBreak
                ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
                : 'rgba(254,243,199,0.5)',
              transition: 'all 0.2s',
              '&:hover': { background: isOnBreak ? '#059669' : 'rgba(253,230,138,0.8)' },
              '&.Mui-disabled': { color: '#94a3b8', background: 'rgba(203,213,225,0.5)', boxShadow: 'none' },
            }}>
            {actionLoading ? <CircularProgress size={20} /> : isOnBreak ? '▶ Resume Shift' : '⏸ Pause / Break'}
          </Button>
        )}

        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
          <Typography variant="caption" sx={{ color: 'text.disabled', fontWeight: 600, fontSize: 11 }}>
            {isClockedIn
              ? '📍 Location will be acquired when you clock out'
              : '📍 Your GPS location is required to clock in'}
          </Typography>
        </Box>
      </Box>

      {/* ── Attendance History (Last 7 Days) ─────────────────── */}
      <Box sx={{ ...glass, overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 2, borderBottom: '1px solid rgba(226,232,240,0.6)',
          display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <History size={17} color="#2b7cee" />
          <Typography variant="body2" sx={{ fontWeight: 800 }}>
            تۆمارەکانی ئامادەبوون — ٧ ڕۆژی ڕابردوو
          </Typography>
        </Box>

        {logsLoading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <CircularProgress size={24} sx={{ color: '#2b7cee' }} />
          </Box>
        ) : weekLogs.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              هیچ تۆماری ئامادەبوونی نییە
            </Typography>
          </Box>
        ) : (
          pagedLogs.map((log, idx) => {
            const colors = dbStatusColor(log.status, log.hoursWorked);
            const isIssue = log.status === 'LATE' || log.status === 'ABSENT';
            const docUploaded = uploadedIds.has(log.id);
            const hours = Number(log.hoursWorked);
            return (
              <Box key={log.id} sx={{ px: 2.5, py: 1.8,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                borderBottom: idx < pagedLogs.length - 1 ? '1px solid rgba(226,232,240,0.5)' : 'none' }}>
                <Box>
                  {/* Latin dates and clock times are LTR runs inside an RTL page.
                      Without an isolate the browser reorders them into nonsense
                      such as "Thu 3 Sept AM — 02:29 PM · 4.11h 10:23". */}
                  <Typography variant="body2" sx={{ fontWeight: 700, direction: 'ltr', unicodeBidi: 'isolate', textAlign: 'start' }}>
                    {fmtLogDate(log.date)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                    <Box component="span" sx={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {fmtClockRange(log.checkIn, log.checkOut)}
                    </Box>
                    {hours > 0 && <Box component="span">({hours.toFixed(2)} کاتژمێر)</Box>}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {isIssue && !docUploaded && (
                    <Button size="small" variant="text" color="primary"
                      startIcon={<Upload size={13} />}
                      onClick={() => { setUploadLogId(log.id); setSelectedFile(null); setUploadOpen(true); }}
                      sx={{ fontSize: 10, fontWeight: 700, py: 0.3, px: 1, borderRadius: 99, minHeight: 0 }}>
                      دۆکیومێنت
                    </Button>
                  )}
                  {isIssue && docUploaded && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, px: 1, py: 0.3,
                      borderRadius: 99, bgcolor: 'rgba(220,252,231,0.8)', border: '1px solid rgba(134,239,172,0.5)' }}>
                      <CheckCircle2 size={11} color="#10b981" />
                      <Typography variant="caption" sx={{ fontSize: 10, fontWeight: 700, color: '#059669' }}>بارکرا</Typography>
                    </Box>
                  )}
                  <Box sx={{ px: 1.2, py: 0.4, borderRadius: 99, bgcolor: colors.bg, border: `1px solid ${colors.border}` }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10, color: colors.text }}>
                      {dbStatusToKu(log.status, log.hoursWorked)}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            );
          })
        )}

        {!logsLoading && pageCount > 1 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 1.5,
            borderTop: '1px solid rgba(226,232,240,0.6)' }}>
            <Pagination
              count={pageCount}
              page={logPage}
              onChange={(_, value) => setLogPage(value)}
              size="small"
              color="primary"
              siblingCount={0}
            />
          </Box>
        )}
      </Box>

      {/* ── Upload Dialog ────────────────────────────────────── */}
      <Dialog open={uploadOpen} onClose={() => setUploadOpen(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>بارکردنی دۆکیومێنت</Typography>
          <IconButton onClick={() => setUploadOpen(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Box onClick={() => fileInputRef.current?.click()} sx={{
            p: 4, border: '2px dashed', borderColor: selectedFile ? 'primary.main' : 'divider',
            bgcolor: selectedFile ? 'rgba(219,234,254,0.3)' : 'rgba(248,250,252,0.8)',
            borderRadius: 3, textAlign: 'center', cursor: 'pointer',
            '&:hover': { borderColor: 'primary.main', bgcolor: 'rgba(219,234,254,0.3)' } }}>
            <input type="file" ref={fileInputRef} style={{ display: 'none' }}
              onChange={e => setSelectedFile(e.target.files?.[0] || null)} accept=".pdf,.jpg,.jpeg,.png" />
            {selectedFile ? (
              <Box>
                <FileText size={40} color="#2b7cee" style={{ margin: '0 auto 12px' }} />
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'primary.main', wordBreak: 'break-all' }}>{selectedFile.name}</Typography>
                <Typography variant="caption" color="text.secondary">{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</Typography>
              </Box>
            ) : (
              <Box>
                <Upload size={40} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>کرتەکە بکە بۆ هەڵبژاردنی فایل</Typography>
                <Typography variant="caption" color="text.secondary">PDF, JPG, PNG — ب 5MB</Typography>
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setUploadOpen(false)} color="inherit" sx={{ fontWeight: 600 }}>پاشگەزبوونەوە</Button>
          <Button onClick={handleUploadSubmit} variant="contained" disabled={!selectedFile} sx={{ fontWeight: 700, borderRadius: 2 }}>
            ناردن
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Clock Out Confirmation ────────────────────────────── */}
      <Dialog open={confirmClockOutOpen} onClose={() => setConfirmClockOutOpen(false)} PaperProps={{ sx: { borderRadius: 4, p: 1 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>دڵنیابوونی کۆتایی شیفت</DialogTitle>
        <DialogContent>
          <Typography variant="body1" color="text.secondary">
            ئایا دڵنیایت دەتەوێ شیفتەکەت بکوژێتەوە؟ ئەمە تۆمارکردنی شیفتی ئێستات کۆ دەکاتەوە.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setConfirmClockOutOpen(false)} variant="outlined" sx={{ borderRadius: 2, fontWeight: 600 }}>لەبیربکەوە</Button>
          <Button onClick={performClockOut} variant="contained" color="error" sx={{ borderRadius: 2, fontWeight: 700 }}>
            دڵنیای — کۆتایی بهێنە
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── GPS Prompt Modal ────────────────────────────────────── */}
      <Dialog open={gpsPromptOpen} PaperProps={{ sx: { borderRadius: 4, p: 2, textAlign: 'center' } }}>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, py: 4 }}>
          <CircularProgress size={48} sx={{ color: '#10b981' }} />
          <Typography variant="h6" sx={{ fontWeight: 800, color: 'text.primary', mt: 2 }}>
            تکایە لۆکەیشن چالاک بکە بۆ دڵنیابوونەوە...
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            بۆ دەستپێکردنی دەوام پێویستیمان بە دڵنیابوونەوەی شوێنگەکەتە.
          </Typography>
        </DialogContent>
      </Dialog>

      {/* ── Toast ────────────────────────────────────────────── */}
      <Snackbar open={showToast} autoHideDuration={4000} onClose={() => setShowToast(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert onClose={() => setShowToast(false)} severity={toastSev}
          sx={{ width: '100%', borderRadius: 3, fontWeight: 600, boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
          {toastMsg}
        </Alert>
      </Snackbar>
    </Box>
  );
}
