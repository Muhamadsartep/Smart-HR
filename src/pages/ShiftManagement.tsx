import React, { useState, useEffect, useCallback } from 'react';
import {
  Box, Typography, Card, CardContent, Avatar, Button, Chip,
  CircularProgress, Select, MenuItem, FormControl,
  IconButton, Table, TableBody, TableCell, TableHead,
  TableRow, TableContainer, Snackbar, Alert, TextField
} from '@mui/material';
import { Clock, ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import { motion } from 'motion/react';
import { shiftsApi, employeesApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';

const SHIFT_TYPES = ['MORNING', 'EVENING', 'NIGHT', 'OFF'] as const;
type ShiftType = typeof SHIFT_TYPES[number];

const SHIFT_META: Record<string, { label: string; color: string; bg: string }> = {
  MORNING: { label: 'Morning',  color: '#f59e0b', bg: '#fef3c7' },
  DAY:     { label: 'Day',      color: '#f59e0b', bg: '#fef3c7' },
  EVENING: { label: 'Evening',  color: '#2b7cee', bg: '#dbeafe' },
  NIGHT:   { label: 'Night',    color: '#8b5cf6', bg: '#ede9fe' },
  OFF:     { label: 'Day Off',  color: '#94a3b8', bg: '#f1f5f9' },
};

const FALLBACK_META = { label: 'Unknown', color: '#94a3b8', bg: '#f1f5f9' };
const getMeta = (type: string) => SHIFT_META[type] ?? FALLBACK_META;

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

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function ShiftManagement() {
  const { t } = useLanguage();
  const [weekStart, setWeekStart] = useState(getWeekStart(new Date()));
  const [employees, setEmployees] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [emps, sh] = await Promise.all([
        employeesApi.getAll(),
        shiftsApi.getAll({ weekStart: toDateStr(weekStart) }),
      ]);
      setEmployees(Array.isArray(emps) ? emps : []);
      setShifts(Array.isArray(sh) ? sh : []);
    } catch {
      setSnackbar({ open: true, message: 'Failed to load data.', severity: 'error' });
    } finally { setLoading(false); }
  }, [weekStart]);

  useEffect(() => { loadData(); }, [loadData]);

  const getShift = (employeeId: string, date: Date): ShiftType | null => {
    const ds = toDateStr(date);
    const found = shifts.find(s => s.employeeId === employeeId && toDateStr(new Date(s.date)) === ds);
    return found ? (found.type as ShiftType) : null;
  };

  const handleAssign = async (employeeId: string, date: Date, type: ShiftType) => {
    const key = `${employeeId}-${toDateStr(date)}`;
    setSaving(key);
    try {
      if (type === 'OFF') {
        const existing = shifts.find(s => s.employeeId === employeeId && toDateStr(new Date(s.date)) === toDateStr(date));
        if (existing) {
          await shiftsApi.delete(existing.id);
          setShifts(prev => prev.filter(s => s.id !== existing.id));
        }
      } else {
        const saved = await shiftsApi.create({ employeeId, date: toDateStr(date), type });
        setShifts(prev => {
          const filtered = prev.filter(s => !(s.employeeId === employeeId && toDateStr(new Date(s.date)) === toDateStr(date)));
          return [...filtered, saved];
        });
      }
    } catch {
      setSnackbar({ open: true, message: 'Failed to save shift.', severity: 'error' });
    } finally { setSaving(null); }
  };

  const filtered = filter
    ? employees.filter(e => `${e.firstName} ${e.lastName} ${e.jobTitle} ${e.department?.name}`.toLowerCase().includes(filter.toLowerCase()))
    : employees;

  const shiftCounts: Record<ShiftType, number> = { MORNING: 0, EVENING: 0, NIGHT: 0, OFF: 0 };
  shifts.forEach(s => { if (s.type in shiftCounts) shiftCounts[s.type as ShiftType]++; });

  const weekLabel = `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
        <Clock size={28} color="#2b7cee" />
        <Typography variant="h4" fontWeight={700}>{t('shiftManagement')}</Typography>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        Assign weekly shifts — {employees.length} employees
      </Typography>

      {/* ── Week Stats ── */}
      <Box sx={{ display: 'flex', gap: 2, mb: 4, flexWrap: 'wrap' }}>
        {SHIFT_TYPES.filter(s => s !== 'OFF').map(type => (
          <Card key={type} sx={{ border: '1px solid', borderColor: getMeta(type).color, borderRadius: 3, minWidth: 100 }}>
            <CardContent sx={{ py: 1.5, px: 2.5, textAlign: 'center' }}>
              <Typography variant="h5" fontWeight={800} sx={{ color: getMeta(type).color }}>
                {shiftCounts[type]}
              </Typography>
              <Typography variant="caption" sx={{ color: getMeta(type).color, fontWeight: 600 }}>
                {getMeta(type).label}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>

      {/* ── Week Nav ── */}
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
          This Week
        </Button>

        <Box sx={{ ml: 'auto' }}>
          <TextField
            size="small"
            placeholder={t('filterEmployees')}
            value={filter}
            onChange={e => setFilter(e.target.value)}
            sx={{ width: 220 }}
          />
        </Box>
      </Box>

      {/* ── Weekly Grid ── */}
      <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, overflow: 'hidden' }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
        ) : (
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table stickyHeader size="small" sx={{ minWidth: 950 }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700, minWidth: 180, bgcolor: 'background.paper' }}>
                    Employee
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
                        {DAY_NAMES[day.getDay()]}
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
                {filtered.map((emp, idx) => (
                  <motion.tr
                    key={emp.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.02 }}
                    component={TableRow}
                    hover
                  >
                    <TableCell sx={{ borderRight: '1px solid', borderColor: 'divider' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Avatar src={emp.avatar} sx={{ width: 32, height: 32 }} />
                        <Box>
                          <Typography variant="body2" fontWeight={600} noWrap>
                            {emp.firstName} {emp.lastName}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" noWrap>
                            {emp.jobTitle}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>

                    {weekDays.map(day => {
                      const current = getShift(emp.id, day);
                      const key = `${emp.id}-${toDateStr(day)}`;
                      const isSaving = saving === key;
                      return (
                        <TableCell key={day.toISOString()} align="center" sx={{ p: 0.5 }}>
                          {isSaving ? (
                            <CircularProgress size={20} />
                          ) : (
                            <FormControl size="small" fullWidth>
                              <Select
                                value={current ?? 'OFF'}
                                onChange={e => handleAssign(emp.id, day, e.target.value as ShiftType)}
                                displayEmpty
                                sx={{
                                  fontSize: 11,
                                  '& .MuiSelect-select': {
                                    py: 0.7,
                                    bgcolor: current ? getMeta(current).bg : 'transparent',
                                    color: current ? getMeta(current).color : 'text.secondary',
                                    fontWeight: 700,
                                    borderRadius: 1,
                                  },
                                }}
                                renderValue={val => {
                                  const meta = getMeta(val as string);
                                  return (
                                    <Typography variant="caption" sx={{ fontWeight: 700, color: meta.color }}>
                                      {meta.label}
                                    </Typography>
                                  );
                                }}
                              >
                                {SHIFT_TYPES.map(type => (
                                  <MenuItem key={type} value={type}>
                                    <Chip
                                      label={getMeta(type).label}
                                      size="small"
                                      sx={{ bgcolor: getMeta(type).bg, color: getMeta(type).color, fontWeight: 700 }}
                                    />
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          )}
                        </TableCell>
                      );
                    })}
                  </motion.tr>
                ))}

                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                      <Typography color="text.secondary">No employees match the filter.</Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      {/* ── Legend ── */}
      <Box sx={{ display: 'flex', gap: 2, mt: 3, flexWrap: 'wrap' }}>
        {SHIFT_TYPES.map(type => (
          <Chip
            key={type}
            label={getMeta(type).label}
            size="small"
            sx={{ bgcolor: getMeta(type).bg, color: getMeta(type).color, fontWeight: 600 }}
          />
        ))}
      </Box>

      <Snackbar
        open={snackbar.open} autoHideDuration={4000}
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
