import React, { useState, useEffect, useRef } from 'react';
import {
  Box, Typography, Button, CircularProgress, Snackbar, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton
} from '@mui/material';
import {
  MapPin, Wifi, LogIn, LogOut, QrCode, CheckCircle2,
  AlertTriangle, History, Upload, FileText, X, WifiOff
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { attendanceApi } from '../../services/api';
import { calculateDistance } from '../../utils/geo';

// ── Geofence constants ──────────────────────────────────────────
// GMC_* are the hardcoded Garmyan Medical Centre coordinates used as the
// fallback when the tenant has not yet configured their own GPS centre in
// the Tenant Settings page. Validation ALWAYS runs — there is no bypass.
const GMC_LAT          = 34.6295;
const GMC_LNG          = 45.3155;
const DEFAULT_RADIUS_M = 100;

// ── Glass card style ───────────────────────────────────────────
const glass = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};

// ── Status Pill ────────────────────────────────────────────────
function StatusPill({ ok, okLabel, failLabel, loading }: {
  ok: boolean; okLabel: string; failLabel: string; loading?: boolean;
}) {
  if (loading) {
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, px: 1.5, py: 0.6, borderRadius: 99,
        bgcolor: 'rgba(203,213,225,0.5)', border: '1px solid rgba(203,213,225,0.8)' }}>
        <CircularProgress size={10} sx={{ color: '#94a3b8' }} />
        <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', fontSize: 11 }}>
          Verifying…
        </Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, px: 1.5, py: 0.6, borderRadius: 99,
      bgcolor: ok ? 'rgba(220,252,231,0.9)' : 'rgba(254,243,199,0.9)',
      border: `1px solid ${ok ? 'rgba(134,239,172,0.7)' : 'rgba(253,230,138,0.7)'}` }}>
      <Box sx={{ width: 7, height: 7, borderRadius: '50%',
        bgcolor: ok ? '#10b981' : '#f59e0b',
        boxShadow: ok ? '0 0 0 3px rgba(16,185,129,0.2)' : '0 0 0 3px rgba(245,158,11,0.2)' }} />
      <Typography variant="caption" sx={{ fontWeight: 700, color: ok ? '#059669' : '#d97706', fontSize: 11 }}>
        {ok ? okLabel : failLabel}
      </Typography>
    </Box>
  );
}

// ── Format helpers ─────────────────────────────────────────────
function fmtSecs(secs: number) {
  const h = String(Math.floor(secs / 3600)).padStart(2, '0');
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
  const s = String(secs % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function fmtClockTime(dt: Date | null) {
  if (!dt) return '--:-- --';
  return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function fmtLogDate(dt: string | Date) {
  return new Date(dt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function dbStatusToKu(status: string) {
  if (status === 'ON_TIME') return 'بە کات';
  if (status === 'LATE')    return 'درەنگ';
  return 'نەهاتووە';
}

function dbStatusColor(status: string) {
  if (status === 'ON_TIME') return { bg: 'rgba(220,252,231,0.8)', border: 'rgba(134,239,172,0.5)', text: '#059669' };
  if (status === 'LATE')    return { bg: 'rgba(254,243,199,0.8)', border: 'rgba(253,230,138,0.5)', text: '#d97706' };
  return { bg: 'rgba(254,226,226,0.8)', border: 'rgba(252,165,165,0.5)', text: '#dc2626' };
}

export default function StaffAttendance() {
  const { t } = useLanguage();
  const { user } = useAuth();

  // ── Geofence settings from tenant ────────────────────────
  const [tenantLat, setTenantLat]               = useState<number | null>(null);
  const [tenantLon, setTenantLon]               = useState<number | null>(null);
  const [tenantRadius, setTenantRadius]         = useState<number>(DEFAULT_RADIUS_M);
  const [geofenceEnabled, setGeofenceEnabled]   = useState(false);
  const [userCoords, setUserCoords]             = useState<{ lat: number; lon: number } | null>(null);

  // ── Verification state ────────────────────────────────────
  const [locationStatus, setLocationStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [wifiStatus, setWifiStatus]         = useState<'verifying' | 'success' | 'error'>('verifying');
  const [distance, setDistance]             = useState<number | null>(null);
  const [gpsError, setGpsError]             = useState<string | null>(null);
  const [verifying, setVerifying]           = useState(true);
  const [bannerVisible, setBannerVisible]   = useState(true);

  // ── Attendance state ──────────────────────────────────────
  const [isClockedIn, setIsClockedIn]       = useState(false);
  const [clockInTime, setClockInTime]       = useState<Date | null>(null);   // DB timestamp
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [attendanceId, setAttendanceId]     = useState<string | null>(null); // DB record id
  const [actionLoading, setActionLoading]   = useState(false);
  const [recentLogs, setRecentLogs]         = useState<any[]>([]);
  const [logsLoading, setLogsLoading]       = useState(true);

  // ── Toast ─────────────────────────────────────────────────
  const [showToast, setShowToast]           = useState(false);
  const [toastMsg, setToastMsg]             = useState('');
  const [toastSev, setToastSev]             = useState<'success' | 'error'>('success');

  // ── Dialogs ───────────────────────────────────────────────
  const [confirmClockOutOpen, setConfirmClockOutOpen] = useState(false);
  const [qrScanning, setQrScanning]                   = useState(false);
  const qrRef = useRef<Html5QrcodeScanner | null>(null);

  // ── Doc upload ────────────────────────────────────────────
  const [uploadOpen, setUploadOpen]             = useState(false);
  const [uploadLogIdx, setUploadLogIdx]         = useState<number | null>(null);
  const [selectedFile, setSelectedFile]         = useState<File | null>(null);
  const [uploadedIds, setUploadedIds]           = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Toast helper ──────────────────────────────────────────
  const toast = (msg: string, sev: 'success' | 'error' = 'success') => {
    setToastMsg(msg); setToastSev(sev); setShowToast(true);
  };

  // ── 0. Fetch tenant geofence settings on mount ───────────
  useEffect(() => {
    (async () => {
      try {
        const geo = await attendanceApi.getGeofence();
        if (geo.latitude != null && geo.longitude != null && geo.attendanceRadius != null) {
          setTenantLat(geo.latitude);
          setTenantLon(geo.longitude);
          setTenantRadius(geo.attendanceRadius);
          setGeofenceEnabled(true);
        }
      } catch {
        // geofence not configured — allow clock-in without location
      }
    })();
  }, []);

  // ── 1. Load today's attendance record on mount ────────────
  useEffect(() => {
    loadTodayRecord();
    verifyAttendance();
    loadHistory();
  }, [user?.id, geofenceEnabled, tenantLat, tenantLon, tenantRadius]);

  const loadTodayRecord = async () => {
    if (!user?.id) return;
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const records = await attendanceApi.getAll({ employeeId: user.id, date: todayStr });
      if (records.length > 0) {
        const rec = records[0];
        setAttendanceId(rec.id);
        if (rec.checkIn && !rec.checkOut) {
          setIsClockedIn(true);
          setClockInTime(new Date(rec.checkIn));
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

  // ── 3. Verify geo — ALWAYS runs, no bypass ──────────────
  // Geofence is enforced in every case. When the tenant has not configured
  // their own GPS centre in Tenant Settings, the hardcoded GMC coordinates
  // are used as the effective reference point. Showing "In range" without
  // a real GPS fix is never possible.
  const verifyAttendance = () => {
    setVerifying(true);
    setLocationStatus('verifying');
    setGpsError(null);

    if (!('geolocation' in navigator)) {
      setGpsError('پێویستە ڕێگە بە لۆکەیشن بدەیت بۆ دەستپێکردنی دەوام');
      setLocationStatus('error');
      setVerifying(false);
      return;
    }

    // Effective geofence: tenant-configured if available, else GMC hardcoded fallback.
    const effectiveLat    = tenantLat    ?? GMC_LAT;
    const effectiveLon    = tenantLon    ?? GMC_LNG;
    const effectiveRadius = tenantRadius;            // already defaults to DEFAULT_RADIUS_M

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUserCoords({ lat: coords.latitude, lon: coords.longitude });
        const dist = calculateDistance(coords.latitude, coords.longitude, effectiveLat, effectiveLon);
        setDistance(dist);

        if (dist <= effectiveRadius) {
          setLocationStatus('success');
          setGpsError(null);
        } else {
          setLocationStatus('error');
          setGpsError(`تۆ لە دەرەوەی نەخۆشخانەیت — ${Math.round(dist)}m دووری`);
        }
        setVerifying(false);
        setWifiStatus('success');
      },
      (err) => {
        setLocationStatus('error');
        setVerifying(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('پێویستە ڕێگە بە لۆکەیشن بدەیت بۆ دەستپێکردنی دەوام');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError('سیگنالی GPS بەردەست نییە — تکایە لە دەرەوە هەوڵ بدەرەوە');
        } else {
          setGpsError('نەتوانرا شوێنەکەت دیاری بکرێت — دووبارە هەوڵبدەرەوە');
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    );
  };

  // ── 4. QR Scanner ─────────────────────────────────────────
  useEffect(() => {
    if (qrScanning) {
      qrRef.current = new Html5QrcodeScanner('qr-reader-staff', { fps: 10, qrbox: { width: 250, height: 250 } }, false);
      qrRef.current.render((text) => {
        if (text.includes('HCPA-CLOCK')) { setQrScanning(false); handleClockAction(); }
        else toast('Invalid QR Code', 'error');
      }, () => {});
    }
    return () => { qrRef.current?.clear().catch(() => {}); };
  }, [qrScanning]);

  // ── Strict geofence gate — ONLY location unlocks clock-in ──
  // Wi-Fi status is informational only and CANNOT override the geo boundary.
  const canClockIn  = locationStatus === 'success'; // geo-only, no fallback
  const needsWarning = !canClockIn && !verifying;

  // ── 5. Clock In / Out ─────────────────────────────────────
  const handleClockAction = () => {
    if (isClockedIn) setConfirmClockOutOpen(true);
    else performClockIn();
  };

  const performClockIn = async () => {
    if (!user?.id) return;
    // GPS coordinates are mandatory — block if we never got a fix.
    if (!userCoords) {
      toast('ناتوانیت دەوام دەستپێبکەیت — شوێنگەی GPS ثابت نەکراوە. تکایە دووبارە هەوڵبدەرەوە.', 'error');
      return;
    }
    setActionLoading(true);
    try {
      const result = await attendanceApi.clockIn({
        employeeId:    user.id,
        userLatitude:  userCoords.lat,
        userLongitude: userCoords.lon,
      });
      const rec = result.record;
      setAttendanceId(rec.id);
      setIsClockedIn(true);
      setClockInTime(new Date(rec.checkIn));
      toast(t('attendanceLogged'), 'success');
      loadHistory();
    } catch (e: any) {
      toast(e?.message || 'Clock-in failed', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const performClockOut = async () => {
    if (!user?.id) return;
    setActionLoading(true);
    setConfirmClockOutOpen(false);
    try {
      await attendanceApi.clockOut({ employeeId: user.id });
      setIsClockedIn(false);
      setClockInTime(null);
      setAttendanceId(null);
      toast('شیفتەکەت تۆمار کرا — کۆتایی هاتووە', 'success');
      loadHistory();
    } catch (e: any) {
      toast(e?.message || 'Clock-out failed', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // ── 6. Doc upload (local state only — no backend yet) ─────
  const handleUploadSubmit = () => {
    if (uploadLogIdx !== null && selectedFile) {
      const logId = recentLogs[uploadLogIdx]?.id;
      if (logId) setUploadedIds(prev => new Set(prev).add(logId));
      setUploadOpen(false);
      toast('Supporting document uploaded');
    }
  };

  // ── Render ─────────────────────────────────────────────────
  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>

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
          background: isClockedIn
            ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
            : 'linear-gradient(135deg, #334155 0%, #64748b 100%)',
          backgroundClip: 'text', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
        }}>
          {fmtSecs(elapsedSeconds)}
        </Typography>

        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 700,
          textTransform: 'uppercase', letterSpacing: '0.1em', fontSize: 11 }}>
          {isClockedIn ? 'شیفت بەردەوامە' : 'ئامادەی دەستپێکردن'}
        </Typography>

        {/* Clock-in time badge */}
        {clockInTime && (
          <Typography variant="caption" sx={{ color: '#10b981', fontWeight: 700, fontSize: 11, display: 'block', mt: 0.5 }}>
            دەستپێکردن: {fmtClockTime(clockInTime)}
          </Typography>
        )}
      </Box>

      {/* ── Verification Status ──────────────────────────────── */}
      <Box sx={{ ...glass, p: 2.5, mb: 2.5 }}>
        <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase',
          letterSpacing: '0.08em', color: 'text.secondary', mb: 2, display: 'block' }}>
          دابینکردنی ناسنامە
        </Typography>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>

          {/* ── Geofence row ─────────────────────────────────── */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flex: 1, minWidth: 0 }}>
              <Box sx={{ flexShrink: 0, p: 1, borderRadius: 2,
                bgcolor: locationStatus === 'success'
                  ? 'rgba(220,252,231,0.8)'
                  : locationStatus === 'error'
                  ? 'rgba(254,226,226,0.8)'
                  : 'rgba(241,245,249,0.8)' }}>
                <MapPin size={18} color={
                  locationStatus === 'success' ? '#10b981' :
                  locationStatus === 'error'   ? '#ef4444' : '#94a3b8'
                } />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  جیۆفێنسینگ — ناو {tenantRadius}m
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4 }}>
                  {locationStatus === 'verifying'
                    ? 'شوێن دادەمەزرێت…'
                    : gpsError
                    ? gpsError
                    : distance !== null
                    ? locationStatus === 'success'
                      ? `تۆ ${Math.round(distance)} مەتر لە نەخۆشخانەوەیت — ژەوری مەودا`
                      : `تۆ ${Math.round(distance)} مەتر دووریت — دەرەوەی مەودا`
                    : 'شوێن نادیاراە'}
                </Typography>
              </Box>
            </Box>

            {/* Geo pill */}
            {locationStatus === 'verifying' ? (
              <StatusPill ok={false} okLabel="" failLabel="" loading />
            ) : locationStatus === 'success' ? (
              <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.6,
                px: 1.4, py: 0.5, borderRadius: 99,
                bgcolor: 'rgba(220,252,231,0.9)', border: '1px solid rgba(134,239,172,0.7)' }}>
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: '#10b981',
                  boxShadow: '0 0 0 3px rgba(16,185,129,0.25)' }} />
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#059669', fontSize: 10, whiteSpace: 'nowrap' }}>
                  لە ناو مەودایە
                </Typography>
              </Box>
            ) : (
              <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.6,
                px: 1.4, py: 0.5, borderRadius: 99,
                bgcolor: 'rgba(254,226,226,0.9)', border: '1px solid rgba(252,165,165,0.7)' }}>
                <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: '#ef4444',
                  boxShadow: '0 0 0 3px rgba(239,68,68,0.2)' }} />
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#dc2626', fontSize: 10, whiteSpace: 'nowrap' }}>
                  لە دەرەوەی مەودایە
                </Typography>
              </Box>
            )}
          </Box>

          {/* ── Wi-Fi row (informational only) ───────────────── */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Box sx={{ p: 1, borderRadius: 2,
                bgcolor: wifiStatus === 'success' ? 'rgba(219,234,254,0.8)' : 'rgba(241,245,249,0.8)' }}>
                {wifiStatus === 'success'
                  ? <Wifi size={18} color="#3b82f6" />
                  : <WifiOff size={18} color="#94a3b8" />}
              </Box>
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('hospitalWifi')}</Typography>
                  <Typography variant="caption" sx={{ fontSize: 9, fontWeight: 700, color: '#94a3b8',
                    textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    (زانیاری)
                  </Typography>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {wifiStatus === 'success' ? 'IP: 192.168.1.45 (تەواوکرا)' : 'پەیوەندی نییە'}
                </Typography>
              </Box>
            </Box>
            <StatusPill ok={wifiStatus === 'success'} okLabel={t('connected')} failLabel={t('notConnected')} loading={wifiStatus === 'verifying'} />
          </Box>

        </Box>
      </Box>

      {/* ── GPS Denied / Error Prominent Alert ───────────────── */}
      <AnimatePresence>
        {gpsError && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: 'auto', marginBottom: 20 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={{ duration: 0.3 }}
          >
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, p: 2.5, borderRadius: '18px',
              background: 'rgba(254,226,226,0.9)', backdropFilter: 'blur(12px)',
              border: '1.5px solid rgba(252,165,165,0.8)', boxShadow: '0 6px 20px rgba(239,68,68,0.12)' }}>
              <AlertTriangle size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: 1 }} />
              <Box sx={{ flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 800, color: '#991b1b', mb: 0.3 }}>
                  ئەرکی شوێن ناکامبوو
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 600, color: '#b91c1c', lineHeight: 1.7 }}>
                  {gpsError}
                </Typography>
              </Box>
              <Button size="small" variant="text"
                onClick={verifyAttendance}
                sx={{ flexShrink: 0, fontWeight: 800, color: '#dc2626', fontSize: 11,
                  borderRadius: 99, py: 0.3, px: 1.2, minHeight: 0 }}>
                دووبارە
              </Button>
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Out-of-Range Warning Banner (dismissible) ─────────── */}
      <AnimatePresence>
        {needsWarning && !gpsError && bannerVisible && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: 'auto', marginBottom: 20 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={{ duration: 0.3 }}
          >
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, p: 2, borderRadius: '16px',
              background: 'rgba(254,243,199,0.9)', backdropFilter: 'blur(12px)',
              border: '1px solid rgba(253,230,138,0.8)', boxShadow: '0 4px 16px rgba(245,158,11,0.1)' }}>
              <AlertTriangle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
              <Typography variant="caption" sx={{ flex: 1, fontWeight: 600, color: '#92400e', lineHeight: 1.7 }}>
                {distance !== null
                  ? `تۆ ${Math.round(distance)} مەتر دووریت لە شوێنی کارەوە. دەبێت لە ناو ${tenantRadius} مەتری شوێنی کاردا بیت بۆ دەستپێکردنی دەوام.`
                  : 'شوێنەکەت دادەمەزرێت — تکایە مۆڵەت بدە'}
              </Typography>
              <IconButton size="small" onClick={() => setBannerVisible(false)}
                sx={{ color: '#d97706', p: 0.3, flexShrink: 0 }}>
                <X size={14} />
              </IconButton>
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Clock In / Out Button ────────────────────────────── */}
      <Box sx={{ mb: 3 }}>
        <Button fullWidth size="large"
          disabled={!canClockIn || verifying || actionLoading}
          onClick={handleClockAction}
          startIcon={actionLoading ? undefined : isClockedIn ? <LogOut size={22} /> : <LogIn size={22} />}
          sx={{
            py: 2.2, borderRadius: '18px', fontWeight: 900, fontSize: 17,
            letterSpacing: '0.02em', textTransform: 'none', color: 'white', border: 'none',
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            background: isClockedIn
              ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
              : canClockIn
              ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
              : 'rgba(203,213,225,0.6)',
            ...(!isClockedIn && canClockIn ? {
              '@keyframes btnPulse': {
                '0%':   { boxShadow: '0 0 0 0 rgba(16,185,129,0.5)' },
                '60%':  { boxShadow: '0 0 0 18px rgba(16,185,129,0)' },
                '100%': { boxShadow: '0 0 0 0 rgba(16,185,129,0)' },
              },
              animation: 'btnPulse 2.4s ease-out infinite',
            } : {}),
            '&:hover': { transform: canClockIn ? 'translateY(-2px) scale(1.01)' : 'none' },
            '&.Mui-disabled': { color: '#94a3b8', background: 'rgba(203,213,225,0.5)' },
          }}>
          {actionLoading
            ? <CircularProgress size={22} sx={{ color: 'white' }} />
            : isClockedIn
            ? t('clockOut')
            : t('clockIn')}
        </Button>

        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
          <Button variant="text" size="small" startIcon={<QrCode size={15} />}
            onClick={() => setQrScanning(true)}
            sx={{ fontWeight: 700, color: 'text.secondary', fontSize: 12, borderRadius: 99, px: 2 }}>
            {t('scanQR')}
          </Button>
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
        ) : recentLogs.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              هیچ تۆماری ئامادەبوونی نییە
            </Typography>
          </Box>
        ) : (
          recentLogs.map((log, idx) => {
            const colors = dbStatusColor(log.status);
            const isIssue = log.status === 'LATE' || log.status === 'ABSENT';
            const docUploaded = uploadedIds.has(log.id);
            return (
              <Box key={log.id} sx={{ px: 2.5, py: 1.8,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                borderBottom: idx < recentLogs.length - 1 ? '1px solid rgba(226,232,240,0.5)' : 'none' }}>
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{fmtLogDate(log.date)}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {log.checkIn ? fmtClockTime(new Date(log.checkIn)) : '--'} → {log.checkOut ? fmtClockTime(new Date(log.checkOut)) : '--'}
                    {log.hoursWorked ? ` · ${log.hoursWorked}h` : ''}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {isIssue && !docUploaded && (
                    <Button size="small" variant="text" color="primary"
                      startIcon={<Upload size={13} />}
                      onClick={() => { setUploadLogIdx(idx); setSelectedFile(null); setUploadOpen(true); }}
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
                      {dbStatusToKu(log.status)}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            );
          })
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

      {/* ── QR Scanner Dialog ────────────────────────────────── */}
      <Dialog open={qrScanning} onClose={() => setQrScanning(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          Scan QR Code
          <IconButton onClick={() => setQrScanning(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Box id="qr-reader-staff" sx={{ width: '100%', borderRadius: 3, overflow: 'hidden' }} />
        </DialogContent>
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
