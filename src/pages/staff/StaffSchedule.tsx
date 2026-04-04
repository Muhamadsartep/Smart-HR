import React, { useState, useEffect } from 'react';
import {
  Box, Typography, Button, CircularProgress,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem
} from '@mui/material';
import { Calendar as CalendarIcon, Repeat, Clock, MapPin, AlertCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { shiftsApi } from '../../services/api';

// ── Glass card style ──────────────────────────────────────────
const glass = {
  background: 'rgba(255,255,255,0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  border: '1px solid rgba(255,255,255,0.55)',
  borderRadius: '24px',
  boxShadow: '0 8px 32px rgba(31,38,135,0.07)',
};

// ── Shift type → display label + time range ───────────────────
function shiftDisplay(type: string) {
  const t = (type || '').toUpperCase();
  if (t === 'DAY')     return { label: 'ڕۆژانە',    time: '08:00 - 16:00', color: '#3b82f6', bg: 'rgba(219,234,254,0.9)' };
  if (t === 'NIGHT')   return { label: 'شەوانە',    time: '20:00 - 06:00', color: '#8b5cf6', bg: 'rgba(237,233,254,0.9)' };
  if (t === 'EVENING') return { label: 'ئێوارانە',  time: '16:00 - 00:00', color: '#f59e0b', bg: 'rgba(254,243,199,0.9)' };
  if (t === 'OFF')     return { label: 'پشووە',     time: '—',             color: '#94a3b8', bg: 'rgba(241,245,249,0.9)' };
  return { label: type, time: '—', color: '#64748b', bg: 'rgba(241,245,249,0.9)' };
}

function statusDisplay(status: string) {
  const s = (status || '').toUpperCase();
  if (s === 'SCHEDULED') return { label: 'دیاریکراوە', color: '#059669', bg: 'rgba(220,252,231,0.9)', border: 'rgba(134,239,172,0.6)' };
  if (s === 'COMPLETED') return { label: 'تەواوبووە',  color: '#3b82f6', bg: 'rgba(219,234,254,0.9)', border: 'rgba(147,197,253,0.6)' };
  if (s === 'CANCELLED') return { label: 'هەڵوەشراوەتەوە', color: '#ef4444', bg: 'rgba(254,226,226,0.9)', border: 'rgba(252,165,165,0.6)' };
  return { label: status, color: '#64748b', bg: 'rgba(241,245,249,0.9)', border: 'rgba(203,213,225,0.6)' };
}

function formatDate(dt: string | Date) {
  return new Date(dt).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
}

// ── Component ─────────────────────────────────────────────────
export default function StaffSchedule() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [shifts, setShifts]       = useState<any[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState<string | null>(null);
  const [swapOpen, setSwapOpen]   = useState(false);
  const [swapShift, setSwapShift] = useState('');

  useEffect(() => { fetchShifts(); }, [user?.id]);

  const fetchShifts = async () => {
    if (!user?.id) return;
    setLoading(true);
    setError(null);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Fetch all shifts for this employee (no date filter — we filter client-side for future)
      const all = await shiftsApi.getAll({ employeeId: user.id });

      // Only show today onwards, sorted ascending
      const upcoming = all
        .filter((s: any) => new Date(s.date) >= today)
        .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());

      setShifts(upcoming);
    } catch (e) {
      setError('شیفتەکان بارنەبوون. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const itemVariants: any = {
    hidden:  { opacity: 0, y: 16 },
    visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 360, damping: 28 } },
  };

  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>
      {/* ── Header ─────────────────────────────────────────── */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 900, letterSpacing: '-0.02em' }}>{t('schedules')}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            شیفتە داهاتووەکانت
          </Typography>
        </Box>
        <Button
          variant="outlined"
          size="small"
          startIcon={<Repeat size={15} />}
          onClick={() => setSwapOpen(true)}
          disabled={shifts.length === 0}
          sx={{ borderRadius: 99, fontWeight: 700, fontSize: 12, borderColor: 'divider', color: 'text.secondary' }}>
          {t('requestSwap')}
        </Button>
      </Box>

      {/* ── Content ────────────────────────────────────────── */}
      {loading ? (
        <Box sx={{ ...glass, p: 6, textAlign: 'center' }}>
          <CircularProgress size={32} sx={{ color: '#2b7cee', mb: 2 }} />
          <Typography variant="body2" color="text.secondary">شیفتەکان دەگێرێن…</Typography>
        </Box>
      ) : error ? (
        <Box sx={{ ...glass, p: 4, textAlign: 'center' }}>
          <Typography variant="body2" color="error" sx={{ mb: 2 }}>{error}</Typography>
          <Button variant="outlined" size="small" onClick={fetchShifts} sx={{ borderRadius: 99 }}>
            دووبارە هەوڵبدەرەوە
          </Button>
        </Box>
      ) : shifts.length === 0 ? (
        <Box sx={{ ...glass, p: 6, textAlign: 'center' }}>
          <CalendarIcon size={40} color="#94a3b8" style={{ margin: '0 auto 12px' }} />
          <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.secondary' }}>
            هیچ شیفتی داهاتوویەک نییە
          </Typography>
          <Typography variant="caption" color="text.secondary">
            دەستەی HR شیفتی تازەت دابین دەکات
          </Typography>
        </Box>
      ) : (
        <motion.div
          variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.07 } } }}
          initial="hidden" animate="visible"
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {shifts.map((shift) => {
              const disp   = shiftDisplay(shift.type);
              const status = statusDisplay(shift.status);
              const isOff  = (shift.type || '').toUpperCase() === 'OFF';
              const isToday = new Date(shift.date).toDateString() === new Date().toDateString();
              const dept   = shift.employee?.department?.name || '';

              return (
                <motion.div key={shift.id} variants={itemVariants}>
                  <Box sx={{
                    ...glass,
                    p: 2.5,
                    border: isToday ? '2px solid rgba(43,124,238,0.35)' : '1px solid rgba(255,255,255,0.55)',
                    position: 'relative',
                    overflow: 'hidden',
                  }}>
                    {/* Today badge */}
                    {isToday && (
                      <Box sx={{ position: 'absolute', top: 0, left: 0, px: 1.5, py: 0.3, borderRadius: '24px 0 12px 0',
                        bgcolor: 'rgba(43,124,238,0.12)', border: '1px solid rgba(43,124,238,0.2)' }}>
                        <Typography variant="caption" sx={{ fontWeight: 800, color: '#2b7cee', fontSize: 10 }}>ئەمڕۆ</Typography>
                      </Box>
                    )}

                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mt: isToday ? 1.5 : 0 }}>
                      <Box sx={{ flex: 1 }}>
                        {/* Date */}
                        <Typography variant="body2" sx={{ fontWeight: 800, mb: 0.5 }}>
                          {formatDate(shift.date)}
                        </Typography>

                        {/* Time */}
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, mb: dept ? 0.5 : 0 }}>
                          <Box sx={{ px: 1.2, py: 0.3, borderRadius: 99, bgcolor: disp.bg,
                            border: `1px solid ${disp.color}30`, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                            <Clock size={12} color={disp.color} />
                            <Typography variant="caption" sx={{ fontWeight: 800, color: disp.color, fontSize: 11 }}>
                              {isOff ? disp.label : disp.time}
                            </Typography>
                          </Box>
                          {!isOff && (
                            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: 11 }}>
                              {disp.label}
                            </Typography>
                          )}
                        </Box>

                        {/* Department */}
                        {dept && (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, mt: 0.5 }}>
                            <MapPin size={11} color="#94a3b8" />
                            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, fontSize: 11 }}>
                              {dept}
                            </Typography>
                          </Box>
                        )}
                      </Box>

                      {/* Status pill */}
                      <Box sx={{ px: 1.2, py: 0.4, borderRadius: 99, bgcolor: status.bg, border: `1px solid ${status.border}` }}>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: status.color, fontSize: 10 }}>
                          {status.label}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                </motion.div>
              );
            })}
          </Box>
        </motion.div>
      )}

      {/* ── Shift Swap Dialog ───────────────────────────────── */}
      <Dialog open={swapOpen} onClose={() => setSwapOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>{t('shiftSwap')}</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, mt: 1 }}>
            <TextField select fullWidth label="شیفتەکەت هەڵبژێرە" value={swapShift}
              onChange={e => setSwapShift(e.target.value)}>
              {shifts.filter(s => (s.type || '').toUpperCase() !== 'OFF').map(s => (
                <MenuItem key={s.id} value={s.id}>
                  {formatDate(s.date)} ({shiftDisplay(s.type).time})
                </MenuItem>
              ))}
            </TextField>

            <TextField select fullWidth label={t('selectColleague')}>
              <MenuItem value="1">Dr. Emily Chen (Emergency)</MenuItem>
              <MenuItem value="2">Linda Kim (Neuro)</MenuItem>
              <MenuItem value="3">James Lee (ICU)</MenuItem>
            </TextField>

            <TextField fullWidth label={t('reason')} multiline rows={2} />

            <Box sx={{ p: 2, bgcolor: 'rgba(219,234,254,0.6)', borderRadius: 3, display: 'flex', gap: 1.5,
              border: '1px solid rgba(147,197,253,0.5)' }}>
              <AlertCircle size={20} color="#0284c7" style={{ flexShrink: 0 }} />
              <Typography variant="caption" color="info.main">
                هاوکارەکەت دەبێت داواکارییەکە قبوڵ بکات، پاشان دەگات بە سەرۆکی بەش بۆ پەسەندکردنی کۆتایی.
              </Typography>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={() => setSwapOpen(false)} color="inherit" sx={{ fontWeight: 600 }}>پاشگەزبوونەوە</Button>
          <Button variant="contained" onClick={() => setSwapOpen(false)} disabled={!swapShift} sx={{ fontWeight: 700, borderRadius: 2 }}>
            ناردنی داواکاری
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
