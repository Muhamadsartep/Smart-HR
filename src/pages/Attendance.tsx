import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Box, Typography, Grid, Card, CardContent, Button, Avatar, Chip,
  TextField, InputAdornment, IconButton, Dialog, DialogContent,
  ToggleButton, ToggleButtonGroup, MenuItem, Select, FormControl,
  Alert, Snackbar, CircularProgress, Autocomplete, Tooltip,
} from '@mui/material';
import AnimatedState from '../components/AnimatedState';
import loadingImg from '@assets/loading.png';
import emptyImg   from '@assets/empty.png';
import {
  Clock, Search, Download, Calendar, CheckCircle2, XCircle,
  AlertCircle, X, Sun, Moon, Upload, RotateCcw, Users, Building2,
  MapPin, ShieldX, Timer,
} from 'lucide-react';
import { motion, AnimatePresence, useMotionValue, useSpring } from 'motion/react';
import { format } from 'date-fns';
import { useThemeMode } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { attendanceApi, departmentsApi, employeesApi } from '../services/api';
import { useOfflineClock } from '../hooks/useOfflineClock';

const KU_MONTHS = ['کانوونی دووەم','شوبات','ئازار','نیسان','ئایار','حوزەیران','تەممووز','ئاب','ئەیلوول','تشرینی یەکەم','تشرینی دووەم','کانوونی یەکەم'];
const KU_DAYS   = ['یەکشەممە','دووشەممە','سێشەممە','چوارشەممە','پێنجشەممە','هەینی','شەممە'];

const fmtBaghdadDate = (isoStr: string) => {
  const d = new Date(new Date(isoStr).toLocaleString('en-US', { timeZone: 'Asia/Baghdad' }));
  return `${KU_DAYS[d.getDay()]} ${d.getDate()} ${KU_MONTHS[d.getMonth()]}`;
};
const fmtBaghdadTime = (isoStr: string, _hour12 = false) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(isoStr));

/**
 * Format a raw hoursWorked value (float from DB / Prisma Decimal serialised as
 * string or number) into a human-readable "Xh Ym" string.
 *
 * Guards:
 *  - null / undefined / NaN → '—'
 *  - Negative (clock-out before clock-in edge case) → '0h 0m'
 *  - > 24 h in a single day (data corruption / manual entry error) → clamped + flagged
 *  - 0 (explicit zero — not falsy-hidden) → '0h 0m'
 */
const MAX_REALISTIC_HOURS = 24; // one calendar day upper bound

function formatHours(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '—';
  const total = parseFloat(String(raw));
  if (!isFinite(total) || isNaN(total)) return '—';
  // Clamp: negative means bad data; > 24h per day is also bad data
  const clamped = Math.min(Math.max(total, 0), MAX_REALISTIC_HOURS);
  const h = Math.floor(clamped);
  const m = Math.round((clamped - h) * 60);
  // If we clamped a suspicious value, still show '—' so the table clearly
  // signals the record needs review rather than showing a plausible lie.
  if (total > MAX_REALISTIC_HOURS) return '—';
  return `${h}کژ ${m}خ`;
}

// ── Live clock component ────────────────────────────────────────────────────
const LiveClock = () => {
  const [time, setTime] = React.useState('');
  const [dateStr, setDateStr] = React.useState('');
  React.useEffect(() => {
    const tick = () => {
      const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Baghdad' }));
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      setTime(`${hh}:${mm}:${ss}`);
      setDateStr(`${KU_DAYS[now.getDay()]}، ${now.getDate()} ${KU_MONTHS[now.getMonth()]} ${now.getFullYear()}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <Box sx={{ textAlign: 'center' }}>
      <Typography sx={{ fontFamily: 'monospace', fontWeight: 800, fontSize: { xs: '2.4rem', md: '2.8rem' }, lineHeight: 1, letterSpacing: 2, color: 'text.primary' }}>
        {time}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, fontWeight: 500, fontSize: '0.8rem' }}>
        {dateStr}
      </Typography>
    </Box>
  );
};

const containerVariants: any = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

const itemVariants: any = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const MagneticButton = ({ children, onClick, variant = 'contained', startIcon, sx, fullWidth }: any) => {
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springConfig = { damping: 15, stiffness: 150, mass: 0.1 };
  const springX = useSpring(x, springConfig);
  const springY = useSpring(y, springConfig);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    x.set((e.clientX - (rect.left + rect.width / 2)) * 0.2);
    y.set((e.clientY - (rect.top + rect.height / 2)) * 0.2);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => { x.set(0); y.set(0); }}
      style={{ x: springX, y: springY, display: fullWidth ? 'block' : 'inline-block', width: fullWidth ? '100%' : 'auto' }}
      whileTap={{ scale: 0.95 }}
    >
      <Button variant={variant} startIcon={startIcon} onClick={onClick} fullWidth={fullWidth} sx={sx}>
        {children}
      </Button>
    </motion.div>
  );
};

// ── Attendance status → Kurdish label mapping ─────────────────────────────────
const STATUS_MAP: Record<string, string> = {
  EARLY:       'زوو هاتووە',
  ON_TIME:     'لە کاتی خۆیەتی',
  LATE:        'درەنگ هاتووە',
  EARLY_LEAVE: 'زوو ڕۆیشتووە',
  COMPLETED:   'کاتەکەی تەواو کردووە',
  ABSENT:      'نەهاتوو',
  DAY_OFF:     'ڕۆژی پشوو',
};

const PulsingChip = ({ label, status, mode, lateMinutes = 0 }: any) => {
  const isSuccess = status === 'ON_TIME' || status === 'EARLY' || status === 'COMPLETED';
  const isWarning = status === 'LATE';
  const isAbsent  = status === 'ABSENT';
  const hexColor  = isSuccess ? '#10b981' : isWarning ? '#f59e0b' : isAbsent ? '#ef4444' : '#6366f1';
  const bgColor   = mode === 'light' ? `${hexColor}20` : `${hexColor}30`;

  const baseLabel = STATUS_MAP[status] || status;
  const displayLabel =
    status === 'LATE' && lateMinutes > 0
      ? `${baseLabel} (${lateMinutes} خولەک)`
      : baseLabel;

  return (
    <motion.div
      animate={{ boxShadow: [`0 0 0 0 ${hexColor}40`, `0 0 0 6px ${hexColor}00`] }}
      transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
      style={{ borderRadius: 8 }}
    >
      <Chip
        label={displayLabel}
        size="small"
        sx={{
          fontSize: '0.75rem', fontWeight: 600, bgcolor: bgColor,
          color: hexColor, border: '1px solid', borderColor: `${hexColor}40`,
        }}
      />
    </motion.div>
  );
};

export default function Attendance() {
  const { mode } = useThemeMode();
  const { t } = useLanguage();
  const { user } = useAuth();
  const isDeptHead = user?.role === 'DEPT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPARTMENT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPT_HEAD';
  const navigate = useNavigate();
  const location = useLocation();

  // Clock-in modal
  const [clockInOpen, setClockInOpen] = useState(false);
  const [shiftType, setShiftType] = useState<'day' | 'night'>('day');
  const [clockingIn, setClockingIn] = useState(false);

  // Geolocation state — GPS must be confirmed before clock-in is enabled.
  type GeoState = 'idle' | 'fetching' | 'granted' | 'denied' | 'unavailable';
  const [geoState,  setGeoState]  = useState<GeoState>('idle');
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const { clockIn: offlineClockIn } = useOfflineClock();

  // Data
  const [attendanceData, setAttendanceData] = useState<any[]>([]);
  const [departments, setDepartments]       = useState<any[]>([]);
  const [employees, setEmployees]           = useState<any[]>([]);
  const [loading, setLoading]               = useState(true);

  // Filters
  const [startDate,    setStartDate]    = useState(() => {
    const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Baghdad' }));
    d.setDate(d.getDate() - 6);
    return d.toLocaleDateString('en-CA');
  });
  const [endDate,      setEndDate]      = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' }));
  const [departmentId, setDepartmentId] = useState(() => (isDeptHead && user?.departmentId) ? user.departmentId : '');
  const [employeeFilter, setEmployeeFilter] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchTerm,   setSearchTerm]   = useState('');

  useEffect(() => {
    if (isDeptHead && user?.departmentId) {
      setDepartmentId(user.departmentId);
    }
  }, [isDeptHead, user?.departmentId]);

  // Table
  const [attPage, setAttPage] = useState(1);
  const attPageSize = 15;

  const [snackbar, setSnackbar] = useState<{
    open: boolean; message: string; severity: 'success' | 'error' | 'info';
  }>({ open: false, message: '', severity: 'success' });

  // ── Request GPS whenever the clock-in dialog opens ────────────────────────
  // GPS must be confirmed before the clock-in button becomes active.
  // There is no fallback — fake or missing coordinates are rejected by the backend.
  useEffect(() => {
    if (!clockInOpen) {
      setGeoState('idle');
      setGeoCoords(null);
      return;
    }
    setGeoState('fetching');
    if (!('geolocation' in navigator)) {
      setGeoState('unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setGeoCoords({ lat: coords.latitude, lng: coords.longitude });
        setGeoState('granted');
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setGeoState('denied');
        else setGeoState('unavailable');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  }, [clockInOpen]);

  // ── Fetch filter options once ──────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      departmentsApi.getAll(),
      employeesApi.getAll({ status: 'active' }),
    ]).then(([depts, emps]) => {
      setDepartments(depts);
      const filteredEmps = isDeptHead && user?.departmentId
        ? emps.filter((e: any) => e.departmentId === user.departmentId)
        : emps;
      setEmployees(filteredEmps);
    }).catch(() => {});
  }, [isDeptHead, user?.departmentId]);

  // ── Load attendance records whenever server-side filters change ────────────
  const loadData = async () => {
    try {
      setLoading(true);
      setAttPage(1);

      const params: Record<string, string> = {};
      if (startDate)             params.startDate   = startDate;
      if (endDate)               params.endDate     = endDate;
      if (departmentId)          params.department  = departmentId;
      if (employeeFilter?.id)    params.employeeId  = employeeFilter.id;
      if (statusFilter !== 'All') params.status     = statusFilter;

      const records = await attendanceApi.getAll(params as any);
      setAttendanceData(records);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to load attendance', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [startDate, endDate, departmentId, employeeFilter, statusFilter]);


  // ── Clock-in handler ───────────────────────────────────────────────────────
  const handleClockIn = async () => {
    if (!user) return;
    // GPS coordinates are mandatory — the button is normally disabled until
    // geoState === 'granted', but guard here too in case of race conditions.
    if (geoState !== 'granted' || !geoCoords) {
      if (geoState === 'denied') {
        setSnackbar({
          open: true,
          message: 'پێویستە ڕێگە بە شوێنگە (Location) بدەیت بۆ ئەوەی بتوانیت دەوام دەستپێبکەیت.',
          severity: 'error',
        });
      } else {
        setSnackbar({
          open: true,
          message: 'شوێنگەی GPS تێبینی نەکراوە — چاوەڕوان بە.',
          severity: 'error',
        });
      }
      return;
    }
    setClockingIn(true);
    try {
      const result = await offlineClockIn({
        latitude:  geoCoords.lat,
        longitude: geoCoords.lng,
        shiftType: shiftType === 'day' ? 'DAY' : 'NIGHT',
      });
      setSnackbar({
        open: true,
        message: result.message,
        severity: result.status === 'queued'
          ? 'info'
          : result.record?.status === 'ON_TIME' ? 'success' : 'info',
      });
      setClockInOpen(false);
      if (result.status === 'synced') loadData();
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Clock-in failed', severity: 'error' });
    } finally {
      setClockingIn(false);
    }
  };

  // ── Compute summary stats from fetched (filtered) records ──────────────────
  const computedStats = useMemo(() => {
    const late    = attendanceData.filter(r => r.status === 'LATE').length;
    const present = attendanceData.filter(r => r.status === 'ON_TIME').length + late;
    const absent  = attendanceData.filter(r => r.status === 'ABSENT').length;
    const onLeave = attendanceData.filter(r => r.status === 'DAY_OFF').length;
    return { present, late, absent, onLeave };
  }, [attendanceData]);

  const statCards = [
    { label: t('presentToday'),  value: computedStats.present,  icon: CheckCircle2, color: '#10b981' },
    { label: t('lateArrival'),   value: computedStats.late,      icon: AlertCircle,  color: '#f59e0b' },
    { label: t('absent'),        value: computedStats.absent,    icon: XCircle,      color: '#ef4444' },
    { label: t('onLeave'),       value: computedStats.onLeave,   icon: Calendar,     color: '#6366f1' },
  ];

  // ── Client-side search filter ──────────────────────────────────────────────
  const filteredData = useMemo(() => {
    if (!searchTerm) return attendanceData;
    const q = searchTerm.toLowerCase();
    return attendanceData.filter(row => {
      const name = `${row.employee?.firstName} ${row.employee?.lastName}`.toLowerCase();
      return name.includes(q) || (row.employee?.jobTitle || '').toLowerCase().includes(q);
    });
  }, [attendanceData, searchTerm]);

  // ── Reset all filters ──────────────────────────────────────────────────────
  const handleReset = () => {
    setStartDate('');
    setEndDate('');
    setDepartmentId(isDeptHead && user?.departmentId ? user.departmentId : '');
    setEmployeeFilter(null);
    setStatusFilter('All');
    setSearchTerm('');
  };

  const hasActiveFilters = startDate || endDate || (isDeptHead ? false : departmentId) || employeeFilter || statusFilter !== 'All' || searchTerm;

  // ── PDF export ─────────────────────────────────────────────────────────────
  const handleDownloadPDF = async () => {
    const { default: jsPDF }     = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('Attendance Report', 14, 22);
    doc.setFontSize(10);
    const rangeLabel =
      startDate && endDate ? `${startDate} → ${endDate}`
      : startDate ? `From ${startDate}`
      : endDate   ? `Until ${endDate}`
      : format(new Date(), 'yyyy-MM-dd');
    doc.text(`Period: ${rangeLabel}`, 14, 30);
    if (departmentId) {
      const dept = departments.find(d => d.id === departmentId);
      if (dept) doc.text(`Project Site: ${dept.name}`, 14, 37);
    }
    autoTable(doc, {
      startY: departmentId ? 44 : 38,
      head: [['Field Worker', 'Project Site', 'Date', 'Check In', 'Check Out', 'Hours', 'Late (min)', 'Status']],
      body: filteredData.map(row => [
        `${row.employee?.firstName} ${row.employee?.lastName}`,
        row.projectSite?.name || '—',
        fmtBaghdadDate(row.date),
        row.checkIn  ? fmtBaghdadTime(row.checkIn, true) : '—',
        row.checkOut ? fmtBaghdadTime(row.checkOut, true) : '—',
        formatHours(row.hoursWorked),
        (row.lateMinutes ?? 0) > 0 ? String(row.lateMinutes) : '—',
        row.status?.replace('_', ' '),
      ]),
      theme: 'grid',
      headStyles: { fillColor: [66, 66, 66] },
    });
    doc.save(`Attendance_Report_${rangeLabel.replace(' → ', '_')}.pdf`);
  };

  // ── Input styling helper ───────────────────────────────────────────────────
  const isDark = mode === 'dark';
  const filterInputSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: 2,
      fontSize: '0.85rem',
      bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB',
    },
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Snackbar open={snackbar.open} autoHideDuration={5000} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>{snackbar.message}</Alert>
      </Snackbar>

      {/* ── Page Header ──────────────────────────────────────────────────── */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Typography variant="h1" sx={{ mb: 1, fontSize: { xs: '2rem', md: '2.5rem' } }}>
              {t('timeAttendance')}
            </Typography>
            <Typography variant="body1" color="text.secondary">{t('trackAttendance')}</Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Button
              variant="text"
              startIcon={<Clock size={18} />}
              onClick={() => navigate('/attendance')}
              sx={{ fontWeight: 700, color: '#3B82F6', mr: 1 }}
            >
              ئامادەبوونی من
            </Button>
            <MagneticButton variant="outlined" startIcon={<Download size={18} />} onClick={handleDownloadPDF}>
              {t('exportReport')}
            </MagneticButton>
          </Box>
        </Box>
      </motion.div>

      {/* ── Clock-In Modal ────────────────────────────────────────────────── */}
      <Dialog open={clockInOpen} onClose={() => setClockInOpen(false)} maxWidth="xs" fullWidth>
        <Box sx={{ position: 'absolute', insetInlineEnd: 16, top: 16 }}>
          <IconButton onClick={() => setClockInOpen(false)} size="small"><X size={20} /></IconButton>
        </Box>
        <DialogContent sx={{ textAlign: 'center', pt: 4 }}>
          <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
            <Box sx={{ p: 1.5, bgcolor: 'rgba(15,23,42,0.05)', borderRadius: '50%' }}>
              <Clock size={24} />
            </Box>
          </Box>
          <Typography variant="h5" sx={{ mb: 1, fontWeight: 700 }}>{t('startDailyShift')}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>{t('recordArrivalTime')}</Typography>

          <Grid container spacing={2} sx={{ mb: 4 }}>
            <Grid size={12}>
              <Box sx={{
                p: 2,
                bgcolor: shiftType === 'day' ? 'rgba(245,158,11,0.1)' : 'rgba(99,102,241,0.1)',
                borderRadius: 4, border: '1px solid',
                borderColor: shiftType === 'day' ? 'warning.main' : 'primary.main',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 2, mb: 2,
              }}>
                {shiftType === 'day' ? <Sun size={32} color="#f59e0b" /> : <Moon size={32} color="#6366f1" />}
                <Box sx={{ textAlign: 'start' }}>
                  <Typography variant="h6" sx={{ fontWeight: 800, color: shiftType === 'day' ? 'warning.dark' : 'primary.dark', lineHeight: 1.2 }}>
                    {shiftType === 'day' ? t('dayShift') : t('nightShift')}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {shiftType === 'day'
                      ? 'لە 08:00 تا 16:00 (8 کاتژمێر، بێ داگیرسانی پشوو)'
                      : 'لە 19:00 تا 07:00 (10 کاتژمێر، 60 خولەک پشوو داگیردەکرێت)'}
                  </Typography>
                </Box>
              </Box>
            </Grid>
            <Grid size={12}>
              <ToggleButtonGroup value={shiftType} exclusive onChange={(_, val) => val && setShiftType(val)} fullWidth size="small">
                <ToggleButton value="day" sx={{ borderRadius: '8px 0 0 8px', textTransform: 'none', gap: 1 }}>
                  <Sun size={14} /> {t('day')} (8H)
                </ToggleButton>
                <ToggleButton value="night" sx={{ borderRadius: '0 8px 8px 0', textTransform: 'none', gap: 1 }}>
                  <Moon size={14} /> {t('night')} (10H)
                </ToggleButton>
              </ToggleButtonGroup>
            </Grid>
          </Grid>

          {/* ── GPS status badge ──────────────────────────────────────── */}
          <Box sx={{ mb: 2, display: 'flex', justifyContent: 'center' }}>
            {geoState === 'fetching' && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 0.75, borderRadius: 99,
                bgcolor: 'rgba(203,213,225,0.5)', border: '1px solid rgba(203,213,225,0.8)' }}>
                <CircularProgress size={12} sx={{ color: '#64748b' }} />
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', fontSize: 12 }}>
                  شوێنگەکەت دیاری دەکرێت...
                </Typography>
              </Box>
            )}
            {geoState === 'granted' && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 0.75, borderRadius: 99,
                bgcolor: 'rgba(220,252,231,0.9)', border: '1px solid rgba(134,239,172,0.7)' }}>
                <MapPin size={13} color="#059669" />
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#059669', fontSize: 12 }}>
                  شوێنگەکەت دیاری کرا
                </Typography>
              </Box>
            )}
            {(geoState === 'denied' || geoState === 'unavailable') && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, py: 0.75, borderRadius: 99,
                bgcolor: 'rgba(254,226,226,0.9)', border: '1px solid rgba(252,165,165,0.7)' }}>
                <ShieldX size={13} color="#dc2626" />
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#dc2626', fontSize: 12 }}>
                  {geoState === 'denied'
                    ? 'ڕێگە بە لۆکەیشن نەدراوە'
                    : 'GPS بەردەست نییە'}
                </Typography>
              </Box>
            )}
          </Box>

          {/* GPS denied error */}
          {(geoState === 'denied' || geoState === 'unavailable') && (
            <Alert severity="error" sx={{ mb: 2, textAlign: 'start' }}>
              <Typography variant="caption" sx={{ fontWeight: 600 }}>
                {geoState === 'denied'
                  ? 'پێویستە ڕێگە بە شوێنگە (Location) بدەیت بۆ ئەوەی بتوانیت دەوام دەستپێبکەیت.'
                  : 'سیگنالی GPS بەردەست نییە. تکایە لە دەرەوە هەوڵ بدەرەوە.'}
              </Typography>
            </Alert>
          )}

          <Box sx={{ mb: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <motion.div
              whileHover={{ scale: geoState === 'granted' && !clockingIn ? 1.05 : 1 }}
              whileTap={{ scale: geoState === 'granted' && !clockingIn ? 0.95 : 1 }}
            >
              <Box
                onClick={geoState === 'granted' && !clockingIn ? handleClockIn : undefined}
                sx={{
                  width: 140, height: 140, borderRadius: '50%',
                  background: geoState === 'granted'
                    ? (mode === 'light'
                      ? 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)'
                      : 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)')
                    : 'linear-gradient(135deg, #94a3b8 0%, #cbd5e1 100%)',
                  color: mode === 'light' ? 'white' : (geoState === 'granted' ? '#0f172a' : 'white'),
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                  cursor: geoState === 'granted' && !clockingIn ? 'pointer' : 'not-allowed',
                  boxShadow: geoState === 'granted'
                    ? '0 12px 24px rgba(15,23,42,0.2)'
                    : '0 4px 12px rgba(148,163,184,0.3)',
                  transition: 'all 0.2s',
                  opacity: (clockingIn || geoState === 'fetching') ? 0.7 : 1,
                }}
              >
                {clockingIn || geoState === 'fetching'
                  ? <CircularProgress size={24} sx={{ color: 'inherit' }} />
                  : (
                    <>
                      <Box sx={{ mb: 1 }}><Upload size={24} /></Box>
                      <Typography variant="button" sx={{ fontWeight: 700, letterSpacing: 1 }}>{t('clockInUpper')}</Typography>
                    </>
                  )
                }
              </Box>
            </motion.div>
            {geoState !== 'granted' && !clockingIn && (
              <Typography variant="caption" sx={{ color: 'text.secondary', textAlign: 'center' }}>
                {geoState === 'fetching'
                  ? 'چاوەڕوان بە شوێنگەکەت دیاری دەکرێت...'
                  : 'دەوام دەستپێکردن بووە غەیر چالاک بەهۆی ئەوەی شوێنگەکەت دیاری نەکراوە.'}
              </Typography>
            )}
          </Box>

          <Alert severity="info" sx={{ mb: 2, textAlign: 'start' }}>
            <Typography variant="caption">
              مۆڵەتی درەنگکەوتن: 10 خولەک. داخوڵبوون لە دوای 8:10 بەیانی وەک "درەنگ" تۆماردەکرێت. هیچ تاوانی دارایی دەنرێت.
            </Typography>
          </Alert>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button onClick={() => setClockInOpen(false)} sx={{ color: 'text.secondary' }}>{t('cancel')}</Button>
          </Box>
        </DialogContent>
      </Dialog>

      {/* ── Summary Cards ────────────────────────────────────────────────── */}
      <motion.div variants={containerVariants} initial="hidden" animate="show">
        <Grid container spacing={3}>
          {statCards.map((stat) => (
            <Grid size={{ xs: 12, sm: 6, lg: 3 }} key={stat.label}>
              <motion.div variants={itemVariants} style={{ height: '100%' }}>
                <Card sx={{ height: '100%', transition: 'all 0.3s', '&:hover': { transform: 'translateY(-4px)' } }}>
                  <CardContent sx={{ p: 3 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                      <Box sx={{ p: 1.5, bgcolor: `${stat.color}20`, borderRadius: 2, color: stat.color }}>
                        <stat.icon size={24} />
                      </Box>
                    </Box>
                    <Typography variant="h3" sx={{ fontWeight: 800, fontSize: '2.5rem', color: stat.color }}>
                      {stat.value}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{stat.label}</Typography>
                  </CardContent>
                </Card>
              </motion.div>
            </Grid>
          ))}
        </Grid>
      </motion.div>

      {/* ── Split Layout: Clock Card (right) + Table (left) ─────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* ── Left col-span-2: Filter + Table ──────────────────────────────── */}
        <div className="lg:col-span-2">
        <Card>
        <CardContent sx={{ p: { xs: 2, md: 3 } }}>

          {/* Table title row */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2.5, flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>تۆمارەکانی ٧ ڕۆژی ڕابردوو</Typography>
            <Typography variant="caption" color="text.secondary">
              {loading ? 'چاوەڕوان...' : `${filteredData.length} تۆمار`}
            </Typography>
          </Box>

          {/* ── Filter Bar ─────────────────────────────────────────────── */}
          <Box sx={{
            display: 'flex', gap: 1.5, mb: 3, flexWrap: 'wrap', alignItems: 'center',
            p: 2, borderRadius: 3,
            bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
          }}>

            {/* Search by name */}
            <TextField
              size="small"
              placeholder="Search employee…"
              value={searchTerm}
              onChange={e => { setSearchTerm(e.target.value); setAttPage(1); }}
              InputProps={{ startAdornment: <Search size={15} style={{ marginRight: 6, color: '#94a3b8' }} /> }}
              sx={{ width: 180, ...filterInputSx }}
            />

            {/* Start Date */}
            <TextField
              size="small"
              type="date"
              label="لە بەرواری"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: endDate || undefined }}
              sx={{ width: 150, ...filterInputSx }}
            />

            {/* End Date */}
            <TextField
              size="small"
              type="date"
              label="تا بەرواری"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: startDate || undefined }}
              sx={{ width: 150, ...filterInputSx }}
            />

            {/* Department */}
            {!isDeptHead && (
              <FormControl size="small" sx={{ minWidth: 160, ...filterInputSx }}>
                <Select
                  value={departmentId}
                  onChange={e => { setDepartmentId(e.target.value); setAttPage(1); }}
                  displayEmpty
                  startAdornment={<Building2 size={14} style={{ marginRight: 6, color: '#94a3b8' }} />}
                  sx={{ fontSize: '0.85rem' }}
                >
                  <MenuItem value=""><em>هەموو شوێنەکان</em></MenuItem>
                  {departments.map(d => (
                    <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            {/* Employee */}
            <Autocomplete
              size="small"
              options={employees}
              value={employeeFilter}
              onChange={(_, val) => { setEmployeeFilter(val); setAttPage(1); }}
              getOptionLabel={(opt: any) => `${opt.firstName} ${opt.lastName}`}
              isOptionEqualToValue={(opt: any, val: any) => opt.id === val.id}
              sx={{ width: 200 }}
              renderInput={params => (
                <TextField
                  {...params}
                  placeholder="هەموو کارمەندەکان"
                  sx={filterInputSx}
                  InputProps={{
                    ...params.InputProps,
                    startAdornment: (
                      <>
                        <Users size={14} style={{ marginRight: 4, color: '#94a3b8', flexShrink: 0 }} />
                        {params.InputProps.startAdornment}
                      </>
                    ),
                  }}
                />
              )}
              renderOption={(props, opt: any) => (
                <Box component="li" {...props} sx={{ gap: 1.5 }}>
                  <Avatar src={opt.avatar} sx={{ width: 28, height: 28, fontSize: '0.7rem' }}>
                    {opt.firstName?.[0]}
                  </Avatar>
                  <Box>
                    <Typography variant="body2" fontWeight={600} lineHeight={1.2}>
                      {opt.firstName} {opt.lastName}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" lineHeight={1.1}>
                      {opt.jobTitle || opt.department?.name || ''}
                    </Typography>
                  </Box>
                </Box>
              )}
            />

            {/* Status */}
            <FormControl size="small" sx={{ minWidth: 140, ...filterInputSx }}>
              <Select
                value={statusFilter}
                onChange={e => { setStatusFilter(e.target.value); setAttPage(1); }}
                sx={{ fontSize: '0.85rem' }}
              >
                <MenuItem value="All">هەموو بارودۆخەکان</MenuItem>
                <MenuItem value="ON_TIME">لە کاتی خۆیەتی</MenuItem>
                <MenuItem value="LATE">درەنگ هاتووە</MenuItem>
                <MenuItem value="ABSENT">نەهاتوو</MenuItem>
                <MenuItem value="DAY_OFF">ڕۆژی پشوو</MenuItem>
              </Select>
            </FormControl>

            {/* Reset */}
            <AnimatePresence>
              {hasActiveFilters && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                >
                  <Tooltip title="ڕووندانەوەی فلتەرەکان">
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<RotateCcw size={14} />}
                      onClick={handleReset}
                      sx={{
                        borderRadius: 2, textTransform: 'none', fontSize: '0.82rem',
                        fontWeight: 600, whiteSpace: 'nowrap',
                        borderColor: isDark ? 'rgba(255,255,255,0.2)' : '#CBD5E1',
                        color: isDark ? '#94A3B8' : '#475569',
                        '&:hover': {
                          borderColor: '#EF4444', color: '#EF4444',
                          bgcolor: 'rgba(239,68,68,0.05)',
                        },
                      }}
                    >
                      ڕووندانەوەی فلتەرەکان
                    </Button>
                  </Tooltip>
                </motion.div>
              )}
            </AnimatePresence>
          </Box>

          {/* ── Table ───────────────────────────────────────────────────── */}
          {loading ? (
            <AnimatedState imageSrc={loadingImg} animationType="pulse" imageSize={160} title="چاوەڕوان بە بارکردنی تۆمارەکان..." py={6} />
          ) : filteredData.length === 0 ? (
            <AnimatedState
              imageSrc={emptyImg}
              animationType="float"
              imageSize={160}
              title="هیچ تۆمارێک نەدۆزرایەوە"
              description={
                hasActiveFilters
                  ? 'هیچ تۆماری ئامادەبوونێک لەگەڵ فلتەرەکانت نەهاتەوە.'
                  : 'هیچ تۆماری ئامادەبوونێک بۆ ئەم ماوەیە نەدۆزرایەوە.'
              }
              py={6}
            />
          ) : (
            <>
              <Box sx={{ overflowX: 'auto' }}>
                <table className="table-premium" style={{ width: '100%', minWidth: 720 }}>
                  <thead>
                    <tr>
                      {['کارمەند', 'شوێنی پرۆژە', 'بەروار', 'دەستپێکردن', 'کۆتایی', 'کاتژمێرەکان', 'دواکەوتن', 'بارودۆخ'].map(h => (
                        <th key={h} style={{ textAlign: 'start' }}>
                          {h === 'دواکەوتن'
                            ? (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <Timer size={12} />
                                <span>دواکەوتن</span>
                              </Box>
                            )
                            : h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredData.slice((attPage - 1) * attPageSize, attPage * attPageSize).map(row => (
                      <tr key={row.id}>
                        <td>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar src={row.employee?.avatar} sx={{ width: 36, height: 36, fontSize: '0.8rem' }}>
                              {row.employee?.firstName?.[0]}
                            </Avatar>
                            <Box>
                              <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
                                {row.employee?.firstName} {row.employee?.lastName}
                              </Typography>
                              <Typography variant="caption" color="text.secondary">
                                {row.employee?.jobTitle || '—'}
                              </Typography>
                            </Box>
                          </Box>
                        </td>
                        <td>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            {row.projectSite?.name
                              ? <MapPin size={13} color="#6366f1" style={{ flexShrink: 0 }} />
                              : null}
                            <Typography variant="body2" color="text.secondary">
                              {row.projectSite?.name || '—'}
                            </Typography>
                          </Box>
                        </td>
                        <td>
                          <Typography variant="body2">{fmtBaghdadDate(row.date)}</Typography>
                        </td>
                        <td>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {row.checkIn ? fmtBaghdadTime(row.checkIn) : '—'}
                          </Typography>
                        </td>
                        <td>
                          <Typography variant="body2">
                            {row.checkOut ? fmtBaghdadTime(row.checkOut) : '—'}
                          </Typography>
                        </td>
                        <td>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {formatHours(row.hoursWorked)}
                            {row.breakMinutes > 0 && (
                              <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
                                (−{row.breakMinutes}m)
                              </Typography>
                            )}
                          </Typography>
                        </td>
                        {/* ── Penalty minutes column ──────────────────────── */}
                        <td>
                          {(row.lateMinutes ?? 0) > 0 ? (
                            <Tooltip title={`${row.lateMinutes} خولەک درەنگ هاتووە`}>
                              <Box sx={{
                                display: 'inline-flex', alignItems: 'center', gap: 0.5,
                                px: 1.25, py: 0.4, borderRadius: 99,
                                bgcolor: 'rgba(245,158,11,0.12)',
                                border: '1px solid rgba(245,158,11,0.35)',
                              }}>
                                <Timer size={12} color="#d97706" />
                                <Typography variant="caption" sx={{ fontWeight: 700, color: '#d97706', lineHeight: 1 }}>
                                  {row.lateMinutes}م
                                </Typography>
                              </Box>
                            </Tooltip>
                          ) : (
                            <Typography variant="body2" color="text.disabled">—</Typography>
                          )}
                        </td>
                        <td>
                          <PulsingChip status={row.status} mode={mode} lateMinutes={row.lateMinutes ?? 0} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Box>

              {/* Pagination */}
              {filteredData.length > attPageSize && (
                <Box sx={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  px: 2, py: 1.5, borderTop: `1px solid ${isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0'}`,
                }}>
                  <Typography variant="caption" color="text.secondary">
                    {(attPage - 1) * attPageSize + 1}–{Math.min(attPage * attPageSize, filteredData.length)} لە کۆی {filteredData.length}
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 1 }}>
                    <Button size="small" disabled={attPage === 1} onClick={() => setAttPage(p => p - 1)} sx={{ minWidth: 32 }}>›</Button>
                    <Button size="small" disabled={attPage * attPageSize >= filteredData.length} onClick={() => setAttPage(p => p + 1)} sx={{ minWidth: 32 }}>‹</Button>
                  </Box>
                </Box>
              )}
            </>
          )}
        </CardContent>
      </Card>
        </div>{/* end left col-span-2 */}

        {/* ── Right col-span-1: Clock + Check-in Card ──────────────────────── */}
        <div className="lg:col-span-1 flex flex-col gap-4">

          {/* Live Clock Card */}
          <Card sx={{ border: '1px solid #E5E7EB', overflow: 'hidden' }}>
            <Box sx={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              p: 3, textAlign: 'center',
            }}>
              <Box sx={{ display: 'flex', justifyContent: 'center', mb: 2 }}>
                <Box sx={{ p: 1.25, bgcolor: 'rgba(255,255,255,0.1)', borderRadius: '50%' }}>
                  <Clock size={20} color="white" />
                </Box>
              </Box>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.6)', letterSpacing: 2, textTransform: 'uppercase', fontSize: 10, fontWeight: 700 }}>
                ئامادەبوونی من
              </Typography>
              <Box sx={{ mt: 1.5 }}>
                <LiveClock />
              </Box>
            </Box>

            <CardContent sx={{ p: 2.5 }}>
              {/* Today's quick stats */}
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5, mb: 2.5 }}>
                {[
                  { label: 'ئەمڕۆ هاتوو', value: computedStats.present, color: '#10b981' },
                  { label: 'درەنگ هاتووە', value: computedStats.late,    color: '#f59e0b' },
                  { label: 'نەهاتوو',      value: computedStats.absent,  color: '#ef4444' },
                  { label: 'مۆڵەت',        value: computedStats.onLeave, color: '#6366f1' },
                ].map(s => (
                  <Box key={s.label} sx={{
                    p: 1.25, borderRadius: 2, textAlign: 'center',
                    bgcolor: `${s.color}10`, border: `1px solid ${s.color}25`,
                  }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '1.4rem', color: s.color, lineHeight: 1 }}>{s.value}</Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500, fontSize: 10 }}>{s.label}</Typography>
                  </Box>
                ))}
              </Box>

              {/* Shift selector */}
              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 1 }}>
                  جۆری شیفت
                </Typography>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  {(['day', 'night'] as const).map(s => (
                    <Box
                      key={s}
                      onClick={() => setShiftType(s)}
                      sx={{
                        flex: 1, py: 1, borderRadius: 2, textAlign: 'center', cursor: 'pointer',
                        border: '1px solid',
                        borderColor: shiftType === s ? (s === 'day' ? '#f59e0b' : '#6366f1') : '#E5E7EB',
                        bgcolor: shiftType === s ? (s === 'day' ? '#fffbeb' : '#eef2ff') : 'transparent',
                        transition: 'all 0.15s',
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                        {s === 'day' ? <Sun size={13} color="#f59e0b" /> : <Moon size={13} color="#6366f1" />}
                        <Typography variant="caption" sx={{ fontWeight: 700, color: shiftType === s ? (s === 'day' ? '#b45309' : '#4f46e5') : 'text.secondary' }}>
                          {s === 'day' ? 'ڕۆژانە' : 'شەوانە'}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>

              {/* Clock-in button */}
              <Button
                variant="contained"
                fullWidth
                startIcon={<Upload size={16} />}
                onClick={() => setClockInOpen(true)}
                sx={{
                  py: 1.4, fontWeight: 700, borderRadius: 2,
                  background: 'linear-gradient(135deg, #0f172a 0%, #334155 100%)',
                  '&:hover': { background: 'linear-gradient(135deg, #1e293b 0%, #475569 100%)' },
                }}
              >
                دەستپێکردنی کاتژمێر
              </Button>

              <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', mt: 1.5, color: 'text.secondary', fontSize: 10 }}>
                شوێنگەی GPS دەخرێتە ئەژمار بۆ دەوام دەستپێکردن
              </Typography>
            </CardContent>
          </Card>

        </div>{/* end right col-span-1 */}
      </div>{/* end outer grid */}

    </Box>
  );
}
