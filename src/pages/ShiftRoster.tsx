import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box, Typography, Grid, Card, Button, Chip, IconButton,
  CircularProgress, Tooltip, Alert, FormControl, Select, MenuItem, TextField, Dialog, DialogTitle, DialogContent, DialogActions,
  Checkbox, InputLabel
} from '@mui/material';
import { ChevronLeft, ChevronRight, Plus, CalendarX, Building2, Filter, Umbrella, Users, CalendarDays, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  format, startOfMonth, endOfMonth, startOfWeek,
  addDays, addMonths, subMonths, isSameDay, isSameMonth, isWithinInterval,
} from 'date-fns';
import { useLanguage } from '../contexts/LanguageContext';
import { useThemeMode } from '../contexts/ThemeContext';
import { shiftsApi, shiftTypesApi, departmentsApi, leavesApi, employeesApi } from '../services/api';

const FALLBACK_COLOR = '#6366f1';
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const DAY_KU = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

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
  const { t, language } = useLanguage();
  const isRTL = language === 'ku';
  const { mode } = useThemeMode();
  const navigate = useNavigate();
  const isDark = mode === 'dark';

  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<{ employeeId: string; startDate: string; endDate: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── Filters ──────────────────────────────────────────────────────────────
  const [departmentId, setDepartmentId] = useState<string>('');   // '' = all
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ON_LEAVE'>('ALL');

  // Bulk Assign States
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkStart, setBulkStart] = useState('');
  const [bulkEnd, setBulkEnd] = useState('');
  const [bulkDept, setBulkDept] = useState<string[]>([]);
  const [bulkEmp, setBulkEmp] = useState<string[]>([]);
  const [bulkType, setBulkType] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkExcludedDays, setBulkExcludedDays] = useState<number[]>([]);

  const handleBulkAssign = async () => {
    if (!bulkStart || !bulkEnd || !bulkType) return;
    setBulkSubmitting(true);
    try {
      await shiftsApi.bulkCreate({
        startDate: bulkStart,
        endDate: bulkEnd,
        departmentIds: bulkDept.length === 0 || bulkDept.includes('ALL') ? undefined : bulkDept,
        employeeIds: bulkEmp.length === 0 || bulkEmp.includes('ALL') ? undefined : bulkEmp,
        type: bulkType,
        excludedDays: bulkExcludedDays.length > 0 ? bulkExcludedDays : undefined,
      });
      setBulkModalOpen(false);
      setBulkStart('');
      setBulkEnd('');
      setBulkDept([]);
      setBulkEmp([]);
      setBulkType('');
      setBulkExcludedDays([]);
      // Force refresh data
      setRangeTouched(prev => !prev);
    } catch (err: any) {
      setError(err?.message || 'Failed to bulk assign shifts');
    } finally {
      setBulkSubmitting(false);
    }
  };

  // Date-range filter — defaults to current month, syncs when user navigates
  const [rangeStart, setRangeStart] = useState<string>(() => format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [rangeEnd,   setRangeEnd]   = useState<string>(() => format(endOfMonth(new Date()),   'yyyy-MM-dd'));
  const [rangeTouched, setRangeTouched] = useState(false); // user manually picked dates?

  // When the user navigates to a different month via prev/next/today,
  // auto-reset the date range to that month's bounds (unless they've
  // explicitly customised it — then we leave it alone).
  useEffect(() => {
    if (rangeTouched) return;
    setRangeStart(format(startOfMonth(cursor), 'yyyy-MM-dd'));
    setRangeEnd(  format(endOfMonth(cursor),   'yyyy-MM-dd'));
  }, [cursor, rangeTouched]);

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

  // Load shift templates + departments once
  useEffect(() => {
    shiftTypesApi.getAll()
      .then(data => setTemplates(Array.isArray(data) ? (data as TemplateRecord[]) : []))
      .catch(() => setTemplates([]));
    departmentsApi.getAll()
      .then(data => setDepartments(Array.isArray(data) ? data as any[] : []))
      .catch(() => setDepartments([]));
    employeesApi.getAll({ limit: 1000 })
      .then((res: any) => {
        const empArray = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : (Array.isArray(res?.data?.data) ? res.data.data : []));
        setEmployees(empArray);
      })
      .catch(() => setEmployees([]));
  }, []);

  // Load shifts + approved leaves whenever range or department filter changes
  useEffect(() => {
    let cancelled = false;

    if (!departmentId) {
      setShifts([]);
      setLeaves([]);
      setLoading(false);
      return;
    }

    // While the user is in a typo state (start > end), don't refetch with an
    // invalid range — keep the previously-loaded shifts/leaves visible.
    if (rangeStart && rangeEnd && rangeStart > rangeEnd) {
      return;
    }

    setLoading(true);
    setError(null);

    // Use the user-selected date range as the source of truth for fetching;
    // fall back to grid bounds if anything is missing/invalid.
    const parsedStart = rangeStart ? new Date(rangeStart) : null;
    const parsedEnd   = rangeEnd   ? new Date(rangeEnd)   : null;
    const startStr = (parsedStart && !isNaN(parsedStart.getTime()))
      ? rangeStart : format(gridStart, 'yyyy-MM-dd');
    const endStr   = (parsedEnd   && !isNaN(parsedEnd.getTime()))
      ? rangeEnd   : format(gridEnd,   'yyyy-MM-dd');
    const deptParam = departmentId || undefined;

    Promise.all([
      shiftsApi.getAll({ startDate: startStr, endDate: endStr, departmentId: deptParam }),
      leavesApi.getAll({ status: 'APPROVED', startDate: startStr, endDate: endStr, departmentId: deptParam }),
    ])
      .then(([shiftsData, leavesData]) => {
        if (cancelled) return;
        setShifts(Array.isArray(shiftsData) ? (shiftsData as ShiftRecord[]) : []);
        setLeaves(Array.isArray(leavesData)
          ? (leavesData as any[]).map(l => ({ employeeId: l.employeeId, startDate: l.startDate, endDate: l.endDate }))
          : []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        setShifts([]);
        setLeaves([]);
        setError(err?.message || 'Failed to load roster data');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [gridStart.getTime(), gridEnd.getTime(), departmentId, rangeStart, rangeEnd]);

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

  // Quick lookup: is employee X on approved leave on date Y?
  const isOnLeave = useCallback((employeeId?: string, dayKey?: string): boolean => {
    if (!employeeId || !dayKey) return false;
    return (leaves ?? []).some(l => {
      if (l.employeeId !== employeeId) return false;
      const start = format(new Date(l.startDate), 'yyyy-MM-dd');
      const end   = format(new Date(l.endDate),   'yyyy-MM-dd');
      return dayKey >= start && dayKey <= end;
    });
  }, [leaves]);

  // Validate the picked date range — used to disable invalid input combos
  const rangeInvalid = !!(rangeStart && rangeEnd && rangeStart > rangeEnd);

  // Is a given yyyy-MM-dd day key inside the user-selected date range?
  const isInRange = useCallback((dayKey: string): boolean => {
    if (rangeInvalid) return true; // don't hide everything on a typo
    if (rangeStart && dayKey < rangeStart) return false;
    if (rangeEnd   && dayKey > rangeEnd)   return false;
    return true;
  }, [rangeStart, rangeEnd, rangeInvalid]);

  // Apply status + date-range filter (department is already applied server-side)
  const visibleShifts = useMemo(() => {
    return (shifts ?? []).filter(s => {
      if (!s?.date || s?.type === 'OFF') return false;
      const key = format(new Date(s.date), 'yyyy-MM-dd');
      if (!isInRange(key)) return false;
      if (statusFilter === 'ON_LEAVE') {
        return isOnLeave(s?.employee?.id, key);
      }
      return true;
    });
  }, [shifts, statusFilter, isOnLeave, isInRange]);

  // Group filtered shifts by yyyy-MM-dd
  const shiftsByDay = useMemo(() => {
    const map: Record<string, ShiftRecord[]> = {};
    for (const s of visibleShifts) {
      const key = format(new Date(s.date), 'yyyy-MM-dd');
      (map[key] = map[key] || []).push(s);
    }
    return map;
  }, [visibleShifts]);

  const today = new Date();
  const monthShifts = useMemo(
    () => visibleShifts
      .filter(s => isSameMonth(new Date(s.date), cursor))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [visibleShifts, cursor],
  );

  // Has the user changed the date range away from the cursor month's defaults?
  const monthDefaultStart = format(startOfMonth(cursor), 'yyyy-MM-dd');
  const monthDefaultEnd   = format(endOfMonth(cursor),   'yyyy-MM-dd');
  const rangeIsCustom = rangeStart !== monthDefaultStart || rangeEnd !== monthDefaultEnd;

  const hasActiveFilters = !!departmentId || statusFilter !== 'ALL' || rangeIsCustom;

  const resetFilters = () => {
    setDepartmentId('');
    setStatusFilter('ALL');
    setRangeStart(monthDefaultStart);
    setRangeEnd(monthDefaultEnd);
    setRangeTouched(false);
  };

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
            <div className={`flex items-center border rounded-full shadow-sm p-1 ${isDark ? 'bg-white/5 border-white/10' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'}`}>
              <button 
                onClick={() => setCursor(c => subMonths(c, 1))} 
                className={`p-2 rounded-full transition-colors ${isDark ? 'text-gray-400 hover:bg-white/10 hover:text-white' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-900 dark:text-gray-100'}`}
                aria-label="Previous month"
              >
                <ChevronRight size={18} />
              </button>
              <button 
                onClick={() => setCursor(c => addMonths(c, 1))} 
                className={`p-2 rounded-full transition-colors ${isDark ? 'text-gray-400 hover:bg-white/10 hover:text-white' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 hover:text-gray-900 dark:text-gray-100'}`}
                aria-label="Next month"
              >
                <ChevronLeft size={18} />
              </button>
            </div>
            <Button
              variant="outlined" size="small"
              sx={{ fontWeight: 600, display: { xs: 'none', sm: 'inline-flex' }, borderRadius: '12px' }}
              onClick={() => setCursor(new Date())}
            >
              {t('today')}
            </Button>
            {loading && <CircularProgress size={16} sx={{ ml: 1 }} />}
          </Box>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, width: { xs: '100%', sm: 'auto' }, justifyContent: 'flex-end' }}>
          <div className="flex items-center gap-3">
            <span className={`px-3 py-1.5 font-bold text-sm rounded-full shadow-sm border ${isDark ? 'bg-blue-900/30 text-blue-300 border-blue-800' : 'bg-blue-50 text-blue-700 border-blue-100'}`}>
              {loading ? '…' : `${visibleShifts.length} شەفت`}
            </span>
            <button
              onClick={() => setBulkModalOpen(true)}
              className={`px-4 py-2 rounded-xl font-medium shadow-sm border transition-colors ${isDark ? 'bg-white/5 border-white/10 text-white hover:bg-white/10' : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-gray-900'}`}
            >
              دانانی بەکۆمەڵ
            </button>
            <button
              onClick={() => navigate('/shifts')}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl font-medium shadow-sm transition-colors flex items-center gap-2"
            >
              <Plus size={18} />
              <span className="hidden sm:inline">زیادکردنی شەفت</span>
            </button>
          </div>
        </Box>
      </Box>

      {error && (
        <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>
      )}

      {/* ── Filter bar ──────────────────────────────────────────────────── */}
      <Box sx={{
        display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center',
        p: { xs: 1.5, md: 2 }, borderRadius: 3,
        bgcolor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
        border: '1px solid', borderColor: 'divider',
      }}>
        <Filter size={16} style={{ color: '#94a3b8', flexShrink: 0 }} />

        {/* Department */}
        <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 200 } }}>
          <Select
            value={departmentId}
            onChange={e => setDepartmentId(e.target.value)}
            displayEmpty
            startAdornment={<Building2 size={14} style={{ marginInlineEnd: 6, color: '#94a3b8' }} />}
            sx={{ fontSize: '0.85rem', borderRadius: 2 }}
          >
            <MenuItem value="" disabled><em>تکایە بەشێک دیاری بکە (Select...)</em></MenuItem>
            {departments.map(d => (
              <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
            ))}
          </Select>
        </FormControl>

        {/* Date range — Start */}
        <TextField
          size="small"
          type="date"
          label="لە بەرواری"
          value={rangeStart}
          onChange={e => { setRangeStart(e.target.value); setRangeTouched(true); }}
          InputLabelProps={{ shrink: true }}
          error={rangeInvalid}
          inputProps={{ max: rangeEnd || undefined }}
          sx={{ minWidth: { xs: '100%', sm: 165 }, '& .MuiInputBase-input': { fontSize: '0.85rem' } }}
        />

        {/* Date range — End */}
        <TextField
          size="small"
          type="date"
          label="بۆ بەرواری"
          value={rangeEnd}
          onChange={e => { setRangeEnd(e.target.value); setRangeTouched(true); }}
          InputLabelProps={{ shrink: true }}
          error={rangeInvalid}
          helperText={rangeInvalid ? 'بەرواری کۆتایی پێش بەرواری دەستپێک نەبێت' : undefined}
          inputProps={{ min: rangeStart || undefined }}
          sx={{ minWidth: { xs: '100%', sm: 165 }, '& .MuiInputBase-input': { fontSize: '0.85rem' } }}
        />

        {/* Status */}
        <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 200 } }}>
          <Select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as 'ALL' | 'ON_LEAVE')}
            sx={{ fontSize: '0.85rem', borderRadius: 2 }}
          >
            <MenuItem value="ALL">بارودۆخ — هەمووی</MenuItem>
            <MenuItem value="ON_LEAVE">
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Umbrella size={14} color="#f97316" />
                لە مۆڵەتدا
              </Box>
            </MenuItem>
          </Select>
        </FormControl>

        {hasActiveFilters && (
          <Button
            size="small" variant="text"
            onClick={resetFilters}
            sx={{ ml: 'auto', fontSize: '0.8rem' }}
          >
            پاککردنەوەی پاڵێوەکان
          </Button>
        )}
      </Box>

      <Card sx={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: { xs: 400, md: 'auto' } }}>
        {!departmentId ? (
          <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', p: 4, textAlign: 'center' }}>
            <div className={`w-24 h-24 mb-6 rounded-full flex items-center justify-center ${isDark ? 'bg-white/5' : 'bg-gray-50 dark:bg-gray-900'}`}>
              <Building2 size={48} className={isDark ? 'text-gray-600 dark:text-gray-400' : 'text-gray-300'} />
            </div>
            <Typography variant="h5" sx={{ fontWeight: 700, mb: 1, color: isDark ? 'text.primary' : 'text.secondary' }}>
              تکایە بەشێک دیاری بکە بۆ بینینی خشتەی شەفتەکان
            </Typography>
            <Typography variant="body1" sx={{ color: 'text.disabled', maxWidth: 400 }}>
              شەفتەکان بەپێی بەشەکان پۆلێن کراون. بۆ بینین و بەڕێوەبردنی شەفتەکان، تکایە لە سەرەوە بەشێک هەڵبژێرە.
            </Typography>
          </Box>
        ) : (
          <>
            {/* ── Desktop calendar grid ─────────────────────────────────────── */}
            <Box sx={{ 
              display: { xs: 'none', md: 'flex' }, flexDirection: 'column', height: '100%',
              overflowY: 'auto',
              '&::-webkit-scrollbar': { width: '4px' },
              '&::-webkit-scrollbar-track': { background: 'transparent' },
              '&::-webkit-scrollbar-thumb': { 
                backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#e5e7eb',
                borderRadius: '4px' 
              },
              '&:hover::-webkit-scrollbar-thumb': { 
                backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : '#d1d5db' 
              }
            }}>
          <Grid container sx={{
            bgcolor: isDark ? '#1C1F26' : '#ffffff',
            borderBottom: '1px solid', borderColor: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
            position: 'sticky', top: 0, zIndex: 10,
          }}>
            {DAY_LABELS.map(day => (
              <Grid size={12 / 7} key={day} sx={{ py: 1.5, textAlign: 'center' }}>
                <span className={`font-medium text-sm ${isDark ? 'text-gray-400' : 'text-gray-500 dark:text-gray-400'}`}>
                  {day}
                </span>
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
                  p: 1, borderRight: '1px solid', borderBottom: '1px solid', 
                  borderColor: isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
                  bgcolor: isToday
                    ? (isDark ? 'rgba(99,102,241,0.12)' : '#EEF2FF')
                    : inMonth
                      ? 'background.paper'
                      : 'transparent',
                  opacity: inMonth ? 1 : 0.5,
                  display: 'flex', flexDirection: 'column',
                  height: '100%', overflow: 'hidden',
                }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5, flexShrink: 0 }}>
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

                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, flex: 1, overflowY: 'auto', pr: 0.5,
                    '&::-webkit-scrollbar': { width: '4px' },
                    '&::-webkit-scrollbar-track': { background: 'transparent' },
                    '&::-webkit-scrollbar-thumb': { 
                      backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#e5e7eb',
                      borderRadius: '4px' 
                    },
                    '&:hover::-webkit-scrollbar-thumb': { 
                      backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : '#d1d5db' 
                    }
                  }}>
                    {dayShifts.map((shift) => {
                      const meta = getMeta(shift);
                      const fullName = `${shift?.employee?.firstName ?? ''} ${shift?.employee?.lastName ?? ''}`.trim() || '—';
                      const onLeave = isOnLeave(shift?.employee?.id, key);
                      const conflictColor = '#f97316'; // orange-500
                      const stripeBg = isDark
                        ? `repeating-linear-gradient(45deg, rgba(249,115,22,0.18) 0 6px, rgba(148,163,184,0.18) 6px 12px)`
                        : `repeating-linear-gradient(45deg, rgba(249,115,22,0.22) 0 6px, rgba(148,163,184,0.18) 6px 12px)`;
                      const tipText =
                        (onLeave ? '🏖️ کارمەند لە مۆڵەتدایە بەڵام شفت تۆمارکراوە!\n' : '') +
                        `${fullName}\n` +
                        `${meta.label}${meta.startTime ? ` (${meta.startTime}–${meta.endTime})` : ''}\n` +
                        `${shift?.employee?.department?.name ?? ''}`;
                      return (
                        <Tooltip key={shift?.id} title={<span style={{ whiteSpace: 'pre-line' }}>{tipText}</span>} arrow>
                          <div
                            onClick={() => navigate('/shifts')}
                            className={`px-2 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors border truncate flex-shrink-0 ${onLeave ? '' : 'hover:opacity-90'}`}
                            style={{
                              background: onLeave ? stripeBg : `${meta.color}10`,
                              borderColor: onLeave ? conflictColor : 'transparent',
                            }}
                          >
                            {onLeave ? (
                              <Umbrella size={12} color={conflictColor} className="flex-shrink-0" />
                            ) : (
                              <div style={{ width: 4, height: 12, borderRadius: 2, backgroundColor: meta.color }} className="flex-shrink-0" />
                            )}
                            <span 
                              className={`text-xs font-semibold truncate ${onLeave ? 'line-through' : ''}`}
                              style={{ color: onLeave ? conflictColor : (isDark ? '#E2E8F0' : '#334155') }}
                            >
                              {fullName}
                            </span>
                          </div>
                        </Tooltip>
                      );
                    })}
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
                const dayKey = format(date, 'yyyy-MM-dd');
                const onLeave = isOnLeave(shift?.employee?.id, dayKey);
                const conflictColor = '#f97316';
                const tileColor = onLeave ? conflictColor : meta.color;
                return (
                  <Box key={shift?.id} sx={{
                    p: 2, borderRadius: 3, bgcolor: 'background.paper',
                    border: '1px solid',
                    borderColor: onLeave ? conflictColor : 'divider',
                    background: onLeave
                      ? `repeating-linear-gradient(45deg, rgba(249,115,22,0.10) 0 8px, transparent 8px 16px)`
                      : undefined,
                    display: 'flex', alignItems: 'center', gap: 2,
                  }}>
                    <Box sx={{
                      width: 48, height: 48, borderRadius: 2, bgcolor: `${tileColor}15`,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      {onLeave ? (
                        <Umbrella size={20} color={conflictColor} />
                      ) : (
                        <>
                          <Typography variant="caption" sx={{ fontWeight: 800, color: tileColor, lineHeight: 1, fontSize: 14 }}>
                            {format(date, 'd')}
                          </Typography>
                          <Typography variant="caption" sx={{ fontSize: 8, fontWeight: 700, color: tileColor, textTransform: 'uppercase' }}>
                            {format(date, 'MMM')}
                          </Typography>
                        </>
                      )}
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: onLeave ? conflictColor : 'text.primary' }} noWrap>
                        {fullName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {onLeave ? '🏖️ لە مۆڵەتدا — شفت پێچەوانەیە' : `${meta.label}${meta.startTime ? ` · ${meta.startTime}–${meta.endTime}` : ''}`}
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
          </>
        )}
      </Card>

      {/* ── Bulk Assign Modal ─────────────────────────────────────────── */}
      <Dialog open={bulkModalOpen} onClose={() => setBulkModalOpen(false)} maxWidth="sm" fullWidth PaperProps={{ className: 'bg-white dark:bg-gray-800 rounded-2xl shadow-xl', sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Users size={22} className="text-blue-600" />
            دانانی بەکۆمەڵ
          </Box>
          <IconButton size="small" onClick={() => setBulkModalOpen(false)}><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 6 }}>
              <TextField
                fullWidth type="date" label="لە بەرواری (Start)" value={bulkStart}
                onChange={e => setBulkStart(e.target.value)} InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={{ xs: 6 }}>
              <TextField
                fullWidth type="date" label="بۆ بەرواری (End)" value={bulkEnd}
                onChange={e => setBulkEnd(e.target.value)} InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <FormControl fullWidth>
                <Select
                  multiple
                  displayEmpty
                  value={bulkDept}
                  onChange={e => {
                    const val = typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value;
                    if (val[val.length - 1] === 'ALL') {
                      setBulkDept(['ALL']);
                    } else {
                      setBulkDept(val.filter((v: string) => v !== 'ALL'));
                    }
                  }}
                  renderValue={(selected) => {
                    if (selected.length === 0 || selected.includes('ALL')) {
                      return <em>هەموو کارمەندان (All Employees)</em>;
                    }
                    return (
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                        {selected.map((val) => (
                          <Chip key={val} label={departments.find(d => d.id === val)?.name || val} size="small" />
                        ))}
                      </Box>
                    );
                  }}
                  MenuProps={{
                    PaperProps: {
                      sx: { maxHeight: 360 }
                    }
                  }}
                >
                  <MenuItem value="ALL">
                    <Checkbox checked={bulkDept.length === 0 || bulkDept.includes('ALL')} />
                    <em>هەموو کارمەندان (All Employees)</em>
                  </MenuItem>
                  {departments.map(d => (
                    <MenuItem key={d.id} value={d.id}>
                      <Checkbox checked={bulkDept.indexOf(d.id) > -1} />
                      {d.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <FormControl fullWidth>
                <Select
                  multiple
                  displayEmpty
                  value={bulkEmp}
                  onChange={e => {
                    const val = typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value;
                    if (val[val.length - 1] === 'ALL') {
                      setBulkEmp(['ALL']);
                    } else {
                      setBulkEmp(val.filter((v: string) => v !== 'ALL'));
                    }
                  }}
                  renderValue={(selected) => {
                    if (selected.length === 0 || selected.includes('ALL')) {
                      return <em>هەموو کارمەندان (All Employees)</em>;
                    }
                    return (
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                        {selected.map((val) => {
                          const emp = employees.find((e: any) => e.id === val);
                          return <Chip key={val} label={emp ? `${emp.firstName} ${emp.lastName}` : val} size="small" />;
                        })}
                      </Box>
                    );
                  }}
                  MenuProps={{
                    PaperProps: {
                      sx: { maxHeight: 360 }
                    }
                  }}
                >
                  <MenuItem value="ALL">
                    <Checkbox checked={bulkEmp.length === 0 || bulkEmp.includes('ALL')} />
                    <em>هەموو کارمەندان (All Employees)</em>
                  </MenuItem>
                  {employees
                    .filter(e => {
                      if (bulkDept.length === 0 || bulkDept.includes('ALL')) return true;
                      return bulkDept.includes(e.departmentId);
                    })
                    .map(e => (
                    <MenuItem key={e.id} value={e.id}>
                      <Checkbox checked={bulkEmp.indexOf(e.id) > -1} />
                      {e.firstName} {e.lastName}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <FormControl fullWidth>
                <Select
                  displayEmpty
                  value={bulkType}
                  onChange={e => setBulkType(e.target.value)}
                >
                  <MenuItem value="" disabled><em>جۆری شفت (Shift Type)</em></MenuItem>
                  {templates.map(t => (
                    <MenuItem key={t.id} value={t.id}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: t.color }} />
                        {t.label}
                      </Box>
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <FormControl fullWidth>
                <InputLabel shrink id="roster-bulk-excluded-days-label">ڕۆژە قەدەغەکراوەکان (Days to Exclude)</InputLabel>
                <Select
                  labelId="roster-bulk-excluded-days-label"
                  multiple
                  displayEmpty
                  value={bulkExcludedDays}
                  onChange={e => {
                    const val = e.target.value;
                    setBulkExcludedDays(typeof val === 'string' ? val.split(',').map(Number) : val as number[]);
                  }}
                  renderValue={(selected) => {
                    if (selected.length === 0) {
                      return <em>هیچ ڕۆژێک دیارینەکراوە (None)</em>;
                    }
                    return (
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                        {selected.map((val) => (
                          <Chip key={val} label={isRTL ? DAY_KU[val] : DAY_EN[val]} size="small" />
                        ))}
                      </Box>
                    );
                  }}
                >
                  {[0, 1, 2, 3, 4, 5, 6].map(dayIdx => (
                    <MenuItem key={dayIdx} value={dayIdx}>
                      <Checkbox checked={bulkExcludedDays.indexOf(dayIdx) > -1} />
                      {isRTL ? DAY_KU[dayIdx] : DAY_EN[dayIdx]}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setBulkModalOpen(false)} color="inherit" sx={{ fontWeight: 600 }}>پاشگەزبوونەوە</Button>
          <Button
            variant="contained" onClick={handleBulkAssign}
            disabled={!bulkStart || !bulkEnd || !bulkType || bulkSubmitting}
            sx={{ fontWeight: 700, px: 3, borderRadius: 2 }}
          >
            {bulkSubmitting ? <CircularProgress size={20} color="inherit" /> : 'جێبەجێکردن'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
