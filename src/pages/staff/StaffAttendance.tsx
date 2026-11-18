import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Typography, Button, CircularProgress, Snackbar, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, Pagination, Chip
} from '@mui/material';
import {
  MapPin, LogIn, LogOut,
  History, Clock,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { attendanceApi, projectSitesApi } from '../../services/api';
import { useOfflineClock } from '../../hooks/useOfflineClock';
import { getAuthEpoch } from '../../services/syncService';
import { Users } from 'lucide-react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { getPositionWithFallback } from '../../utils/getPosition';
import { calculateDistance, HOSPITAL_LAT, HOSPITAL_LNG, MAX_DISTANCE_METERS } from '../../utils/geo';

export interface SecurityPluginInfo {
  checkMockLocation(): Promise<{ isMock: boolean }>;
}
const SecurityNative = registerPlugin<SecurityPluginInfo>('SecurityPlugin');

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
function fmtClockTime(dt: Date | null) {
  if (!dt) return '--:-- --';
  return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hour12: true }).format(dt);
}

/** Retrieve persisted duty start timestamp from localStorage */
function getStoredDutyStart(userId?: string): Date | null {
  try {
    const raw = (userId ? localStorage.getItem(`staff_duty_start_${userId}`) : null) || localStorage.getItem('staff_duty_start_time');
    if (raw) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) return d;
    }
  } catch {}
  return null;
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

function dbStatusToKu(status: string, hoursWorked?: number | null, notes?: string | null) {
  if (typeof notes === 'string' && notes.includes('Auto-checkout applied based on shift schedule')) {
    return 'بەسمەی کۆتایی نەکردووە';
  }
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

function dbStatusColor(status: string, hoursWorked?: number | null, notes?: string | null) {
  const green = { bg: 'rgba(220,252,231,0.8)', border: 'rgba(134,239,172,0.5)', text: '#059669' };
  const yellow = { bg: 'rgba(254,243,199,0.8)', border: 'rgba(253,230,138,0.5)', text: '#d97706' };
  const blue = { bg: 'rgba(224,242,254,0.8)', border: 'rgba(186,230,253,0.5)', text: '#0284c7' };
  const red = { bg: 'rgba(254,226,226,0.8)', border: 'rgba(252,165,165,0.5)', text: '#dc2626' };

  if (typeof notes === 'string' && notes.includes('Auto-checkout applied based on shift schedule')) {
    return yellow;
  }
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
  const [isClockedIn, setIsClockedIn]       = useState(() => !!getStoredDutyStart(user?.id));
  const [isOnBreak, setIsOnBreak]           = useState(false);
  const [clockInTime, setClockInTime]       = useState<Date | null>(() => getStoredDutyStart(user?.id));   // DB timestamp
  // Formatted HH:MM:SS string computed from clockInTime every second.
  // Using a derived string (not an accumulating counter) means the timer
  // always shows the correct duration even after a logout / app restart.
  const [elapsedText, setElapsedText]       = useState(() => {
    const init = getStoredDutyStart(user?.id);
    if (!init) return '00:00:00';
    const totalSecs = Math.max(0, Math.floor((Date.now() - init.getTime()) / 1000));
    const h = String(Math.floor(totalSecs / 3600)).padStart(2, '0');
    const m = String(Math.floor((totalSecs % 3600) / 60)).padStart(2, '0');
    const s = String(totalSecs % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  });
  const [attendanceId, setAttendanceId]     = useState<string | null>(null); // DB record id
  const [actionLoading, setActionLoading]   = useState(false);
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [recentLogs, setRecentLogs]         = useState<any[]>([]);
  const [logsLoading, setLogsLoading]       = useState(true);
  const [logPage, setLogPage]               = useState(1);
  const [projectSites, setProjectSites]     = useState<any[]>([]);
  const [gpsPromptOpen, setGpsPromptOpen]   = useState(false);
  // True while loadTodayRecord() is in flight — prevents a false "Clock In"
  // flash before the active-session API responds (unless we already have a cached session).
  const [isClockedInLoading, setIsClockedInLoading] = useState(() => !getStoredDutyStart(user?.id));
  // Live wall-clock that refreshes every second
  const [nowTime, setNowTime]               = useState(new Date());
  // GPS fetching state and live elapsed seconds timer
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [elapsedSeconds, setElapsedSeconds]         = useState(0);

  // Human-readable duration summary (e.g., 2 کاتژمێر و 15 خولەک)
  const durationSummary = useMemo(() => {
    if (!clockInTime) return '';
    const totalSecs = Math.max(0, Math.floor((nowTime.getTime() - clockInTime.getTime()) / 1000));
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    if (h > 0) {
      return `${h} کاتژمێر و ${m} خولەک`;
    }
    return `${m} خولەک`;
  }, [nowTime, clockInTime]);



  // ── Toast ─────────────────────────────────────────────────
  const [showToast, setShowToast]           = useState(false);
  const [toastMsg, setToastMsg]             = useState('');
  const [toastSev, setToastSev]             = useState<'success' | 'error' | 'warning'>('success');

  // ── Dialogs ───────────────────────────────────────────────
  const [confirmClockOutOpen, setConfirmClockOutOpen] = useState(false);
  const { clockIn: offlineClockIn, clockOut: offlineClockOut, pause: offlinePause, resume: offlineResume } = useOfflineClock();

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
  const toast = (msg: string, sev: 'success' | 'error' | 'warning' = 'success') => {
    setToastMsg(msg); setToastSev(sev); setShowToast(true);
  };

  // ── 1. Load attendance record on mount and sync on focus/interval ────────────
  useEffect(() => {
    loadTodayRecord();
    loadHistory();
    loadSites();
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;

    // Periodically verify session status every 30 seconds
    const interval = setInterval(() => {
      loadTodayRecord();
    }, 30000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        loadTodayRecord();
        loadHistory();
      }
    };
    document.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.removeEventListener('focus', onFocusOrVisible);
    };
  }, [user?.id]);

  const loadSites = async () => {
    try {
      const data = await projectSitesApi.getAll();
      if (Array.isArray(data)) setProjectSites(data);
    } catch (e) {
      console.error('Failed to load project sites', e);
    }
  };

  const loadTodayRecord = async () => {
    if (!user?.id) return;
    if (!getStoredDutyStart(user.id)) {
      setIsClockedInLoading(true);
    }
    try {
      // Use the lightweight active-session endpoint instead of the heavy
      // paginated getAll — faster and returns exactly what we need.
      const { record } = await attendanceApi.getActiveSession(user.id);
      if (record && record.checkIn && !record.checkOut) {
        setAttendanceId(record.id);
        setIsClockedIn(true);
        const serverStart = new Date(record.checkIn);
        setClockInTime(serverStart);
        try {
          localStorage.setItem(`staff_duty_start_${user.id}`, serverStart.toISOString());
          localStorage.setItem('staff_duty_start_time', serverStart.toISOString());
        } catch {}
        const activeBreak = record.breaks?.find((b) => !b.endTime);
        setIsOnBreak(!!activeBreak);
      } else {
        // Only clear if confirmed no active session AND user is online
        if (navigator.onLine) {
          try {
            localStorage.removeItem(`staff_duty_start_${user.id}`);
            localStorage.removeItem('staff_duty_start_time');
          } catch {}
          setAttendanceId(null);
          setIsClockedIn(false);
          setClockInTime(null);
          setIsOnBreak(false);
          setElapsedText('00:00:00');
        }
      }
    } catch (e) {
      console.error('Failed to load active session', e);
      // On error, keep cached localStorage state so duty timer continues uninterrupted!
    } finally {
      setIsClockedInLoading(false);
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

  // ── 2. Elapsed timer — always derived from the DB clockInTime ────────────
  // By computing Date.now() - clockInTime on every tick (rather than
  // incrementing a counter), the display stays correct after any logout,
  // app restart, or navigation because clockInTime is restored from the
  // server on every mount via getActiveSession.
  useEffect(() => {
    if (!clockInTime) {
      setElapsedText('00:00:00');
      return;
    }
    const fmt = (origin: Date): string => {
      const totalSecs = Math.max(0, Math.floor((Date.now() - origin.getTime()) / 1000));
      // If timer exceeds 12 hours, trigger server verification to check if auto-closed
      if (totalSecs >= 43200 && totalSecs % 60 === 0) {
        loadTodayRecord();
      }
      const h = String(Math.floor(totalSecs / 3600)).padStart(2, '0');
      const m = String(Math.floor((totalSecs % 3600) / 60)).padStart(2, '0');
      const s = String(totalSecs % 60).padStart(2, '0');
      return `${h}:${m}:${s}`;
    };
    // Fire immediately so there's no 1-second blank on mount.
    setElapsedText(fmt(clockInTime));
    const id = setInterval(() => setElapsedText(fmt(clockInTime)), 1000);
    return () => clearInterval(id);
  }, [clockInTime]);

  // ── Live wall-clock ────────────────────────────────────────
  useEffect(() => {
    const id = setInterval(() => setNowTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // ── Live timer while fetching GPS location ─────────────────
  useEffect(() => {
    let interval: any = null;
    if (isFetchingLocation) {
      interval = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      setElapsedSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isFetchingLocation]);

  const formatTimer = (totalSeconds: number) => {
    const m = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const s = String(totalSeconds % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  // ── Geofence validation helper ────────────────────────────
  const checkGeofence = async (
    userLat: number,
    userLng: number
  ): Promise<{ allowed: boolean; distance: number; radius: number }> => {
    let sites = projectSites;
    if (!sites || sites.length === 0) {
      try {
        const fetched = await projectSitesApi.getAll();
        if (Array.isArray(fetched) && fetched.length > 0) {
          sites = fetched;
          setProjectSites(fetched);
        }
      } catch (err) {
        console.error('Failed to fetch project sites:', err);
      }
    }

    // 1. Assigned site on user object
    const assignedSite = (user as any)?.projectSite || (user as any)?.site;
    if (assignedSite && assignedSite.latitude != null && assignedSite.longitude != null) {
      const radius = Number(assignedSite.radius) || MAX_DISTANCE_METERS;
      const distance = calculateDistance(userLat, userLng, Number(assignedSite.latitude), Number(assignedSite.longitude));
      return { allowed: distance <= radius, distance, radius };
    }

    // 2. Assigned site by projectSiteId
    if ((user as any)?.projectSiteId && sites && sites.length > 0) {
      const matched = sites.find((s: any) => s.id === (user as any).projectSiteId);
      if (matched && matched.latitude != null && matched.longitude != null) {
        const radius = Number(matched.radius) || MAX_DISTANCE_METERS;
        const distance = calculateDistance(userLat, userLng, Number(matched.latitude), Number(matched.longitude));
        return { allowed: distance <= radius, distance, radius };
      }
    }

    // 3. Match against all active project sites
    if (sites && sites.length > 0) {
      let minDistance = Infinity;
      let minRadius = MAX_DISTANCE_METERS;
      for (const site of sites) {
        const rad = Number(site.radius) || MAX_DISTANCE_METERS;
        const dist = calculateDistance(userLat, userLng, Number(site.latitude), Number(site.longitude));
        if (dist < minDistance) {
          minDistance = dist;
          minRadius = rad;
        }
        if (dist <= rad) {
          return { allowed: true, distance: dist, radius: rad };
        }
      }
      return { allowed: false, distance: minDistance, radius: minRadius };
    }

    // 4. Default fallback hospital site
    const defaultDist = calculateDistance(userLat, userLng, HOSPITAL_LAT, HOSPITAL_LNG);
    return {
      allowed: defaultDist <= MAX_DISTANCE_METERS,
      distance: defaultDist,
      radius: MAX_DISTANCE_METERS,
    };
  };

  // ── 5. Clock In / Out ─────────────────────────────────────
  const handleClockIn = async () => {
    if (!user?.id) return;
    
    const epochAtStart = getAuthEpoch();
    setActionLoading(true);
    setIsFetchingLocation(true);

    try {
      // Use high-accuracy → low-accuracy fallback so desktop GPS timeouts
      // don't hard-block staff clock-in when WiFi/IP location is available.
      const position = await getPositionWithFallback();
      const coordsObj = {
        latitude: position.latitude,
        longitude: position.longitude,
        accuracy: position.accuracy ?? 0,
      };
      const coordsWrapper = { coords: coordsObj };
      
      if (Capacitor.isNativePlatform()) {
        const security = await SecurityNative.checkMockLocation();
        if (security.isMock) {
          toast('بەداخەوە، بەکارهێنانی Fake GPS قەدەغەیە! (Spoofing Detected)', 'error');
          setActionLoading(false);
          return;
        }
      }
      
      const lat = coordsWrapper.coords.latitude;
      const lng = coordsWrapper.coords.longitude;
      
      setGeoCoords({ lat, lng });

      // Enforce Geofence: verify distance between user coordinates and site coordinates
      const geofence = await checkGeofence(lat, lng);
      if (!geofence.allowed) {
        const errorMsg = 'تۆ لە دەرەوەی بازنەی کارکردنی، ناتوانیت ئامادەبوون تۆمار بکەن';
        toast(errorMsg, 'error');
        setActionLoading(false);
        return;
      }

      // 2. Execute Clock-in
      if (getAuthEpoch() !== epochAtStart) {
        toast('تۆمارکردن بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
        setActionLoading(false);
        return;
      }
      
      const clockResult = await offlineClockIn({
        latitude: lat,
        longitude: lng,
        shiftType: 'DAY', // Default value, backend will override via resolveTemplateWindow
      });
      
      const dutyStart = clockResult.record?.checkIn ? new Date(clockResult.record.checkIn) : new Date();
      setClockInTime(dutyStart);
      setIsClockedIn(true);
      try {
        const iso = dutyStart.toISOString();
        if (user?.id) localStorage.setItem(`staff_duty_start_${user.id}`, iso);
        localStorage.setItem('staff_duty_start_time', iso);
      } catch (err) {
        console.error('Failed to save duty start in localStorage', err);
      }

      if (clockResult.status === 'queued') {
        toast(clockResult.message, 'success');
      } else {
        const rec = clockResult.record;
        if (rec?.id) setAttendanceId(rec.id);
        toast(t('attendanceLogged'), 'success');
        loadHistory();
      }
    } catch (err: any) {
      const errorMsg = err?.message || 'تۆمارکردن سەرکەوتوو نەبوو';
      if (errorMsg.toLowerCase().includes('permission denied') || errorMsg.toLowerCase().includes('denied')) {
        toast('پێویستە ڕێگە بە شوێنگە (Location) بدەیت بۆ ئەوەی بتوانیت دەوام دەستپێبکەیت.', 'error');
      } else if (errorMsg.toLowerCase().includes('timeout') || errorMsg.toLowerCase().includes('time out')) {
        toast('کاتی وەرگرتنی شوێنگە بەسەرچوو، تکایە دڵنیابە لە هەبوونی ئینتەرنێت و دووبارە هەوڵبدەرەوە.', 'error');
      } else if (errorMsg.toLowerCase().includes('location') || errorMsg.toLowerCase().includes('gps')) {
        toast('هەڵە لە وەرگرتنی شوێنگەی GPS، تکایە دووبارە هەوڵبدەرەوە.', 'error');
      } else {
        if (errorMsg === 'تۆ لە دەرەوەی مەوقیعی پڕۆژەکەیت') {
          toast(errorMsg, 'warning');
        } else {
          toast(errorMsg, 'error');
        }
      }
    } finally {
      setIsFetchingLocation(false);
      setActionLoading(false);
    }
  };

  const handleClockOut = async () => {
    if (!user?.id) return;
    setActionLoading(true);
    setIsFetchingLocation(true);
    setConfirmClockOutOpen(false);

    const epochAtStart = getAuthEpoch();

    try {
      // Use high-accuracy → low-accuracy fallback for clock-out too.
      const { coords } = await (async () => {
        const p = await getPositionWithFallback();
        return { coords: { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy ?? 0 } };
      })();
      
      if (Capacitor.isNativePlatform()) {
        const security = await SecurityNative.checkMockLocation();
        if (security.isMock) {
          toast('بەداخەوە، بەکارهێنانی Fake GPS قەدەغەیە! (Spoofing Detected)', 'error');
          setActionLoading(false);
          return;
        }
      }

      const lat = coords.latitude;
      const lng = coords.longitude;

      // Enforce Geofence: verify distance between user coordinates and site coordinates
      const geofence = await checkGeofence(lat, lng);
      if (!geofence.allowed) {
        const errorMsg = 'تۆ لە دەرەوەی بازنەی کارکردنی، ناتوانیت ئامادەبوون تۆمار بکەن';
        toast(errorMsg, 'error');
        setActionLoading(false);
        return;
      }

      if (getAuthEpoch() !== epochAtStart) {
        toast('تۆمارکردن بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
        setActionLoading(false);
        return;
      }
      const result = await offlineClockOut({
        latitude:  coords.latitude,
        longitude: coords.longitude,
      });
      try {
        if (user?.id) localStorage.removeItem(`staff_duty_start_${user.id}`);
        localStorage.removeItem('staff_duty_start_time');
      } catch {}
      setIsClockedIn(false);
      setClockInTime(null);
      setAttendanceId(null);
      setIsOnBreak(false);
      setElapsedText('00:00:00');
      toast(
        result.status === 'queued'
          ? result.message
          : 'شیفتەکەت تۆمار کرا — کۆتایی هاتووە',
        'success',
      );
      if (result.status === 'synced') loadHistory();
    } catch (e: any) {
      const msg = e?.message || '';
      // If server reports the shift was already closed or no active record, clean up local state
      if (
        msg.toLowerCase().includes('already') ||
        msg.toLowerCase().includes('no active') ||
        msg.toLowerCase().includes('no clock-in')
      ) {
        try {
          if (user?.id) localStorage.removeItem(`staff_duty_start_${user.id}`);
          localStorage.removeItem('staff_duty_start_time');
        } catch {}
        setIsClockedIn(false);
        setClockInTime(null);
        setAttendanceId(null);
        setIsOnBreak(false);
        setElapsedText('00:00:00');
        toast('شیفتەکە پێشتر داخراوە', 'info');
        loadHistory();
      } else if (msg.toLowerCase().includes('location') || msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('timeout')) {
        toast('شوێنگەی GPS نەدۆزرایەوە.', 'error');
      } else {
        toast(msg || 'Clock-out failed', 'error');
      }
    } finally {
      setIsFetchingLocation(false);
      setActionLoading(false);
    }
  };

  const performClockIn = handleClockIn;
  const performClockOut = handleClockOut;

  const handleClockAction = () => {
    if (isClockedIn) setConfirmClockOutOpen(true);
    else handleClockIn();
  };

  const handlePauseToggle = () => {
    if (isOnBreak) performResume();
    else performPause();
  };

  const performPause = async () => {
    if (!user?.id) return;

    const epochAtStart = getAuthEpoch();
    setActionLoading(true);
    setGpsPromptOpen(true);

    try {
      const { coords } = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true, timeout: 15_000, maximumAge: 0
      });
      
      if (Capacitor.isNativePlatform()) {
        const security = await SecurityNative.checkMockLocation();
        if (security.isMock) {
          toast('بەداخەوە، بەکارهێنانی Fake GPS قەدەغەیە! (Spoofing Detected)', 'error');
          setActionLoading(false);
          setGpsPromptOpen(false);
          return;
        }
      }

      if (getAuthEpoch() !== epochAtStart) {
        toast('بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
        setActionLoading(false);
        setGpsPromptOpen(false);
        return;
      }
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
      if (err?.message?.toLowerCase().includes('location') || err?.message?.toLowerCase().includes('denied') || err?.message?.toLowerCase().includes('timeout')) {
        toast('Failed to get GPS location.', 'error');
      } else {
        toast(err?.message || err?.rawMessage || 'Failed to start break', 'error');
      }
    } finally {
      setActionLoading(false);
      setGpsPromptOpen(false);
    }
  };

  const performResume = async () => {
    if (!user?.id) return;

    const epochAtStart = getAuthEpoch();
    setActionLoading(true);
    setGpsPromptOpen(true);

    try {
      const { coords } = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true, timeout: 15_000, maximumAge: 0
      });
      
      if (Capacitor.isNativePlatform()) {
        const security = await SecurityNative.checkMockLocation();
        if (security.isMock) {
          toast('بەداخەوە، بەکارهێنانی Fake GPS قەدەغەیە! (Spoofing Detected)', 'error');
          setActionLoading(false);
          setGpsPromptOpen(false);
          return;
        }
      }

      if (getAuthEpoch() !== epochAtStart) {
        toast('بەتاڵ کرا — داخلبوون نوێ کراوەتەوە.', 'error');
        setActionLoading(false);
        setGpsPromptOpen(false);
        return;
      }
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
      if (err?.message?.toLowerCase().includes('location') || err?.message?.toLowerCase().includes('denied') || err?.message?.toLowerCase().includes('timeout')) {
        toast('Failed to get GPS location.', 'error');
      } else {
        toast(err?.message || err?.rawMessage || 'Failed to resume shift', 'error');
      }
    } finally {
      setActionLoading(false);
      setGpsPromptOpen(false);
    }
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

          {/* ═══════════════════════════════════════════════════════
               DRIBBBLE-STYLE FLOATING CLOCK CARD
          ══════════════════════════════════════════════════════ */}
          <Box
            sx={{
              background: '#ffffff',
              borderRadius: '28px',
              boxShadow: '0 20px 60px rgba(0,0,0,0.10), 0 4px 16px rgba(0,0,0,0.06)',
              p: { xs: 3, sm: 4 },
              mb: 3,
              textAlign: 'center',
              position: 'relative',
              overflow: 'hidden',
              '&::before': {
                content: '""',
                position: 'absolute',
                top: -60, left: -60,
                width: 180, height: 180,
                borderRadius: '50%',
                background: isClockedIn
                  ? 'radial-gradient(circle, rgba(16,185,129,0.08) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(14,165,233,0.06) 0%, transparent 70%)',
                pointerEvents: 'none',
              },
              '&::after': {
                content: '""',
                position: 'absolute',
                bottom: -40, right: -40,
                width: 140, height: 140,
                borderRadius: '50%',
                background: isClockedIn
                  ? 'radial-gradient(circle, rgba(14,165,233,0.06) 0%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(16,185,129,0.05) 0%, transparent 70%)',
                pointerEvents: 'none',
              },
            }}
          >
            {/* ── Large Live Wall Clock ── */}
            <Typography
              sx={{
                fontSize: { xs: '3.2rem', sm: '3.8rem' },
                fontWeight: 900,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
                lineHeight: 1,
                mb: 0.5,
                background: isOnBreak
                  ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                  : isClockedIn
                  ? 'linear-gradient(135deg, #10b981 0%, #0284c7 100%)'
                  : 'linear-gradient(135deg, #1e293b 0%, #475569 100%)',
                backgroundClip: 'text',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
              }}
            >
              {new Intl.DateTimeFormat('en-US', {
                timeZone: 'Asia/Baghdad',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
              }).format(nowTime)}
            </Typography>

            {/* ── Day & Date ── */}
            <Typography
              variant="body2"
              sx={{ color: '#94a3b8', fontWeight: 600, fontSize: 13, mb: 2.5 }}
            >
              {new Intl.DateTimeFormat('en-US', {
                timeZone: 'Asia/Baghdad',
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              }).format(nowTime)}
            </Typography>

            {/* ── Friday warning ── */}
            {new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Baghdad', weekday: 'short' }).format(nowTime) === 'Fri' && (
              <Typography variant="caption" sx={{ color: '#d97706', fontWeight: 700, fontSize: 11, display: 'block', mb: 1.5 }}>
                ئەمڕۆ هەینییە — پشووی هەفتانە. دەوامی ئەمڕۆ وەک زیادەکات تۆمار دەکرێت.
              </Typography>
            )}

            {/* ── Status Pill ── */}
            <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
              <Chip
                icon={
                  <MapPin
                    size={13}
                    color={isOnBreak ? '#92400e' : isClockedIn ? '#065f46' : '#065f46'}
                    style={{ marginLeft: 6 }}
                  />
                }
                label={
                  isOnBreak
                    ? '⏸ پشوو'
                    : isClockedIn
                    ? '● شیفت بەردەوامە'
                    : 'ئامادەیە بۆ تۆمارکردن'
                }
                sx={{
                  bgcolor: isOnBreak
                    ? 'rgba(254,243,199,0.9)'
                    : isClockedIn
                    ? 'rgba(209,250,229,0.9)'
                    : 'rgba(209,250,229,0.9)',
                  color: isOnBreak ? '#92400e' : '#065f46',
                  fontWeight: 700,
                  fontSize: 12,
                  border: isOnBreak
                    ? '1px solid rgba(253,230,138,0.8)'
                    : '1px solid rgba(110,231,183,0.6)',
                  borderRadius: '99px',
                  height: 30,
                  '& .MuiChip-label': { px: 1.5 },
                }}
              />
            </Box>

            {/* ── Elapsed shift timer (shown only when clocked in) ── */}
            {isClockedIn && (
              <Typography
                variant="caption"
                sx={{ color: '#64748b', fontWeight: 700, fontSize: 12, display: 'block', mb: 0.5 }}
              >
                {isOnBreak ? 'مدەتی پشوو:' : 'کاتی شیفت:'} {elapsedText}
              </Typography>
            )}

            {/* Clock-in timestamp badge */}
            {clockInTime && (
              <Typography variant="caption" sx={{ color: '#10b981', fontWeight: 700, fontSize: 11, display: 'block', mb: 2.5 }}>
                دەستپێکردن: {fmtClockTime(clockInTime)}
              </Typography>
            )}

            {/* ── Circular Clock-In/Out Button ── */}
            <Box sx={{ display: 'flex', justifyContent: 'center', mb: isClockedIn ? 2 : 0 }}>
              <motion.div
                whileHover={{ scale: (actionLoading || isClockedInLoading) ? 1 : 1.05 }}
                whileTap={{ scale: (actionLoading || isClockedInLoading) ? 1 : 0.96 }}
                animate={!isClockedIn && !actionLoading && !isClockedInLoading ? { scale: [1, 1.03, 1] } : { scale: 1 }}
                transition={!isClockedIn && !actionLoading && !isClockedInLoading
                  ? { repeat: Infinity, duration: 2.2, ease: 'easeInOut' }
                  : { type: 'spring', stiffness: 300 }}
              >
                <Box
                  component="button"
                  disabled={actionLoading || isClockedInLoading}
                  onClick={handleClockAction}
                  className={isFetchingLocation ? '!bg-red-600 !hover:bg-red-700 !text-white !border-red-600' : ''}
                  sx={{
                    width: 180, height: 180,
                    borderRadius: '50%',
                    border: isFetchingLocation
                      ? '3px solid #dc2626'
                      : isClockedIn
                      ? '3px dashed rgba(239,68,68,0.45)'
                      : '3px dashed rgba(16,185,129,0.5)',
                    background: isFetchingLocation
                      ? '#dc2626'
                      : isClockedInLoading
                      ? 'rgba(203,213,225,0.5)'
                      : isClockedIn
                      ? 'linear-gradient(145deg, #ef4444 0%, #dc2626 100%)'
                      : 'linear-gradient(145deg, #10b981 0%, #0284c7 100%)',
                    boxShadow: isFetchingLocation
                      ? '0 12px 40px rgba(220,38,38,0.45), 0 4px 12px rgba(220,38,38,0.25)'
                      : isClockedIn
                      ? '0 12px 40px rgba(239,68,68,0.35), 0 4px 12px rgba(239,68,68,0.2)'
                      : '0 12px 40px rgba(16,185,129,0.35), 0 4px 12px rgba(16,185,129,0.2)',
                    cursor: (actionLoading || isClockedInLoading) ? 'not-allowed' : 'pointer',
                    display: 'flex', flexDirection: 'column',
                    alignItems: 'center', justifyContent: 'center', gap: 1,
                    color: '#ffffff',
                    transition: 'all 0.25s cubic-bezier(0.4,0,0.2,1)',
                    outline: 'none',
                    padding: 0,
                    '&:disabled': {
                      background: isFetchingLocation ? '#dc2626' : 'rgba(203,213,225,0.6)',
                      boxShadow: isFetchingLocation ? '0 12px 40px rgba(220,38,38,0.4)' : 'none',
                      border: isFetchingLocation ? '3px solid #dc2626' : '3px dashed rgba(148,163,184,0.4)',
                      color: '#ffffff',
                    },
                    ...(!isClockedIn && !actionLoading && !isClockedInLoading && !isFetchingLocation ? {
                      '@keyframes ringPulse': {
                        '0%':   { boxShadow: '0 12px 40px rgba(16,185,129,0.35), 0 0 0 0 rgba(16,185,129,0.45)' },
                        '60%':  { boxShadow: '0 12px 40px rgba(16,185,129,0.35), 0 0 0 22px rgba(16,185,129,0)' },
                        '100%': { boxShadow: '0 12px 40px rgba(16,185,129,0.35), 0 0 0 0 rgba(16,185,129,0)' },
                      },
                      animation: 'ringPulse 2.4s ease-out infinite',
                    } : {}),
                  }}
                >
                  {isFetchingLocation ? (
                    <>
                      <CircularProgress size={28} sx={{ color: 'white', mb: 0.5 }} />
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.8, px: 1 }}>
                        <Typography sx={{ fontWeight: 800, fontSize: 13, lineHeight: 1.2, color: 'white', textAlign: 'center' }}>
                          {isClockedIn ? t('clockOut') : 'GPS Check-In'}
                        </Typography>
                        <Typography
                          component="span"
                          sx={{
                            fontWeight: 900,
                            fontSize: 13,
                            color: 'white',
                            bgcolor: 'rgba(0, 0, 0, 0.25)',
                            px: 0.8,
                            py: 0.2,
                            borderRadius: '6px',
                            fontVariantNumeric: 'tabular-nums',
                            letterSpacing: '0.5px',
                          }}
                        >
                          {formatTimer(elapsedSeconds)}
                        </Typography>
                      </Box>
                    </>
                  ) : (actionLoading || isClockedInLoading) ? (
                    <CircularProgress size={32} sx={{ color: 'white' }} />
                  ) : isClockedIn ? (
                    <>
                      <Box sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 0.6,
                        bgcolor: 'rgba(0,0,0,0.25)',
                        px: 1.5,
                        py: 0.35,
                        borderRadius: '10px',
                        mb: 0.5,
                        direction: 'ltr',
                        unicodeBidi: 'isolate'
                      }}>
                        <Clock size={13} color="#ffffff" />
                        <Typography sx={{
                          fontFamily: 'monospace, sans-serif',
                          fontWeight: 800,
                          fontSize: 13,
                          color: '#ffffff',
                          letterSpacing: '0.8px'
                        }}>
                          {elapsedText}
                        </Typography>
                      </Box>
                      <LogOut size={26} />
                      <Typography sx={{ fontWeight: 800, fontSize: 13, lineHeight: 1, color: 'white' }}>
                        {t('clockOut')}
                      </Typography>
                    </>
                  ) : (
                    <>
                      <LogIn size={30} />
                      <Typography sx={{ fontWeight: 800, fontSize: 13, lineHeight: 1.2, color: 'white', textAlign: 'center', px: 1 }}>
                        GPS Check-In
                      </Typography>
                    </>
                  )}
                </Box>
              </motion.div>
            </Box>

            {/* ── Prominent Live Duty Timer Card (Right Below the Button) ── */}
            {isClockedIn && (
              <Box
                sx={{
                  mt: 2.5,
                  mb: 2,
                  width: '100%',
                  maxWidth: 380,
                  mx: 'auto',
                  p: 2.5,
                  borderRadius: '20px',
                  background: isOnBreak
                    ? 'linear-gradient(135deg, rgba(254,243,199,0.95) 0%, rgba(253,230,138,0.7) 100%)'
                    : 'linear-gradient(135deg, rgba(236,253,245,0.95) 0%, rgba(209,250,229,0.7) 100%)',
                  border: isOnBreak
                    ? '1.5px solid rgba(245,158,11,0.4)'
                    : '1.5px solid rgba(16,185,129,0.4)',
                  boxShadow: isOnBreak
                    ? '0 10px 30px rgba(245,158,11,0.12)'
                    : '0 10px 30px rgba(16,185,129,0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                }}
              >
                {/* Active Indicator & Status Label */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                  <Box
                    sx={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      bgcolor: isOnBreak ? '#d97706' : '#10b981',
                      boxShadow: isOnBreak ? '0 0 10px #d97706' : '0 0 10px #10b981',
                      animation: 'pulseLive 1.8s infinite',
                      '@keyframes pulseLive': {
                        '0%, 100%': { transform: 'scale(1)', opacity: 1 },
                        '50%': { transform: 'scale(1.3)', opacity: 0.5 },
                      },
                    }}
                  />
                  <Typography
                    sx={{
                      fontWeight: 800,
                      fontSize: 13,
                      color: isOnBreak ? '#92400e' : '#065f46',
                      letterSpacing: '0.2px',
                    }}
                  >
                    {isOnBreak ? 'کاتی پشووی بەردەوام (On Break)' : 'ماوەی ئامادەبوون لەسەر کار (Live On Duty)'}
                  </Typography>
                </Box>

                {/* Main Large Digital Counter: HH:MM:SS */}
                <Typography
                  sx={{
                    fontFamily: '"SF Pro Display", "Roboto Mono", "Courier New", monospace',
                    fontWeight: 900,
                    fontSize: { xs: 36, sm: 42 },
                    lineHeight: 1.1,
                    color: isOnBreak ? '#b45309' : '#047857',
                    fontVariantNumeric: 'tabular-nums',
                    letterSpacing: '2px',
                    direction: 'ltr',
                    unicodeBidi: 'isolate',
                    my: 0.5,
                  }}
                >
                  {elapsedText}
                </Typography>

                {/* Duration summary & Start timestamp */}
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexWrap: 'wrap',
                    gap: 1.5,
                    mt: 1,
                    pt: 1,
                    borderTop: isOnBreak
                      ? '1px dashed rgba(217,119,6,0.25)'
                      : '1px dashed rgba(16,185,129,0.25)',
                    width: '100%',
                  }}
                >
                  {clockInTime && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <Clock size={13} color={isOnBreak ? '#b45309' : '#047857'} />
                      <Typography
                        variant="caption"
                        sx={{
                          color: isOnBreak ? '#92400e' : '#065f46',
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        دەستپێکردن: {fmtClockTime(clockInTime)}
                      </Typography>
                    </Box>
                  )}
                  {durationSummary && (
                    <Chip
                      size="small"
                      label={durationSummary}
                      sx={{
                        height: 22,
                        fontSize: 11,
                        fontWeight: 700,
                        bgcolor: isOnBreak ? 'rgba(245,158,11,0.2)' : 'rgba(16,185,129,0.2)',
                        color: isOnBreak ? '#92400e' : '#047857',
                        borderRadius: '6px',
                      }}
                    />
                  )}
                </Box>
              </Box>
            )}

            {/* ── Pause / Break button (inside card, only when clocked in) ── */}
            {isClockedIn && (
              <Button
                fullWidth
                disabled={actionLoading}
                onClick={handlePauseToggle}
                sx={{
                  py: 1.6, borderRadius: '14px', fontWeight: 800, fontSize: 14,
                  textTransform: 'none',
                  color: isOnBreak ? '#fff' : '#d97706',
                  border: isOnBreak ? 'none' : '1px solid rgba(217,119,6,0.3)',
                  background: isOnBreak
                    ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
                    : 'rgba(254,243,199,0.6)',
                  transition: 'all 0.2s',
                  '&:hover': { background: isOnBreak ? '#059669' : 'rgba(253,230,138,0.8)' },
                  '&.Mui-disabled': { color: '#94a3b8', background: 'rgba(203,213,225,0.5)' },
                }}
              >
                {actionLoading
                  ? <CircularProgress size={20} />
                  : isOnBreak ? '▶ Resume Shift' : '⏸ Pause / Break'}
              </Button>
            )}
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
            const colors = dbStatusColor(log.status, log.hoursWorked, log.notes);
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
                <Box sx={{ px: 1.2, py: 0.4, borderRadius: 99, bgcolor: colors.bg, border: `1px solid ${colors.border}` }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, fontSize: 10, color: colors.text }}>
                    {dbStatusToKu(log.status, log.hoursWorked, log.notes)}
                  </Typography>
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

      {/* ── Clock Out Confirmation ────────────────────────────── */}
      <Dialog open={confirmClockOutOpen} onClose={() => setConfirmClockOutOpen(false)} PaperProps={{ sx: { borderRadius: 4, p: 1 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>{t('confirmClockOutTitle')}</DialogTitle>
        <DialogContent>
          <Typography variant="body1" color="text.secondary">
            {t('confirmClockOutMsg')}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setConfirmClockOutOpen(false)} variant="outlined" sx={{ borderRadius: 2, fontWeight: 600 }}>
            {t('cancel')}
          </Button>
          <Button onClick={handleClockOut} variant="contained" color="error" sx={{ borderRadius: 2, fontWeight: 700 }}>
            {t('confirmClockOut')}
          </Button>
        </DialogActions>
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
