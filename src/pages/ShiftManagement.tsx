import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Card, CardContent, Avatar, Button, Chip,
  CircularProgress, Select, MenuItem, FormControl, InputLabel,
  IconButton, Table, TableBody, TableCell, TableHead,
  TableRow, TableContainer, Snackbar, Alert, TextField, Tabs, Tab,
  Tooltip, Paper,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Clock, ChevronLeft, ChevronRight, Calendar, CheckCircle, XCircle, Hourglass, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { shiftsApi, employeesApi, departmentsApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { format, parseISO } from 'date-fns';

// ─── Constants ────────────────────────────────────────────────────────────────

const SHIFT_TYPES = ['MORNING', 'EVENING', 'NIGHT', 'OFF'] as const;
type ShiftType = typeof SHIFT_TYPES[number];

const SHIFT_META: Record<string, { label: string; ku: string; color: string; bg: string }> = {
  MORNING: { label: 'Morning',  ku: 'بەیانی',    color: '#f59e0b', bg: '#fef3c7' },
  DAY:     { label: 'Day',      ku: 'ڕۆژانە',    color: '#f59e0b', bg: '#fef3c7' },
  EVENING: { label: 'Evening',  ku: 'ئێوارەی',   color: '#2b7cee', bg: '#dbeafe' },
  NIGHT:   { label: 'Night',    ku: 'شەوانە',    color: '#8b5cf6', bg: '#ede9fe' },
  OFF:     { label: 'Day Off',  ku: 'ناکارکردن', color: '#94a3b8', bg: '#f1f5f9' },
};

const FALLBACK_META = { label: '—', ku: '—', color: '#94a3b8', bg: '#f1f5f9' };
const getMeta = (type: string) => SHIFT_META[type] ?? FALLBACK_META;

const DAY_KU = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getWeekStart(date: Date) {
  const d = new Date(date);
  const day = d.getDay();
  d.setDate(d.getDate() - day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function toDateStr(date: Date) {
  return date.toISOString().slice(0, 10);
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ShiftManagement() {
  const { t, language } = useLanguage();
  const isRTL = language === 'ku';
  const { user } = useAuth();

  const role = user?.role;
  const isDeptHead = role === 'DEPT_HEAD';
  const canApprove = role === 'SUPER_ADMIN' || role === 'HR_MANAGER';

  // ── Grid state ──────────────────────────────────────────────────────────
  const [weekStart, setWeekStart]   = useState(getWeekStart(new Date()));
  const [employees, setEmployees]   = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts]         = useState<any[]>([]);
  const [loading, setLoading]       = useState(true);
  const [saving, setSaving]         = useState<string | null>(null);
  const [textFilter, setTextFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [shiftTypeFilter, setShiftTypeFilter] = useState<string>('ALL');

  // ── Pending approvals state ─────────────────────────────────────────────
  const [activeTab, setActiveTab]       = useState(0);
  const [pendingShifts, setPendingShifts] = useState<any[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [actioning, setActioning]       = useState<Set<string>>(new Set());

  // ── Snackbar ────────────────────────────────────────────────────────────
  const [snackbar, setSnackbar] = useState({
    open: false, message: '', severity: 'success' as 'success' | 'error',
  });
  const showSnack = (message: string, severity: 'success' | 'error' = 'success') =>
    setSnackbar({ open: true, message, severity });

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  // Auto-lock DEPT_HEAD to their department
  useEffect(() => {
    if (isDeptHead && user?.departmentId) setDeptFilter(user.departmentId);
  }, [isDeptHead, user?.departmentId]);

  // ── Load grid data ──────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const shiftParams: Record<string, string> = { weekStart: toDateStr(weekStart) };
      if (isDeptHead && user?.departmentId) shiftParams.departmentId = user.departmentId;

      const [emps, sh, depts] = await Promise.all([
        employeesApi.getAll(),
        shiftsApi.getAll(shiftParams),
        departmentsApi.getAll(),
      ]);
      setEmployees(Array.isArray(emps) ? emps : []);
      setShifts(Array.isArray(sh) ? sh : []);
      setDepartments(Array.isArray(depts) ? depts : []);
    } catch {
      showSnack('بەدەستهێنانی داتا سەرکەوتوو نەبوو', 'error');
    } finally { setLoading(false); }
  }, [weekStart, isDeptHead, user?.departmentId]);

  // ── Load pending approvals ──────────────────────────────────────────────
  const loadPending = useCallback(async () => {
    if (!canApprove) return;
    setPendingLoading(true);
    try {
      const data = await shiftsApi.getAll({ approvalStatus: 'PENDING_HR' });
      setPendingShifts(Array.isArray(data) ? data : []);
    } catch {
      showSnack('بەدەستهێنانی داتا سەرکەوتوو نەبوو', 'error');
    } finally { setPendingLoading(false); }
  }, [canApprove]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { if (activeTab === 1) loadPending(); }, [activeTab, loadPending]);

  // ── Shift helpers ───────────────────────────────────────────────────────
  const getShiftRecord = (employeeId: string, date: Date) => {
    const ds = toDateStr(date);
    return shifts.find(s => s.employeeId === employeeId && toDateStr(new Date(s.date)) === ds) ?? null;
  };

  // ── Assign / upsert ─────────────────────────────────────────────────────
  const handleAssign = async (employeeId: string, date: Date, type: ShiftType) => {
    const key = `${employeeId}-${toDateStr(date)}`;
    setSaving(key);
    try {
      if (type === 'OFF') {
        const existing = shifts.find(
          s => s.employeeId === employeeId && toDateStr(new Date(s.date)) === toDateStr(date),
        );
        if (existing) {
          await shiftsApi.delete(existing.id);
          setShifts(prev => prev.filter(s => s.id !== existing.id));
        }
      } else {
        const approvalStatus = isDeptHead ? 'PENDING_HR' : 'APPROVED';
        const saved = await shiftsApi.create({ employeeId, date: toDateStr(date), type, approvalStatus });
        setShifts(prev => {
          const rest = prev.filter(
            s => !(s.employeeId === employeeId && toDateStr(new Date(s.date)) === toDateStr(date)),
          );
          return [...rest, saved];
        });
      }
      showSnack(isDeptHead ? 'شفت نێردرا بۆ پەسەندکردن' : 'شفت پاشەکەوت کرا');
    } catch {
      showSnack('پاشەکەوتکردنی شفت سەرکەوتوو نەبوو', 'error');
    } finally { setSaving(null); }
  };

  // ── Approve ─────────────────────────────────────────────────────────────
  const handleApprove = async (shiftId: string) => {
    setActioning(prev => new Set(prev).add(shiftId));
    try {
      const updated = await shiftsApi.approve(shiftId);
      setPendingShifts(prev => prev.filter(s => s.id !== shiftId));
      setShifts(prev => prev.map(s => s.id === shiftId ? updated : s));
      showSnack('شفت پەسەند کرا ✓');
    } catch {
      showSnack('پەسەندکردن سەرکەوتوو نەبوو', 'error');
    } finally {
      setActioning(prev => { const s = new Set(prev); s.delete(shiftId); return s; });
    }
  };

  // ── Reject ──────────────────────────────────────────────────────────────
  const handleReject = async (shiftId: string) => {
    setActioning(prev => new Set(prev).add(shiftId));
    try {
      const updated = await shiftsApi.reject(shiftId);
      setPendingShifts(prev => prev.filter(s => s.id !== shiftId));
      setShifts(prev => prev.map(s => s.id === shiftId ? updated : s));
      showSnack('شفت ڕەتکرایەوە');
    } catch {
      showSnack('ڕەتکردنەوە سەرکەوتوو نەبوو', 'error');
    } finally {
      setActioning(prev => { const s = new Set(prev); s.delete(shiftId); return s; });
    }
  };

  // ── Filter ──────────────────────────────────────────────────────────────
  const filteredEmployees = employees.filter(e => {
    const matchesDept = deptFilter === 'ALL' ? true : e.departmentId === deptFilter;
    const matchesText = textFilter
      ? `${e.firstName} ${e.lastName} ${e.jobTitle} ${e.department?.name}`.toLowerCase().includes(textFilter.toLowerCase())
      : true;
    const matchesShiftType = shiftTypeFilter === 'ALL' ? true :
      weekDays.some(day => {
        const record = shifts.find(s => s.employeeId === e.id && s.date?.slice(0, 10) === toDateStr(day));
        return record?.type === shiftTypeFilter;
      });
    return matchesDept && matchesText && matchesShiftType;
  });

  const shiftCounts: Record<ShiftType, number> = { MORNING: 0, EVENING: 0, NIGHT: 0, OFF: 0 };
  shifts.forEach(s => { if (s.type in shiftCounts) shiftCounts[s.type as ShiftType]++; });

  const pendingCount = shifts.filter(s => s.approvalStatus === 'PENDING_HR').length;

  const weekLabel = `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>

      {/* ── Page Header ── */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
        <Clock size={28} color="#2b7cee" />
        <Typography variant="h4" fontWeight={700}>{t('shiftManagement')}</Typography>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {isDeptHead
          ? 'دروستکردنی شفت بۆ کارمەندەکانی بەشت — دەنێردرێت بۆ پەسەندکردنی HR'
          : `بەڕێوەبردنی شفتی هەفتانە — ${employees.length} کارمەند`
        }
      </Typography>

      {/* ── Stats ── */}
      <Box sx={{ display: 'flex', gap: 2, mb: 4, flexWrap: 'wrap' }}>
        {SHIFT_TYPES.filter(s => s !== 'OFF').map(type => (
          <Card key={type} sx={{ border: '1px solid', borderColor: getMeta(type).color, borderRadius: 3, minWidth: 100 }}>
            <CardContent sx={{ py: 1.5, px: 2.5, textAlign: 'center' }}>
              <Typography variant="h5" fontWeight={800} sx={{ color: getMeta(type).color }}>
                {shiftCounts[type]}
              </Typography>
              <Typography variant="caption" sx={{ color: getMeta(type).color, fontWeight: 600 }}>
                {isRTL ? getMeta(type).ku : getMeta(type).label}
              </Typography>
            </CardContent>
          </Card>
        ))}
        {canApprove && pendingCount > 0 && (
          <Card sx={{ border: '2px solid #f59e0b', borderRadius: 3, minWidth: 100 }}>
            <CardContent sx={{ py: 1.5, px: 2.5, textAlign: 'center' }}>
              <Typography variant="h5" fontWeight={800} sx={{ color: '#f59e0b' }}>
                {pendingCount}
              </Typography>
              <Typography variant="caption" sx={{ color: '#92400e', fontWeight: 600 }}>
                چاوەڕوانکراو
              </Typography>
            </CardContent>
          </Card>
        )}
      </Box>

      {/* ── Tabs (HR only for Pending tab) ── */}
      <Box sx={{ borderBottom: '1px solid', borderColor: 'divider', mb: 3 }}>
        <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)}
          sx={{ '& .MuiTab-root': { fontWeight: 700, fontFamily: 'inherit' } }}>
          <Tab label="خشتەی شفت" />
          {canApprove && (
            <Tab
              label={
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  داواکارییە چاوەڕوانکراوەکان
                  {pendingShifts.length > 0 && (
                    <Chip
                      label={pendingShifts.length}
                      size="small"
                      sx={{ height: 18, fontSize: 11, bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700, border: '1px solid #f59e0b' }}
                    />
                  )}
                </Box>
              }
            />
          )}
        </Tabs>
      </Box>

      {/* ══════════════════════════════════════════════════════════════════
          TAB 0 — Weekly Grid
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 0 && (
        <>
          {/* ── Week Nav + Filters ── */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 3, flexWrap: 'wrap' }}>
            <IconButton onClick={() => setWeekStart(w => addDays(w, -7))}>
              <ChevronLeft size={20} />
            </IconButton>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Calendar size={18} color="#2b7cee" />
              <Typography fontWeight={700}>{weekLabel}</Typography>
            </Box>
            <IconButton onClick={() => setWeekStart(w => addDays(w, 7))}>
              <ChevronRight size={20} />
            </IconButton>
            <Button variant="text" size="small" onClick={() => setWeekStart(getWeekStart(new Date()))}>
              ئەمەیەی
            </Button>

            {/* Department filter — hidden for DEPT_HEAD */}
            {!isDeptHead && (
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>بەش</InputLabel>
                <Select
                  value={deptFilter}
                  label="بەش"
                  onChange={e => setDeptFilter(e.target.value)}
                >
                  <MenuItem value="ALL">بۆ همووی</MenuItem>
                  {departments.map(d => (
                    <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            {/* Shift type filter */}
            <FormControl size="small" sx={{ minWidth: 150 }}>
              <InputLabel>جۆری شفت</InputLabel>
              <Select
                value={shiftTypeFilter}
                label="جۆری شفت"
                onChange={e => setShiftTypeFilter(e.target.value)}
              >
                <MenuItem value="ALL">هەموو جۆرەکان</MenuItem>
                {SHIFT_TYPES.map(type => (
                  <MenuItem key={type} value={type}>
                    <Chip
                      label={isRTL ? getMeta(type).ku : getMeta(type).label}
                      size="small"
                      sx={{ bgcolor: getMeta(type).bg, color: getMeta(type).color, fontWeight: 700 }}
                    />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            {/* Text search */}
            <Box sx={{ ml: 'auto' }}>
              <TextField
                size="small"
                placeholder={t('filterEmployees')}
                value={textFilter}
                onChange={e => setTextFilter(e.target.value)}
                sx={{ width: { xs: '100%', sm: 220 } }}
              />
            </Box>
          </Box>

          {/* ── Grid ── */}
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, overflow: 'hidden' }}>
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                <CircularProgress />
              </Box>
            ) : (
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table stickyHeader size="small" sx={{ minWidth: 950 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, minWidth: 180, bgcolor: 'background.paper' }}>
                        کارمەند
                      </TableCell>
                      {weekDays.map(day => {
                        const today = toDateStr(new Date()) === toDateStr(day);
                        return (
                          <TableCell
                            key={day.toISOString()}
                            align="center"
                            sx={{
                              fontWeight: 700, minWidth: 110,
                              bgcolor: today ? 'primary.main' : 'background.paper',
                              color: today ? 'white' : 'text.primary',
                            }}
                          >
                            {isRTL ? DAY_KU[day.getDay()] : DAY_EN[day.getDay()]}
                            <br />
                            <Typography variant="caption" sx={{ opacity: 0.8 }}>
                              {day.getDate()}/{day.getMonth() + 1}
                            </Typography>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  </TableHead>

                  <TableBody>
                    {filteredEmployees.map((emp, idx) => (
                      <motion.tr
                        key={emp.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: idx * 0.02 }}
                        component={TableRow}
                        hover
                      >
                        {/* Employee name column */}
                        <TableCell sx={{ borderRight: '1px solid', borderColor: 'divider' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Avatar src={emp.avatar} sx={{ width: 32, height: 32 }} />
                            <Box>
                              <Typography variant="body2" fontWeight={600} noWrap>
                                {emp.firstName} {emp.lastName}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" noWrap>
                                {emp.department?.name ?? emp.jobTitle}
                              </Typography>
                            </Box>
                          </Box>
                        </TableCell>

                        {/* Day cells */}
                        {weekDays.map(day => {
                          const record = getShiftRecord(emp.id, day);
                          const currentType = (record?.type as ShiftType) ?? null;
                          const isPending = record?.approvalStatus === 'PENDING_HR';
                          const isRejected = record?.approvalStatus === 'REJECTED';
                          const key = `${emp.id}-${toDateStr(day)}`;
                          const isSaving = saving === key;

                          return (
                            <TableCell
                              key={day.toISOString()}
                              align="center"
                              sx={{ p: 0.5 }}
                            >
                              {isSaving ? (
                                <Box sx={{ display: 'flex', justifyContent: 'center', py: 1 }}>
                                  <CircularProgress size={18} />
                                </Box>
                              ) : (
                                <Box
                                  sx={{
                                    borderRadius: '6px',
                                    ...(isPending && {
                                      border: '2px dashed #f59e0b',
                                      p: 0.25,
                                    }),
                                    ...(isRejected && {
                                      border: '2px dashed #ef4444',
                                      p: 0.25,
                                    }),
                                  }}
                                >
                                  <FormControl size="small" fullWidth>
                                    <Select
                                      value={currentType ?? 'OFF'}
                                      onChange={e => handleAssign(emp.id, day, e.target.value as ShiftType)}
                                      displayEmpty
                                      sx={{
                                        fontSize: 11,
                                        '& .MuiSelect-select': {
                                          py: 0.7,
                                          bgcolor: currentType ? getMeta(currentType).bg : 'transparent',
                                          color: currentType ? getMeta(currentType).color : 'text.secondary',
                                          fontWeight: 700,
                                          borderRadius: 1,
                                        },
                                      }}
                                      renderValue={val => {
                                        const meta = getMeta(val as string);
                                        return (
                                          <Typography variant="caption" sx={{ fontWeight: 700, color: meta.color }}>
                                            {isRTL ? meta.ku : meta.label}
                                          </Typography>
                                        );
                                      }}
                                    >
                                      {SHIFT_TYPES.map(type => (
                                        <MenuItem key={type} value={type}>
                                          <Chip
                                            label={isRTL ? getMeta(type).ku : getMeta(type).label}
                                            size="small"
                                            sx={{ bgcolor: getMeta(type).bg, color: getMeta(type).color, fontWeight: 700 }}
                                          />
                                        </MenuItem>
                                      ))}
                                    </Select>
                                  </FormControl>

                                  {/* Approval status badge */}
                                  {isPending && (
                                    <Chip
                                      label="چاوەڕوانکراو"
                                      size="small"
                                      sx={{
                                        mt: 0.25, height: 15, fontSize: 9,
                                        bgcolor: '#fef3c7', color: '#92400e',
                                        fontWeight: 700, border: '1px solid #f59e0b',
                                        '& .MuiChip-label': { px: 0.75 },
                                      }}
                                    />
                                  )}
                                  {isRejected && (
                                    <Chip
                                      label="ڕەتکرایەوە"
                                      size="small"
                                      sx={{
                                        mt: 0.25, height: 15, fontSize: 9,
                                        bgcolor: '#fee2e2', color: '#991b1b',
                                        fontWeight: 700, border: '1px solid #ef4444',
                                        '& .MuiChip-label': { px: 0.75 },
                                      }}
                                    />
                                  )}
                                </Box>
                              )}
                            </TableCell>
                          );
                        })}
                      </motion.tr>
                    ))}

                    {filteredEmployees.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                          <Typography color="text.secondary">هیچ کارمەندێک نەدۆزرایەوە.</Typography>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Card>

          {/* ── Legend ── */}
          <Box sx={{ display: 'flex', gap: 2, mt: 3, flexWrap: 'wrap', alignItems: 'center' }}>
            {SHIFT_TYPES.map(type => (
              <Chip
                key={type}
                label={isRTL ? getMeta(type).ku : getMeta(type).label}
                size="small"
                sx={{ bgcolor: getMeta(type).bg, color: getMeta(type).color, fontWeight: 600 }}
              />
            ))}
            <Chip
              label="چاوەڕوانی پەسەندکردن"
              size="small"
              sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 600, border: '2px dashed #f59e0b' }}
            />
            <Chip
              label="ڕەتکرایەوە"
              size="small"
              sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 600, border: '2px dashed #ef4444' }}
            />
          </Box>
        </>
      )}

      {/* ══════════════════════════════════════════════════════════════════
          TAB 1 — Pending Approvals (HR / SUPER_ADMIN only)
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 1 && canApprove && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Hourglass size={20} color="#f59e0b" />
              <Typography variant="h6" fontWeight={700}>
                داواکارییە چاوەڕوانکراوەکان
              </Typography>
              {pendingShifts.length > 0 && (
                <Chip
                  label={pendingShifts.length}
                  size="small"
                  sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700, border: '1px solid #f59e0b' }}
                />
              )}
            </Box>
            <Button
              size="small"
              variant="outlined"
              onClick={loadPending}
              disabled={pendingLoading}
              startIcon={pendingLoading ? <CircularProgress size={14} /> : undefined}
            >
              نوێکردنەوە
            </Button>
          </Box>

          {pendingLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
              <CircularProgress />
            </Box>
          ) : pendingShifts.length === 0 ? (
            <Paper
              variant="outlined"
              sx={{ borderRadius: 4, py: 10, textAlign: 'center', borderStyle: 'dashed' }}
            >
              <CheckCircle size={40} color="#22c55e" style={{ marginBottom: 12 }} />
              <Typography variant="h6" fontWeight={700} gutterBottom>
                هیچ داواکارییەکی چاوەڕوان نییە
              </Typography>
              <Typography variant="body2" color="text.secondary">
                هەموو شفتەکان پەسەند کراون
              </Typography>
            </Paper>
          ) : (
            <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, overflow: 'hidden' }}>
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 600 }}>
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'background.paper' }}>
                      <TableCell sx={{ fontWeight: 700, minWidth: 180 }}>کارمەند</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 120 }}>بەش</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 100 }}>بەروار</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 100 }} align="center">جۆری شفت</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 200 }} align="center">کردارەکان</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pendingShifts.map((shift, idx) => {
                      const meta = getMeta(shift.type);
                      const isActioning = actioning.has(shift.id);
                      const dateStr = (() => {
                        try {
                          return format(parseISO(shift.date.slice(0, 10)), 'dd/MM/yyyy');
                        } catch {
                          return shift.date?.slice(0, 10) ?? '—';
                        }
                      })();

                      return (
                        <motion.tr
                          key={shift.id}
                          component={TableRow}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.04 }}
                          hover
                        >
                          {/* Employee */}
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                              <Avatar src={shift.employee?.avatar} sx={{ width: 32, height: 32 }}>
                                {shift.employee?.firstName?.[0]}
                              </Avatar>
                              <Box>
                                <Typography variant="body2" fontWeight={600}>
                                  {shift.employee?.firstName} {shift.employee?.lastName}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {shift.employee?.jobTitle}
                                </Typography>
                              </Box>
                            </Box>
                          </TableCell>

                          {/* Department */}
                          <TableCell>
                            <Typography variant="body2" color="text.secondary">
                              {shift.employee?.department?.name ?? '—'}
                            </Typography>
                          </TableCell>

                          {/* Date */}
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>
                              {dateStr}
                            </Typography>
                          </TableCell>

                          {/* Shift type */}
                          <TableCell align="center">
                            <Chip
                              label={isRTL ? meta.ku : meta.label}
                              size="small"
                              sx={{ bgcolor: meta.bg, color: meta.color, fontWeight: 700, border: `1px solid ${meta.color}` }}
                            />
                          </TableCell>

                          {/* Actions */}
                          <TableCell align="center">
                            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                              <Tooltip title="پەسەندکردن">
                                <Button
                                  size="small"
                                  variant="contained"
                                  disabled={isActioning}
                                  onClick={() => handleApprove(shift.id)}
                                  sx={{
                                    bgcolor: '#22c55e', color: 'white', minWidth: 90,
                                    fontWeight: 700, fontSize: 12,
                                    '&:hover': { bgcolor: '#16a34a' },
                                    '&.Mui-disabled': { bgcolor: '#dcfce7', color: '#86efac' },
                                  }}
                                  startIcon={isActioning
                                    ? <CircularProgress size={13} sx={{ color: 'inherit' }} />
                                    : <CheckCircle size={14} />
                                  }
                                >
                                  پەسەندکردن
                                </Button>
                              </Tooltip>

                              <Tooltip title="ڕەتکردنەوە">
                                <Button
                                  size="small"
                                  variant="outlined"
                                  disabled={isActioning}
                                  onClick={() => handleReject(shift.id)}
                                  sx={{
                                    borderColor: '#ef4444', color: '#ef4444', minWidth: 90,
                                    fontWeight: 700, fontSize: 12,
                                    '&:hover': { bgcolor: alpha('#ef4444', 0.06), borderColor: '#ef4444' },
                                  }}
                                  startIcon={isActioning
                                    ? <CircularProgress size={13} sx={{ color: 'inherit' }} />
                                    : <XCircle size={14} />
                                  }
                                >
                                  ڕەتکردنەوە
                                </Button>
                              </Tooltip>
                            </Box>
                          </TableCell>
                        </motion.tr>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Card>
          )}
        </>
      )}

      {/* ── Snackbar ── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
