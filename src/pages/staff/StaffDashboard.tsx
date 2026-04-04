import React from 'react';
import { Box, Typography, Avatar, Chip } from '@mui/material';
import { Clock, Umbrella, CalendarClock, Users, Stethoscope } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

// ── Glass card style ──────────────────────────────────────────────
const glassCard: React.CSSProperties & Record<string, unknown> = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};

// ── Time-aware greeting (no JSX in function) ──────────────────────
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

  const { text: greeting, emoji } = getGreeting();
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const quickActions = [
    { label: t('requestLeave'), icon: Umbrella, color: '#ef4444', bg: 'rgba(254,226,226,0.9)', path: '/leave' },
    { label: t('swapShift'),    icon: Users,    color: '#f59e0b', bg: 'rgba(254,243,199,0.9)', path: '/roster' },
    { label: t('clockIn'),      icon: Clock,    color: '#10b981', bg: 'rgba(220,252,231,0.9)', path: '/attendance' },
  ];

  const stats = [
    { label: 'مۆڵەت',   value: '12', sub: 'ڕۆژ ماوە',   color: '#3b82f6' },
    { label: 'شیفتەکان', value: '6',  sub: 'ئەم مانگە',  color: '#10b981' },
    { label: 'کاتی زیادە', value: '4h', sub: 'ئەم هەفتەیە', color: '#f59e0b' },
  ];

  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>
      {/* ── Greeting ─────────────────────────────────────────── */}
      <Box sx={{ mb: 3, display: { xs: 'block', md: 'none' } }}>
        <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.03em', color: 'text.primary' }}>
          {emoji} {greeting}، {user?.name?.split(' ')[0] || ''}
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600, mt: 0.3 }}>
          {today}
        </Typography>
      </Box>

      <motion.div variants={containerVariants} initial="hidden" animate="visible">

        {/* ── Upcoming Shift Card ───────────────────────────── */}
        <motion.div variants={itemVariants} style={{ marginBottom: 20 }}>
          <Box sx={{
            borderRadius: '28px',
            background: 'linear-gradient(135deg, #1e40af 0%, #2b7cee 50%, #0ea5e9 100%)',
            color: 'white',
            position: 'relative',
            overflow: 'hidden',
            p: 3,
            boxShadow: '0 16px 40px rgba(43,124,238,0.25)',
          }}>
            <Box sx={{ position: 'absolute', top: -30, right: -30, width: 160, height: 160, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.05)' }} />
            <Box sx={{ position: 'absolute', bottom: -20, left: '30%', width: 100, height: 100, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.04)' }} />

            <Box sx={{ position: 'relative', zIndex: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2.5 }}>
                <Chip
                  label={t('upcoming')}
                  size="small"
                  sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: 'white', fontWeight: 800, fontSize: 11, border: '1px solid rgba(255,255,255,0.3)' }}
                />
                <Box sx={{ p: 1.2, bgcolor: 'rgba(255,255,255,0.12)', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', display: 'flex' }}>
                  <CalendarClock size={22} />
                </Box>
              </Box>

              <Typography sx={{ fontSize: '2.1rem', fontWeight: 900, letterSpacing: '-0.03em', mb: 0.5, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                16:00 → 08:00
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 3 }}>
                <Stethoscope size={14} style={{ opacity: 0.8 }} />
                <Typography variant="body2" sx={{ opacity: 0.9, fontWeight: 600 }}>
                  ICU — Ward 4A &nbsp;·&nbsp; {t('today')}
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 2, borderTop: '1px solid rgba(255,255,255,0.18)' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, opacity: 0.9, fontSize: 12 }}>
                  {t('colleaguesOnShift')} 4+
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
        </motion.div>

        {/* ── Quick Actions ─────────────────────────────────── */}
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

        {/* ── Stats Row ─────────────────────────────────────── */}
        <motion.div variants={itemVariants}>
          <Box sx={{ ...glassCard, p: 2.5 }}>
            <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'text.secondary', mb: 2, display: 'block' }}>
              ئامارەکانی ئەمڕۆ
            </Typography>
            <Box sx={{ display: 'flex', '& > *:not(:last-child)': { borderRight: '1px solid', borderColor: 'divider' } }}>
              {stats.map((stat, i) => (
                <Box key={i} sx={{ flex: 1, textAlign: 'center', px: 1 }}>
                  <Typography sx={{ fontSize: '1.6rem', fontWeight: 900, color: stat.color, lineHeight: 1, mb: 0.3 }}>
                    {stat.value}
                  </Typography>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', fontSize: 11 }}>
                    {stat.label}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 10 }}>
                    {stat.sub}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Box>
        </motion.div>

      </motion.div>
    </Box>
  );
}
