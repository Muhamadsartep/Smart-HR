import React, { useState, useEffect } from 'react';
import { Box, Typography, Chip, Skeleton } from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Clock, Umbrella, CalendarClock, Users, Stethoscope,
  CalendarX, CheckCircle2, XCircle, AlertCircle, ArrowRight,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { shiftsApi, attendanceApi } from '../../services/api';

// ── Glass card style ──────────────────────────────────────────────
const glassCard: React.CSSProperties & Record<string, unknown> = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};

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
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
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
  if (s === 'ON_TIME')  return { label: 'بەکاتەوە',     color: '#059669', bg: '#d1fae5', Icon: CheckCircle2 };
  if (s === 'LATE')     return { label: 'درەنگ',        color: '#d97706', bg: '#fef3c7', Icon: AlertCircle  };
  if (s === 'ABSENT')   return { label: 'نەهاتوو',      color: '#dc2626', bg: '#fee2e2', Icon: XCircle      };
  if (s === 'ON_LEAVE') return { label: 'مۆڵەتدارە',   color: '#7c3aed', bg: '#ede9fe', Icon: Umbrella     };
  return                       { label: status,          color: '#64748b', bg: '#f1f5f9', Icon: Clock        };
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
  const navigate = useNavigate();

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

  const quickActions = [
    { label: t('requestLeave'), icon: Umbrella,      color: '#ef4444', bg: 'rgba(254,226,226,0.9)', path: '/leave'      },
    { label: t('swapShift'),    icon: Users,          color: '#f59e0b', bg: 'rgba(254,243,199,0.9)', path: '/roster'     },
    { label: t('clockIn'),      icon: Clock,          color: '#10b981', bg: 'rgba(220,252,231,0.9)', path: '/attendance' },
  ];

  // ── Derived shift display values ───────────────────────────────
  const shift       = upcomingData?.shift    ?? null;
  const template    = upcomingData?.template ?? null;
  const startTime   = template?.startTime ?? (shift ? '—:—' : null);
  const endTime     = template?.endTime   ?? (shift ? '—:—' : null);
  const shiftLabel  = template?.label     ?? shift?.type ?? '';
  const deptName    = shift?.employee?.department?.name ?? '';
  const dayLabel    = shift ? shiftDayKu(shift.date) : '';
  const shiftColor  = template?.color    ?? '#3b82f6';
  const shiftBgColor = template?.bgColor ?? null;

  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>

      {/* ── Greeting ─────────────────────────────────────────── */}
      <Box sx={{ mb: 3, display: { xs: 'block', md: 'none' } }}>
        <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.03em', color: 'text.primary' }}>
          {emoji} {greeting}، {user?.name?.split(' ')[0] || ''}
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, mt: 0.3 }}>
          {todayKu}
        </Typography>
      </Box>

      <motion.div variants={containerVariants} initial="hidden" animate="visible">

        {/* ── Upcoming Shift Card ───────────────────────────── */}
        <motion.div variants={itemVariants} style={{ marginBottom: 20 }}>

          {shiftLoading ? (
            <Skeleton variant="rounded" height={160} sx={{ borderRadius: '24px' }} />

          ) : shift ? (
            /* ── Has a shift — premium light card ── */
            <Box sx={{
              borderRadius: '24px',
              background: '#fff',
              border: `1px solid ${alpha(shiftColor, 0.18)}`,
              overflow: 'hidden',
              boxShadow: `0 4px 24px ${alpha(shiftColor, 0.14)}, 0 1px 4px rgba(0,0,0,0.04)`,
            }}>
              {/* Color accent stripe */}
              <Box sx={{
                height: 5,
                background: `linear-gradient(90deg, ${shiftColor} 0%, ${alpha(shiftColor, 0.4)} 100%)`,
              }} />

              <Box sx={{ p: 2.5 }}>
                {/* Header row */}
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

                {/* Time — large, dark, high contrast */}
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, mb: 1 }}>
                  <Typography sx={{
                    fontSize: '2.25rem', fontWeight: 900, color: 'text.primary',
                    letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {startTime}
                  </Typography>
                  <ArrowRight size={18} style={{ color: alpha('#000', 0.3), flexShrink: 0 }} />
                  <Typography sx={{
                    fontSize: '2.25rem', fontWeight: 900, color: 'text.primary',
                    letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {endTime}
                  </Typography>
                </Box>

                {/* Dept & day */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  <Stethoscope size={13} style={{ color: alpha('#000', 0.4), flexShrink: 0 }} />
                  <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: 13 }}>
                    {deptName && <>{deptName}&nbsp;·&nbsp;</>}{dayLabel}
                  </Typography>
                </Box>
              </Box>
            </Box>

          ) : (
            /* ── No upcoming shift — soft neutral card ── */
            <Box sx={{
              borderRadius: '24px',
              background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
              p: 3,
              boxShadow: '0 2px 12px rgba(0,0,0,0.05)',
            }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
                <Chip
                  label="شفتی داهاتوو"
                  size="small"
                  sx={{ bgcolor: '#e2e8f0', color: '#64748b', fontWeight: 700, fontSize: 11 }}
                />
                <Box sx={{ p: 1, bgcolor: '#e2e8f0', borderRadius: '12px', display: 'flex' }}>
                  <CalendarX size={20} style={{ color: '#94a3b8' }} />
                </Box>
              </Box>
              <Typography sx={{ fontSize: '1.15rem', fontWeight: 800, color: 'text.primary', mb: 0.5 }}>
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
          <Box sx={{ display: 'flex', gap: 2, justifyContent: 'space-around' }}>
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <motion.div
                  key={action.path}
                  whileTap={{ scale: 0.92 }}
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', gap: 8 }}
                  onClick={() => navigate(action.path)}
                >
                  <Box sx={{
                    width: 70, height: 70, borderRadius: '22px',
                    background: action.bg,
                    ...glassCard,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: action.color,
                  }}>
                    <Icon size={26} />
                  </Box>
                  <Typography variant="caption" sx={{
                    fontWeight: 700, textAlign: 'center', lineHeight: 1.3,
                    color: 'text.secondary', fontSize: 11,
                  }}>
                    {action.label}
                  </Typography>
                </motion.div>
              );
            })}
          </Box>
        </motion.div>

        {/* ── Recent Activity ──────────────────────────────── */}
        <motion.div variants={itemVariants}>
          <Box sx={{
            borderRadius: '20px',
            background: '#fff',
            border: '1px solid #f1f5f9',
            overflow: 'hidden',
            boxShadow: '0 2px 16px rgba(0,0,0,0.05)',
          }}>
            {/* Section header */}
            <Box sx={{ px: 2.5, pt: 2.25, pb: 1.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography sx={{ fontWeight: 800, fontSize: 15, color: 'text.primary', letterSpacing: '-0.02em' }}>
                دوایین چالاکییەکان
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: '#3b82f6', fontWeight: 700, cursor: 'pointer', fontSize: 12 }}
                onClick={() => navigate('/attendance')}
              >
                هەمووی ببینە
              </Typography>
            </Box>

            {/* Divider */}
            <Box sx={{ height: '1px', bgcolor: '#f1f5f9', mx: 2.5 }} />

            {/* Activity list */}
            <Box sx={{ px: 2, pb: 1.5, pt: 1 }}>
              {activityLoading ? (
                [1, 2, 3].map(i => (
                  <Box key={i} sx={{ py: 1.25, display: 'flex', gap: 1.5, alignItems: 'center' }}>
                    <Skeleton variant="circular" width={38} height={38} />
                    <Box sx={{ flex: 1 }}>
                      <Skeleton variant="text" width="60%" height={16} />
                      <Skeleton variant="text" width="40%" height={13} sx={{ mt: 0.5 }} />
                    </Box>
                  </Box>
                ))

              ) : recentActivity.length === 0 ? (
                /* ── Empty state ── */
                <Box sx={{ py: 3.5, textAlign: 'center' }}>
                  <Box sx={{
                    width: 52, height: 52, borderRadius: '16px',
                    bgcolor: '#f8fafc', border: '1px solid #e2e8f0',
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
                /* ── Activity rows ── */
                recentActivity.map((record, idx) => {
                  const d = new Date(record.date);
                  const dateLabel = `${KU_DAYS[d.getDay()]} ${d.getDate()} ${KU_MONTHS[d.getMonth()]}`;
                  const st = attendanceStatus(record.status);
                  const Icon = st.Icon;
                  const checkIn  = formatTime(record.checkIn);
                  const checkOut = record.checkOut ? formatTime(record.checkOut) : null;

                  return (
                    <Box
                      key={record.id ?? idx}
                      sx={{
                        display: 'flex', alignItems: 'center', gap: 1.5,
                        py: 1.4,
                        borderBottom: idx < recentActivity.length - 1 ? '1px solid #f8fafc' : 'none',
                      }}
                    >
                      {/* Icon circle */}
                      <Box sx={{
                        width: 40, height: 40, borderRadius: '14px',
                        bgcolor: st.bg, display: 'flex', alignItems: 'center', justifyContent: 'center',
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
                          bgcolor: st.bg, color: st.color,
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
    </Box>
  );
}
