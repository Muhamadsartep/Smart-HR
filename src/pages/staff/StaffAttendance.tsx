import React, { useState, useEffect, useRef } from 'react';
import {
  Box, Typography, Button, Chip, CircularProgress, Snackbar, Alert,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Paper,
  Collapse
} from '@mui/material';
import {
  MapPin, Wifi, LogIn, LogOut, QrCode, CheckCircle2, AlertTriangle,
  History, Upload, FileText, X, ShieldCheck, ShieldAlert, WifiOff
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { useLanguage } from '../../contexts/LanguageContext';
import { calculateDistance, HOSPITAL_COORDS } from '../../utils/geo';

// ── Glass card style helper ───────────────────────────────────────
const glassCard = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};

// ── Status Pill component ─────────────────────────────────────────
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
      <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: ok ? '#10b981' : '#f59e0b',
        boxShadow: ok ? '0 0 0 3px rgba(16,185,129,0.2)' : '0 0 0 3px rgba(245,158,11,0.2)' }} />
      <Typography variant="caption" sx={{ fontWeight: 700, color: ok ? '#059669' : '#d97706', fontSize: 11 }}>
        {ok ? okLabel : failLabel}
      </Typography>
    </Box>
  );
}

export default function StaffAttendance() {
  const { t } = useLanguage();
  const [verifying, setVerifying] = useState(true);
  const [locationStatus, setLocationStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [wifiStatus, setWifiStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [distance, setDistance] = useState<number | null>(null);
  const [isClockedIn, setIsClockedIn] = useState(false);
  const [clockSeconds, setClockSeconds] = useState(0);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastSeverity, setToastSeverity] = useState<'success' | 'error'>('success');
  const [bannerVisible, setBannerVisible] = useState(true);
  const [confirmClockOutOpen, setConfirmClockOutOpen] = useState(false);
  const [qrScanning, setQrScanning] = useState(false);
  const qrScannerRef = useRef<Html5QrcodeScanner | null>(null);

  // Document upload
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [selectedLogIndex, setSelectedLogIndex] = useState<number | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [recentLogs, setRecentLogs] = useState([
    { date: 'Feb 24, 2026', in: '08:02 AM', out: '04:05 PM', status: 'On Time', hasDocument: false },
    { date: 'Feb 23, 2026', in: '07:55 AM', out: '04:10 PM', status: 'On Time', hasDocument: false },
    { date: 'Feb 22, 2026', in: '08:15 AM', out: '04:00 PM', status: 'Late', hasDocument: false },
    { date: 'Feb 21, 2026', in: '--:-- AM', out: '--:-- PM', status: 'Absent', hasDocument: false },
  ]);

  // ── Live clock timer ─────────────────────────────────────────
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isClockedIn) {
      interval = setInterval(() => setClockSeconds(s => s + 1), 1000);
    } else {
      setClockSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isClockedIn]);

  const fmtTime = (secs: number) => {
    const h = String(Math.floor(secs / 3600)).padStart(2, '0');
    const m = String(Math.floor((secs % 3600) / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  // ── QR scanner ───────────────────────────────────────────────
  useEffect(() => {
    if (qrScanning) {
      qrScannerRef.current = new Html5QrcodeScanner(
        'qr-reader-staff', { fps: 10, qrbox: { width: 250, height: 250 } }, false
      );
      qrScannerRef.current.render(onScanSuccess, () => {});
    }
    return () => { qrScannerRef.current?.clear().catch(() => {}); };
  }, [qrScanning]);

  function onScanSuccess(decodedText: string) {
    if (decodedText.includes('HCPA-CLOCK')) {
      setQrScanning(false);
      performClockAction();
      showSnack('QR Code verified. Clocking you in…', 'success');
    } else {
      showSnack('Invalid QR Code. Please scan the official hospital QR code.', 'error');
    }
  }

  // ── Verify attendance requirements ───────────────────────────
  useEffect(() => { verifyAttendanceRequirements(); }, []);

  const verifyAttendanceRequirements = () => {
    setVerifying(true);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const dist = calculateDistance(coords.latitude, coords.longitude, HOSPITAL_COORDS.latitude, HOSPITAL_COORDS.longitude);
          setDistance(dist);
          setLocationStatus(dist <= HOSPITAL_COORDS.radius ? 'success' : 'error');
        },
        () => setLocationStatus('error')
      );
    } else {
      setLocationStatus('error');
    }
    // Simulated Wi-Fi check (real: POST /api/attendance/verify-ip)
    setTimeout(() => { setWifiStatus('success'); setVerifying(false); }, 1500);
  };

  // ── Smart logic: EITHER geo OR wifi must be valid ────────────
  const canClockIn = locationStatus === 'success' || wifiStatus === 'success';
  const needsWarning = !canClockIn && !verifying;
  const warningMessage = locationStatus !== 'error' ? t('wifiRequired') : t('locationRequired');

  const showSnack = (msg: string, sev: 'success' | 'error' = 'success') => {
    setToastMessage(msg);
    setToastSeverity(sev);
    setShowToast(true);
  };

  const handleClockAction = () => {
    if (isClockedIn) { setConfirmClockOutOpen(true); }
    else { performClockAction(); }
  };

  const performClockAction = () => {
    const newState = !isClockedIn;
    setIsClockedIn(newState);
    showSnack(newState ? t('attendanceLogged') : t('clockOut') + ' — شیفتەکەت تۆمار کرا', 'success');
    setConfirmClockOutOpen(false);
  };

  const handleOpenUploadDialog = (index: number) => {
    setSelectedLogIndex(index); setSelectedFile(null); setUploadDialogOpen(true);
  };

  const handleUploadSubmit = () => {
    if (selectedLogIndex !== null && selectedFile) {
      const logs = [...recentLogs];
      logs[selectedLogIndex].hasDocument = true;
      setRecentLogs(logs);
      setUploadDialogOpen(false);
      showSnack('Supporting document uploaded successfully');
    }
  };

  // ── Render ───────────────────────────────────────────────────
  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>

      {/* ── Hero / Clock Area ──────────────────────────────────── */}
      <Box sx={{
        textAlign: 'center', mb: 3,
        pt: 1, pb: 2,
      }}>
        {/* Live clock ring */}
        <motion.div
          animate={isClockedIn ? {
            scale: [1, 1.04, 1],
          } : { scale: 1 }}
          transition={{ repeat: Infinity, duration: 2.5, ease: 'easeInOut' }}
          style={{ display: 'inline-flex', position: 'relative', marginBottom: 12 }}
        >
          <Box sx={{
            width: 120, height: 120, borderRadius: '50%',
            background: isClockedIn
              ? 'linear-gradient(135deg, rgba(16,185,129,0.15) 0%, rgba(14,165,233,0.15) 100%)'
              : 'rgba(239,246,255,0.8)',
            border: '2px solid',
            borderColor: isClockedIn ? 'rgba(16,185,129,0.3)' : 'rgba(147,197,253,0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...glassCard,
          }}>
            <Box sx={{ textAlign: 'center' }}>
              <Box sx={{
                width: 10, height: 10, borderRadius: '50%', mx: 'auto', mb: 0.5,
                bgcolor: isClockedIn ? '#10b981' : '#94a3b8',
                boxShadow: isClockedIn ? '0 0 0 4px rgba(16,185,129,0.2)' : 'none',
              }} />
              <Typography variant="caption" sx={{
                fontWeight: 800, fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.08em',
                color: isClockedIn ? '#10b981' : '#94a3b8',
              }}>
                {isClockedIn ? t('clockOut') : t('clockIn')}
              </Typography>
            </Box>
          </Box>
        </motion.div>

        {/* Massive timer — iOS lock screen style */}
        <Typography sx={{
          fontSize: { xs: '3.8rem', md: '4.5rem' },
          fontWeight: 900,
          letterSpacing: '-0.04em',
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1,
          mb: 0.5,
          background: isClockedIn
            ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
            : 'linear-gradient(135deg, #334155 0%, #64748b 100%)',
          backgroundClip: 'text',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
        }}>
          {fmtTime(clockSeconds)}
        </Typography>

        <Typography variant="body2" sx={{
          color: 'text.secondary', fontWeight: 700,
          textTransform: 'uppercase', letterSpacing: '0.1em', fontSize: 11,
        }}>
          {isClockedIn ? 'شیفت بەردەوامە' : 'ئامادەی دەستپێکردن'}
        </Typography>
      </Box>

      {/* ── Verification Status Card ───────────────────────────── */}
      <Box sx={{ ...glassCard, p: 2.5, mb: 2.5 }}>
        <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'text.secondary', mb: 2, display: 'block' }}>
          دابینکردنی ناسنامە
        </Typography>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {/* Geo */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Box sx={{
                p: 1, borderRadius: 2,
                bgcolor: locationStatus === 'success' ? 'rgba(220,252,231,0.8)' : 'rgba(241,245,249,0.8)',
              }}>
                <MapPin size={18} color={locationStatus === 'success' ? '#10b981' : '#94a3b8'} />
              </Box>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>جیۆفێنسینگ</Typography>
                <Typography variant="caption" color="text.secondary">
                  {distance !== null ? `${Math.round(distance)}m دوورییە لە نەخۆشخانەوە` : t('verifyingLocation')}
                </Typography>
              </Box>
            </Box>
            <StatusPill
              ok={locationStatus === 'success'}
              okLabel={t('withinRange')}
              failLabel={t('outOfRange')}
              loading={locationStatus === 'verifying'}
            />
          </Box>

          {/* Wi-Fi */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Box sx={{
                p: 1, borderRadius: 2,
                bgcolor: wifiStatus === 'success' ? 'rgba(219,234,254,0.8)' : 'rgba(241,245,249,0.8)',
              }}>
                {wifiStatus === 'success'
                  ? <Wifi size={18} color="#3b82f6" />
                  : <WifiOff size={18} color="#94a3b8" />}
              </Box>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{t('hospitalWifi')}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {wifiStatus === 'success' ? 'IP: 192.168.1.45 (تەواوکرا)' : 'پەیوەندی نییە'}
                </Typography>
              </Box>
            </Box>
            <StatusPill
              ok={wifiStatus === 'success'}
              okLabel={t('connected')}
              failLabel={t('notConnected')}
              loading={wifiStatus === 'verifying'}
            />
          </Box>
        </Box>
      </Box>

      {/* ── Dismissible Warning Banner ─────────────────────────── */}
      <AnimatePresence>
        {needsWarning && bannerVisible && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: 'auto', marginBottom: 20 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
          >
            <Box sx={{
              display: 'flex', alignItems: 'flex-start', gap: 1.5,
              p: 2, borderRadius: '16px',
              background: 'rgba(254,243,199,0.85)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(253,230,138,0.7)',
              boxShadow: '0 4px 16px rgba(245,158,11,0.1)',
            }}>
              <AlertTriangle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
              <Typography variant="caption" sx={{ flex: 1, fontWeight: 600, color: '#92400e', lineHeight: 1.6 }}>
                {warningMessage}
              </Typography>
              <IconButton size="small" onClick={() => setBannerVisible(false)} sx={{ color: '#d97706', p: 0.3 }}>
                <X size={14} />
              </IconButton>
            </Box>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Clock In / Out Button ──────────────────────────────── */}
      <Box sx={{ mb: 3 }}>
        <Button
          fullWidth
          size="large"
          disabled={!canClockIn || verifying}
          onClick={handleClockAction}
          startIcon={isClockedIn ? <LogOut size={22} /> : <LogIn size={22} />}
          sx={{
            py: 2.2, borderRadius: '18px',
            fontWeight: 900, fontSize: 17,
            letterSpacing: '0.02em',
            textTransform: 'none',
            color: 'white',
            border: 'none',
            transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            // Gradient background
            background: isClockedIn
              ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
              : canClockIn
              ? 'linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)'
              : 'rgba(203,213,225,0.6)',
            // Pulsing glow animation when active & not clocked in
            ...(!isClockedIn && canClockIn ? {
              '@keyframes btnPulse': {
                '0%':   { boxShadow: '0 0 0 0 rgba(16,185,129,0.5)' },
                '60%':  { boxShadow: '0 0 0 18px rgba(16,185,129,0)' },
                '100%': { boxShadow: '0 0 0 0 rgba(16,185,129,0)' },
              },
              animation: 'btnPulse 2.4s ease-out infinite',
            } : {}),
            '&:hover': {
              transform: canClockIn ? 'translateY(-2px) scale(1.01)' : 'none',
              boxShadow: isClockedIn
                ? '0 12px 28px rgba(239,68,68,0.35)'
                : canClockIn
                ? '0 12px 28px rgba(16,185,129,0.35)'
                : 'none',
            },
            '&.Mui-disabled': {
              color: '#94a3b8',
              background: 'rgba(203,213,225,0.5)',
            },
          }}
        >
          {verifying
            ? <CircularProgress size={22} sx={{ color: 'white' }} />
            : isClockedIn
            ? `${t('clockOut')} — کۆتایی شیفت`
            : `${t('clockIn')} — دەستپێکردنی دەوام`}
        </Button>

        {/* QR shortcut */}
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
          <Button
            variant="text"
            size="small"
            startIcon={<QrCode size={15} />}
            onClick={() => setQrScanning(true)}
            sx={{ fontWeight: 700, color: 'text.secondary', fontSize: 12, borderRadius: 99, px: 2 }}
          >
            {t('scanQR')}
          </Button>
        </Box>
      </Box>

      {/* ── Recent Attendance Logs ─────────────────────────────── */}
      <Box sx={{ ...glassCard, overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 2, borderBottom: '1px solid rgba(226,232,240,0.6)', display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <History size={17} color="#2b7cee" />
          <Typography variant="body2" sx={{ fontWeight: 800 }}>تۆمارەکانی ئامادەبوون</Typography>
        </Box>
        {recentLogs.map((log, idx) => {
          const isLate = log.status === 'Late' || log.status === 'Absent';
          return (
            <Box key={idx} sx={{
              px: 2.5, py: 1.8,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              borderBottom: idx < recentLogs.length - 1 ? '1px solid rgba(226,232,240,0.5)' : 'none',
            }}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{log.date}</Typography>
                <Typography variant="caption" color="text.secondary">{log.in} → {log.out}</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {isLate && !log.hasDocument && (
                  <Button
                    size="small" variant="text" color="primary"
                    startIcon={<Upload size={13} />}
                    onClick={() => handleOpenUploadDialog(idx)}
                    sx={{ fontSize: 10, fontWeight: 700, py: 0.3, px: 1, borderRadius: 99, minHeight: 0 }}
                  >
                    دۆکیومێنت
                  </Button>
                )}
                {isLate && log.hasDocument && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, px: 1, py: 0.3, borderRadius: 99, bgcolor: 'rgba(220,252,231,0.8)', border: '1px solid rgba(134,239,172,0.5)' }}>
                    <CheckCircle2 size={11} color="#10b981" />
                    <Typography variant="caption" sx={{ fontSize: 10, fontWeight: 700, color: '#059669' }}>بارکرا</Typography>
                  </Box>
                )}
                <Box sx={{
                  px: 1.2, py: 0.4, borderRadius: 99,
                  bgcolor: log.status === 'On Time' ? 'rgba(220,252,231,0.8)' : log.status === 'Late' ? 'rgba(254,243,199,0.8)' : 'rgba(254,226,226,0.8)',
                  border: `1px solid ${log.status === 'On Time' ? 'rgba(134,239,172,0.5)' : log.status === 'Late' ? 'rgba(253,230,138,0.5)' : 'rgba(252,165,165,0.5)'}`,
                }}>
                  <Typography variant="caption" sx={{
                    fontWeight: 700, fontSize: 10,
                    color: log.status === 'On Time' ? '#059669' : log.status === 'Late' ? '#d97706' : '#dc2626',
                  }}>
                    {log.status === 'On Time' ? 'بە کات' : log.status === 'Late' ? 'درەنگ' : 'نەهاتووە'}
                  </Typography>
                </Box>
              </Box>
            </Box>
          );
        })}
      </Box>

      {/* ── Upload Document Dialog ─────────────────────────────── */}
      <Dialog open={uploadDialogOpen} onClose={() => setUploadDialogOpen(false)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>Upload Document</Typography>
          <IconButton onClick={() => setUploadDialogOpen(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2.5 }}>
            Please upload a supporting document for your {selectedLogIndex !== null ? recentLogs[selectedLogIndex].status.toLowerCase() : ''} attendance on {selectedLogIndex !== null ? recentLogs[selectedLogIndex].date : ''}.
          </Typography>
          <Box onClick={() => fileInputRef.current?.click()} sx={{
            p: 4, border: '2px dashed', borderColor: selectedFile ? 'primary.main' : 'divider',
            bgcolor: selectedFile ? 'rgba(219,234,254,0.3)' : 'rgba(248,250,252,0.8)',
            borderRadius: 3, textAlign: 'center', cursor: 'pointer',
            transition: 'all 0.2s', '&:hover': { borderColor: 'primary.main', bgcolor: 'rgba(219,234,254,0.3)' }
          }}>
            <input type="file" ref={fileInputRef} style={{ display: 'none' }} onChange={e => setSelectedFile(e.target.files?.[0] || null)} accept=".pdf,.jpg,.jpeg,.png" />
            {selectedFile ? (
              <Box>
                <FileText size={40} color="#2b7cee" style={{ margin: '0 auto 12px' }} />
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'primary.main', wordBreak: 'break-all' }}>{selectedFile.name}</Typography>
                <Typography variant="caption" color="text.secondary">{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</Typography>
              </Box>
            ) : (
              <Box>
                <Upload size={40} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>Click to browse files</Typography>
                <Typography variant="caption" color="text.secondary">PDF, JPG, PNG up to 5MB</Typography>
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setUploadDialogOpen(false)} color="inherit" sx={{ fontWeight: 600 }}>Cancel</Button>
          <Button onClick={handleUploadSubmit} variant="contained" disabled={!selectedFile} sx={{ fontWeight: 700, borderRadius: 2 }}>
            Submit Document
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── QR Scanner Dialog ─────────────────────────────────── */}
      <Dialog open={qrScanning} onClose={() => setQrScanning(false)} maxWidth="xs" fullWidth
        PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          Scan QR Code
          <IconButton onClick={() => setQrScanning(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent>
          <Box id="qr-reader-staff" sx={{ width: '100%', borderRadius: 3, overflow: 'hidden' }} />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'center' }}>
            Position the hospital QR code within the frame to clock in/out instantly.
          </Typography>
        </DialogContent>
      </Dialog>

      {/* ── Clock Out Confirmation ─────────────────────────────── */}
      <Dialog open={confirmClockOutOpen} onClose={() => setConfirmClockOutOpen(false)}
        PaperProps={{ sx: { borderRadius: 4, p: 1 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>دڵنیابوونی کۆتایی شیفت</DialogTitle>
        <DialogContent>
          <Typography variant="body1" color="text.secondary">
            ئایا دڵنیایت دەتەوێ شیفتەکەت بکوژێتەوە؟ ئەمە تۆمارکردنی شیفتی ئێستات کۆ دەکاتەوە.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setConfirmClockOutOpen(false)} variant="outlined" sx={{ borderRadius: 2, fontWeight: 600 }}>
            لەبیربکەوە
          </Button>
          <Button onClick={performClockAction} variant="contained" color="error" sx={{ borderRadius: 2, fontWeight: 700 }}>
            دڵنیای — کۆتایی بهێنە
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Toast ─────────────────────────────────────────────── */}
      <Snackbar open={showToast} autoHideDuration={4000} onClose={() => setShowToast(false)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert onClose={() => setShowToast(false)} severity={toastSeverity}
          sx={{ width: '100%', borderRadius: 3, fontWeight: 600, boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
          {toastMessage}
        </Alert>
      </Snackbar>
    </Box>
  );
}
