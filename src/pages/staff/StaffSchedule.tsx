import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Button, CircularProgress,
  Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, MenuItem, Snackbar, Alert, Avatar, Chip,
} from '@mui/material';
import AnimatedState from '../../components/AnimatedState';
import loadingImg from '@assets/loading.png';
import emptyImg   from '@assets/empty.png';
import { Calendar as CalendarIcon, Repeat, Clock, MapPin, AlertCircle, Users, User } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeMode } from '../../contexts/ThemeContext';
import { shiftsApi, employeesApi, shiftSwapsApi } from '../../services/api';

// ── Kurdish locale helpers ────────────────────────────────────────
const KU_DAYS   = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
const KU_MONTHS = [
  'کانوونی دووەم', 'شوبات', 'ئازار', 'نیسان', 'ئایار', 'حوزەیران',
  'تەمموز', 'ئاب', 'ئەیلوول', 'تشرینی یەکەم', 'تشرینی دووەم', 'کانوونی یەکەم',
];

function kuDate(dateStr: string): string {
  const d = new Date(dateStr);
  return `${KU_DAYS[d.getDay()]} ${d.getDate()} ${KU_MONTHS[d.getMonth()]}`;
}

function localDateStr(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── Shift display — template-first, LEGACY_META fallback ─────────
const LEGACY: Record<string, { label: string; time: string; color: string; bg: string }> = {
  DAY:     { label: 'ڕۆژانە',   time: '08:00 - 16:00', color: '#3b82f6', bg: 'rgba(219,234,254,0.9)' },
  MORNING: { label: 'بەیانی',   time: '08:00 - 14:00', color: '#10b981', bg: 'rgba(220,252,231,0.9)' },
  EVENING: { label: 'ئێوارانە', time: '14:00 - 20:00', color: '#f59e0b', bg: 'rgba(254,243,199,0.9)' },
  NIGHT:   { label: 'شەوانە',   time: '20:00 - 08:00', color: '#8b5cf6', bg: 'rgba(237,233,254,0.9)' },
  OFF:     { label: 'پشووە',    time: '—',             color: '#94a3b8', bg: 'rgba(241,245,249,0.9)' },
};

function shiftDisplay(type: string, template?: any) {
  if (template) {
    return {
      label: template.label ?? type,
      time:  `${template.startTime} - ${template.endTime}`,
      color: template.color  ?? '#64748b',
      bg:    template.bgColor ?? 'rgba(241,245,249,0.9)',
    };
  }
  return LEGACY[(type || '').toUpperCase()] ?? { label: type, time: '—', color: '#64748b', bg: 'rgba(241,245,249,0.9)' };
}

function statusDisplay(status: string) {
  const s = (status || '').toUpperCase();
  if (s === 'SCHEDULED') return { label: 'دیاریکراوە',     color: '#059669', bg: 'rgba(220,252,231,0.9)', border: 'rgba(134,239,172,0.6)' };
  if (s === 'COMPLETED') return { label: 'تەواوبووە',      color: '#3b82f6', bg: 'rgba(219,234,254,0.9)', border: 'rgba(147,197,253,0.6)' };
  if (s === 'CANCELLED') return { label: 'هەڵوەشراوەتەوە', color: '#ef4444', bg: 'rgba(254,226,226,0.9)', border: 'rgba(252,165,165,0.6)' };
  return { label: status, color: '#64748b', bg: 'rgba(241,245,249,0.9)', border: 'rgba(203,213,225,0.6)' };
}

const ITEM_VARIANTS: any = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 380, damping: 30 } },
  exit:    { opacity: 0, y: -10, transition: { duration: 0.15 } },
};

// ─────────────────────────────────────────────────────────────────
export default function StaffSchedule() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { mode } = useThemeMode();
  const isDark = mode === 'dark';
  const glass = {
    background: isDark ? 'rgba(17,19,24,0.85)' : 'rgba(255,255,255,0.72)',
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
    border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(255,255,255,0.55)',
    borderRadius: '24px',
    boxShadow: isDark ? '0 8px 32px rgba(0,0,0,0.4)' : '0 8px 32px rgba(31,38,135,0.07)',
  };

  // ── Tab: 0 = my shifts, 1 = colleagues ───────────────────────
  const [tab, setTab] = useState(0);

  // ── My shifts ─────────────────────────────────────────────────
  const [shifts, setShifts]     = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [pendingSwapShiftIds, setPendingSwapShiftIds] = useState<Set<string>>(new Set());

  // ── Colleagues' shifts ────────────────────────────────────────
  const [colleagueShifts, setColleagueShifts]   = useState<any[]>([]);
  const [colleagueLoading, setColleagueLoading] = useState(false);
  const [colleagueError, setColleagueError]     = useState<string | null>(null);

  // ── Swap dialog ───────────────────────────────────────────────
  const [swapOpen, setSwapOpen]           = useState(false);
  const [swapShiftId, setSwapShiftId]     = useState('');
  const [swapColleagueId, setSwapColleagueId] = useState('');
  const [swapTargetShiftId, setSwapTargetShiftId] = useState('');
  const [swapReason, setSwapReason]       = useState('');
  const [colleagues, setColleagues]       = useState<any[]>([]);
  const [colleaguesLoading, setColleaguesLoading] = useState(false);
  const [submitting, setSubmitting]       = useState(false);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error'; msg: string }>({ open: false, severity: 'success', msg: '' });

  // ── Fetch my shifts ───────────────────────────────────────────
  const fetchShifts = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError(null);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const [all, swaps] = await Promise.all([
        shiftsApi.getAll({ employeeId: user.id }),
        shiftSwapsApi.getAll()
      ]);
      const upcoming = all
        .filter((s: any) => new Date(s.date) >= today)
        .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
      setShifts(upcoming);
      
      const pendingIds = new Set<string>();
      swaps.forEach((s: any) => {
        if (['PENDING_COLLEAGUE', 'PENDING_DEPT_HEAD', 'PENDING_HR'].includes(s.status)) {
          if (s.requestedShiftId) pendingIds.add(s.requestedShiftId);
          if (s.targetShiftId) pendingIds.add(s.targetShiftId);
        }
      });
      setPendingSwapShiftIds(pendingIds);
    } catch {
      setError('شیفتەکان بارنەبوون. تکایە دووبارە هەوڵبدەرەوە.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { fetchShifts(); }, [fetchShifts]);

  // ── Fetch colleagues' shifts when tab switches to 1 ───────────
  const fetchColleagueShifts = useCallback(async () => {
    if (!user?.id || !user?.departmentId) return;
    setColleagueLoading(true);
    setColleagueError(null);
    try {
      const data = await shiftsApi.getColleagues(user.departmentId, user.id);
      setColleagueShifts(data);
    } catch {
      setColleagueError('شیفتی هاوکاران بارنەبوون.');
    } finally {
      setColleagueLoading(false);
    }
  }, [user?.id, user?.departmentId]);

  useEffect(() => {
    if (tab === 1) fetchColleagueShifts();
  }, [tab, fetchColleagueShifts]);

  // ── Fetch colleagues + their shifts for swap dialog ──────────
  const openSwapDialog = async () => {
    setSwapOpen(true);
    setSwapShiftId('');
    setSwapColleagueId('');
    setSwapTargetShiftId('');
    setSwapReason('');
    if (!user?.departmentId) return;
    // Fetch colleagues list and their shifts in parallel so the
    // same-shift validation works without needing to visit tab 1 first
    const needColleagues = colleagues.length === 0;
    const needShifts     = colleagueShifts.length === 0;
    if (!needColleagues && !needShifts) return;
    setColleaguesLoading(true);
    try {
      const fetches: Promise<any>[] = [];
      if (needColleagues) fetches.push(employeesApi.getAll({ department: user.departmentId }));
      if (needShifts)     fetches.push(shiftsApi.getColleagues(user.departmentId, user.id));
      const results = await Promise.all(fetches);
      let idx = 0;
      if (needColleagues) { setColleagues(results[idx].filter((e: any) => e.id !== user.id)); idx++; }
      if (needShifts)     { setColleagueShifts(results[idx]); }
    } catch {
      setColleagues([]);
    } finally {
      setColleaguesLoading(false);
    }
  };

  // ── Submit swap request ───────────────────────────────────────
  const handleSubmitSwap = async () => {
    if (!user?.id || !swapShiftId || !swapColleagueId) return;

    // Block same-shift swap — the guard also fires here so the API is
    // never called even if the UI button is somehow bypassed
    if (sameShiftBlocked) {
      setToast({
        open: true,
        severity: 'error',
        msg: 'ناتوانیت شفت بگۆڕیتەوە لەگەڵ کارمەندێک کە لە هەمان کاتی تۆدا دەوام دەکات!',
      });
      return;
    }

    setSubmitting(true);
    try {
      await shiftSwapsApi.create({
        requesterId:      user.id,
        targetEmployeeId: swapColleagueId,
        requestedShiftId: swapShiftId,
        targetShiftId:    swapTargetShiftId || undefined,
        reason:           swapReason || undefined,
      });
      setSwapOpen(false);
      setToast({ open: true, severity: 'success', msg: 'داواکاری گۆڕینی شیفت بە سەرکەوتوویی نێردرا!' });
    } catch (err: any) {
      setToast({ open: true, severity: 'error', msg: err?.message || 'هەڵەیەک ڕوویدا. تکایە دووبارە هەوڵبدەرەوە.' });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Non-OFF upcoming shifts for dropdown ─────────────────────
  const swappableShifts = shifts.filter(s => (s.type || '').toUpperCase() !== 'OFF');

  // ── Selected requester shift details ─────────────────────────
  const selectedRequesterShift = useMemo(
    () => swappableShifts.find(s => s.id === swapShiftId) ?? null,
    [swappableShifts, swapShiftId]
  );

  // ── Returns true if a colleague is already on the SAME shift ─
  // Comparison uses template startTime/endTime when available,
  // otherwise falls back to the shiftType enum (DAY/NIGHT/…).
  const isSameShiftAsRequester = useCallback((colleagueId: string): boolean => {
    if (!selectedRequesterShift) return false;
    const reqDate  = new Date(selectedRequesterShift.date).toDateString();
    const reqType  = (selectedRequesterShift.type || '').toUpperCase();
    const reqStart = selectedRequesterShift.template?.startTime ?? '';
    const reqEnd   = selectedRequesterShift.template?.endTime   ?? '';

    return colleagueShifts.some((cs: any) => {
      // Match the employee — API returns shifts with employee nested or as flat id
      const csEmpId = String(cs.employee?.id ?? cs.employeeId ?? '');
      if (csEmpId !== String(colleagueId)) return false;
      if (new Date(cs.date).toDateString() !== reqDate) return false;
      // Prefer template-based time comparison; fall back to type enum
      if (reqStart && cs.template?.startTime) {
        return cs.template.startTime === reqStart && cs.template.endTime === reqEnd;
      }
      return (cs.type || '').toUpperCase() === reqType;
    });
  }, [selectedRequesterShift, colleagueShifts]);

  // ── Is the currently selected colleague on the same shift? ───
  const sameShiftBlocked = useMemo(
    () => Boolean(swapColleagueId) && isSameShiftAsRequester(swapColleagueId),
    [swapColleagueId, isSameShiftAsRequester]
  );

  // ─────────────────────────────────────────────────────────────
  return (
    <Box sx={{ pb: { xs: 2, md: 0 } }}>

      {/* ── Header ─────────────────────────────────────────── */}
      <Box sx={{ mb: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 900, letterSpacing: '-0.02em' }}>{t('schedules')}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
            شیفتە داهاتووەکانت
          </Typography>
        </Box>
        <Button
          variant="outlined" size="small"
          startIcon={<Repeat size={14} />}
          onClick={openSwapDialog}
          disabled={swappableShifts.length === 0}
          sx={{ borderRadius: 99, fontWeight: 700, fontSize: 12, borderColor: 'divider', color: 'text.secondary' }}>
          {t('requestSwap')}
        </Button>
      </Box>

      {/* ── Tab Toggle ─────────────────────────────────────── */}
      <Box sx={{
        display: 'flex', gap: 1, mb: 2.5, p: 0.5,
        background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.55)',
        backdropFilter: 'blur(12px)',
        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(255,255,255,0.7)',
        borderRadius: 99,
        width: 'fit-content',
      }}>
        {[
          { label: 'شەفتەکانی من', icon: User,  idx: 0 },
          { label: 'شەفتی هاوکاران', icon: Users, idx: 1 },
        ].map(({ label, icon: Icon, idx }) => (
          <Button
            key={idx}
            size="small"
            onClick={() => setTab(idx)}
            startIcon={<Icon size={14} />}
            sx={{
              borderRadius: 99, fontWeight: 700, fontSize: 12, px: 2, py: 0.6,
              minWidth: 0,
              transition: 'all 0.2s',
              bgcolor: tab === idx
                ? (isDark ? 'rgba(255,255,255,0.12)' : 'white')
                : 'transparent',
              color: tab === idx ? 'primary.main' : 'text.secondary',
              boxShadow: tab === idx ? '0 2px 10px rgba(30,64,175,0.12)' : 'none',
              '&:hover': {
                bgcolor: tab === idx
                  ? (isDark ? 'rgba(255,255,255,0.16)' : 'white')
                  : (isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.5)'),
              },
            }}>
            {label}
          </Button>
        ))}
      </Box>

      {/* ── Tab Content ────────────────────────────────────── */}
      <AnimatePresence mode="wait">

        {tab === 0 ? (
          /* ── MY SHIFTS ── */
          <motion.div key="my-shifts" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
            {loading ? (
              <Box sx={{ ...glass }}>
                <AnimatedState imageSrc={loadingImg} animationType="pulse" imageSize={140} title="شیفتەکان دەگێرێن…" py={5} />
              </Box>
            ) : error ? (
              <Box sx={{ ...glass, p: 4, textAlign: 'center' }}>
                <Typography variant="body2" color="error" sx={{ mb: 2 }}>{error}</Typography>
                <Button variant="outlined" size="small" onClick={fetchShifts} sx={{ borderRadius: 99 }}>
                  دووبارە هەوڵبدەرەوە
                </Button>
              </Box>
            ) : shifts.length === 0 ? (
              <Box sx={{ ...glass }}>
                <AnimatedState imageSrc={emptyImg} animationType="float" imageSize={140} title="هیچ شیفتی داهاتوویەک نییە" description="دەستەی HR شیفتی تازەت دابین دەکات" py={5} />
              </Box>
            ) : (
              <motion.div
                variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.07 } } }}
                initial="hidden" animate="visible"
              >
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  {shifts.map(shift => {
                    const disp   = shiftDisplay(shift.type, shift.template);
                    const status = statusDisplay(shift.status);
                    const isOff  = (shift.type || '').toUpperCase() === 'OFF';
                    const shiftLocalStr = localDateStr(new Date(shift.date));
                    const isToday = shiftLocalStr === localDateStr(new Date());
                    const dept   = shift.employee?.department?.name || '';

                    return (
                      <motion.div key={shift.id} variants={ITEM_VARIANTS}>
                        <Box sx={{ ...glass, p: 2.5, position: 'relative', overflow: 'hidden',
                          border: isToday ? '2px solid rgba(43,124,238,0.35)' : '1px solid rgba(255,255,255,0.55)' }}>
                          {isToday && (
                            <Box sx={{ position: 'absolute', top: 0, left: 0, px: 1.5, py: 0.3,
                              borderRadius: '24px 0 12px 0', bgcolor: 'rgba(43,124,238,0.12)',
                              border: '1px solid rgba(43,124,238,0.2)' }}>
                              <Typography variant="caption" sx={{ fontWeight: 800, color: '#2b7cee', fontSize: 10 }}>ئەمڕۆ</Typography>
                            </Box>
                          )}

                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mt: isToday ? 1.5 : 0 }}>
                            <Box sx={{ flex: 1 }}>
                              {/* Kurdish date */}
                              <Typography variant="body2" sx={{ fontWeight: 800, mb: 0.5 }}>
                                {kuDate(shift.date)}
                              </Typography>

                              {/* Time + type pill */}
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
                                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, fontSize: 11 }}>{dept}</Typography>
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
          </motion.div>

        ) : (
          /* ── COLLEAGUES' SHIFTS ── */
          <motion.div key="colleague-shifts" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.18 }}>
            {colleagueLoading ? (
              <Box sx={{ ...glass }}>
                <AnimatedState imageSrc={loadingImg} animationType="pulse" imageSize={140} title="شیفتی هاوکاران دەگێرێن…" py={5} />
              </Box>
            ) : colleagueError ? (
              <Box sx={{ ...glass, p: 4, textAlign: 'center' }}>
                <Typography variant="body2" color="error" sx={{ mb: 2 }}>{colleagueError}</Typography>
                <Button variant="outlined" size="small" onClick={fetchColleagueShifts} sx={{ borderRadius: 99 }}>دووبارە هەوڵبدەرەوە</Button>
              </Box>
            ) : colleagueShifts.length === 0 ? (
              <Box sx={{ ...glass }}>
                <AnimatedState imageSrc={emptyImg} animationType="float" imageSize={140} title="هیچ شیفتێکی هاوکار نییە" description="بۆ دوو هەفتەی داهاتوو هیچ شیفتی پەسەندکراوی هاوکار نییە" py={5} />
              </Box>
            ) : (
              <motion.div
                variants={{ hidden: { opacity: 0 }, visible: { opacity: 1, transition: { staggerChildren: 0.06 } } }}
                initial="hidden" animate="visible"
              >
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  {colleagueShifts.map(shift => {
                    const disp = shiftDisplay(shift.type, shift.template);
                    const isOff = (shift.type || '').toUpperCase() === 'OFF';
                    const empName = `${shift.employee?.firstName ?? ''} ${shift.employee?.lastName ?? ''}`.trim();
                    const jobTitle = shift.employee?.jobTitle || '';

                    return (
                      <motion.div key={shift.id} variants={ITEM_VARIANTS}>
                        <Box sx={{ ...glass, p: 2.5 }}>
                          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                            {/* Avatar */}
                            <Avatar sx={{ width: 40, height: 40, bgcolor: disp.bg, color: disp.color, fontWeight: 800, fontSize: 15, border: `2px solid ${disp.color}30`, flexShrink: 0 }}>
                              {empName.charAt(0)}
                            </Avatar>

                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              {/* Name + date row */}
                              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5, gap: 1 }}>
                                <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {empName}
                                </Typography>
                                <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: 11, flexShrink: 0 }}>
                                  {kuDate(shift.date)}
                                </Typography>
                              </Box>

                              {/* Job title + time pill */}
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
                                {jobTitle && (
                                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11, fontWeight: 500 }}>
                                    {jobTitle}
                                  </Typography>
                                )}
                                <Chip
                                  size="small"
                                  icon={<Clock size={11} color={disp.color} style={{ marginRight: -2 }} />}
                                  label={isOff ? disp.label : `${disp.time}  ${disp.label}`}
                                  sx={{ height: 22, fontSize: 10, fontWeight: 700, bgcolor: disp.bg, color: disp.color, border: `1px solid ${disp.color}25`, '& .MuiChip-icon': { ml: 0.8 } }}
                                />
                              </Box>
                            </Box>
                          </Box>
                        </Box>
                      </motion.div>
                    );
                  })}
                </Box>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Shift Swap Dialog ─────────────────────────────── */}
      <Dialog open={swapOpen} onClose={() => setSwapOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ fontWeight: 800 }}>{t('shiftSwap')}</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, mt: 1 }}>

            {/* Dropdown 1 — My shifts */}
            <TextField
              select fullWidth label="شیفتەکەت هەڵبژێرە"
              value={swapShiftId} onChange={e => setSwapShiftId(e.target.value)}
            >
              {swappableShifts.length === 0 ? (
                <MenuItem disabled>هیچ شیفتی بەردەست نییە</MenuItem>
              ) : swappableShifts.map(s => {
                const disp = shiftDisplay(s.type, s.template);
                const isPending = pendingSwapShiftIds.has(s.id);
                return (
                  <MenuItem key={s.id} value={s.id} disabled={isPending} sx={{ opacity: isPending ? 0.5 : 1 }}>
                    {kuDate(s.date)}&nbsp;—&nbsp;{disp.time}&nbsp;({disp.label})
                    {isPending ? ' (لە گۆڕینەوەدایە)' : ''}
                  </MenuItem>
                );
              })}
            </TextField>

            {/* Dropdown 2 — Colleagues (same-shift colleagues are disabled) */}
            <TextField
              select fullWidth label={t('selectColleague')}
              value={swapColleagueId}
              onChange={e => setSwapColleagueId(e.target.value)}
              disabled={colleaguesLoading || !swapShiftId}
              helperText={!swapShiftId ? 'پێشتر شیفتەکەت هەڵبژێرە' : undefined}
            >
              {colleaguesLoading ? (
                <MenuItem disabled>
                  <CircularProgress size={16} sx={{ mr: 1 }} /> بارکردن…
                </MenuItem>
              ) : colleagues.length === 0 ? (
                <MenuItem disabled>هیچ هاوکارێک نەدۆزرایەوە</MenuItem>
              ) : colleagues.map(emp => {
                const blocked = swapShiftId ? isSameShiftAsRequester(emp.id) : false;
                return (
                  <MenuItem key={emp.id} value={emp.id} disabled={blocked}
                    sx={{ opacity: blocked ? 0.45 : 1 }}>
                    {emp.firstName} {emp.lastName}
                    {emp.jobTitle ? ` — ${emp.jobTitle}` : ''}
                    {blocked ? ' (هەمان شیفت)' : ''}
                  </MenuItem>
                );
              })}
            </TextField>

            {/* Inline error — same-shift selected */}
            {sameShiftBlocked && (
              <Box sx={{
                p: 2, borderRadius: 3, display: 'flex', gap: 1.5,
                bgcolor: 'rgba(254,226,226,0.7)',
                border: '1px solid rgba(252,165,165,0.6)',
              }}>
                <AlertCircle size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
                <Typography variant="caption" sx={{ color: '#dc2626', fontWeight: 700,
                  fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif', lineHeight: 1.6 }}>
                  ناتوانیت شفت بگۆڕیتەوە لەگەڵ کارمەندێک کە لە هەمان کاتی تۆدا دەوام دەکات!
                </Typography>
              </Box>
            )}

            {/* Reason */}
            <TextField
              fullWidth label={t('reason')} multiline rows={2}
              value={swapReason} onChange={e => setSwapReason(e.target.value)}
            />

            {/* Info box — 3-step flow */}
            <Box sx={{ p: 2, bgcolor: 'rgba(219,234,254,0.6)', borderRadius: 3, display: 'flex', gap: 1.5, border: '1px solid rgba(147,197,253,0.5)' }}>
              <AlertCircle size={20} color="#0284c7" style={{ flexShrink: 0, marginTop: 2 }} />
              <Typography variant="caption" color="info.main">
                داواکاری گۆڕینی شیفت سێ قۆناغی هەیە:<br />
                ١. هاوکار پەسەند دەکات → ٢. سەرۆکی بەش ڕازی دەبێت → ٣. HR پەسەندی کۆتایی دەدات و خشتەکان گۆڕدەبێت.
              </Typography>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={() => setSwapOpen(false)} color="inherit" sx={{ fontWeight: 600 }}>پاشگەزبوونەوە</Button>
          <Button
            variant="contained"
            onClick={handleSubmitSwap}
            disabled={!swapShiftId || !swapColleagueId || submitting || sameShiftBlocked}
            sx={{ fontWeight: 700, borderRadius: 2, minWidth: 130 }}
          >
            {submitting ? <CircularProgress size={18} color="inherit" /> : 'ناردنی داواکاری'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Toast ────────────────────────────────────────── */}
      <Snackbar open={toast.open} autoHideDuration={4000} onClose={() => setToast(t => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity={toast.severity} onClose={() => setToast(t => ({ ...t, open: false }))} sx={{ fontWeight: 700, borderRadius: 3 }}>
          {toast.msg}
        </Alert>
      </Snackbar>
    </Box>
  );
}
