import React, { useState, useEffect } from 'react';
import { Box, Typography, Avatar, Chip, Skeleton } from '@mui/material';
import { Clock, Umbrella, CalendarClock, Users, Stethoscope, CalendarX } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { shiftsApi } from '../../services/api';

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

function localDateStr(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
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

// ── Time-aware greeting ───────────────────────────────────────────
function getGreeting(): { text: string; emoji: string } {
  const h = new Date().getHours();
  if (h < 6)  return { text: 'شەوباش',    emoji: '🌙' };
  if (h < 12) return { text: 'بەیانیباش', emoji: '🌅' };
  if (h < 17) return { text: 'ڕۆژباش',    emoji: '☀️' };
  if (h < 21) return { text: 'ئێوارباش',  emoji: '🌇' };
  return       { text: 'شەوباش',    emoji: '🌙' };
}

const containerVariants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.09 } },
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const itemVariants: any = {
  hidden:  { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 360, damping: 26 } },
};

export default function StaffDashboard() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();

  // ── State ──────────────────────────────────────────────────────
  const [upcomingData, setUpcomingData] = useState<{
    shift: any;
    template: any | null;
  } | null | undefined>(undefined); // undefined = loading, null = no shift
  const [shiftLoading, setShiftLoading] = useState(true);

  // ── Fetch upcoming shift ───────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    setShiftLoading(true);
    shiftsApi.getUpcoming(user.id)
      .then(data => setUpcomingData(data ?? null))
      .catch(() => setUpcomingData(null))
      .finally(() => setShiftLoading(false));
  }, [user?.id]);

  const { text: greeting, emoji } = getGreeting();
  const todayKu = formatKurdishDate(new Date());

  const quickActions = [
    { label: t('requestLeave'), icon: Umbrella, color: '#ef4444', bg: 'rgba(254,226,226,0.9)', path: '/leave' },
    { label: t('swapShift'),    icon: Users,    color: '#f59e0b', bg: 'rgba(254,243,199,0.9)', path: '/roster' },
    { label: t('clockIn'),      icon: Clock,    color: '#10b981', bg: 'rgba(220,252,231,0.9)', path: '/attendance' },
  ];

  // ── Derived shift display values ───────────────────────────────
  const shift    = upcomingData?.shift    ?? null;
  const template = upcomingData?.template ?? null;
  const startTime = template?.startTime ?? (shift ? '—:—' : null);
  const endTime   = template?.endTime   ?? (shift ? '—:—' : null);
  const shiftLabel = template?.label ?? shift?.type ?? '';
  const deptName   = shift?.employee?.department?.name ?? '';
  const dayLabel   = shift ? shiftDayKu(shift.date) : '';
  const shiftColor  = template?.color   ?? '#2b7cee';
  const shiftBgColor = template?.bgColor ?? null;

  // ── Render ─────────────────────────────────────────────────────
  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>

      {/* ── Greeting ───────────────────────────────────────────── */}
      <Box sx={{ mb: 3, display: { xs: 'block', md: 'none' } }}>
        <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.03em', color: 'text.primary' }}>
          {emoji} {greeting}، {user?.name?.split(' ')[0] || ''}
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, mt: 0.3 }}>
          {todayKu}
        </Typography>
      </Box>

      <motion.div variants={containerVariants} initial="hidden" animate="visible">

        {/* ── Upcoming Shift Card ─────────────────────────────── */}
        <motion.div variants={itemVariants} style={{ marginBottom: 20 }}>

          {/* Loading skeleton */}
          {shiftLoading ? (
            <Skeleton variant="rounded" height={190} sx={{ borderRadius: '28px' }} />

          ) : shift ? (
            /* ── Has a shift ── */
            <Box sx={{
              borderRadius: '28px',
              background: `linear-gradient(135deg, #1e40af 0%, ${shiftColor} 60%, #0ea5e9 100%)`,
              color: 'white',
              position: 'relative',
              overflow: 'hidden',
              p: 3,
              boxShadow: `0 16px 40px rgba(43,124,238,0.25)`,
            }}>
              {/* Decorative circles */}
              <Box sx={{ position: 'absolute', top: -30, right: -30, width: 160, height: 160, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.05)' }} />
              <Box sx={{ position: 'absolute', bottom: -20, left: '30%', width: 100, height: 100, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.04)' }} />

              <Box sx={{ position: 'relative', zIndex: 1 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2.5 }}>
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                    <Chip
                      label={t('upcoming')}
                      size="small"
                      sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: 'white', fontWeight: 800, fontSize: 11, border: '1px solid rgba(255,255,255,0.3)' }}
                    />
                    {shiftLabel && (
                      <Chip
                        label={shiftLabel}
                        size="small"
                        sx={{
                          bgcolor: shiftBgColor ? shiftBgColor : 'rgba(255,255,255,0.15)',
                          color: shiftBgColor ? shiftColor : 'white',
                          fontWeight: 800, fontSize: 11,
                          border: '1px solid rgba(255,255,255,0.25)',
                        }}
                      />
                    )}
                  </Box>
                  <Box sx={{ p: 1.2, bgcolor: 'rgba(255,255,255,0.12)', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', display: 'flex' }}>
                    <CalendarClock size={22} />
                  </Box>
                </Box>

                {/* Time display */}
                <Typography sx={{ fontSize: '2.1rem', fontWeight: 900, letterSpacing: '-0.03em', mb: 0.5, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                  {startTime} → {endTime}
                </Typography>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                  <Stethoscope size={14} style={{ opacity: 0.8 }} />
                  <Typography variant="body2" sx={{ opacity: 0.9, fontWeight: 600 }}>
                    {deptName && <>{deptName}&nbsp;·&nbsp;</>}{dayLabel}
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 2, borderTop: '1px solid rgba(255,255,255,0.18)' }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, opacity: 0.9, fontSize: 12 }}>
                    {t('colleaguesOnShift')}
                  </Typography>
                  <Box sx={{ display: 'flex' }}>
                    {[1, 2, 3].map((i) => (
                      <Avatar
                        key={i}
                        src={`https://i.pravatar.cc/150?u=${i + 10}`}
                        sx={{ width: 30, height: 30, border: '2px solid rgba(255,255,255,0.4)', ml: i === 1 ? 0 : -1.2 }}
                      />
                    ))}
                  </Box>
                </Box>
              </Box>
            </Box>

          ) : (
            /* ── No upcoming shift ── */
            <Box sx={{
              borderRadius: '28px',
              background: 'linear-gradient(135deg, #374151 0%, #4B5563 100%)',
              color: 'white',
              position: 'relative',
              overflow: 'hidden',
              p: 3,
              boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
            }}>
              <Box sx={{ position: 'absolute', top: -30, right: -30, width: 160, height: 160, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.04)' }} />
              <Box sx={{ position: 'absolute', bottom: -20, left: '30%', width: 100, height: 100, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.03)' }} />

              <Box sx={{ position: 'relative', zIndex: 1 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2.5 }}>
                  <Chip
                    label={t('upcoming')}
                    size="small"
                    sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.8)', fontWeight: 800, fontSize: 11, border: '1px solid rgba(255,255,255,0.2)' }}
                  />
                  <Box sx={{ p: 1.2, bgcolor: 'rgba(255,255,255,0.08)', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.15)', display: 'flex' }}>
                    <CalendarX size={22} />
                  </Box>
                </Box>

                <Typography sx={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em', mb: 0.75, opacity: 0.95 }}>
                  هیچ شەفتێک دیاری نەکراوە
                </Typography>
                <Typography variant="body2" sx={{ opacity: 0.65, fontWeight: 500 }}>
                  بۆ ئەمڕۆ و ووتارەکانی داهاتوو شەفتێکت نییە
                </Typography>
              </Box>
            </Box>
          )}
        </motion.div>

        {/* ── Quick Actions ──────────────────────────────────── */}
        <motion.div variants={itemVariants} style={{ marginBottom: 20 }}>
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

      </motion.div>
    </Box>
  );
}
