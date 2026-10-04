import React, { useState, useEffect } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { Box, Typography, Chip, Skeleton, Grid } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useThemeMode } from '../../contexts/ThemeContext';
import {
  Clock, Umbrella, CalendarClock, Users, Briefcase,
  CalendarX, CheckCircle2, XCircle, AlertCircle, ArrowLeft, ClipboardList, ScanLine, Car, MapPin, Search, Plus
} from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { shiftsApi, attendanceApi } from '../../services/api';
import { vehiclesApi, Vehicle } from '../../services/vehiclesApi';
import { Html5Qrcode } from 'html5-qrcode';
import { Dialog, DialogTitle, DialogContent, DialogActions, TextField, Button as MuiButton } from '@mui/material';
import { toast } from 'sonner';

// ── Kurdish locale helpers ────────────────────────────────────────
const KU_DAYS    = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
const KU_MONTHS  = [
  'کانوونی دووەم', 'شوبات', 'ئازار', 'نیسان', 'ئایار', 'حوزەیران',
  'تەمموز', 'ئاب', 'ئەیلوول', 'تشرینی یەکەم', 'تشرینی دووەم', 'کانوونی یەکەم',
];

function formatKurdishDate(date: Date): string {
  return `${KU_DAYS[date.getDay()]} ${date.getDate()} ${KU_MONTHS[date.getMonth()]}`;
}

function localDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDayKu(dateStr: string): string {
  const shiftDate = new Date(dateStr);
  const today = new Date();
  if (localDateStr(shiftDate) === localDateStr(today)) return 'ئەمڕۆ';
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (localDateStr(shiftDate) === localDateStr(tomorrow)) return 'سبەینێ';
  return KU_DAYS[shiftDate.getDay()];
}

function formatTime(isoOrTime?: string | null): string {
  if (!isoOrTime) return '—:—';
  if (isoOrTime.includes('T')) {
    const d = new Date(isoOrTime);
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  }
  return isoOrTime;
}

// ── Time-aware greeting ───────────────────────────────────────────
function getGreeting(): { text: string; emoji: string } {
  const h = new Date().getHours();
  if (h < 6)  return { text: 'شەوباش',    emoji: '🌙' };
  if (h < 12) return { text: 'بەیانیباش', emoji: '🌅' };
  if (h < 17) return { text: 'ڕۆژباش',    emoji: '☀️' };
  if (h < 21) return { text: 'ئێوارباش',  emoji: '🌇' };
  return       { text: 'شەوباش',    emoji: '🌙' };
}

// ── Attendance status helpers ─────────────────────────────────────
function attendanceStatus(status: string): { label: string; color: string; bg: string; Icon: any } {
  const s = (status || '').toUpperCase();
  if (s === 'ON_TIME')  return { label: 'لەدەوامە',   color: '#059669', bg: '#d1fae5', Icon: CheckCircle2 };
  if (s === 'LATE')     return { label: 'درەنگ',      color: '#d97706', bg: '#fef3c7', Icon: AlertCircle  };
  if (s === 'ABSENT')   return { label: 'نەهاتوو',    color: '#dc2626', bg: '#fee2e2', Icon: XCircle      };
  if (s === 'ON_LEAVE') return { label: 'مۆڵەتدارە', color: '#7c3aed', bg: '#ede9fe', Icon: Umbrella     };
  return                       { label: status,        color: '#64748b', bg: '#f1f5f9', Icon: Clock        };
}

const containerVariants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.09 } },
};
const itemVariants: any = {
  hidden:  { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 360, damping: 26 } },
};

export default function StaffDashboard() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { mode } = useThemeMode();
  const navigate = useNavigate();
  const isDark = mode === 'dark';
  const surface = isDark ? '#111318' : '#fff';
  const border  = isDark ? 'rgba(255,255,255,0.08)' : '#e8edf3';
  const divider = isDark ? 'rgba(255,255,255,0.04)' : '#f5f7fa';

  const isManagement = ['MANAGER', 'ADMIN', 'DEPT_HEAD', 'HR_MANAGER'].includes(user?.roleName || '');

  // ── Fleet Scanner & Tracking State ─────────────────────────────
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({ shiftType: 'DAY', startMileage: '' });
  const [returnForm, setReturnForm] = useState({ endMileage: '' });
  const [activeDrivingVehicleId, setActiveDrivingVehicleId] = useState<string | null>(
    localStorage.getItem('activeDrivingVehicleId')
  );

  useEffect(() => {
    if (!activeDrivingVehicleId) return;

    let isMounted = true;
    const updateLoc = async () => {
      try {
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
        if (!isMounted) return;
        await vehiclesApi.updateLocation(activeDrivingVehicleId, pos.coords.latitude, pos.coords.longitude);
      } catch (e: any) {
        console.error('[Background GPS] API Error:', e.response?.data || e.message);
      }
    };

    updateLoc();
    const interval = setInterval(updateLoc, 30000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [activeDrivingVehicleId]);

  useEffect(() => {
    let scanner: Html5Qrcode | null = null;
    let timer: NodeJS.Timeout;

    if (scannerOpen) {
      // Delay initialization to allow MUI Dialog portal to mount the element
      timer = setTimeout(() => {
        if (!document.getElementById("staff-qr-reader")) return;

        scanner = new Html5Qrcode("staff-qr-reader");
        scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 250 } },
          async (decodedText) => {
            console.log("[QR Scanner] Decoded QR Text:", decodedText);
            scanner?.stop().then(() => scanner?.clear()).catch(console.error);
            setScannerOpen(false);
            try {
              const vehicle = await vehiclesApi.scanVehicle(decodedText);
              setSelectedVehicle(vehicle);
              if (vehicle.status === 'AVAILABLE') {
                setAssignDialogOpen(true);
              } else if (vehicle.status === 'IN_USE') {
                const currentAssign = vehicle.assignments?.[0];
                if (currentAssign?.employeeId === user?.id) {
                  setReturnDialogOpen(true);
                } else {
                  toast.error(`ئۆتۆمبێلەکە لای کارمەندێکی ترە`);
                }
              } else {
                toast.error(`ئۆتۆمبێل لە دۆخی ${vehicle.status} دایە`);
              }
            } catch (e: any) {
              console.error("[QR Scanner] API Error:", e);
              const errMsg = e.response?.data?.error || e.message || 'کۆدی نەناسراو یان کێشە لە هێنان';
              toast.error(errMsg);
            }
          },
          (err) => {}
        ).catch(err => {
          console.error("Failed to start scanner", err);
          toast.error("کێشە لە کردنەوەی کامێرا هەیە");
        });
      }, 150);
    }
    
    return () => {
      if (timer) clearTimeout(timer);
      if (scanner && scanner.isScanning) {
        scanner.stop().then(() => scanner?.clear()).catch(e => console.error(e));
      } else {
        scanner?.clear();
      }
    };
  }, [scannerOpen, user?.id]);

  const handleSelfAssign = async () => {
    if (!selectedVehicle || !user?.id) return;
    try {
      await vehiclesApi.assign({
        vehicleId: selectedVehicle.id,
        employeeId: user.id,
        shiftType: assignForm.shiftType,
        startMileage: parseInt(assignForm.startMileage || '0', 10)
      });
      localStorage.setItem('activeDrivingVehicleId', selectedVehicle.id);
      setActiveDrivingVehicleId(selectedVehicle.id);
      toast.success('ئۆتۆمبێلەکە بە سەرکەوتوویی وەرگیرا');
      setAssignDialogOpen(false);
      setAssignForm({ shiftType: 'DAY', startMileage: '' });
    } catch (error: any) {
      toast.error(error.message || 'وەرگرتن سەرکەوتوو نەبوو');
    }
  };

  const handleSelfReturn = async () => {
    if (!selectedVehicle) return;
    const assignmentId = selectedVehicle.assignments?.[0]?.id;
    if (!assignmentId) return;
    try {
      await vehiclesApi.returnVehicle({
        assignmentId,
        endMileage: parseInt(returnForm.endMileage || '0', 10)
      });
      if (localStorage.getItem('activeDrivingVehicleId') === selectedVehicle.id) {
        localStorage.removeItem('activeDrivingVehicleId');
        setActiveDrivingVehicleId(null);
      }
      toast.success('ئۆتۆمبێلەکە تەسلیم کرایەوە');
      setReturnDialogOpen(false);
      setReturnForm({ endMileage: '' });
    } catch (error: any) {
      toast.error(error.message || 'تەسلیمکردنەوە سەرکەوتوو نەبوو');
    }
  };

  // ── Upcoming shift ─────────────────────────────────────────────
  const [upcomingData, setUpcomingData] = useState<{ shift: any; template: any | null } | null | undefined>(undefined);
  const [shiftLoading, setShiftLoading] = useState(true);

  // ── Recent attendance activity ─────────────────────────────────
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) return;

    setShiftLoading(true);
    shiftsApi.getUpcoming(user.id)
      .then(data => setUpcomingData(data ?? null))
      .catch(() => setUpcomingData(null))
      .finally(() => setShiftLoading(false));

    setActivityLoading(true);
    attendanceApi.getHistory(user.id)
      .then(data => setRecentActivity((Array.isArray(data) ? data : []).slice(0, 4)))
      .catch(() => setRecentActivity([]))
      .finally(() => setActivityLoading(false));
  }, [user?.id]);

  const { text: greeting, emoji } = getGreeting();
  const todayKu = formatKurdishDate(new Date());
  const firstName = user?.name?.split(' ')[0] || '';

  const quickActions = [
    { label: t('requestLeave'), icon: Umbrella,      color: '#7c3aed', bg: 'rgba(124,58,237,0.08)', border: 'rgba(124,58,237,0.18)', path: '/leave'        },
    { label: t('swapShift'),    icon: Users,          color: '#d97706', bg: 'rgba(217,119,6,0.08)',  border: 'rgba(217,119,6,0.18)',  path: '/roster'       },
    { label: t('clockIn'),      icon: Clock,          color: '#059669', bg: 'rgba(5,150,105,0.08)',  border: 'rgba(5,150,105,0.18)', path: '/attendance'   },
    { label: 'داواکارییەکانم',  icon: ClipboardList,  color: '#0284c7', bg: 'rgba(2,132,199,0.08)',  border: 'rgba(2,132,199,0.18)', path: '/shift-swaps'  },
  ];

  if (user?.canDriveFleet || activeDrivingVehicleId) {
    quickActions.push({
      label: 'سکانکردنی ئۆتۆمبێل', icon: ScanLine, color: '#f43f5e', bg: 'rgba(244,63,94,0.08)', border: 'rgba(244,63,94,0.18)', path: '#scan'
    });
  }

  // ── Derived shift display values ───────────────────────────────
  const shift        = upcomingData?.shift    ?? null;
  const template     = upcomingData?.template ?? null;
  const startTime    = template?.startTime ?? (shift ? '—:—' : null);
  const endTime      = template?.endTime   ?? (shift ? '—:—' : null);
  const shiftLabel   = template?.label     ?? shift?.type ?? '';
  const deptName     = shift?.employee?.department?.name ?? '';
  const dayLabel     = shift ? shiftDayKu(shift.date) : '';
  const shiftColor   = template?.color    ?? '#3b82f6';
  const shiftBgColor = template?.bgColor ?? null;

  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>
      {isManagement && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1 }}>
          <Chip
            label="چوون بۆ داشبۆردی بەڕێوەبردن"
            icon={<ArrowLeft size={16} />}
            onClick={() => navigate('/?view=team')}
            sx={{
              fontWeight: 700,
              bgcolor: alpha('#2563eb', 0.1),
              color: '#2563eb',
              cursor: 'pointer',
              '&:hover': { bgcolor: alpha('#2563eb', 0.2) },
              border: 'none',
              px: 1,
            }}
          />
        </Box>
      )}

      {/* ── Mobile Greeting Banner ────────────────────────────── */}
      <Box sx={{ mb: 2.5, display: { xs: 'block', md: 'none' } }}>
        <Box sx={{
          borderRadius: '24px',
          background: 'linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)',
          p: '20px 22px',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 8px 32px rgba(37,99,235,0.28)',
        }}>
          {/* Decorative circle */}
          <Box sx={{
            position: 'absolute', top: -28, right: -28,
            width: 110, height: 110, borderRadius: '50%',
            bgcolor: 'rgba(255,255,255,0.08)',
          }} />
          <Box sx={{
            position: 'absolute', bottom: -20, left: '40%',
            width: 80, height: 80, borderRadius: '50%',
            bgcolor: 'rgba(255,255,255,0.06)',
          }} />

          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', position: 'relative' }}>
            <Box>
              <Typography sx={{
                fontSize: '1.4rem', fontWeight: 900, color: 'white',
                letterSpacing: '-0.03em', lineHeight: 1.25,
              }}>
                {emoji} {greeting}،
              </Typography>
              <Typography sx={{
                fontSize: '1.4rem', fontWeight: 900, color: 'rgba(255,255,255,0.92)',
                letterSpacing: '-0.03em', lineHeight: 1.25, mb: 0.75,
              }}>
                {firstName}
              </Typography>
              <Box sx={{
                display: 'inline-flex', alignItems: 'center', gap: 0.6,
                bgcolor: 'rgba(255,255,255,0.18)', borderRadius: '10px',
                px: 1.25, py: 0.4,
                border: '1px solid rgba(255,255,255,0.25)',
              }}>
                <Typography sx={{ color: 'rgba(255,255,255,0.9)', fontWeight: 600, fontSize: 12 }}>
                  {todayKu}
                </Typography>
              </Box>
            </Box>
            {/* Avatar bubble */}
            <Box sx={{
              width: 52, height: 52, borderRadius: '18px',
              bgcolor: 'rgba(255,255,255,0.22)',
              border: '2px solid rgba(255,255,255,0.35)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
              overflow: 'hidden',
            }}>
              {user?.avatar
                ? <img src={user.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <Typography sx={{ color: 'white', fontWeight: 900, fontSize: '1.25rem' }}>
                    {firstName.charAt(0)}
                  </Typography>
              }
            </Box>
          </Box>
        </Box>
      </Box>

      <motion.div variants={containerVariants} initial="hidden" animate="visible">

        {/* ── Upcoming Shift Card ───────────────────────────── */}
        <motion.div variants={itemVariants} style={{ marginBottom: 20 }}>

          {shiftLoading ? (
            <Skeleton variant="rounded" height={150} sx={{ borderRadius: '24px' }} />

          ) : shift ? (
            <Box sx={{
              borderRadius: '24px',
              background: surface,
              border: `1px solid ${alpha(shiftColor, 0.18)}`,
              overflow: 'hidden',
              boxShadow: `0 4px 24px ${alpha(shiftColor, 0.14)}, 0 1px 4px rgba(0,0,0,0.04)`,
            }}>
              <Box sx={{ height: 4, background: `linear-gradient(90deg, ${shiftColor} 0%, ${alpha(shiftColor, 0.4)} 100%)` }} />
              <Box sx={{ p: 2.5 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.75 }}>
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Chip
                      label="شفتی داهاتوو"
                      size="small"
                      sx={{ bgcolor: alpha(shiftColor, 0.1), color: shiftColor, fontWeight: 800, fontSize: 11, border: `1px solid ${alpha(shiftColor, 0.2)}` }}
                    />
                    {shiftLabel && (
                      <Chip
                        label={shiftLabel}
                        size="small"
                        sx={{ bgcolor: shiftBgColor ?? alpha(shiftColor, 0.08), color: shiftColor, fontWeight: 700, fontSize: 11 }}
                      />
                    )}
                  </Box>
                  <Box sx={{
                    p: 1, bgcolor: alpha(shiftColor, 0.08), borderRadius: '14px',
                    border: `1px solid ${alpha(shiftColor, 0.18)}`, display: 'flex',
                  }}>
                    <CalendarClock size={20} style={{ color: shiftColor }} />
                  </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, mb: 1 }}>
                  <Typography sx={{ fontSize: '2.1rem', fontWeight: 900, color: 'text.primary', letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                    {startTime}
                  </Typography>
                  <ArrowLeft size={18} style={{ color: alpha('#000', 0.3), flexShrink: 0 }} />
                  <Typography sx={{ fontSize: '2.1rem', fontWeight: 900, color: 'text.primary', letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                    {endTime}
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Briefcase size={13} style={{ color: alpha('#000', 0.4), flexShrink: 0 }} />
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: 13 }}>
                    {deptName && <>{deptName}&nbsp;·&nbsp;</>}{dayLabel}
                  </Typography>
                </Box>
              </Box>
            </Box>

          ) : (
            <Box sx={{
              borderRadius: '24px',
              background: isDark ? '#1a2030' : 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)',
              border: `1px solid ${border}`,
              overflow: 'hidden',
              p: 3,
              boxShadow: '0 2px 12px rgba(0,0,0,0.05)',
            }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
                <Chip label="شفتی داهاتوو" size="small" sx={{ bgcolor: '#e2e8f0', color: '#64748b', fontWeight: 700, fontSize: 11 }} />
                <Box sx={{ p: 1, bgcolor: '#e2e8f0', borderRadius: '12px', display: 'flex' }}>
                  <CalendarX size={20} style={{ color: '#94a3b8' }} />
                </Box>
              </Box>
              <Typography sx={{ fontSize: '1.1rem', fontWeight: 800, color: 'text.primary', mb: 0.5 }}>
                هیچ شەفتێک دیاری نەکراوە
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                بۆ ئەمڕۆ و ووتارەکانی داهاتوو شەفتێکت نییە
              </Typography>
            </Box>
          )}
        </motion.div>

        {/* ── Quick Actions ─────────────────────────────────── */}
        <motion.div variants={itemVariants} style={{ marginBottom: 24 }}>
          <Grid container spacing={1.5}>
            {quickActions.map((action, idx) => {
              const Icon = action.icon;
              const isEvenCount = quickActions.length % 2 === 0;
              const isOddLast   = !isEvenCount && idx === quickActions.length - 1;
              const colSpan     = isEvenCount ? 6 : (isOddLast ? 12 : 4);
              return (
                <Grid size={{ xs: colSpan }} key={action.path}>
                  <motion.div whileTap={{ scale: 0.93 }} style={{ height: '100%' }}>
                    <Box
                      onClick={() => {
                        if (action.path === '#scan') {
                          setScannerOpen(true);
                        } else {
                          navigate(action.path);
                        }
                      }}
                      sx={{
                        borderRadius: '20px',
                        background: surface,
                        border: `1.5px solid ${action.border}`,
                        p: isOddLast ? '14px 20px' : '18px 14px',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: isOddLast ? 'row' : 'column',
                        alignItems: 'center',
                        gap: 1.25,
                        height: '100%',
                        boxShadow: '0 2px 12px rgba(0,0,0,0.05)',
                        transition: 'box-shadow 0.15s, transform 0.15s',
                        '&:active': { boxShadow: `0 4px 18px ${action.border}` },
                      }}
                    >
                      <Box sx={{
                        width: 46, height: 46, borderRadius: '14px',
                        bgcolor: action.bg,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        <Icon size={22} style={{ color: action.color }} />
                      </Box>
                      <Typography sx={{
                        fontWeight: 800, fontSize: 12.5,
                        color: 'text.primary',
                        textAlign: isOddLast ? 'left' : 'center',
                        lineHeight: 1.3,
                        flex: 1,
                      }}>
                        {action.label}
                      </Typography>
                    </Box>
                  </motion.div>
                </Grid>
              );
            })}
          </Grid>
        </motion.div>

        {/* ── Recent Activity ──────────────────────────────── */}
        <motion.div variants={itemVariants}>
          <Box sx={{
            borderRadius: '20px',
            background: surface,
            border: `1px solid ${border}`,
            overflow: 'hidden',
            boxShadow: isDark ? '0 2px 16px rgba(0,0,0,0.25)' : '0 2px 16px rgba(0,0,0,0.06)',
          }}>
            {/* Section header */}
            <Box sx={{ px: 2.5, pt: 2.25, pb: 1.75, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Box sx={{
                  width: 28, height: 28, borderRadius: '9px',
                  bgcolor: 'rgba(43,124,238,0.08)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Clock size={14} style={{ color: '#2b7cee' }} />
                </Box>
                <Typography sx={{ fontWeight: 800, fontSize: 14.5, color: 'text.primary', letterSpacing: '-0.02em' }}>
                  دوایین چالاکییەکان
                </Typography>
              </Box>
              <Typography
                variant="caption"
                sx={{
                  color: '#2b7cee', fontWeight: 700, cursor: 'pointer', fontSize: 12,
                  px: 1.25, py: 0.4, borderRadius: '8px',
                  bgcolor: 'rgba(43,124,238,0.07)',
                  '&:active': { opacity: 0.7 },
                }}
                onClick={() => navigate('/attendance')}
              >
                هەمووی ببینە
              </Typography>
            </Box>

            {/* Divider */}
            <Box sx={{ height: '1px', bgcolor: border, mx: 0 }} />

            {/* Activity list */}
            <Box sx={{ pb: 1 }}>
              {activityLoading ? (
                [1, 2, 3].map(i => (
                  <Box key={i} sx={{ px: 2.5, py: 1.5, display: 'flex', gap: 1.5, alignItems: 'center', borderBottom: i < 3 ? `1px solid ${divider}` : 'none' }}>
                    <Skeleton variant="rounded" width={40} height={40} sx={{ borderRadius: '12px', flexShrink: 0 }} />
                    <Box sx={{ flex: 1 }}>
                      <Skeleton variant="text" width="58%" height={16} />
                      <Skeleton variant="text" width="38%" height={13} sx={{ mt: 0.5 }} />
                    </Box>
                    <Skeleton variant="rounded" width={62} height={22} sx={{ borderRadius: '8px' }} />
                  </Box>
                ))

              ) : recentActivity.length === 0 ? (
                <Box sx={{ py: 4, textAlign: 'center' }}>
                  <Box sx={{
                    width: 52, height: 52, borderRadius: '16px',
                    bgcolor: isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc',
                    border: `1px solid ${border}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    mx: 'auto', mb: 1.5,
                  }}>
                    <Clock size={22} style={{ color: '#94a3b8' }} />
                  </Box>
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: 13 }}>
                    هیچ چالاکییەک نییە
                  </Typography>
                  <Typography variant="caption" sx={{ color: '#94a3b8', fontWeight: 500, display: 'block', mt: 0.5 }}>
                    تۆمارەکانی حەزوردانت ئێرە دەردەکەون
                  </Typography>
                </Box>

              ) : (
                recentActivity.map((record, idx) => {
                  const d = new Date(record.date);
                  const dateLabel = `${KU_DAYS[d.getDay()]} ${d.getDate()} ${KU_MONTHS[d.getMonth()]}`;
                  const st = attendanceStatus(record.status);
                  const Icon = st.Icon;
                  const checkIn  = formatTime(record.checkIn);
                  const checkOut = record.checkOut ? formatTime(record.checkOut) : null;
                  const isLast   = idx === recentActivity.length - 1;

                  return (
                    <Box
                      key={record.id ?? idx}
                      sx={{
                        display: 'flex', alignItems: 'center', gap: 1.5,
                        px: 2.5, py: 1.5,
                        borderBottom: isLast ? 'none' : `1px solid ${divider}`,
                      }}
                    >
                      {/* Status icon */}
                      <Box sx={{
                        width: 40, height: 40, borderRadius: '12px',
                        bgcolor: alpha(st.color, isDark ? 0.2 : 0.1),
                        border: `1px solid ${alpha(st.color, 0.2)}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        <Icon size={18} style={{ color: st.color }} />
                      </Box>

                      {/* Date + times */}
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: 13, color: 'text.primary', lineHeight: 1.3 }}>
                          {dateLabel}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500, fontSize: 11 }}>
                          {checkIn !== '—:—' ? `داخوڵبوون: ${checkIn}` : ''}
                          {checkOut ? ` · دەرچوون: ${checkOut}` : ''}
                        </Typography>
                      </Box>

                      {/* Status chip */}
                      <Chip
                        label={st.label}
                        size="small"
                        sx={{
                          bgcolor: alpha(st.color, isDark ? 0.18 : 0.1),
                          color: st.color,
                          fontWeight: 700, fontSize: 11,
                          border: `1px solid ${alpha(st.color, 0.2)}`,
                          height: 24, flexShrink: 0,
                        }}
                      />
                    </Box>
                  );
                })
              )}
            </Box>
          </Box>
        </motion.div>

      </motion.div>

      {/* ── Scanner Modal ── */}
      <Dialog open={scannerOpen} onClose={() => setScannerOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>سکانکردنی کۆدی ئۆتۆمبێل</DialogTitle>
        <DialogContent>
          <Box id="staff-qr-reader" sx={{ width: '100%', mt: 2 }}></Box>
        </DialogContent>
        <DialogActions>
          <MuiButton onClick={() => setScannerOpen(false)}>داخستن</MuiButton>
        </DialogActions>
      </Dialog>

      {/* ── Assign Modal ── */}
      <Dialog open={assignDialogOpen} onClose={() => setAssignDialogOpen(false)}>
        <DialogTitle>وەرگرتنی ئۆتۆمبێل</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1, minWidth: 300 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              ئۆتۆمبێل: {selectedVehicle?.plateNumber} - {selectedVehicle?.model}
            </Typography>
            <TextField
              fullWidth
              label="کیلۆمەترەکانی ئێستا"
              type="number"
              value={assignForm.startMileage}
              onChange={e => setAssignForm({ ...assignForm, startMileage: e.target.value })}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <MuiButton onClick={() => setAssignDialogOpen(false)}>پاشگەزبوونەوە</MuiButton>
          <MuiButton onClick={handleSelfAssign} variant="contained" color="primary">وەرگرتن</MuiButton>
        </DialogActions>
      </Dialog>

      {/* ── Return Modal ── */}
      <Dialog open={returnDialogOpen} onClose={() => setReturnDialogOpen(false)}>
        <DialogTitle>تەسلیمکردنەوەی ئۆتۆمبێل</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1, minWidth: 300 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              ئۆتۆمبێل: {selectedVehicle?.plateNumber} - {selectedVehicle?.model}
            </Typography>
            <TextField
              fullWidth
              label="کیلۆمەترەکانی کۆتایی"
              type="number"
              value={returnForm.endMileage}
              onChange={e => setReturnForm({ ...returnForm, endMileage: e.target.value })}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <MuiButton onClick={() => setReturnDialogOpen(false)}>پاشگەزبوونەوە</MuiButton>
          <MuiButton onClick={handleSelfReturn} variant="contained" color="primary">تەسلیمکردنەوە</MuiButton>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
