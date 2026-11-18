import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Avatar, Button, Chip,
  CircularProgress, Select, MenuItem, FormControl, InputLabel,
  IconButton, Table, TableBody, TableCell, TableHead,
  TableRow, TableContainer, Snackbar, Alert, TextField, Tabs, Tab,
  Tooltip, Paper, Dialog, DialogTitle, DialogContent, DialogActions,
  Divider, Skeleton, Checkbox,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  Clock, ChevronLeft, ChevronRight, Calendar, CheckCircle, XCircle,
  Hourglass, Settings, Trash2, Plus, Save, AlertTriangle, Timer, Users, X
} from 'lucide-react';
import { motion } from 'motion/react';
import { shiftsApi, employeesApi, departmentsApi, shiftTypesApi, attendanceApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { format, parseISO } from 'date-fns';

// ─── Legacy fallbacks (for older DB data that used DAY/NIGHT enum) ────────────
const LEGACY_META: Record<string, { label: string; ku: string; color: string; bg: string }> = {
  DAY: { label: 'Day', ku: 'ڕۆژانە', color: '#f59e0b', bg: '#fef3c7' },
  MORNING: { label: 'Morning', ku: 'بەیانی', color: '#f59e0b', bg: '#fef3c7' },
  EVENING: { label: 'Evening', ku: 'ئێوارەی', color: '#2b7cee', bg: '#dbeafe' },
  NIGHT: { label: 'Night', ku: 'شەوانە', color: '#8b5cf6', bg: '#ede9fe' },
  OFF: { label: 'Day Off', ku: 'دەوامنەکردن', color: '#94a3b8', bg: '#f1f5f9' },
};
const FALLBACK_META = { label: '—', ku: '—', color: '#94a3b8', bg: '#f1f5f9' };

// ─── Color presets for template builder ──────────────────────────────────────
const COLOR_PRESETS = [
  { color: '#f59e0b', bg: '#fef3c7' },
  { color: '#2b7cee', bg: '#dbeafe' },
  { color: '#8b5cf6', bg: '#ede9fe' },
  { color: '#10b981', bg: '#d1fae5' },
  { color: '#ef4444', bg: '#fee2e2' },
  { color: '#f97316', bg: '#ffedd5' },
  { color: '#06b6d4', bg: '#cffafe' },
  { color: '#6366f1', bg: '#eef2ff' },
];

const DAY_KU = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const KU_MONTHS_SM = ['کانوونی دووەم', 'شوبات', 'ئازار', 'نیسان', 'ئایار', 'حوزەیران', 'تەممووز', 'ئاب', 'ئەیلوول', 'تشرینی١', 'تشرینی٢', 'کانوونی١'];

function getWeekStart(date: Date) {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay());
  d.setHours(0, 0, 0, 0);
  return d;
}
function addDays(date: Date, days: number) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
function toDateStr(date: Date) {
  // Local calendar day, not UTC. `toISOString().slice(0, 10)` is yesterday in
  // Iraq (UTC+3) for any Date sitting at local midnight — so assigning a
  // morning shift on "today" wrote yesterday's roster row, and punch-in
  // (which keys the Baghdad calendar day) never saw it.
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
function toLocalDateStr(date: Date) {
  return toDateStr(date);
}

const shiftDurationLabel = (startTime: string, endTime: string) => {
  if (!startTime || !endTime) return '';
  if (startTime === endTime) return '٢٤ک';
  return `${startTime} – ${endTime}`;
};

// ─── ShiftCell (Memoized Click-to-Edit) ──────────────────────────────────────
const ShiftCell = React.memo(({
  empId,
  day,
  record,
  isSaving,
  shiftTemplates,
  getTemplateMeta,
  handleAssign
}: any) => {
  const [isEditing, setIsEditing] = useState(false);

  const currentType = record?.type ?? null;
  const isPending = record?.approvalStatus === 'PENDING_HR';
  const isRejected = record?.approvalStatus === 'REJECTED';

  const meta = currentType ? getTemplateMeta(currentType) : FALLBACK_META;

  const isValidValue = currentType === 'OFF' || shiftTemplates.some((t: any) => t.name === currentType);
  const safeValue = isValidValue ? currentType : (currentType ? '' : 'OFF');

  const handleChange = (e: any) => {
    handleAssign(empId, day, e.target.value);
    setIsEditing(false);
  };

  const m = getTemplateMeta(safeValue || currentType || 'OFF');
  const displayLabel = m?.ku || safeValue || currentType;

  return (
    <TableCell align="center" sx={{ p: 0.5 }}>
      {isSaving ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 1 }}>
          <CircularProgress size={18} />
        </Box>
      ) : (
        <Box
          sx={{
            borderRadius: '6px',
            ...(isPending && { border: '2px dashed #f59e0b', p: 0.25 }),
            ...(isRejected && { border: '2px dashed #ef4444', p: 0.25 }),
            cursor: 'pointer',
          }}
          onClick={() => !isEditing && setIsEditing(true)}
        >
          {isEditing ? (
            <FormControl size="small" fullWidth>
              <Select
                value={safeValue}
                onChange={handleChange}
                onClose={() => setIsEditing(false)}
                open={isEditing}
                displayEmpty
                defaultOpen
                sx={{
                  fontSize: 11,
                  '& .MuiSelect-select': {
                    py: 0.4,
                    px: 1,
                    bgcolor: currentType ? meta.bg : 'transparent',
                    color: currentType ? meta.color : 'text.secondary',
                    fontWeight: 700,
                    borderRadius: 1,
                  },
                }}
                renderValue={val => {
                  const mm = getTemplateMeta(val as string);
                  return (
                    <Typography variant="caption" sx={{ fontWeight: 700, color: mm.color }}>
                      {mm.ku}
                    </Typography>
                  );
                }}
              >
                {(() => {
                  const offTpl = shiftTemplates.find((t: any) => t.name === 'OFF');
                  const offMeta = offTpl
                    ? { label: offTpl.label, ku: offTpl.label, color: offTpl.color, bg: offTpl.bgColor }
                    : LEGACY_META.OFF;
                  return (
                    <MenuItem value="OFF">
                      <Chip
                        label={offMeta.ku}
                        size="small"
                        sx={{ bgcolor: offMeta.bg, color: offMeta.color, fontWeight: 700 }}
                      />
                    </MenuItem>
                  );
                })()}
                {safeValue === '' && currentType && (
                  <MenuItem value="" sx={{ display: 'none' }}>
                    {currentType}
                  </MenuItem>
                )}
                {shiftTemplates.filter((t: any) => t.name !== 'OFF').map((tpl: any) => (
                  <MenuItem key={tpl.name} value={tpl.name}>
                    <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                      <Chip
                        label={tpl.label}
                        size="small"
                        sx={{ bgcolor: tpl.bgColor, color: tpl.color, fontWeight: 700 }}
                      />
                      {tpl.startTime !== '00:00' && (
                        <Typography variant="caption" color="text.secondary" sx={{ mt: 0.25 }}>
                          {shiftDurationLabel(tpl.startTime, tpl.endTime)}
                        </Typography>
                      )}
                    </Box>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          ) : (
            <Box
              sx={{
                py: 0.4,
                px: 1,
                bgcolor: currentType ? meta.bg : 'transparent',
                color: currentType ? meta.color : 'text.secondary',
                fontWeight: 700,
                borderRadius: 1,
                fontSize: 11,
                minHeight: 28,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid transparent',
                '&:hover': {
                  borderColor: 'rgba(0,0,0,0.1)',
                }
              }}
            >
              {displayLabel}
            </Box>
          )}

          {isPending && (
            <Chip
              label="چاوەڕوانکراو"
              size="small"
              sx={{
                mt: 0.25, height: 15, fontSize: 9,
                bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700,
                border: '1px solid #f59e0b',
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
                bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700,
                border: '1px solid #ef4444',
                '& .MuiChip-label': { px: 0.75 },
              }}
            />
          )}
        </Box>
      )}
    </TableCell>
  );
});

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ShiftManagement() {
  const { t, language } = useLanguage();
  const isRTL = language === 'ku';
  const { user, hasPermission } = useAuth();

  const role = user?.role;
  const isDeptHead = role === 'DEPT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPARTMENT_HEAD' || (user?.roleName || '').toUpperCase() === 'DEPT_HEAD';
  const canApprove = hasPermission('MANAGE_SHIFTS');

  // ── Grid state ──────────────────────────────────────────────────────────
  const [weekStart, setWeekStart] = useState(getWeekStart(new Date()));
  const [employees, setEmployees] = useState<any[]>([]);
  const [allEmployees, setAllEmployees] = useState<any[]>([]);
  const [allEmployeesLoading, setAllEmployeesLoading] = useState(false);
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [textFilter, setTextFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [shiftTypeFilter, setShiftTypeFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [textFilter, deptFilter, weekStart]);

  // ── Shift templates state ────────────────────────────────────────────────
  const [shiftTemplates, setShiftTemplates] = useState<any[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [newTemplate, setNewTemplate] = useState({
    name: '', label: '', startTime: '08:00', endTime: '20:00',
    color: '#6366f1', bgColor: '#eef2ff',
  });

  // ── Pending approvals state ─────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState(0);
  const [pendingShifts, setPendingShifts] = useState<any[]>([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [actioning, setActioning] = useState<Set<string>>(new Set());
  const [selectedPending, setSelectedPending] = useState<Set<string>>(new Set());
  const [bulkApproveSubmitting, setBulkApproveSubmitting] = useState(false);

  const handleBulkApprove = async () => {
    if (selectedPending.size === 0) return;
    setBulkApproveSubmitting(true);
    try {
      await shiftsApi.bulkApprove(Array.from(selectedPending));
      showSnack('بە سەرکەوتوویی پەسەند کران');
      setSelectedPending(new Set());
      loadPending();
      loadData();
    } catch (err: any) {
      showSnack(err?.message || 'هەڵەیەک ڕوویدا', 'error');
    } finally {
      setBulkApproveSubmitting(false);
    }
  };

  // ── Attendance Issues state ──────────────────────────────────────────────
  const [issuesData, setIssuesData] = useState<any[]>([]);
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesStart, setIssuesStart] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 6); return toDateStr(d);
  });
  const [issuesEnd, setIssuesEnd] = useState(() => toDateStr(new Date()));

  // ── Snackbar ────────────────────────────────────────────────────────────
  const [snackbar, setSnackbar] = useState({
    open: false, message: '', severity: 'success' as 'success' | 'error',
  });

  const [bulkAssignModalOpen, setBulkAssignModalOpen] = useState(false);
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
      showSnack('شفتەکان بە سەرکەوتوویی دانران');
      setBulkAssignModalOpen(false);
      setBulkStart('');
      setBulkEnd('');
      setBulkDept([]);
      setBulkEmp([]);
      setBulkType('');
      setBulkExcludedDays([]);
      loadData();
    } catch (err: any) {
      showSnack(err?.message || 'هەڵەیەک ڕوویدا', 'error');
    } finally {
      setBulkSubmitting(false);
    }
  };
  const showSnack = (message: string, severity: 'success' | 'error' = 'success') =>
    setSnackbar({ open: true, message, severity });

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  // Auto-lock DEPT_HEAD to their department
  useEffect(() => {
    if (isDeptHead && user?.departmentId) setDeptFilter(user.departmentId);
  }, [isDeptHead, user?.departmentId]);

  // ── Dynamic meta lookup (template first, then legacy fallback) ───────────
  const getTemplateMeta = useCallback((type: string) => {
    const tpl = shiftTemplates.find(t => t.name === type);
    if (tpl) return { label: tpl.label, ku: tpl.label, color: tpl.color, bg: tpl.bgColor };
    return LEGACY_META[type] ?? FALLBACK_META;
  }, [shiftTemplates]);

  // ── Load grid data ──────────────────────────────────────────────────────
  const loadData = useCallback(async (targetPage?: number) => {
    setLoading(true);
    try {
      const pageToFetch = typeof targetPage === 'number' ? targetPage : page;
      const shiftParams: Record<string, string> = { weekStart: toDateStr(weekStart) };
      if (isDeptHead && user?.departmentId) shiftParams.departmentId = user.departmentId;

      const deptParam = isDeptHead && user?.departmentId
        ? user.departmentId
        : (deptFilter !== 'ALL' ? deptFilter : undefined);

      const [empsRes, sh, depts] = await Promise.all([
        employeesApi.getAllPaginated({
          page: pageToFetch,
          limit: 12,
          search: textFilter || undefined,
          department: deptParam
        }),
        shiftsApi.getAll(shiftParams),
        departmentsApi.getAll(),
      ]);

      const empArray = Array.isArray(empsRes) ? empsRes : (Array.isArray(empsRes?.data) ? empsRes.data : (Array.isArray(empsRes?.data?.data) ? empsRes.data.data : []));
      const totalCount = empsRes?.totalCount ?? empsRes?.data?.totalCount ?? empArray.length;

      setEmployees(empArray);
      setTotalPages(Math.ceil(totalCount / 12) || 1);
      setShifts(Array.isArray(sh) ? sh : []);
      setDepartments(Array.isArray(depts) ? depts : []);
    } catch {
      showSnack('بەدەستهێنانی داتا سەرکەوتوو نەبوو', 'error');
    } finally { setLoading(false); }
  }, [weekStart, isDeptHead, user?.departmentId, page, textFilter, deptFilter]);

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

  // ── Load attendance issues ────────────────────────────────────────────────
  const loadIssues = useCallback(async () => {
    setIssuesLoading(true);
    try {
      const params: any = { startDate: issuesStart, endDate: issuesEnd };
      if (isDeptHead && user?.departmentId) params.department = user.departmentId;
      const data = await attendanceApi.getAll(params);
      setIssuesData(
        (Array.isArray(data) ? data : []).filter(
          (r: any) => r.status === 'LATE' || r.status === 'ABSENT'
        )
      );
    } catch {
      showSnack('بەدەستهێنانی کێشەکانی ئامادەبوون سەرکەوتوو نەبوو', 'error');
    } finally { setIssuesLoading(false); }
  }, [issuesStart, issuesEnd, isDeptHead, user?.departmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load shift templates ─────────────────────────────────────────────────
  const loadTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    try {
      const data = await shiftTypesApi.getAll();
      setShiftTemplates(Array.isArray(data) ? data : []);
    } catch {
      showSnack('بەدەستهێنانی جۆرەکانی شفت سەرکەوتوو نەبوو', 'error');
    } finally { setTemplatesLoading(false); }
  }, []);

  // ── Load all active employees (for bulk shift modal) ─────────────────────
  const loadAllEmployees = useCallback(async () => {
    setAllEmployeesLoading(true);
    try {
      const params: any = { limit: 1000 };
      if (isDeptHead && user?.departmentId) {
        params.department = user.departmentId;
      }
      const res = await employeesApi.getAll(params);
      const empArray = Array.isArray(res)
        ? res
        : (Array.isArray(res?.data) ? res.data : (Array.isArray(res?.data?.data) ? res.data.data : []));
      setAllEmployees(empArray);
    } catch {
      // Ignore fallback
    } finally {
      setAllEmployeesLoading(false);
    }
  }, [isDeptHead, user?.departmentId]);

  useEffect(() => {
    loadData(page);
  }, [loadData, page]);
  useEffect(() => { loadTemplates(); }, [loadTemplates]);
  useEffect(() => { loadAllEmployees(); }, [loadAllEmployees]);
  useEffect(() => {
    if (bulkAssignModalOpen && allEmployees.length === 0) {
      loadAllEmployees();
    }
  }, [bulkAssignModalOpen, allEmployees.length, loadAllEmployees]);
  useEffect(() => { if (activeTab === 2 && canApprove) loadPending(); }, [activeTab, loadPending, canApprove]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (activeTab === 1) loadIssues(); }, [activeTab]);

  // ── Prebuilt lookup map: "employeeId|dateStr" → shift ─────────────────────
  const shiftMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const s of shifts) {
      map.set(`${s.employeeId}|${toDateStr(new Date(s.date))}`, s);
    }
    return map;
  }, [shifts]);

  // ── Shift helpers ────────────────────────────────────────────────────────
  const getShiftRecord = useCallback((employeeId: string, date: Date) => {
    return shiftMap.get(`${employeeId}|${toDateStr(date)}`) ?? null;
  }, [shiftMap]);

  // ── Assign / upsert ──────────────────────────────────────────────────────
  const handleAssign = useCallback(async (employeeId: string, date: Date, type: string) => {
    const key = `${employeeId}-${toDateStr(date)}`;
    setSaving(key);
    try {
      if (type === 'OFF') {
        const existing = shiftMap.get(`${employeeId}|${toDateStr(date)}`);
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
  }, [shiftMap, isDeptHead]);

  // ── Approve ──────────────────────────────────────────────────────────────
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

  // ── Reject ───────────────────────────────────────────────────────────────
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

  // ── Save new template ────────────────────────────────────────────────────
  const handleSaveTemplate = async () => {
    if (!newTemplate.name.trim() || !newTemplate.label.trim() || !newTemplate.startTime || !newTemplate.endTime) {
      showSnack('تکایە هەموو خانەکان پڕ بکەوە', 'error');
      return;
    }
    setTemplateSaving(true);
    try {
      await shiftTypesApi.create(newTemplate);
      await loadTemplates();
      setNewTemplate({ name: '', label: '', startTime: '08:00', endTime: '20:00', color: '#6366f1', bgColor: '#eef2ff' });
      showSnack('جۆری شفتی نوێ زیادکرا ✓');
    } catch (err: any) {
      showSnack(err?.message || 'پاشەکەوتکردن سەرکەوتوو نەبوو', 'error');
    } finally { setTemplateSaving(false); }
  };

  // ── Delete template ──────────────────────────────────────────────────────
  const handleDeleteTemplate = async (id: string) => {
    setDeletingId(id);
    try {
      await shiftTypesApi.delete(id);
      setShiftTemplates(prev => prev.filter(t => t.id !== id));
      showSnack('شفت سڕایەوە');
    } catch (err: any) {
      showSnack(err?.message || 'سڕینەوە سەرکەوتوو نەبوو', 'error');
    } finally { setDeletingId(null); }
  };

  // ── Derived data ─────────────────────────────────────────────────────────
  const filteredEmployees = useMemo(() => employees.filter(e => {
    const matchesDept = deptFilter === 'ALL' ? true : e.departmentId === deptFilter;
    const matchesText = textFilter
      ? `${e.firstName} ${e.lastName} ${e.jobTitle} ${e.department?.name}`
        .toLowerCase().includes(textFilter.toLowerCase())
      : true;
    const matchesShiftType = shiftTypeFilter === 'ALL' ? true :
      weekDays.some(day => shiftMap.get(`${e.id}|${toDateStr(day)}`)?.type === shiftTypeFilter);
    return matchesDept && matchesText && matchesShiftType;
  }), [employees, deptFilter, textFilter, shiftTypeFilter, weekDays, shiftMap]);

  // Count by type across the current week
  const shiftCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of shifts) {
      if (s.type) counts[s.type] = (counts[s.type] || 0) + 1;
    }
    return counts;
  }, [shifts]);

  const pendingCount = useMemo(
    () => shifts.filter(s => s.approvalStatus === 'PENDING_HR').length,
    [shifts],
  );
  const weekLabel = useMemo(
    () => `${weekDays[0].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${weekDays[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
    [weekDays],
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir={isRTL ? 'rtl' : 'ltr'}>

      {/* ── Page Header ── */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 1, flexWrap: 'wrap' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Clock size={28} color="#2b7cee" />
          <Typography variant="h4" fontWeight={700}>{t('shiftManagement')}</Typography>
        </Box>
        {/* Quick link to template manager */}
        <Button
          size="small"
          variant="outlined"
          startIcon={<Settings size={15} />}
          onClick={() => setActiveTab(canApprove ? 3 : 2)}
          sx={{ fontWeight: 600, borderRadius: 2 }}
        >
          ڕێکخستنی کاتەکانی شەفت
        </Button>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        {isDeptHead
          ? 'دروستکردنی شفت بۆ کارمەندەکانی بەشت — دەنێردرێت بۆ پەسەندکردنی HR'
          : `بەڕێوەبردنی شفتی هەفتانە — ${employees.length} کارمەند`
        }
      </Typography>

      {/* ── Stats (dynamic from templates) ── */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        {shiftTemplates.filter(t => t.name !== 'OFF').map(tpl => (
          <div
            key={tpl.name}
            className="rounded-2xl px-4 py-2.5 flex items-center gap-3 shadow-sm border border-black/5"
            style={{ backgroundColor: tpl.bgColor, color: tpl.color }}
          >
            <span className="font-extrabold text-xl">{shiftCounts[tpl.name] ?? 0}</span>
            <span className="font-semibold text-sm opacity-90">{tpl.label}</span>
          </div>
        ))}
        {canApprove && pendingCount > 0 && (
          <div className="rounded-2xl px-4 py-2.5 flex items-center gap-3 shadow-sm bg-amber-50 text-amber-600 border border-amber-100">
            <span className="font-extrabold text-xl">{pendingCount}</span>
            <span className="font-semibold text-sm opacity-90">چاوەڕوانکراو</span>
          </div>
        )}
      </div>

      {/* ── Tabs ── */}
      <Box sx={{ borderBottom: '1px solid', borderColor: 'divider', mb: 3 }}>
        <Tabs
          value={activeTab}
          onChange={(_, v) => setActiveTab(v)}
          sx={{ '& .MuiTab-root': { fontWeight: 700, fontFamily: 'inherit' } }}
        >
          <Tab label="خشتەی شفت" />
          <Tab
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <AlertTriangle size={14} color="#ef4444" />
                کێشەکانی ئامادەبوون
                {issuesData.length > 0 && (
                  <Chip
                    label={issuesData.length}
                    size="small"
                    sx={{ height: 18, fontSize: 11, bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700, border: '1px solid #ef4444' }}
                  />
                )}
              </Box>
            }
          />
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
          <Tab
            label={
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <Settings size={14} />
                ڕێکخستنی کاتەکانی شەفت
              </Box>
            }
          />
        </Tabs>
      </Box>

      {/* ══════════════════════════════════════════════════════════════════
          TAB 0 — Weekly Grid
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 0 && (
        <>
          {/* ── Toolbar ── */}
          <Box
            sx={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              flexWrap: 'wrap', gap: 2,
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: 3,
              px: 3, py: 2,
              mb: 4,
              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            }}
          >
            {/* ── Left: Date Navigator ── */}
            <div className="flex items-center gap-2">
              <div className="bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-800 rounded-full shadow-sm p-1 inline-flex items-center">
                <Tooltip title="هەفتەی پێشوو">
                  <button
                    onClick={() => setWeekStart(w => addDays(w, -7))}
                    className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-50 dark:bg-gray-900 transition-colors"
                  >
                    <ChevronRight className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                  </button>
                </Tooltip>

                <div className="flex items-center gap-2 px-3 border-x border-gray-50">
                  <Calendar size={16} className="text-blue-500" />
                  <span className="font-extrabold text-gray-800 dark:text-gray-200 tracking-tight whitespace-nowrap text-sm">
                    {weekLabel}
                  </span>
                </div>

                <Tooltip title="هەفتەی داهاتوو">
                  <button
                    onClick={() => setWeekStart(w => addDays(w, 7))}
                    className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-50 dark:bg-gray-900 transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                  </button>
                </Tooltip>
              </div>

              <button
                onClick={() => setWeekStart(getWeekStart(new Date()))}
                className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 font-bold text-xs px-3 py-2 rounded-full shadow-sm hover:bg-gray-50 dark:bg-gray-900 hover:text-gray-900 dark:text-gray-100 transition-colors"
              >
                ئەم هەفتەیە
              </button>
            </div>

            {/* ── Right: Filters ── */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              {/* Department filter — hidden for DEPT_HEAD */}
              {!isDeptHead && (
                <FormControl size="small" sx={{ minWidth: 160 }}>
                  <InputLabel>بەش</InputLabel>
                  <Select value={deptFilter} label="بەش" onChange={e => setDeptFilter(e.target.value)}>
                    <MenuItem value="ALL">هەموو کارمەندان</MenuItem>
                    {departments.map(d => (
                      <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}

              {/* Shift type filter */}
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel>جۆری شفت</InputLabel>
                <Select value={shiftTypeFilter} label="جۆری شفت" onChange={e => setShiftTypeFilter(e.target.value)}>
                  <MenuItem value="ALL">هەموو جۆرەکان</MenuItem>
                  {shiftTemplates.map(tpl => (
                    <MenuItem key={tpl.name} value={tpl.name}>
                      <Chip
                        label={tpl.label}
                        size="small"
                        sx={{ bgcolor: tpl.bgColor, color: tpl.color, fontWeight: 700 }}
                      />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {/* Text search */}
              <TextField
                size="small"
                placeholder={t('filterEmployees')}
                value={textFilter}
                onChange={e => setTextFilter(e.target.value)}
                sx={{ width: { xs: '100%', sm: 210 } }}
              />
              <button
                onClick={() => setBulkAssignModalOpen(true)}
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors whitespace-nowrap"
              >
                دانانی بەکۆمەڵ
              </button>
            </Box>
          </Box>

          {/* ── Grid ── */}
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, overflow: 'hidden' }}>
            {loading ? (
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table stickyHeader size="small" sx={{ minWidth: 950 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, minWidth: 180, bgcolor: 'background.paper' }}>
                        کارمەند
                      </TableCell>
                      {weekDays.map(day => {
                        const today = toLocalDateStr(new Date()) === toLocalDateStr(day);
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
                    {Array.from({ length: 8 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell sx={{ borderRight: '1px solid', borderColor: 'divider' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                            <Skeleton variant="circular" width={32} height={32} />
                            <Box>
                              <Skeleton variant="text" width={100} height={18} />
                              <Skeleton variant="text" width={70} height={14} />
                            </Box>
                          </Box>
                        </TableCell>
                        {weekDays.map((_, j) => (
                          <TableCell key={j} align="center">
                            <Skeleton variant="rounded" width={80} height={28} sx={{ mx: 'auto', borderRadius: 1 }} />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table stickyHeader size="small" sx={{ minWidth: 950 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, minWidth: 180, bgcolor: 'background.paper' }}>
                        کارمەند
                      </TableCell>
                      {weekDays.map(day => {
                        const today = toLocalDateStr(new Date()) === toLocalDateStr(day);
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
                      >
                        {/* Employee name column */}
                        <TableCell sx={{ borderRight: '1px solid', borderColor: 'divider', p: 0.5, px: 1 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Avatar src={emp.avatar} sx={{ width: 28, height: 28 }} />
                            <Box>
                              <Typography variant="body2" fontWeight={600} fontSize={13} noWrap>
                                {emp.firstName} {emp.lastName}
                              </Typography>
                              <Typography variant="caption" color="text.secondary" fontSize={11} noWrap>
                                {emp.department?.name ?? emp.jobTitle}
                              </Typography>
                            </Box>
                          </Box>
                        </TableCell>

                        {/* Day cells */}
                        {weekDays.map(day => {
                          const record = getShiftRecord(emp.id, day);
                          const key = `${emp.id}-${toDateStr(day)}`;
                          const isSaving = saving === key;

                          return (
                            <ShiftCell
                              key={day.toISOString()}
                              empId={emp.id}
                              day={day}
                              record={record}
                              isSaving={isSaving}
                              shiftTemplates={shiftTemplates}
                              getTemplateMeta={getTemplateMeta}
                              handleAssign={handleAssign}
                            />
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

          {/* ── Pagination Controls ── */}
          {totalPages > 1 && (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 2, mt: 3 }}>
              <Button
                variant="outlined"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
              >
                پێشتر (Prev)
              </Button>
              <Typography fontWeight={600}>
                پەڕە {page} لە {totalPages}
              </Typography>
              <Button
                variant="outlined"
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              >
                دواتر (Next)
              </Button>
            </Box>
          )}

          {/* ── Legend ── */}
          <Box sx={{ display: 'flex', gap: 2, mt: 3, flexWrap: 'wrap', alignItems: 'center' }}>
            {shiftTemplates.map(tpl => (
              <Chip
                key={tpl.name}
                label={`${tpl.label}${tpl.startTime !== '00:00' ? ` (${shiftDurationLabel(tpl.startTime, tpl.endTime)})` : ''}`}
                size="small"
                sx={{ bgcolor: tpl.bgColor, color: tpl.color, fontWeight: 600 }}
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
          TAB 1 — Attendance Issues
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 1 && (
        <>
          {/* Header + date filters */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2, mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <AlertTriangle size={20} color="#ef4444" />
              <Typography variant="h6" fontWeight={700}>کێشەکانی ئامادەبوون</Typography>
              {issuesData.length > 0 && (
                <Chip label={issuesData.length} size="small" sx={{ bgcolor: '#fee2e2', color: '#991b1b', fontWeight: 700, border: '1px solid #ef4444' }} />
              )}
            </Box>
            <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
              <TextField
                size="small" type="date" label="لە بەرواری"
                value={issuesStart} onChange={e => setIssuesStart(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ width: 148 }}
              />
              <TextField
                size="small" type="date" label="تا بەرواری"
                value={issuesEnd} onChange={e => setIssuesEnd(e.target.value)}
                InputLabelProps={{ shrink: true }} sx={{ width: 148 }}
              />
              <Button
                size="small" variant="outlined" onClick={loadIssues} disabled={issuesLoading}
                startIcon={issuesLoading ? <CircularProgress size={14} /> : <AlertTriangle size={14} />}
              >
                فلتەرکردن
              </Button>
            </Box>
          </Box>

          {/* Summary badges */}
          <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
            <Box sx={{ px: 2.5, py: 1.25, borderRadius: 2.5, bgcolor: '#fee2e2', border: '1px solid #fca5a5', display: 'flex', alignItems: 'center', gap: 1 }}>
              <XCircle size={15} color="#ef4444" />
              <Typography variant="body2" fontWeight={700} sx={{ color: '#b91c1c' }}>
                {issuesData.filter(r => r.status === 'ABSENT').length} نەهاتوو
              </Typography>
            </Box>
            <Box sx={{ px: 2.5, py: 1.25, borderRadius: 2.5, bgcolor: '#fef3c7', border: '1px solid #fcd34d', display: 'flex', alignItems: 'center', gap: 1 }}>
              <Timer size={15} color="#d97706" />
              <Typography variant="body2" fontWeight={700} sx={{ color: '#92400e' }}>
                {issuesData.filter(r => r.status === 'LATE').length} درەنگ هاتووە
              </Typography>
            </Box>
          </Box>

          {issuesLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>
          ) : issuesData.length === 0 ? (
            <Paper variant="outlined" sx={{ borderRadius: 4, py: 10, textAlign: 'center', borderStyle: 'dashed' }}>
              <CheckCircle size={40} color="#22c55e" style={{ marginBottom: 12 }} />
              <Typography variant="h6" fontWeight={700} gutterBottom>هیچ کێشەیەک نییە</Typography>
              <Typography variant="body2" color="text.secondary">هەموو کارمەندەکان لە کاتی خۆیان هاتوون</Typography>
            </Paper>
          ) : (
            <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, overflow: 'hidden' }}>
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 750 }}>
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'background.paper' }}>
                      <TableCell sx={{ fontWeight: 700, minWidth: 180 }}>ناو</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 110 }} align="center">بەروار</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 120 }} align="center">کاتی پێشبینیکراو</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 120 }} align="center">کاتی ڕاستەقینە</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 140 }} align="center">ماوەی دواکەوتن</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {issuesData.map((record, idx) => {
                      // Resolve expected time from shift + template
                      const dateKey = toDateStr(new Date(record.date));
                      const shift = shiftMap.get(`${record.employeeId}|${dateKey}`);
                      const tpl = shiftTemplates.find(t => t.name === shift?.type);
                      const expectedTime = tpl?.startTime ?? '—';

                      // Actual check-in formatted in Baghdad TZ
                      const actualTime = record.checkIn
                        ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(record.checkIn))
                        : '—';

                      // Delay string
                      const lateMin = Number(record.lateMinutes ?? 0);
                      const delayStr = lateMin >= 60
                        ? `${Math.floor(lateMin / 60)}کژ ${lateMin % 60}خ`
                        : `${lateMin} خولەک`;

                      // Kurdish date
                      const d = new Date(record.date);
                      const formattedDate = `${d.getDate()} ${KU_MONTHS_SM[d.getMonth()]}`;

                      const isAbsent = record.status === 'ABSENT';
                      const isLate = record.status === 'LATE';

                      return (
                        <motion.tr
                          key={record.id ?? idx}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.03 }}
                        >
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                              <Avatar src={record.employee?.avatar} sx={{ width: 32, height: 32, fontSize: '0.72rem' }}>
                                {record.employee?.firstName?.[0]}
                              </Avatar>
                              <Box>
                                <Typography variant="body2" fontWeight={600} noWrap>
                                  {record.employee?.firstName} {record.employee?.lastName}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" noWrap>
                                  {record.employee?.jobTitle || '—'}
                                </Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell align="center">
                            <Typography variant="body2" fontWeight={600}>{formattedDate}</Typography>
                          </TableCell>
                          <TableCell align="center">
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                              <Clock size={13} color="#64748b" />
                              <Typography variant="body2" fontWeight={600} sx={{ fontFamily: 'monospace' }}>
                                {expectedTime}
                              </Typography>
                            </Box>
                          </TableCell>
                          <TableCell align="center">
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                              <Clock size={13} color={isAbsent ? '#ef4444' : isLate ? '#f59e0b' : '#10b981'} />
                              <Typography
                                variant="body2" fontWeight={600}
                                sx={{ fontFamily: 'monospace', color: isAbsent ? '#ef4444' : isLate ? '#d97706' : 'text.primary' }}
                              >
                                {isAbsent ? 'نەهاتوو' : actualTime}
                              </Typography>
                            </Box>
                          </TableCell>
                          <TableCell align="center">
                            {isAbsent ? (
                              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.5, borderRadius: 99, bgcolor: '#fee2e2', border: '1px solid #fca5a5' }}>
                                <AlertTriangle size={13} color="#dc2626" />
                                <Typography variant="caption" fontWeight={700} sx={{ color: '#b91c1c' }}>
                                  نەهاتوو
                                </Typography>
                              </Box>
                            ) : lateMin > 0 ? (
                              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.5, borderRadius: 99, bgcolor: '#fee2e2', border: '1px solid #fca5a5' }}>
                                <Timer size={13} color="#dc2626" />
                                <Typography variant="caption" fontWeight={700} sx={{ color: '#b91c1c' }}>
                                  {delayStr}
                                </Typography>
                              </Box>
                            ) : (
                              <Typography variant="body2" color="text.disabled">—</Typography>
                            )}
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

      {/* ══════════════════════════════════════════════════════════════════
          TAB 2 — Pending Approvals (MANAGE_SHIFTS permission)
      ══════════════════════════════════════════════════════════════════ */}
      {activeTab === 2 && canApprove && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Hourglass size={20} color="#f59e0b" />
              <Typography variant="h6" fontWeight={700}>داواکارییە چاوەڕوانکراوەکان</Typography>
              {pendingShifts.length > 0 && (
                <Chip
                  label={pendingShifts.length}
                  size="small"
                  sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700, border: '1px solid #f59e0b' }}
                />
              )}
            </Box>
            <Box sx={{ display: 'flex', gap: 1 }}>
              {hasPermission('MANAGE_SHIFTS') && (
                <Button
                  size="small"
                  variant="contained"
                  color="success"
                  onClick={handleBulkApprove}
                  disabled={bulkApproveSubmitting || selectedPending.size === 0}
                  startIcon={bulkApproveSubmitting ? <CircularProgress size={14} color="inherit" /> : <CheckCircle size={16} />}
                >
                  پەسەندکردنی بەکۆمەڵ ({selectedPending.size})
                </Button>
              )}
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
          </Box>

          {pendingLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}><CircularProgress /></Box>
          ) : pendingShifts.length === 0 ? (
            <Paper variant="outlined" sx={{ borderRadius: 4, py: 10, textAlign: 'center', borderStyle: 'dashed' }}>
              <CheckCircle size={40} color="#22c55e" style={{ marginBottom: 12 }} />
              <Typography variant="h6" fontWeight={700} gutterBottom>هیچ داواکارییەکی چاوەڕوان نییە</Typography>
              <Typography variant="body2" color="text.secondary">هەموو شفتەکان پەسەند کراون</Typography>
            </Paper>
          ) : (
            <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4, overflow: 'hidden' }}>
              <TableContainer sx={{ overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 600 }}>
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'background.paper' }}>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={pendingShifts.length > 0 && selectedPending.size === pendingShifts.length}
                          indeterminate={selectedPending.size > 0 && selectedPending.size < pendingShifts.length}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPending(new Set(pendingShifts.map(s => s.id)));
                            } else {
                              setSelectedPending(new Set());
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 180 }}>کارمەند</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 120 }}>بەش</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 100 }}>بەروار</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 120 }} align="center">جۆری شفت</TableCell>
                      <TableCell sx={{ fontWeight: 700, minWidth: 220 }} align="center">کردارەکان</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pendingShifts.map((shift, idx) => {
                      const meta = getTemplateMeta(shift.type);
                      const isActioning = actioning.has(shift.id);
                      const dateStr = (() => {
                        try { return format(parseISO(shift.date.slice(0, 10)), 'dd/MM/yyyy'); }
                        catch { return shift.date?.slice(0, 10) ?? '—'; }
                      })();
                      return (
                        <motion.tr
                          key={shift.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.04 }}
                        >
                          <TableCell padding="checkbox">
                            <Checkbox
                              checked={selectedPending.has(shift.id)}
                              onChange={(e) => {
                                const newSet = new Set(selectedPending);
                                if (e.target.checked) newSet.add(shift.id);
                                else newSet.delete(shift.id);
                                setSelectedPending(newSet);
                              }}
                            />
                          </TableCell>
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
                          <TableCell>
                            <Typography variant="body2" color="text.secondary">
                              {shift.employee?.department?.name ?? '—'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{dateStr}</Typography>
                          </TableCell>
                          <TableCell align="center">
                            <Box>
                              <Chip
                                label={meta.ku}
                                size="small"
                                sx={{ bgcolor: meta.bg, color: meta.color, fontWeight: 700, border: `1px solid ${meta.color}` }}
                              />
                            </Box>
                          </TableCell>
                          <TableCell align="center">
                            <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center' }}>
                              <Tooltip title="پەسەندکردن">
                                <Button
                                  size="small"
                                  variant="contained"
                                  disabled={isActioning}
                                  onClick={() => handleApprove(shift.id)}
                                  sx={{
                                    bgcolor: '#22c55e', color: 'white', minWidth: 90, fontWeight: 700, fontSize: 12,
                                    '&:hover': { bgcolor: '#16a34a' },
                                    '&.Mui-disabled': { bgcolor: '#dcfce7', color: '#86efac' },
                                  }}
                                  startIcon={isActioning ? <CircularProgress size={13} sx={{ color: 'inherit' }} /> : <CheckCircle size={14} />}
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
                                    borderColor: '#ef4444', color: '#ef4444', minWidth: 90, fontWeight: 700, fontSize: 12,
                                    '&:hover': { bgcolor: alpha('#ef4444', 0.06), borderColor: '#ef4444' },
                                  }}
                                  startIcon={isActioning ? <CircularProgress size={13} sx={{ color: 'inherit' }} /> : <XCircle size={14} />}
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

      {/* ══════════════════════════════════════════════════════════════════
          TAB 3 — Shift Template Manager
      ══════════════════════════════════════════════════════════════════ */}
      {(canApprove ? activeTab === 3 : activeTab === 2) && (
        <Box sx={{ maxWidth: 900, mx: 'auto' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
            <Settings size={22} color="#6366f1" />
            <Typography variant="h6" fontWeight={700}>ڕێکخستنی کاتەکانی شەفت</Typography>
          </Box>

          {/* ── Add New Template Form ── */}
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, mb: 4 }}>
            <CardContent sx={{ p: { xs: 2, md: 3 } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2.5 }}>
                <Plus size={18} color="#6366f1" />
                <Typography variant="subtitle1" fontWeight={700}>زیادکردنی جۆری شفتی نوێ</Typography>
              </Box>

              <Box
                dir={isRTL ? 'rtl' : 'ltr'}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '1fr 1fr 1fr 1fr' },
                  gap: 2
                }}
              >
                {/* Name key */}
                <TextField
                  label="کۆدی شفت (ئینگلیزی)"
                  placeholder="CUSTOM_1"
                  value={newTemplate.name}
                  onChange={e => setNewTemplate(p => ({ ...p, name: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') }))}
                  size="small"
                  helperText="تەنها پیت و ژمارە (A-Z, 0-9)"
                  fullWidth
                  sx={{ order: 1 }}
                />
                {/* Kurdish label */}
                <TextField
                  label="ناوی شەفت (کوردی)"
                  placeholder="تایبەت"
                  value={newTemplate.label}
                  onChange={e => setNewTemplate(p => ({ ...p, label: e.target.value }))}
                  size="small"
                  fullWidth
                  sx={{ order: 2 }}
                />
                {/* Start time */}
                <TextField
                  label="کاتی دەستپێکردن"
                  type="time"
                  value={newTemplate.startTime}
                  onChange={e => setNewTemplate(p => ({ ...p, startTime: e.target.value }))}
                  size="small"
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                  sx={{ order: 3 }}
                />
                {/* End time */}
                <TextField
                  label="کاتی کۆتایی"
                  type="time"
                  value={newTemplate.endTime}
                  onChange={e => setNewTemplate(p => ({ ...p, endTime: e.target.value }))}
                  size="small"
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                  sx={{ order: 4 }}
                />
              </Box>

              {/* Color picker */}
              <Box sx={{ mt: 2.5 }}>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
                  ڕەنگی شفت
                </Typography>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  {COLOR_PRESETS.map(preset => (
                    <Box
                      key={preset.color}
                      onClick={() => setNewTemplate(p => ({ ...p, color: preset.color, bgColor: preset.bg }))}
                      sx={{
                        width: 32, height: 32, borderRadius: '8px',
                        bgcolor: preset.color,
                        cursor: 'pointer',
                        border: newTemplate.color === preset.color ? '3px solid #111827' : '3px solid transparent',
                        transition: 'all 0.15s ease',
                        '&:hover': { transform: 'scale(1.15)' },
                      }}
                    />
                  ))}
                  {/* Preview */}
                  {newTemplate.label && (
                    <Chip
                      label={`${newTemplate.label}${newTemplate.startTime ? ` · ${shiftDurationLabel(newTemplate.startTime, newTemplate.endTime ?? '')}` : ''}`}
                      sx={{ bgcolor: newTemplate.bgColor, color: newTemplate.color, fontWeight: 700, alignSelf: 'center', ml: 1 }}
                    />
                  )}
                </Box>
              </Box>

              <Box sx={{ mt: 3, display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  variant="contained"
                  startIcon={templateSaving ? <CircularProgress size={16} sx={{ color: 'inherit' }} /> : <Save size={16} />}
                  onClick={handleSaveTemplate}
                  disabled={templateSaving || !newTemplate.name || !newTemplate.label}
                  sx={{ fontWeight: 700, borderRadius: 2, minWidth: 160 }}
                >
                  {templateSaving ? 'پاشەکەوتکردن...' : 'پاشەکەوتکردن'}
                </Button>
              </Box>
            </CardContent>
          </Card>

          {/* ── Existing Templates List ── */}
          <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
            شفتە ئێستاکانی دیاریکراوەکان ({shiftTemplates.length})
          </Typography>

          {templatesLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
          ) : (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              {shiftTemplates.map(tpl => (
                <motion.div
                  key={tpl.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <Card
                    sx={{
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 2,
                      borderLeft: `4px solid ${tpl.color}`,
                    }}
                  >
                    <CardContent sx={{ py: 1.5, px: 2.5, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                      {/* Color swatch */}
                      <Box sx={{ width: 16, height: 16, borderRadius: '4px', bgcolor: tpl.color, flexShrink: 0 }} />

                      {/* Label */}
                      <Chip
                        label={tpl.label}
                        size="small"
                        sx={{ bgcolor: tpl.bgColor, color: tpl.color, fontWeight: 700 }}
                      />

                      {/* Code */}
                      <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary', bgcolor: 'action.hover', px: 1, py: 0.25, borderRadius: 1 }}>
                        {tpl.name}
                      </Typography>

                      {/* Times */}
                      {tpl.startTime !== '00:00' && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'text.secondary' }}>
                          <Clock size={13} />
                          <Typography variant="caption" fontWeight={600}>
                            {shiftDurationLabel(tpl.startTime, tpl.endTime)}
                          </Typography>
                        </Box>
                      )}

                      {/* Delete button — active for ALL templates */}
                      <Box sx={{ ml: 'auto' }}>
                        <Tooltip title="سڕینەوە">
                          <IconButton
                            size="small"
                            onClick={() => handleDeleteTemplate(tpl.id)}
                            disabled={deletingId === tpl.id}
                            sx={{ color: '#ef4444', '&:hover': { bgcolor: 'rgba(239,68,68,0.08)' } }}
                          >
                            {deletingId === tpl.id
                              ? <CircularProgress size={16} />
                              : <Trash2 size={16} />
                            }
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </Box>
          )}
        </Box>
      )}

      {/* ── Snackbar ── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      >
        <Alert severity={snackbar.severity} sx={{ width: '100%' }}>
          {snackbar.message}
        </Alert>
      </Snackbar>

      {/* ── Bulk Assign Modal ─────────────────────────────────────────── */}
      <Dialog open={bulkAssignModalOpen} onClose={() => setBulkAssignModalOpen(false)} maxWidth="sm" fullWidth PaperProps={{ className: 'bg-white dark:bg-gray-800 rounded-2xl shadow-xl', sx: { borderRadius: 4 } }}>
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Users size={22} className="text-blue-600" />
            دانانی بەکۆمەڵ
          </Box>
          <IconButton size="small" onClick={() => setBulkAssignModalOpen(false)}><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers sx={{ p: 3, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <TextField
              fullWidth type="date" label="لە بەرواری (Start)" value={bulkStart}
              onChange={e => setBulkStart(e.target.value)} InputLabelProps={{ shrink: true }}
            />
            <TextField
              fullWidth type="date" label="بۆ بەرواری (End)" value={bulkEnd}
              onChange={e => setBulkEnd(e.target.value)} InputLabelProps={{ shrink: true }}
            />
          </Box>
          <FormControl fullWidth>
            <InputLabel shrink id="bulk-dept-label">بەشەکان (Departments)</InputLabel>
            <Select
              labelId="bulk-dept-label"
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
          <FormControl fullWidth>
            <InputLabel shrink id="bulk-emp-label">کارمەندان (Employees)</InputLabel>
            <Select
              labelId="bulk-emp-label"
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
                const empList = allEmployees.length > 0 ? allEmployees : employees;
                return (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {selected.map((val) => {
                      const emp = empList.find((e: any) => e.id === val);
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
              {(allEmployees.length > 0 ? allEmployees : employees)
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
          <FormControl fullWidth>
            <Select
              displayEmpty
              value={bulkType}
              onChange={e => setBulkType(e.target.value)}
            >
              <MenuItem value="" disabled><em>جۆری شفت (Shift Type)</em></MenuItem>
              {shiftTemplates.map(t => (
                <MenuItem key={t.id} value={t.name}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: t.color }} />
                    {t.label}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl fullWidth>
            <InputLabel shrink id="bulk-excluded-days-label">ڕۆژە قەدەغەکراوەکان (Days to Exclude)</InputLabel>
            <Select
              labelId="bulk-excluded-days-label"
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
        </DialogContent>
        <DialogActions sx={{ p: 2.5 }}>
          <Button onClick={() => setBulkAssignModalOpen(false)} color="inherit" sx={{ fontWeight: 600 }}>پاشگەزبوونەوە</Button>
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
