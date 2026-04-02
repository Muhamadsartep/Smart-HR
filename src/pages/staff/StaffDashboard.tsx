import React, { useMemo } from 'react';
import { Box, Typography, Grid, Card, CardContent, Avatar, Chip } from '@mui/material';
import { Clock, Umbrella, CalendarClock, Users, Stethoscope, Sunrise, Sun, Sunset, Moon } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

// ── Glass card style ──────────────────────────────────────────────
const glassCard = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};

export default function StaffDashboard() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();

  // ── Time-aware greeting ───────────────────────────────────────
  const { greeting, greetingIcon } = useMemo(() => {
    const h = new Date().getHours();
    if (h < 6)  return { greeting: 'شەوباش', greetingIcon: <Moon size={18} color="#8b5cf6" /> };
    if (h < 12) return { greeting: 'بەیانیباش', greetingIcon: <Sunrise size={18} color="#f59e0b" /> };
    if (h < 17) return { greeting: 'ڕۆژباش', greetingIcon: <Sun size={18} color="#f97316" /> };
    if (h < 21) return { greeting: 'ئێوارباش', greetingIcon: <Sunset size={18} color="#ef4444" /> };
    return { greeting: 'شەوباش', greetingIcon: <Moon size={18} color="#8b5cf6" /> };
  }, []);

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const containerVariants = {
    hidden:  { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.08 } },
  } as const;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemVariants: any = {
    hidden:  { opacity: 0, y: 18 },
    visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 24 } },
  };

  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>
      {/* ── Greeting Header ───────────────────────────────────── */}
      <Box sx={{ mb: 3.5, display: { xs: 'block', md: 'none' } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          {greetingIcon}
          <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.03em', color: 'text.primary' }}>
            {greeting}، {user?.name?.split(' ')[0] || 'Sarah'}
          </Typography>
        </Box>
        <Typography variant="body2" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          {today}
        </Typography>
      </Box>

      <motion.div variants={containerVariants} initial="hidden" animate="visible">
        <Grid container spacing={2.5}>

          {/* ── Upcoming Shift Card ─────────────────────────────── */}
          <Grid size={{ xs: 12 }}>
            <motion.div variants={itemVariants} whileTap={{ scale: 0.985 }}>
              <Box sx={{
                borderRadius: '28px',
                background: 'linear-gradient(135deg, #1e40af 0%, #2b7cee 45%, #0ea5e9 100%)',
                color: 'white',
                position: 'relative',
                overflow: 'hidden',
                p: 3,
                boxShadow: '0 16px 40px rgba(43,124,238,0.25)',
              }}>
                {/* Decorative blobs */}
                <Box sx={{ position: 'absolute', top: -30, right: -30, width: 160, height: 160, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.06)', zIndex: 0 }} />
                <Box sx={{ position: 'absolute', bottom: -20, left: '30%', width: 100, height: 100, borderRadius: '50%', bgcolor: 'rgba(255,255,255,0.04)', zIndex: 0 }} />

                <Box sx={{ position: 'relative', zIndex: 1 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2.5 }}>
                    <Chip
                      label={t('upcoming')}
                      size="small"
                      sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: 'white', fontWeight: 800, fontSize: 11, px: 0.5, border: '1px solid rgba(255,255,255,0.3)' }}
                    />
                    <Box sx={{ p: 1.2, bgcolor: 'rgba(255,255,255,0.12)', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', display: 'flex' }}>
                      <CalendarClock size={22} />
                    </Box>
                  </Box>

                  <Typography sx={{ fontSize: '2.2rem', fontWeight: 900, letterSpacing: '-0.03em', mb: 0.5, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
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
          </Grid>

          {/* ── Quick Actions ─────────────────────────────────── */}
          <Grid size={{ xs: 12 }}>
            <motion.div variants={itemVariants}>
              <Box sx={{ display: 'flex', gap: 2, justifyContent: 'space-around' }}>
                {[
                  { label: t('requestLeave'), icon: <Umbrella size={26} />, color: '#ef4444', gradient: 'linear-gradient(135deg,rgba(254,226,226,0.9) 0%,rgba(252,165,165,0.6) 100%)', path: '/leave' },
                  { label: t('swapShift'), icon: <Users size={26} />, color: '#f59e0b', gradient: 'linear-gradient(135deg,rgba(254,243,199,0.9) 0%,rgba(253,230,138,0.6) 100%)', path: '/roster' },
                  { label: t('clockIn'), icon: <Clock size={26} />, color: '#10b981', gradient: 'linear-gradient(135deg,rgba(220,252,231,0.9) 0%,rgba(167,243,208,0.6) 100%)', path: '/attendance' },
                ].map((action) => (
                  <Box
                    key={action.label}
                    onClick={() => navigate(action.path)}
                    component={motion.div}
                    whileTap={{ scale: 0.93 }}
                    sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', gap: 1 }}
                  >
                    <Box sx={{
                      width: 70, height: 70, borderRadius: '22px',
                      background: action.gradient,
                      ...glassCard,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: action.color,
                      transition: 'transform 0.2s',
                      '&:hover': { transform: 'scale(1.06)' },
                    }}>
                      {action.icon}
                    </Box>
                    <Typography variant="caption" sx={{
                      fontWeight: 700, textAlign: 'center', lineHeight: 1.3,
                      color: 'text.secondary', fontSize: 11, maxWidth: 72,
                    }}>
                      {action.label}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </motion.div>
          </Grid>

          {/* ── Today's Stats Row ─────────────────────────────── */}
          <Grid size={{ xs: 12 }}>
            <motion.div variants={itemVariants}>
              <Box sx={{ ...glassCard, p: 2.5 }}>
                <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'text.secondary', mb: 2, display: 'block' }}>
                  ئامارەکانی ئەمڕۆ
                </Typography>
                <Box sx={{ display: 'flex', gap: 0, '& > *:not(:last-child)': { borderRight: '1px solid', borderColor: 'divider' } }}>
                  {[
                    { label: 'مۆڵەت', value: '12', sub: 'ڕۆژ ماوە', color: '#3b82f6' },
                    { label: 'شیفتەکان', value: '6', sub: 'ئەم مانگە', color: '#10b981' },
                    { label: 'کاتی زیادە', value: '4h', sub: 'کاتی زیادە', color: '#f59e0b' },
                  ].map((stat, i) => (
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
          </Grid>

        </Grid>
      </motion.div>
    </Box>
  );
}
