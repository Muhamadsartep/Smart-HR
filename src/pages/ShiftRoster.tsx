import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box, Typography, Grid, Card, Button, Chip, IconButton,
  CircularProgress, Tooltip, Alert,
} from '@mui/material';
import { ChevronLeft, ChevronRight, Plus, CalendarX } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  format, startOfMonth, startOfWeek,
  addDays, addMonths, subMonths, isSameDay, isSameMonth,
} from 'date-fns';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { shiftsApi, shiftTypesApi } from '../services/api';

const FALLBACK_COLOR = '#6366f1';
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface ShiftRecord {
  id: string;
  date: string;
  type: string;
  approvalStatus?: string;
  employee?: {
    id: string;
    firstName?: string;
    lastName?: string;
    jobTitle?: string;
    department?: { id: string; name: string };
  };
  template?: {
    name: string;
    label: string;
    color: string;
    startTime?: string;
    endTime?: string;
  } | null;
}

interface TemplateRecord {
  id: string;
  name: string;
  label: string;
  color: string;
  startTime?: string;
  endTime?: string;
}

export default function ShiftRoster() {
  const { t } = useLanguage();
  const { mode } = useThemeMode();
  const navigate = useNavigate();
  const isDark = mode === 'dark';

  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Build a strict 6-week (42-day) Monday-first grid for the cursor month
  const { gridStart, gridEnd, days, monthLabel } = useMemo(() => {
    const gs = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
    const list = Array.from({ length: 42 }, (_, i) => addDays(gs, i));
    return {
      gridStart: gs,
      gridEnd:   list[41],
      days:      list,
      monthLabel: format(cursor, 'MMMM yyyy'),
    };
  }, [cursor]);

  // Load shift templates once
  useEffect(() => {
    shiftTypesApi.getAll()
      .then(data => setTemplates(Array.isArray(data) ? (data as TemplateRecord[]) : []))
      .catch(() => setTemplates([]));
  }, []);

  // Load shifts whenever the visible date range changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    shiftsApi.getAll({
      startDate: format(gridStart, 'yyyy-MM-dd'),
      endDate:   format(gridEnd,   'yyyy-MM-dd'),
    })
      .then(data => {
        if (cancelled) return;
        setShifts(Array.isArray(data) ? (data as ShiftRecord[]) : []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setShifts([]);
        setError(err?.message || 'Failed to load shifts');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [gridStart.getTime(), gridEnd.getTime()]);

  // Lookup template metadata (color/label/times) by Shift.type → ShiftTemplate.name
  const templateMap = useMemo(() => {
    const m: Record<string, TemplateRecord> = {};
    for (const tpl of templates ?? []) m[tpl.name] = tpl;
    return m;
  }, [templates]);

  const getMeta = useCallback((shift: ShiftRecord) => {
    const tpl = shift?.template ?? templateMap[shift?.type];
    return {
      label:     tpl?.label    ?? shift?.type ?? 'Shift',
      color:     tpl?.color    ?? FALLBACK_COLOR,
      startTime: tpl?.startTime ?? '',
      endTime:   tpl?.endTime   ?? '',
    };
  }, [templateMap]);

  // Group shifts by yyyy-MM-dd, skipping OFF days
  const shiftsByDay = useMemo(() => {
    const map: Record<string, ShiftRecord[]> = {};
    for (const s of shifts ?? []) {
      if (!s?.date || s?.type === 'OFF') continue;
      const key = format(new Date(s.date), 'yyyy-MM-dd');
      (map[key] = map[key] || []).push(s);
    }
    return map;
  }, [shifts]);

  const today = new Date();
  const monthShifts = useMemo(
    () => (shifts ?? [])
      .filter(s => s?.date && s?.type !== 'OFF' && isSameMonth(new Date(s.date), cursor))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [shifts, cursor],
  );

  return (
    <Box sx={{ p: { xs: 2, md: 4 }, height: { xs: 'auto', md: 'calc(100vh - 80px)' }, display: 'flex', flexDirection: 'column', gap: 2 }}>
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <Box sx={{
        mb: { xs: 2, md: 3 },
        display: 'flex', flexDirection: { xs: 'column', sm: 'row' },
        justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' }, gap: 2,
      }}>
        <Box sx={{
          display: 'flex', alignItems: 'center', gap: { xs: 2, md: 4 },
          width: { xs: '100%', sm: 'auto' }, justifyContent: 'space-between',
        }}>
          <Typography variant="h4" sx={{ fontWeight: 700, fontSize: { xs: '1.5rem', md: '2.125rem' } }}>
            {monthLabel}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box sx={{
              display: 'flex', alignItems: 'center',
              bgcolor: 'background.paper', borderRadius: 2, p: 0.5,
              border: '1px solid', borderColor: 'divider',
            }}>
              <IconButton size="small" onClick={() => setCursor(c => subMonths(c, 1))} aria-label="Previous month">
                <ChevronLeft size={18} />
              </IconButton>
              <IconButton size="small" onClick={() => setCursor(c => addMonths(c, 1))} aria-label="Next month">
                <ChevronRight size={18} />
              </IconButton>
            </Box>
            <Button
              variant="outlined" size="small"
              sx={{ fontWeight: 600, display: { xs: 'none', sm: 'inline-flex' } }}
              onClick={() => setCursor(new Date())}
            >
              {t('today')}
            </Button>
            {loading && <CircularProgress size={16} sx={{ ml: 1 }} />}
          </Box>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, width: { xs: '100%', sm: 'auto' }, justifyContent: 'flex-end' }}>
          <Button
            variant="contained" startIcon={<Plus size={18} />}
            onClick={() => navigate('/shifts')}
            sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
          >
            {t('scheduleShift')}
          </Button>
        </Box>
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>
      )}

      <Card sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: { xs: 400, md: 'auto' } }}>
        {/* ── Desktop calendar grid ─────────────────────────────────────── */}
        <Box sx={{ display: { xs: 'none', md: 'flex' }, flexDirection: 'column', height: '100%' }}>
          <Grid container sx={{
            bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'grey.50',
            borderBottom: '1px solid', borderColor: 'divider',
          }}>
            {DAY_LABELS.map(day => (
              <Grid size={12 / 7} key={day} sx={{ py: 1.5, textAlign: 'center' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 1 }}>
                  {day}
                </Typography>
              </Grid>
            ))}
          </Grid>

          <Box sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7, 1fr)',
            gridAutoRows: 'minmax(120px, 1fr)',
            flex: 1,
            bgcolor: isDark ? 'rgba(255,255,255,0.02)' : '#f8fafc',
            position: 'relative',
          }}>
            {!loading && monthShifts.length === 0 && !error && (
              <Box sx={{
                position: 'absolute', left: '50%', top: '50%',
                transform: 'translate(-50%, -50%)', zIndex: 2, pointerEvents: 'none',
                textAlign: 'center', color: 'text.secondary',
                bgcolor: isDark ? 'rgba(15,23,42,0.7)' : 'rgba(255,255,255,0.85)',
                px: 3, py: 2, borderRadius: 2,
                border: '1px solid', borderColor: 'divider',
              }}>
                <CalendarX size={36} style={{ opacity: 0.45, marginBottom: 8 }} />
                <Typography variant="body2">هیچ شفتێک تۆمار نەکراوە بۆ ئەم مانگە</Typography>
              </Box>
            )}
            {days.map(day => {
              const inMonth   = isSameMonth(day, cursor);
              const isToday   = isSameDay(day, today);
              const key       = format(day, 'yyyy-MM-dd');
              const dayShifts = shiftsByDay[key] ?? [];

              return (
                <Box key={key} sx={{
                  p: 1, borderRight: '1px solid', borderBottom: '1px solid', borderColor: 'divider',
                  bgcolor: isToday
                    ? (isDark ? 'rgba(99,102,241,0.12)' : 'rgba(99,102,241,0.08)')
                    : inMonth
                      ? 'background.paper'
                      : 'transparent',
                  opacity: inMonth ? 1 : 0.5,
                  position: 'relative', overflow: 'hidden',
                }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                    <Typography variant="caption" sx={{
                      fontWeight: 700,
                      color: isToday ? 'primary.main' : 'text.secondary',
                      width: 24, height: 24, borderRadius: '50%',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      bgcolor: isToday ? (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.85)') : 'transparent',
                    }}>
                      {format(day, 'd')}
                    </Typography>
                    {isToday && (
                      <Chip label={t('today')} size="small" sx={{ height: 16, fontSize: 8, fontWeight: 800 }} />
                    )}
                  </Box>

                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                    {dayShifts.slice(0, 4).map((shift) => {
                      const meta = getMeta(shift);
                      const fullName = `${shift?.employee?.firstName ?? ''} ${shift?.employee?.lastName ?? ''}`.trim() || '—';
                      const tipText =
                        `${fullName}\n` +
                        `${meta.label}${meta.startTime ? ` (${meta.startTime}–${meta.endTime})` : ''}\n` +
                        `${shift?.employee?.department?.name ?? ''}`;
                      return (
                        <Tooltip key={shift?.id} title={<span style={{ whiteSpace: 'pre-line' }}>{tipText}</span>} arrow>
                          <Box
                            onClick={() => navigate('/shifts')}
                            sx={{
                              p: 0.5, px: 1, borderRadius: 1,
                              bgcolor: `${meta.color}15`,
                              border: '1px solid', borderColor: `${meta.color}40`,
                              display: 'flex', alignItems: 'center', gap: 1,
                              cursor: 'pointer',
                              '&:hover': { bgcolor: `${meta.color}25` },
                            }}
                          >
                            <Box sx={{ width: 3, height: 12, borderRadius: 1, bgcolor: meta.color, flexShrink: 0 }} />
                            <Typography variant="caption" noWrap sx={{ fontSize: 10, fontWeight: 700, color: 'text.primary' }}>
                              {fullName}
                            </Typography>
                          </Box>
                        </Tooltip>
                      );
                    })}
                    {dayShifts.length > 4 && (
                      <Typography variant="caption" sx={{ fontSize: 9, color: 'text.secondary', fontWeight: 600 }}>
                        +{dayShifts.length - 4} more
                      </Typography>
                    )}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* ── Mobile shift list ─────────────────────────────────────────── */}
        <Box sx={{ display: { xs: 'block', md: 'none' }, p: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 2, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 1 }}>
            {monthLabel}
          </Typography>

          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
              <CircularProgress size={28} />
            </Box>
          ) : monthShifts.length === 0 ? (
            <Box sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
              <CalendarX size={36} style={{ marginBottom: 8, opacity: 0.5 }} />
              <Typography variant="body2">هیچ شفتێک تۆمار نەکراوە بۆ ئەم مانگە</Typography>
            </Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              {monthShifts.map((shift) => {
                const meta = getMeta(shift);
                const fullName = `${shift?.employee?.firstName ?? ''} ${shift?.employee?.lastName ?? ''}`.trim() || '—';
                const date = new Date(shift.date);
                return (
                  <Box key={shift?.id} sx={{
                    p: 2, borderRadius: 3, bgcolor: 'background.paper',
                    border: '1px solid', borderColor: 'divider',
                    display: 'flex', alignItems: 'center', gap: 2,
                  }}>
                    <Box sx={{
                      width: 48, height: 48, borderRadius: 2, bgcolor: `${meta.color}15`,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      <Typography variant="caption" sx={{ fontWeight: 800, color: meta.color, lineHeight: 1, fontSize: 14 }}>
                        {format(date, 'd')}
                      </Typography>
                      <Typography variant="caption" sx={{ fontSize: 8, fontWeight: 700, color: meta.color, textTransform: 'uppercase' }}>
                        {format(date, 'MMM')}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>{fullName}</Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {meta.label}{meta.startTime ? ` · ${meta.startTime}–${meta.endTime}` : ''}
                      </Typography>
                    </Box>
                    <Chip
                      label={shift?.approvalStatus === 'APPROVED' ? t('approved') : (shift?.approvalStatus ?? 'PENDING')}
                      size="small"
                      sx={{ height: 20, fontSize: 9, fontWeight: 700 }}
                    />
                  </Box>
                );
              })}
            </Box>
          )}

          <Button
            fullWidth variant="contained" startIcon={<Plus size={18} />}
            onClick={() => navigate('/shifts')}
            sx={{ mt: 3, py: 1.5, borderRadius: 3 }}
          >
            {t('scheduleShift')}
          </Button>
        </Box>
      </Card>
    </Box>
  );
}
