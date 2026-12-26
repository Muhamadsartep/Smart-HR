import React, { useState, useEffect, useMemo, useRef } from 'react';
import { getPositionWithFallback } from '../utils/getPosition';
import {
  Box, Typography, Grid, Card, CardContent, Button, Avatar, Chip,
  TextField, InputAdornment, IconButton, Dialog, DialogContent,
  ToggleButton, ToggleButtonGroup, MenuItem, Select, FormControl,
  Alert, Snackbar, CircularProgress, Autocomplete, Tooltip, Popover,
} from '@mui/material';
import AnimatedState from '../components/AnimatedState';

import loadingImg from '@assets/loading.png';
import emptyImg   from '@assets/empty.png';
import {
  Clock, Search, Printer, Calendar, CheckCircle2, XCircle,
  AlertCircle, AlertTriangle, X, Sun, Moon, Upload, RotateCcw, Users, Building2,
  MapPin, ShieldX, Timer, ArrowUpDown, ArrowUp, ArrowDown, Filter, WifiOff, LogIn, LogOut,
  Fingerprint, Edit3
} from 'lucide-react';
import { motion, AnimatePresence, useMotionValue, useSpring } from 'motion/react';
import { format } from 'date-fns';
import { useThemeMode } from '../contexts/ThemeContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { attendanceApi, departmentsApi, employeesApi, projectSitesApi } from '../services/api';
import { calculateDistance } from '../utils/geo';
import { useOfflineClock } from '../hooks/useOfflineClock';
import { isPresentStatus, isLateStatus, penaltyMinutes } from '../utils/attendanceStatus';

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

// ── Attendance status → Kurdish label mapping ─────────────────────────────────
const STATUS_MAP: Record<string, string> = {
  PRESENT:     'هاتوو',
  EARLY:       'زوو هاتووە',
  ON_TIME:     'لە کاتی خۆیەتی',
  LATE:        'درەنگ هاتووە',
  EARLY_LEAVE: 'زوو ڕۆیشتووە',
  LATE_AND_EARLY_LEAVE: 'درەنگ هاتووە - زوو ڕۆیشتووە',
  COMPLETED:   'کاتەکەی تەواو کردووە',
  ABSENT:      'نەهاتوو',
  ON_LEAVE:    'لە مۆڵەتدایە',
  DAY_OFF:     'ڕۆژی پشوو',
  OVERTIME:    'کاری زیادە',
};

const PulsingChip = ({ label, status, mode, lateMinutes = 0, notes }: any) => {
  const isAutoCheckout = typeof notes === 'string' && notes.includes('Auto-checkout applied based on shift schedule');
  const isSuccess = !isAutoCheckout && (status === 'ON_TIME' || status === 'EARLY' || status === 'COMPLETED');
  const isWarning = isAutoCheckout || status === 'LATE' || status === 'LATE_AND_EARLY_LEAVE' || status === 'EARLY_LEAVE';
  const isAbsent  = status === 'ABSENT';
  const isOnLeave = status === 'ON_LEAVE';
  // Violet reads as earned rather than at fault, and keeps voluntary rest-day
  // work clearly apart from the amber of a late arrival.
  const isOvertime = status === 'OVERTIME';
  const hexColor  = isAutoCheckout ? '#f59e0b'
    : isSuccess ? '#10b981'
    : isWarning ? '#f59e0b'
    : isAbsent ? '#ef4444'
    : isOnLeave ? '#8b5cf6'
    : isOvertime ? '#8b5cf6'
    : '#6366f1';
  const bgColor   = mode === 'light' ? `${hexColor}20` : `${hexColor}30`;

  const baseLabel = STATUS_MAP[status] || status;
  const displayLabel = isAutoCheckout
    ? 'بەسمەی کۆتایی نەکردووە'
    : status === 'LATE_AND_EARLY_LEAVE'
      ? 'درەنگ هاتووە - زوو ڕۆیشتووە'
      : status === 'LATE' && lateMinutes > 0
        ? `${baseLabel} (${lateMinutes} خولەک)`
        : baseLabel;

  return (
    <motion.div
      animate={{ boxShadow: [`0 0 0 0 ${hexColor}40`, `0 0 0 6px ${hexColor}00`] }}
      transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
      style={{ borderRadius: 8 }}
      className="print:!shadow-none print:transform-none"
    >
      <Chip
        label={displayLabel}
        size="small"
        className="print:!border-none print:!bg-transparent print:!text-slate-800 dark:text-slate-200 print:!p-0 print:!h-auto print:!text-xs"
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
  const isHrManager = user?.isTenantAdmin || user?.isPlatformAdmin || (user?.roleName || '').toUpperCase() === 'HR_MANAGER';
  const navigate = useNavigate();
  const location = useLocation();
  const tableRef = useRef<HTMLDivElement>(null);


  // Clock-in modal state removed
  const [clockingIn, setClockingIn] = useState(false);
  const [isClockedIn, setIsClockedIn] = useState(false);
  const [attendanceId, setAttendanceId] = useState<string | null>(null);
  const [confirmClockOutOpen, setConfirmClockOutOpen] = useState(false);

  // Geolocation state — GPS must be confirmed before clock-in is enabled.
  type GeoState = 'idle' | 'fetching' | 'granted' | 'denied' | 'unavailable';
  const [geoState,  setGeoState]  = useState<GeoState>('fetching');
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const { clockIn: offlineClockIn, clockOut: offlineClockOut } = useOfflineClock();

  // Data
  const [attendanceData, setAttendanceData] = useState<any[]>([]);
  const [departments, setDepartments]       = useState<any[]>([]);
  const [employees, setEmployees]           = useState<any[]>([]);
  const [loading, setLoading]               = useState(true);

  // Filters
  const todayBaghdad = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
  const [startDate,    setStartDate]    = useState(() => todayBaghdad());
  const [endDate,      setEndDate]      = useState(() => todayBaghdad());
  const [departmentId, setDepartmentId] = useState(() => (isDeptHead && user?.departmentId) ? user.departmentId : '');
  const [employeeFilter, setEmployeeFilter] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'BIOMETRIC' | 'GPS'>('ALL');
  const [offlineOnly,  setOfflineOnly]  = useState(false);
  const [searchTerm,   setSearchTerm]   = useState('');

  useEffect(() => {
    if (isDeptHead && user?.departmentId) {
      setDepartmentId(user.departmentId);
    }
  }, [isDeptHead, user?.departmentId]);


  // Load manager's own attendance record & sync on focus/visibility
  useEffect(() => {
    const loadTodayRecord = async () => {
      if (!user?.id) return;
      try {
        const session = await attendanceApi.getActiveSession(user.id);
        if (session?.record) {
          setAttendanceId(session.record.id);
          if (session.record.checkIn && !session.record.checkOut) {
            setIsClockedIn(true);
            return;
          }
        }
        const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
        const records = await attendanceApi.getAll({ employeeId: user.id, date: todayStr } as any);
        if (records.length > 0) {
          const rec = records[0];
          setAttendanceId(rec.id);
          if (rec.checkIn && !rec.checkOut) setIsClockedIn(true);
          else setIsClockedIn(false);
        } else {
          setIsClockedIn(false);
        }
      } catch (e) {
        console.error('Failed to load today record', e);
      }
    };
    loadTodayRecord();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        loadTodayRecord();
      }
    };
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);

    return () => {
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('focus', onFocusOrVisible);
    };
  }, [user?.id]);

  // Table
  const [attPage, setAttPage] = useState(1);
  const attPageSize = 15;

  // Sorting
  type SortKey = 'employee' | 'checkIn' | 'checkOut' | 'date' | 'status';
  const [sortKey, setSortKey]   = useState<SortKey | null>(null);
  const [sortDir, setSortDir]   = useState<'asc' | 'desc'>('asc');
  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };
  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown size={13} className="text-slate-400 inline-block ml-1 print:hidden" />;
    return sortDir === 'asc'
      ? <ArrowUp size={13} className="text-blue-500 inline-block ml-1 print:hidden" />
      : <ArrowDown size={13} className="text-blue-500 inline-block ml-1 print:hidden" />;
  };

  // Range Filters
  type HoursFilter = '< 8' | '8-10' | '> 10' | null;
  type DelayFilter = 'none' | '1-15' | '15+' | null;
  const [hoursFilter, setHoursFilter] = useState<HoursFilter>(null);
  const [delayFilter, setDelayFilter] = useState<DelayFilter>(null);
  const [hoursAnchorEl, setHoursAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [delayAnchorEl, setDelayAnchorEl] = useState<HTMLButtonElement | null>(null);
  const [locationFilter, setLocationFilter] = useState<string | null>(null);
  const [locationAnchorEl, setLocationAnchorEl] = useState<HTMLButtonElement | null>(null);

  const [snackbar, setSnackbar] = useState<{
    open: boolean; message: string; severity: 'success' | 'error' | 'info' | 'warning';
  }>({ open: false, message: '', severity: 'success' });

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


  // ── Keep GPS updated continuously for 1-tap check-in ───────────────────────
  //
  // Bug fix: watchPosition errors on desktop (TIMEOUT / POSITION_UNAVAILABLE)
  // must NOT clear the cached coords or flip geoState to 'denied'. Only a real
  // PERMISSION_DENIED (code 1) should do that. Transient drops are ignored;
  // the last known good coords stay in geoCoords for check-in/out use.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    let watchId: number | null = null;

    try {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          setGeoCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
          setGeoState('granted');
        },
        (err) => {
          const code = err?.code;
          const msg = (err?.message || '').toLowerCase();
          const isPermDenied =
            code === 1 ||
            msg.includes('permission denied') ||
            msg.includes('denied');
          if (isPermDenied) {
            // Hard deny — user revoked permission.
            setGeoState('denied');
          }
          // TIMEOUT (3) or POSITION_UNAVAILABLE (2) → keep current state.
          // geoCoords already holds the last known good fix.
        },
        { enableHighAccuracy: true, maximumAge: 30_000 }
      );
    } catch (setupErr) {
      console.warn('[Attendance] watchPosition setup failed:', setupErr);
    }

    return () => {
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, []);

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
      if (sourceFilter !== 'ALL') params.source     = sourceFilter;
      if (offlineOnly)           params.offlineOnly = 'true';

      const records = await attendanceApi.getAll(params as any);
      setAttendanceData(records);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to load attendance', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [startDate, endDate, departmentId, employeeFilter, statusFilter, sourceFilter, offlineOnly]);


  // ── Clock-in handler ───────────────────────────────────────────────────────
  const handleClockIn = async () => {
    if (!user) return;
    setClockingIn(true);
    let lat = geoCoords?.lat;
    let lng = geoCoords?.lng;

    try {
      const pos = await getPositionWithFallback();
      lat = pos.latitude;
      lng = pos.longitude;
      setGeoCoords({ lat, lng });
      setGeoState('granted');
    } catch (gpsErr: any) {
      console.warn('[Attendance] GPS acquisition warning:', gpsErr);
    }

    if (lat == null || lng == null) {
      setSnackbar({
        open: true,
        message: 'پێویستە شوێنی جوگرافی (GPS) دیاری بکرێت بۆ دەستپێکردنی دەوام.',
        severity: 'error',
      });
      setClockingIn(false);
      return;
    }

    // Client-side Geofence check unless user is marked Attendance Exempt
    if (!(user as any)?.isAttendanceExempt) {
      try {
        const sites = await projectSitesApi.getAll();
        if (Array.isArray(sites) && sites.length > 0) {
          const activeSites = sites.filter((s: any) => s.isActive !== false);
          if (activeSites.length > 0) {
            let isInsideAnySite = false;
            for (const site of activeSites) {
              if (site.latitude != null && site.longitude != null) {
                const dist = calculateDistance(lat, lng, Number(site.latitude), Number(site.longitude));
                const rad = Number(site.radius) || 50;
                if (dist <= rad) {
                  isInsideAnySite = true;
                  break;
                }
              }
            }
            if (!isInsideAnySite) {
              setSnackbar({
                open: true,
                message: 'تۆ لە دەرەوەی بازنەی کارکردنیت، ناتوانیت ئامادەبوون تۆمار بکەیت',
                severity: 'error',
              });
              setClockingIn(false);
              return;
            }
          }
        }
      } catch (siteErr) {
        console.warn('[Attendance] Project sites geofence check error:', siteErr);
      }
    }

    try {
      const result = await offlineClockIn({
        latitude:  lat,
        longitude: lng,
        shiftType: 'DAY', // Default value, backend will override via resolveTemplateWindow
      });
      setSnackbar({
        open: true,
        message: result.message,
        severity: result.status === 'queued'
          ? 'info'
          : result.record?.status === 'ON_TIME' ? 'success' : 'info',
      });
      setIsClockedIn(true);
      if (result.record?.id) setAttendanceId(result.record.id);
      if (result.status === 'synced') loadData();
    } catch (err: any) {
      const errorMsg = err?.message || 'Clock-in failed';
      setSnackbar({
        open: true,
        message: errorMsg,
        severity: errorMsg.includes('دەرەوەی') ? 'warning' : 'error'
      });
    } finally {
      setClockingIn(false);
    }
  };

  const handleClockAction = () => {
    if (isClockedIn) setConfirmClockOutOpen(true);
    else handleClockIn();
  };

  const performClockOut = async () => {
    let activeId = attendanceId;
    if (!activeId && user?.id) {
      try {
        const session = await attendanceApi.getActiveSession(user.id);
        if (session?.record?.id) {
          activeId = session.record.id;
          setAttendanceId(activeId);
        }
      } catch (e) {
        console.warn('[Attendance] Failed to resolve active attendance record for clock-out', e);
      }
    }

    setClockingIn(true);
    try {
      let lat = geoCoords?.lat;
      let lng = geoCoords?.lng;

      try {
        const pos = await getPositionWithFallback();
        lat = pos.latitude;
        lng = pos.longitude;
        setGeoCoords({ lat, lng });
        setGeoState('granted');
      } catch (gpsErr: any) {
        // Desktop / no GPS hardware: do NOT block check-out!
        console.warn('[Attendance] Clock-out GPS unavailable, proceeding without blocking:', gpsErr);
      }

      const result = await offlineClockOut({
        latitude:  lat,
        longitude: lng,
      });
      setSnackbar({ open: true, message: result.message, severity: result.status === 'queued' ? 'info' : 'success' });
      setIsClockedIn(false);
      setAttendanceId(null);
      setConfirmClockOutOpen(false);
      if (result.status === 'synced') loadData();
    } catch (err: any) {
      const msg = err?.message || '';
      if (
        msg.toLowerCase().includes('already') ||
        msg.toLowerCase().includes('no active') ||
        msg.toLowerCase().includes('no clock-in')
      ) {
        setIsClockedIn(false);
        setAttendanceId(null);
        setConfirmClockOutOpen(false);
        setSnackbar({ open: true, message: 'شیفتەکە پێشتر داخراوە', severity: 'info' });
        loadData();
      } else {
        setSnackbar({ open: true, message: msg || 'Clock-out failed', severity: 'error' });
      }
    } finally {
      setClockingIn(false);
    }
  };

  const handleApproveEarlyLeave = async (id: string) => {
    try {
      await attendanceApi.approveEarlyLeave(id);
      setSnackbar({ open: true, message: 'Early leave approved successfully', severity: 'success' });
      loadData();
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'Failed to approve early leave', severity: 'error' });
    }
  };

  // ── Compute summary stats from fetched (filtered) records ──────────────────
  const computedStats = useMemo(() => {
    // Anyone who punched counts as present, including a rest-day OVERTIME shift
    // and anyone who has already clocked out for the day.
    const late    = attendanceData.filter(r => isLateStatus(r.status)).length;
    const present = attendanceData.filter(r => isPresentStatus(r.status)).length;
    const absent  = attendanceData.filter(r => r.status === 'ABSENT').length;
    const onLeave = attendanceData.filter(r => r.status === 'ON_LEAVE' || r.status === 'DAY_OFF').length;
    return { present, late, absent, onLeave };
  }, [attendanceData]);

  const statCards = [
    { label: t('presentToday'),  value: computedStats.present,  icon: CheckCircle2,   color: '#10b981', bg: '#d1fae5', filterValue: 'PRESENT' },
    { label: t('lateArrival'),   value: computedStats.late,     icon: AlertTriangle,  color: '#f59e0b', bg: '#fef3c7', filterValue: 'LATE' },
    { label: t('absent'),        value: computedStats.absent,   icon: XCircle,        color: '#ef4444', bg: '#fee2e2', filterValue: 'ABSENT' },
    { label: t('onLeave'),       value: computedStats.onLeave,  icon: Clock,          color: '#8b5cf6', bg: '#ede9fe', filterValue: 'ON_LEAVE' },
  ];

  // ── Client-side search filter ──────────────────────────────────────────────
  const parseDelay = (val: any) => { if (!val || val === '—' || String(val).includes('لە کاتی خۆیەتی')) return 0; const match = String(val).match(/(\d+)/); return match ? parseInt(match[1], 10) : 0; };
  const parseHours = (val: any) => { if (!val || val === '—') return 0; const match = String(val).match(/(\d+)/); return match ? parseInt(match[1], 10) : 0; };

  const uniqueLocations = useMemo(() => {
    const locs = attendanceData.map(row => row.projectSite?.name).filter(Boolean);
    return Array.from(new Set(locs)).filter(loc => loc !== '—');
  }, [attendanceData]);

  const filteredData = useMemo(() => {
    let data = attendanceData;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      data = data.filter(row => {
        const name = `${row.employee?.firstName} ${row.employee?.lastName}`.toLowerCase();
        return name.includes(q) || (row.employee?.jobTitle || '').toLowerCase().includes(q);
      });
    }

    if (locationFilter) {
      data = data.filter(row => row.projectSite?.name === locationFilter);
    }

    if (hoursFilter) {
      data = data.filter(row => {
        const parsedHours = parseHours(row.hoursWorked ?? '—');
        if (hoursFilter === '< 8') return parsedHours < 8;
        if (hoursFilter === '8-10') return parsedHours >= 8 && parsedHours <= 10;
        if (hoursFilter === '> 10') return parsedHours > 10;
        return true;
      });
    }

    if (delayFilter) {
      data = data.filter(row => {
        const parsedDelay = parseDelay(row.lateMinutes ?? '—');
        if (delayFilter === 'none') return parsedDelay === 0;
        if (delayFilter === '1-15') return parsedDelay >= 1 && parsedDelay <= 15;
        if (delayFilter === '15+') return parsedDelay > 15;
        return true;
      });
    }

    if (sortKey) {
      data = [...data].sort((a, b) => {
        let aVal: any, bVal: any;
        if (sortKey === 'employee') {
          aVal = `${a.employee?.firstName} ${a.employee?.lastName}`;
          bVal = `${b.employee?.firstName} ${b.employee?.lastName}`;
        } else if (sortKey === 'checkIn') {
          aVal = a.checkIn ? new Date(a.checkIn).getTime() : 0;
          bVal = b.checkIn ? new Date(b.checkIn).getTime() : 0;
        } else if (sortKey === 'checkOut') {
          aVal = a.checkOut ? new Date(a.checkOut).getTime() : 0;
          bVal = b.checkOut ? new Date(b.checkOut).getTime() : 0;
        } else if (sortKey === 'date') {
          aVal = new Date(a.date).getTime();
          bVal = new Date(b.date).getTime();
        } else if (sortKey === 'status') {
          aVal = a.status || '';
          bVal = b.status || '';
        }
        if (aVal < bVal) return sortDir === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return data;
  }, [attendanceData, searchTerm, sortKey, sortDir, hoursFilter, delayFilter, locationFilter]);

  // ── Reset all filters ──────────────────────────────────────────────────────
  const handleReset = () => {
    setStartDate('');
    setEndDate('');
    setDepartmentId(isDeptHead && user?.departmentId ? user.departmentId : '');
    setEmployeeFilter(null);
    setStatusFilter('All');
    setSourceFilter('ALL');
    setOfflineOnly(false);
    setSearchTerm('');
    setHoursFilter(null);
    setDelayFilter(null);
    setLocationFilter(null);
  };

  const hasActiveFilters = startDate || endDate || (isDeptHead ? false : departmentId) || employeeFilter || statusFilter !== 'All' || sourceFilter !== 'ALL' || offlineOnly || searchTerm || hoursFilter || delayFilter || locationFilter;

  // Surfaced next to the toggle so HR can see there is something to audit
  // without switching the view first.
  const offlineCount = useMemo(
    () => attendanceData.filter(r => r.isOfflineRecord).length,
    [attendanceData],
  );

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
      head: [['Field Worker', 'Project Site', 'Date', 'Check In', 'Check Out', 'Gross Hrs', 'Breaks (min)', 'Net Hrs', 'Late (min)', 'Status']],
      body: filteredData.map(row => {
        let grossHrs = 0;
        if (row.checkIn && row.checkOut) {
          const ms = new Date(row.checkOut).getTime() - new Date(row.checkIn).getTime();
          grossHrs = ms / (1000 * 60 * 60);
        }
        return [
          `${row.employee?.firstName} ${row.employee?.lastName}`,
          row.projectSite?.name || '—',
          fmtBaghdadDate(row.date),
          row.checkIn  ? fmtBaghdadTime(row.checkIn, true) : '—',
          row.checkOut ? fmtBaghdadTime(row.checkOut, true) : '—',
          row.checkOut ? formatHours(grossHrs) : '—',
          row.breakMinutes > 0 ? String(row.breakMinutes) : '0',
          row.checkIn || row.checkOut ? formatHours(row.hoursWorked) : '—',
          (() => {
            const penalty = penaltyMinutes(row.lateMinutes, row.earlyLeaveMinutes);
            return penalty > 0 ? String(penalty) : '—';
          })(),
          STATUS_MAP[row.status] || row.status?.replace('_', ' '),
        ];
      }),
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

  const handlePrintIframe = () => {
    if (!tableRef.current) return;
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    document.body.appendChild(iframe);
    
    const doc = iframe.contentWindow?.document;
    if (!doc) return;
    
    doc.write(`
      <html dir="rtl" lang="ku">
        <head>
          <title>ڕاپۆرتی ئامادەبوونی کارمەندان</title>
          <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700&display=swap" rel="stylesheet">
          <style>
            @page { size: landscape; margin: 10mm; }
            body { direction: rtl; font-family: 'Vazirmatn', sans-serif; margin: 0; padding: 20px; }
            table { width: 100%; border-collapse: collapse; font-size: 14px; }
            th, td { border: 1px solid #cbd5e1; padding: 12px 8px; text-align: right; }
            th { background-color: #f1f5f9; font-weight: bold; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            .hidden { display: none !important; }
            h2 { font-size: 24px; font-weight: bold; margin-bottom: 8px; text-align: center; }
            p { font-size: 14px; color: #64748b; margin-top: 0; margin-bottom: 24px; text-align: center; }
          </style>
        </head>
        <body>
          ${tableRef.current.innerHTML}
        </body>
      </html>
    `);
    doc.close();
    
    iframe.contentWindow?.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 500);
    }, 250);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <Snackbar open={snackbar.open} autoHideDuration={5000} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>{snackbar.message}</Alert>
      </Snackbar>

      {/* ── Page Header ──────────────────────────────────────────────────── */}
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="print:hidden">
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box>
            <Typography variant="h1" sx={{ mb: 1, fontSize: { xs: '2rem', md: '2.5rem' } }}>
              {t('timeAttendance')}
            </Typography>
            
          </Box>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Button
              variant="contained"
              disabled={clockingIn}
              onClick={handleClockAction}
              startIcon={clockingIn ? undefined : isClockedIn ? <LogOut size={20} /> : <LogIn size={20} />}
              sx={{
                borderRadius: 2, fontWeight: 700, px: 3, py: 1, textTransform: 'none',
                background: isClockedIn
                  ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
                  : 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)',
                boxShadow: 'none',
                '&:hover': { transform: 'translateY(-1px)' },
              }}
            >
              {clockingIn ? <CircularProgress size={20} sx={{ color: 'white' }} /> : isClockedIn ? t('clockOut') : 'GPS Check-In'}
            </Button>
            
            <button
              type="button"
              onClick={handlePrintIframe}
              className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900 px-4 py-2 rounded-xl flex items-center gap-2 shadow-sm font-medium transition-all"
            >
              <Printer size={16} />
              چاپکردن
            </button>
          </Box>
        </Box>
      </motion.div>



      {/* ── Confirm Clock Out Dialog ──────────────────────────────────────── */}
      <Dialog open={confirmClockOutOpen} onClose={() => setConfirmClockOutOpen(false)} maxWidth="xs" fullWidth>
        <DialogContent sx={{ textAlign: 'center', pt: 4 }}>
          <Box sx={{ mb: 2, display: 'flex', justifyContent: 'center' }}>
            <Box sx={{ p: 2, bgcolor: 'rgba(239,68,68,0.1)', borderRadius: '50%' }}>
              <LogOut size={32} color="#ef4444" />
            </Box>
          </Box>
          <Typography variant="h6" sx={{ mb: 1, fontWeight: 700 }}>
            {t('confirmClockOutTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 4 }}>
            {t('confirmClockOutMsg')}
          </Typography>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button fullWidth variant="outlined" color="inherit" onClick={() => setConfirmClockOutOpen(false)} sx={{ borderRadius: 3 }}>
              {t('cancel')}
            </Button>
            <Button
              fullWidth variant="contained"
              onClick={performClockOut}
              disabled={clockingIn}
              sx={{ bgcolor: '#ef4444', color: 'white', borderRadius: 3, '&:hover': { bgcolor: '#dc2626' } }}
            >
              {clockingIn ? <CircularProgress size={20} color="inherit" /> : t('confirmClockOut')}
            </Button>
          </Box>
        </DialogContent>
      </Dialog>



      {/* ── Summary Cards (compact horizontal grid) ──────────────────────── */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((stat) => {
            const isSelected = statusFilter === stat.filterValue;
            return (
              <div
                key={stat.label}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setStatusFilter(prev => prev === stat.filterValue ? 'All' : stat.filterValue);
                  setAttPage(1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setStatusFilter(prev => prev === stat.filterValue ? 'All' : stat.filterValue);
                    setAttPage(1);
                  }
                }}
                style={isSelected ? { borderColor: stat.color, boxShadow: `0 0 0 2px ${stat.color}30` } : undefined}
                className="cursor-pointer bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 flex items-center gap-3 shadow-sm hover:shadow-md transition-all hover:-translate-y-0.5 select-none"
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: stat.bg, color: stat.color }}
                >
                  <stat.icon size={20} />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-bold text-slate-800 dark:text-slate-200 leading-none">{stat.value}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{stat.label}</p>
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>

      {/* ── Main Layout ─────────────── */}
      <div className="w-full">

        {/* ── Table Container ──────────────────────────────── */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden w-full">
          <div className="p-4 md:p-6">

          {/* Table title row */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2.5, flexWrap: 'wrap', gap: 1 }}>
            
            <Typography variant="caption" color="text.secondary">
              {loading ? 'چاوەڕوان...' : `${filteredData.length} تۆمار`}
            </Typography>
          </Box>

          {/* ── Filter Bar ─────────────────────────────────────────────── */}
          <Box className="print:hidden" sx={{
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
                <MenuItem value="PRESENT">هاتوو</MenuItem>
                <MenuItem value="ABSENT">نەهاتوو</MenuItem>
                <MenuItem value="ON_LEAVE">لە مۆڵەتدایە</MenuItem>
                <MenuItem value="ON_TIME">لە کاتی خۆیەتی</MenuItem>
                <MenuItem value="LATE">درەنگ هاتووە</MenuItem>
                <MenuItem value="EARLY_LEAVE">زوو ڕۆیشتووە</MenuItem>
                <MenuItem value="LATE_AND_EARLY_LEAVE">درەنگ هاتووە - زوو ڕۆیشتووە</MenuItem>
                <MenuItem value="COMPLETED">کاتەکەی تەواو کردووە</MenuItem>
                <MenuItem value="DAY_OFF">ڕۆژی پشوو</MenuItem>
                <MenuItem value="OVERTIME">کاری زیادە</MenuItem>
              </Select>
            </FormControl>

            {/* Source / Method */}
            <FormControl size="small" sx={{ minWidth: 125, ...filterInputSx }}>
              <Select
                value={sourceFilter}
                onChange={e => { setSourceFilter(e.target.value as 'ALL' | 'BIOMETRIC' | 'GPS'); setAttPage(1); }}
                sx={{ fontSize: '0.85rem' }}
              >
                <MenuItem value="ALL">هەمووی</MenuItem>
                <MenuItem value="BIOMETRIC">پەنجەمۆر</MenuItem>
                <MenuItem value="GPS">GPS</MenuItem>
              </Select>
            </FormControl>

            {/* Offline audit toggle */}
            <Tooltip title="تەنها ئەو تۆمارانە پیشان بدە کە کاتیان لە ئامێری کارمەندەوە هاتووە و پێویستیان بە پێداچوونەوەی HR هەیە">
              <Button
                size="small"
                variant={offlineOnly ? 'contained' : 'outlined'}
                startIcon={<WifiOff size={14} />}
                onClick={() => { setOfflineOnly(v => !v); setAttPage(1); }}
                sx={{
                  borderRadius: 2, textTransform: 'none', fontSize: '0.82rem',
                  fontWeight: 600, whiteSpace: 'nowrap',
                  ...(offlineOnly
                    ? { bgcolor: '#f59e0b', color: '#fff', '&:hover': { bgcolor: '#d97706' } }
                    : {
                        borderColor: isDark ? 'rgba(255,255,255,0.2)' : '#CBD5E1',
                        color: isDark ? '#94A3B8' : '#475569',
                        '&:hover': { borderColor: '#f59e0b', color: '#d97706', bgcolor: 'rgba(245,158,11,0.05)' },
                      }),
                }}
              >
                تۆماری ئۆفلاین
                {!offlineOnly && offlineCount > 0 && (
                  <Box
                    component="span"
                    sx={{
                      ml: 0.75, px: 0.75, py: 0.1, borderRadius: 99, fontSize: '0.7rem',
                      fontWeight: 700, bgcolor: 'rgba(245,158,11,0.18)', color: '#d97706',
                    }}
                  >
                    {offlineCount}
                  </Box>
                )}
              </Button>
            </Tooltip>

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
              <div ref={tableRef} id="printable-area" className="w-full border border-slate-300 dark:border-slate-600 rounded-lg overflow-hidden">
                <div className="hidden print:block text-center pt-8 pb-4 border-b border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-800">
                  <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-200">ڕاپۆرتی ئامادەبوونی کارمەندان</h2>
                  <p className="text-slate-500 dark:text-slate-400 mt-2">بەرواری دەرکردن: {new Date().toLocaleDateString('en-GB')}</p>
                </div>
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full text-left border-collapse min-w-[800px] print:w-full print:min-w-0 print:border-collapse print:border print:border-black">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-900">
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 w-12 print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200">#</th>
                          <th
                            className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 cursor-pointer select-none hover:bg-slate-200 transition-colors print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200"
                            onClick={() => handleSort('employee')}
                          >
                            <span className="flex items-center gap-1">کارمەند <SortIcon col="employee" /></span>
                          </th>
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800">
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <span>شوێنی پرۆژە</span>
                              <IconButton className="print:hidden" size="small" onClick={(e) => setLocationAnchorEl(e.currentTarget)}>
                                <Filter size={14} color={locationFilter ? '#3b82f6' : '#94a3b8'} />
                              </IconButton>
                              <Popover
                                open={Boolean(locationAnchorEl)}
                                anchorEl={locationAnchorEl}
                                onClose={() => setLocationAnchorEl(null)}
                                anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                                PaperProps={{ sx: { borderRadius: '1rem', p: 0, boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', border: '1px solid #f1f5f9' } }}
                              >
                                <div className="p-5 bg-white dark:bg-gray-800 flex flex-col gap-3 min-w-[240px]">
                                  <Typography variant="caption" fontWeight={600} className="text-slate-500 dark:text-slate-400">شوێنی پرۆژە</Typography>
                                  <div className="flex flex-wrap gap-2">
                                    {['هەمووی', ...uniqueLocations].map(loc => {
                                      const isActive = loc === 'هەمووی' ? locationFilter === null : locationFilter === loc;
                                      return (
                                        <div
                                          key={loc}
                                          onClick={() => { setLocationFilter(loc === 'هەمووی' ? null : loc as string); setLocationAnchorEl(null); }}
                                          className={`rounded-full px-4 py-2 text-sm transition-all cursor-pointer border ${isActive ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-white dark:bg-gray-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}
                                        >
                                          {loc}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </Popover>
                            </Box>
                          </th>
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200 whitespace-nowrap">
                            سەرچاوە
                          </th>
                          <th
                            className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 cursor-pointer select-none hover:bg-slate-200 transition-colors print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200"
                            onClick={() => handleSort('date')}
                          >
                            <span className="flex items-center gap-1">بەروار <SortIcon col="date" /></span>
                          </th>
                          <th
                            className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 cursor-pointer select-none hover:bg-slate-200 transition-colors print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200"
                            onClick={() => handleSort('checkIn')}
                          >
                            <span className="flex items-center gap-1">دەستپێکردن <SortIcon col="checkIn" /></span>
                          </th>
                          <th
                            className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 cursor-pointer select-none hover:bg-slate-200 transition-colors print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200"
                            onClick={() => handleSort('checkOut')}
                          >
                            <span className="flex items-center gap-1">کۆتایی <SortIcon col="checkOut" /></span>
                          </th>
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200">
                            کۆی گشتی
                          </th>
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200">
                            پشووەکان
                          </th>
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200">
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <span>کاتی پوخت</span>
                              <IconButton className="print:hidden" size="small" onClick={(e) => setHoursAnchorEl(e.currentTarget)}>
                                <Filter size={14} color={hoursFilter ? '#3b82f6' : '#94a3b8'} />
                              </IconButton>
                              <Popover
                                open={Boolean(hoursAnchorEl)}
                                anchorEl={hoursAnchorEl}
                                onClose={() => setHoursAnchorEl(null)}
                                anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                                PaperProps={{ sx: { borderRadius: '1rem', p: 0, boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', border: '1px solid #f1f5f9' } }}
                              >
                                <div className="p-5 bg-white dark:bg-gray-800 flex flex-col gap-3 min-w-[240px]">
                                  <Typography variant="caption" fontWeight={600} className="text-slate-500 dark:text-slate-400">مەودای کاتژمێرەکان</Typography>
                                  <div className="flex flex-wrap gap-2">
                                    {(['< 8', '8-10', '> 10'] as const).map(preset => {
                                      const label = preset === '< 8' ? 'کەمتر لە ٨ کاتژمێر' : preset === '8-10' ? '٨ بۆ ١٠ کاتژمێر' : 'زیاتر لە ١٠ کاتژمێر';
                                      const isActive = hoursFilter === preset;
                                      return (
                                        <div
                                          key={preset}
                                          onClick={() => { setHoursFilter(isActive ? null : preset); setHoursAnchorEl(null); }}
                                          className={`rounded-full px-4 py-2 text-sm transition-all cursor-pointer border ${isActive ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-white dark:bg-gray-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}
                                        >
                                          {label}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </Popover>
                            </Box>
                          </th>
                          <th className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200">
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Timer size={13} className="print:hidden" />
                              <span>دواکەوتن</span>
                              <IconButton className="print:hidden" size="small" onClick={(e) => setDelayAnchorEl(e.currentTarget)}>
                                <Filter size={14} color={delayFilter ? '#3b82f6' : '#94a3b8'} />
                              </IconButton>
                              <Popover
                                open={Boolean(delayAnchorEl)}
                                anchorEl={delayAnchorEl}
                                onClose={() => setDelayAnchorEl(null)}
                                anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                                PaperProps={{ sx: { borderRadius: '1rem', p: 0, boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', border: '1px solid #f1f5f9' } }}
                              >
                                <div className="p-5 bg-white dark:bg-gray-800 flex flex-col gap-3 min-w-[240px]">
                                  <Typography variant="caption" fontWeight={600} className="text-slate-500 dark:text-slate-400">مەودای دواکەوتن</Typography>
                                  <div className="flex flex-wrap gap-2">
                                    {(['none', '1-15', '15+'] as const).map(preset => {
                                      const label = preset === 'none' ? 'بێ دواکەوتن' : preset === '1-15' ? '١ بۆ ١٥ خولەک' : 'زیاتر لە ١٥ خولەک';
                                      const isActive = delayFilter === preset;
                                      return (
                                        <div
                                          key={preset}
                                          onClick={() => { setDelayFilter(isActive ? null : preset); setDelayAnchorEl(null); }}
                                          className={`rounded-full px-4 py-2 text-sm transition-all cursor-pointer border ${isActive ? 'bg-blue-600 text-white border-blue-600 shadow-md' : 'bg-white dark:bg-gray-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300'}`}
                                        >
                                          {label}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              </Popover>
                            </Box>
                          </th>
                          <th
                            className="px-6 py-4 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-start border-b border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 cursor-pointer select-none hover:bg-slate-200 transition-colors print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center print:bg-slate-200"
                            onClick={() => handleSort('status')}
                          >
                            <span className="flex items-center gap-1">بارودۆخ <SortIcon col="status" /></span>
                          </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredData.slice((attPage - 1) * attPageSize, attPage * attPageSize).map((row, index) => (
                      <tr
                        key={row.id}
                        className={
                          row.isOfflineRecord
                            ? 'bg-amber-50/70 hover:bg-amber-100/70 transition-colors'
                            : 'hover:bg-slate-50 dark:bg-slate-900/50 transition-colors'
                        }
                      >
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start font-medium print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          {index + 1}
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <div className="flex flex-col text-start w-full print:whitespace-normal print:break-words">
                            <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
                              {row.employee?.firstName} {row.employee?.lastName}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {row.employee?.jobTitle || '—'}
                            </Typography>
                          </div>
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            {row.projectSite?.name
                              ? <MapPin size={13} color="#6366f1" style={{ flexShrink: 0 }} />
                              : null}
                            <Typography variant="body2" color="text.secondary">
                              {row.projectSite?.name || '—'}
                            </Typography>
                          </Box>
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start whitespace-nowrap print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          {(() => {
                            if (String(row.id).startsWith('virtual-') || (!row.checkIn && !row.checkOut)) {
                              return <Typography variant="body2" color="text.disabled">—</Typography>;
                            }
                            const src = row.source || row.method || 'MANUAL';
                            const pCount = Number(row.punchCount ?? 0);
                            if (src === 'BIOMETRIC') {
                              const label = pCount > 0 ? `پەنجەمۆر (${pCount})` : 'پەنجەمۆر';
                              const badge = (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800 tabular-nums whitespace-nowrap">
                                  <Fingerprint size={12} className="print:hidden" />
                                  {label}
                                </span>
                              );
                              return row.biometricDeviceName ? (
                                <Tooltip title={`ئامێر: ${row.biometricDeviceName}${row.biometricDeviceSn ? ` (${row.biometricDeviceSn})` : ''}`}>
                                  {badge}
                                </Tooltip>
                              ) : badge;
                            }
                            if (src === 'GPS') {
                              return (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800 whitespace-nowrap">
                                  <MapPin size={12} className="print:hidden" />
                                  GPS
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 whitespace-nowrap">
                                <Edit3 size={11} className="print:hidden" />
                                دەستی
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Typography variant="body2">{fmtBaghdadDate(row.date)}</Typography>
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {row.checkIn ? fmtBaghdadTime(row.checkIn) : '—'}
                            </Typography>
                            {row.isOfflineRecord && (
                              <Tooltip title="ئەم کاتە لە ئامێری کارمەندەکەوە تۆمار کراوە لە کاتی نەبوونی ئینتەرنێت، نەک لە سێرڤەرەوە. پێویستی بە پێداچوونەوەی HR هەیە.">
                                <Box sx={{
                                  display: 'inline-flex', alignItems: 'center', gap: 0.4,
                                  px: 0.75, py: 0.25, borderRadius: 99, cursor: 'help',
                                  bgcolor: 'rgba(245,158,11,0.15)',
                                  border: '1px solid rgba(245,158,11,0.45)',
                                }}>
                                  <WifiOff size={11} color="#d97706" />
                                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#d97706', lineHeight: 1 }}>
                                    ئۆفلاین
                                  </Typography>
                                </Box>
                              </Tooltip>
                            )}
                          </Box>
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                            <Typography variant="body2" sx={{ fontWeight: row.notes?.includes('Auto-checkout applied based on shift schedule') ? 600 : 400 }}>
                              {row.checkOut ? fmtBaghdadTime(row.checkOut) : '—'}
                            </Typography>
                            {row.notes?.includes('Auto-checkout applied based on shift schedule') && (
                              <Tooltip title="بە شێوەی خۆکارانە داخراوە بەپێی کاتی شفت - بەسمەی کۆتایی نەکردووە">
                                <Box sx={{ display: 'inline-flex', alignItems: 'center', color: '#f59e0b' }}>
                                  <AlertTriangle size={13} />
                                </Box>
                              </Tooltip>
                            )}
                          </Box>
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>
                            {(() => {
                              if (row.checkIn && row.checkOut) {
                                const ms = new Date(row.checkOut).getTime() - new Date(row.checkIn).getTime();
                                return formatHours(ms / (1000 * 60 * 60));
                              }
                              return '—';
                            })()}
                          </Typography>
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          {(() => {
                            const breakItems: any[] = Array.isArray(row.breaks) ? row.breaks : [];
                            const totalBreak = Number(row.totalBreakMinutes ?? row.breakMinutes ?? 0);
                            const excessBreak = Number(row.excessBreakMinutes ?? 0);
                            const hasExcess = excessBreak > 0;

                            if (breakItems.length === 0 && totalBreak <= 0) {
                              return <Typography variant="body2" color="text.disabled">—</Typography>;
                            }

                            return (
                              <div className="flex flex-col gap-1 items-start">
                                {breakItems.length > 0 ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {breakItems.map((b: any, idx: number) => {
                                      const outIso = b?.outTime || b?.startTime;
                                      const inIso = b?.inTime || b?.endTime;
                                      const mins =
                                        typeof b?.minutes === 'number' && b.minutes >= 0
                                          ? b.minutes
                                          : outIso && inIso
                                            ? Math.max(0, Math.round((new Date(inIso).getTime() - new Date(outIso).getTime()) / 60000))
                                            : null;
                                      return (
                                        <span
                                          key={b?.id || idx}
                                          dir="ltr"
                                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border tabular-nums whitespace-nowrap ${
                                            hasExcess
                                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                                              : 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                                          }`}
                                        >
                                          {outIso ? fmtBaghdadTime(outIso) : '—'}→{inIso ? fmtBaghdadTime(inIso) : 'ئێستا'}
                                          {mins != null ? ` (${mins}خ)` : ''}
                                        </span>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <Typography
                                    variant="body2"
                                    sx={{ color: hasExcess ? '#e11d48' : '#d97706', fontWeight: 600 }}
                                  >
                                    {totalBreak} خولەک
                                  </Typography>
                                )}
                                {hasExcess && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800 tabular-nums whitespace-nowrap">
                                    +{excessBreak}خ زیادە
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Typography variant="body2" sx={{ fontWeight: 600, color: row.checkIn || row.checkOut ? '#10b981' : 'text.disabled' }}>
                            {row.netWorkMinutes != null && (row.checkIn || row.checkOut)
                              ? formatHours(row.netWorkMinutes / 60)
                              : row.checkIn || row.checkOut
                                ? formatHours(row.hoursWorked)
                                : '—'}
                          </Typography>
                        </td>
                        {/* ── Penalty minutes column ──────────────────────── */}
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          {(() => {
                            const late = Number(row.lateMinutes ?? 0);
                            const early = Number(row.earlyLeaveMinutes ?? 0);
                            const penalty = penaltyMinutes(late, early, row.isEarlyLeaveApproved);
                            if (penalty <= 0) {
                              return <Typography variant="body2" color="text.disabled">—</Typography>;
                            }
                            const tip = [
                              late > 0 ? `${late} خولەک درەنگ هاتووە` : null,
                              early > 0 ? `${early} خولەک زوو ڕۆیشتووە` : null,
                            ].filter(Boolean).join(' + ');
                            return (
                              <Tooltip title={tip}>
                                <Box sx={{
                                  display: 'inline-flex', alignItems: 'center', gap: 0.5,
                                  px: 1.25, py: 0.4, borderRadius: 99,
                                  bgcolor: 'rgba(245,158,11,0.12)',
                                  border: '1px solid rgba(245,158,11,0.35)',
                                }}>
                                  <Timer size={12} color="#d97706" />
                                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#d97706', lineHeight: 1 }}>
                                    {penalty}م
                                  </Typography>
                                </Box>
                              </Tooltip>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4 align-middle border-b border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-start print:border print:border-black print:px-2 print:py-1 print:text-xs print:text-center">
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            <PulsingChip status={row.status} mode={mode} lateMinutes={row.lateMinutes ?? 0} notes={row.notes} />
                            {isHrManager && (row.status === 'EARLY_LEAVE' || row.status === 'LATE_AND_EARLY_LEAVE') && !row.isEarlyLeaveApproved && row.checkOut && (
                              <Button 
                                size="small" 
                                variant="outlined" 
                                color="primary"
                                onClick={() => handleApproveEarlyLeave(row.id)}
                                sx={{ fontSize: '0.7rem', padding: '2px 8px', minWidth: 0, textTransform: 'none' }}
                                className="print:hidden"
                              >
                                پەسەندکردن و گۆڕین بۆ مۆڵەت
                              </Button>
                            )}
                          </Box>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

              {/* Pagination */}
              {filteredData.length > attPageSize && (() => {
                const totalPages = Math.ceil(filteredData.length / attPageSize);
                return (
                  <div className="print:hidden flex flex-wrap gap-4 items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-700">
                    <Typography variant="caption" color="text.secondary">
                      {(attPage - 1) * attPageSize + 1}–{Math.min(attPage * attPageSize, filteredData.length)} لە کۆی {filteredData.length}
                    </Typography>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={attPage === 1}
                        onClick={() => setAttPage(p => p - 1)}
                        className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        ›
                      </button>
                      
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                        <button
                          key={page}
                          type="button"
                          onClick={() => setAttPage(page)}
                          className={
                            page === attPage
                              ? "bg-blue-600 text-white shadow-sm rounded-md w-8 h-8 flex items-center justify-center text-sm font-medium"
                              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 rounded-md w-8 h-8 flex items-center justify-center text-sm font-medium transition-colors"
                          }
                        >
                          {page}
                        </button>
                      ))}

                      <button
                        type="button"
                        disabled={attPage >= totalPages}
                        onClick={() => setAttPage(p => p + 1)}
                        className="w-8 h-8 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        ‹
                      </button>
                    </div>
                  </div>
                );
              })()}
            </>
          )}
          </div>
        </div>
      </div>

    </Box>
  );
}

