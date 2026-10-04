import React, { useState, useEffect, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TableFooter, TablePagination, Skeleton, IconButton, Switch, Chip, Tooltip, Button, Dialog,
  DialogTitle, DialogContent, DialogActions, TextField, FormControl, InputLabel, Select, MenuItem,
  InputAdornment, CircularProgress, Autocomplete, Divider
} from '@mui/material';
import { Trash2, Plus, X, Save, Search, Building2, CalendarDays, Printer } from 'lucide-react';
import { adjustmentsApi, employeesApi } from '../services/api';
import { useConfirm } from '../contexts/ConfirmContext';
import { toast } from '../lib/toast';
import { useLanguage } from '../contexts/LanguageContext';

const fmt = (n: number) =>
  `IQD ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

const PRINT_STYLE_ID = 'deductions-print-style';
function ensurePrintStyles() {
  if (document.getElementById(PRINT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = PRINT_STYLE_ID;
  style.innerHTML = `
    @media print {
      body * { visibility: hidden !important; }
      #deductions-print-area, #deductions-print-area * { visibility: visible !important; }
      #deductions-print-area { position: fixed; inset: 0; padding: 24px; background: white; }
      .no-print { display: none !important; }
    }
  `;
  document.head.appendChild(style);
}

// Returns today's date string (YYYY-MM-DD) in Asia/Baghdad timezone.
function baghdadToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());
}
// Returns the first and last day of the current Baghdad calendar month as YYYY-MM-DD.
function baghdadCurrentMonthRange(): { first: string; last: string } {
  const today = baghdadToday();
  const [y, m] = today.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    first: `${y}-${String(m).padStart(2, '0')}-01`,
    last:  `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}
const { first: MONTH_START, last: MONTH_END } = baghdadCurrentMonthRange();

export default function Deductions() {
  const { isRTL } = useLanguage();
  const [deductions, setDeductions] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Server-side date range (triggers re-fetch) — default to current Baghdad month
  const [startDate, setStartDate] = useState(MONTH_START);
  const [endDate, setEndDate] = useState(MONTH_END);

  // Client-side filters
  const [filterName, setFilterName] = useState('');
  const [filterDepartment, setFilterDepartment] = useState('All');

  // Pagination
  const [page, setPage] = useState(0);
  const rowsPerPage = 10;

  // Dialog
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalDept, setModalDept] = useState('All');
  const [formData, setFormData] = useState({ employeeId: '', amount: '', name: '', date: baghdadToday() });

  const confirm = useConfirm();

  const loadData = async () => {
    try {
      setLoading(true);
      const [deductionsData, employeesData] = await Promise.all([
        adjustmentsApi.getDeductions(undefined, undefined, undefined, startDate || undefined, endDate || undefined),
        employeesApi.getAll()
      ]);
      setDeductions(deductionsData);
      setEmployees(employeesData);
    } catch {
      toast.error('گرفتێک هەیە لە هێنانی زانیارییەکان');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, [startDate, endDate]);

  const handleDelete = async (id: string) => {
    if (await confirm({ title: 'دڵنیایت لە سڕینەوە؟', confirmLabel: 'سڕینەوە' })) {
      try {
        await adjustmentsApi.deleteDeduction(id);
        setDeductions(prev => prev.filter(d => d.id !== id));
        toast.success('سڕایەوە');
      } catch {
        toast.error('گرفتێک هەیە لە سڕینەوە');
      }
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const updated = await adjustmentsApi.toggleDeduction(id);
      setDeductions(prev => prev.map(d => d.id === id ? { ...d, active: updated.active } : d));
    } catch {
      toast.error('گرفتێک هەیە لە گۆڕینی دۆخ');
    }
  };

  const handleSave = async () => {
    if (!formData.employeeId || formData.amount === '' || !formData.name || !formData.date) {
      toast.error('تکایە هەموو خانەکان پڕبکەرەوە');
      return;
    }
    setSaving(true);
    try {
      const numericAmount = parseFloat(formData.amount);
      if (!Number.isFinite(numericAmount)) {
        toast.error('بڕەکە دەبێت ژمارە بێت');
        return;
      }
      await adjustmentsApi.createDeduction({
        employeeId: formData.employeeId,
        amount: numericAmount,
        name: formData.name,
        date: formData.date,
      });
      toast.success('بڕین زیادکرا');
      setOpen(false);
      setFormData({ employeeId: '', amount: '', name: '', date: baghdadToday() });
      setModalDept('All');
      loadData();
    } catch {
      toast.error('گرفتێک هەیە لە پاشەکەوتکردن');
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    ensurePrintStyles();
    window.print();
  };

  const uniqueDepartments = useMemo(() => {
    const depts = new Set<string>();
    employees.forEach(e => { if (e.department?.name) depts.add(e.department.name); });
    return Array.from(depts);
  }, [employees]);

  const modalEmployees = useMemo(() => {
    if (modalDept === 'All') return employees;
    return employees.filter(e => e.department?.name === modalDept);
  }, [employees, modalDept]);

  const filteredDeductions = useMemo(() => {
    return deductions.filter(d => {
      const matchName = filterName ? (d.name || '').toLowerCase().includes(filterName.toLowerCase()) : true;
      const matchDept = filterDepartment !== 'All' ? d.employee?.department?.name === filterDepartment : true;
      return matchName && matchDept;
    });
  }, [deductions, filterName, filterDepartment]);

  const paginatedDeductions = useMemo(() =>
    filteredDeductions.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [filteredDeductions, page]
  );

  const totalAmount = useMemo(() =>
    filteredDeductions.reduce((sum, d) => sum + parseFloat(d.amount?.toString() ?? '0'), 0),
    [filteredDeductions]
  );

  const dateRangeLabel = startDate || endDate
    ? `${startDate || '…'} → ${endDate || '…'}`
    : 'هەموو ماوەکان';

  // Reset filters back to the current month (not to empty strings)
  const handleClearFilters = () => {
    setFilterDepartment('All');
    setFilterName('');
    setStartDate(MONTH_START);
    setEndDate(MONTH_END);
    setPage(0);
  };
  const isFiltered = filterDepartment !== 'All' || filterName || startDate !== MONTH_START || endDate !== MONTH_END;

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Header */}
      <Box className="no-print" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 800 }}>بڕینەکان</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>بەڕێوەبردنی بڕینەکانی کارمەندان</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<Printer size={17} />}
            onClick={handlePrint}
            sx={{ borderRadius: 2, fontWeight: 600 }}
          >
            چاپکردن
          </Button>
          <Button
            variant="contained"
            startIcon={<Plus size={18} />}
            onClick={() => { setModalDept('All'); setFormData({ employeeId: '', amount: '', name: '', date: baghdadToday() }); setOpen(true); }}
            sx={{ borderRadius: 2, fontWeight: 700 }}
          >
            زیادکردنی بڕین
          </Button>
        </Box>
      </Box>

      {/* Compact Filter Bar */}
      <Card className="no-print" sx={{ mb: 3, borderRadius: 3, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', border: '1px solid', borderColor: 'divider' }}>
        <CardContent sx={{ p: '12px !important' }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>

            {/* Department */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: 'grey.50', border: '1px solid', borderColor: filterDepartment !== 'All' ? 'primary.main' : 'divider', borderRadius: 2, px: 1.5, py: 0.5, minWidth: 180 }}>
              <Building2 size={15} style={{ color: filterDepartment !== 'All' ? '#3B82F6' : '#6B7280', flexShrink: 0 }} />
              <Select
                value={filterDepartment}
                onChange={e => { setFilterDepartment(e.target.value); setPage(0); }}
                variant="standard" disableUnderline displayEmpty
                sx={{ fontSize: '0.82rem', minWidth: 140, '& .MuiSelect-select': { py: 0, px: 0.5, color: filterDepartment !== 'All' ? 'primary.main' : 'text.secondary' } }}
              >
                <MenuItem value="All"><em style={{ fontStyle: 'normal', color: '#6B7280' }}>هەموو بەشەکان</em></MenuItem>
                {uniqueDepartments.map(d => <MenuItem key={d} value={d} sx={{ fontSize: '0.82rem' }}>{d}</MenuItem>)}
              </Select>
            </Box>

            {/* Name search */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: 'grey.50', border: '1px solid', borderColor: filterName ? 'primary.main' : 'divider', borderRadius: 2, px: 1.5, py: 0.5 }}>
              <Search size={15} style={{ color: filterName ? '#3B82F6' : '#6B7280', flexShrink: 0 }} />
              <input
                value={filterName}
                onChange={e => { setFilterName(e.target.value); setPage(0); }}
                placeholder="گەڕان بەدوای ناوی بڕین..."
                style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '0.82rem', color: '#374151', width: 170, direction: isRTL ? 'rtl' : 'ltr' }}
              />
              {filterName && <IconButton size="small" onClick={() => setFilterName('')} sx={{ p: 0 }}><X size={13} /></IconButton>}
            </Box>

            {/* Start date (server-side) */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: 'grey.50', border: '1px solid', borderColor: startDate ? 'primary.main' : 'divider', borderRadius: 2, px: 1.5, py: 0.5 }}>
              <CalendarDays size={15} style={{ color: startDate ? '#3B82F6' : '#6B7280', flexShrink: 0 }} />
              <Typography variant="caption" sx={{ color: 'text.disabled', mr: 0.5, whiteSpace: 'nowrap' }}>لە</Typography>
              <input
                type="date"
                value={startDate}
                onChange={e => { setStartDate(e.target.value); setPage(0); }}
                style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '0.82rem', color: startDate ? '#3B82F6' : '#6B7280', width: 130, direction: 'ltr' }}
              />
              {startDate && <IconButton size="small" onClick={() => setStartDate('')} sx={{ p: 0 }}><X size={13} /></IconButton>}
            </Box>

            {/* End date (server-side) */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, bgcolor: 'grey.50', border: '1px solid', borderColor: endDate ? 'primary.main' : 'divider', borderRadius: 2, px: 1.5, py: 0.5 }}>
              <CalendarDays size={15} style={{ color: endDate ? '#3B82F6' : '#6B7280', flexShrink: 0 }} />
              <Typography variant="caption" sx={{ color: 'text.disabled', mr: 0.5, whiteSpace: 'nowrap' }}>بۆ</Typography>
              <input
                type="date"
                value={endDate}
                onChange={e => { setEndDate(e.target.value); setPage(0); }}
                style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: '0.82rem', color: endDate ? '#3B82F6' : '#6B7280', width: 130, direction: 'ltr' }}
              />
              {endDate && <IconButton size="small" onClick={() => setEndDate('')} sx={{ p: 0 }}><X size={13} /></IconButton>}
            </Box>

            {/* Clear all — resets to current month */}
            {isFiltered && (
              <Button size="small" variant="text" color="error" onClick={handleClearFilters} sx={{ fontSize: '0.78rem', borderRadius: 2 }}>
                <X size={13} style={{ marginInlineEnd: 4 }} /> پاکردنەوە
              </Button>
            )}

            <Box sx={{ ml: 'auto' }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                {filteredDeductions.length} / {deductions.length} تۆمار
              </Typography>
            </Box>
          </Box>
        </CardContent>
      </Card>

      {/* ── Print Area ── */}
      <div id="deductions-print-area">
        {/* Print Header */}
        <Box sx={{ display: 'none', '@media print': { display: 'block', mb: 3 } }}>
          <Typography variant="h5" sx={{ fontWeight: 800, mb: 0.5 }}>بڕینەکان — {dateRangeLabel}</Typography>
          <Typography variant="body2" color="text.secondary">کۆی گشتی: {fmt(totalAmount)} · {filteredDeductions.length} تۆمار</Typography>
          <Divider sx={{ mt: 1 }} />
        </Box>

        {/* Table */}
        <Card sx={{ borderRadius: 3, boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.07)', border: '1px solid', borderColor: 'divider', overflow: 'hidden' }}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'grey.50' }}>
                  <TableCell sx={{ fontWeight: 700, width: 50, color: 'text.secondary', fontSize: '0.78rem' }}>#</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>کارمەند</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>بەش</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>ناوی بڕین</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>بەروار</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>دۆخ</TableCell>
                  <TableCell sx={{ fontWeight: 700, fontSize: '0.82rem' }}>بڕی بڕین</TableCell>
                  <TableCell className="no-print" align={isRTL ? 'left' : 'right'} sx={{ fontWeight: 700, fontSize: '0.82rem' }}>کردارەکان</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  [1,2,3,4].map(i => (
                    <TableRow key={i}>{[1,2,3,4,5,6,7].map(j => <TableCell key={j}><Skeleton animation="wave" /></TableCell>)}</TableRow>
                  ))
                ) : paginatedDeductions.length > 0 ? (
                  paginatedDeductions.map((d, idx) => (
                    <TableRow key={d.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                      <TableCell sx={{ color: 'text.disabled', fontSize: '0.78rem', fontWeight: 600 }}>{page * rowsPerPage + idx + 1}</TableCell>
                      <TableCell sx={{ fontWeight: 600, fontSize: '0.83rem' }}>{d.employee?.firstName} {d.employee?.lastName}</TableCell>
                      <TableCell sx={{ fontSize: '0.82rem', color: 'text.secondary' }}>{d.employee?.department?.name || '—'}</TableCell>
                      <TableCell sx={{ fontSize: '0.82rem' }}>{d.name}</TableCell>
                      <TableCell sx={{ fontSize: '0.82rem', color: 'text.secondary' }} dir="ltr">
                        {d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-GB') : '—'}
                      </TableCell>
                      <TableCell>
                        <Chip label={d.active ? 'چالاکە' : 'وەستاوە'} size="small" color={d.active ? 'success' : 'default'} variant="outlined" sx={{ fontWeight: 600, fontSize: '0.75rem' }} />
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: 'error.main', fontSize: '0.83rem' }} dir="ltr">-{fmt(parseFloat(d.amount?.toString() ?? '0'))}</TableCell>
                      <TableCell className="no-print" align={isRTL ? 'left' : 'right'}>
                        <Tooltip title={d.active ? 'وەستاندن' : 'چالاككردن'}>
                          <Switch size="small" checked={d.active} onChange={() => handleToggle(d.id)} color="success" />
                        </Tooltip>
                        <IconButton size="small" color="error" onClick={() => handleDelete(d.id)}><Trash2 size={15} /></IconButton>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} sx={{ textAlign: 'center', py: 5, color: 'text.secondary' }}>هیچ بڕینێک نەدۆزرایەوە</TableCell>
                  </TableRow>
                )}
              </TableBody>

              {!loading && filteredDeductions.length > 0 && (
                <TableFooter>
                  <TableRow sx={{ bgcolor: '#fef2f2', borderTop: '2px solid #fecaca' }}>
                    <TableCell colSpan={3} sx={{ fontWeight: 800, fontSize: '0.84rem', color: '#991b1b', py: 1.5 }}>
                      کۆی گشتی ({filteredDeductions.length} تۆمار)
                    </TableCell>
                    <TableCell colSpan={3} sx={{ fontSize: '0.78rem', color: '#6B7280' }}>
                      چالاک: {filteredDeductions.filter(d => d.active).length} · وەستاو: {filteredDeductions.filter(d => !d.active).length}
                    </TableCell>
                    <TableCell colSpan={2} sx={{ fontWeight: 800, fontSize: '0.9rem', color: '#991b1b' }} dir="ltr">
                      -{fmt(totalAmount)}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </TableContainer>

          {filteredDeductions.length > rowsPerPage && (
            <>
              <Divider />
              <TablePagination
                className="no-print"
                component="div"
                count={filteredDeductions.length}
                page={page}
                onPageChange={(_, newPage) => setPage(newPage)}
                rowsPerPage={rowsPerPage}
                rowsPerPageOptions={[]}
                labelDisplayedRows={({ from, to, count }) => `${from}–${to} لە ${count}`}
                dir={isRTL ? 'rtl' : 'ltr'}
              />
            </>
          )}
        </Card>
      </div>

      {/* Add Modal */}
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth dir={isRTL ? 'rtl' : 'ltr'}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 700 }}>
          زیادکردنی بڕین
          <IconButton onClick={() => setOpen(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>بەش (بۆ پاڵاوتنی کارمەندان)</InputLabel>
              <Select value={modalDept} label="بەش (بۆ پاڵاوتنی کارمەندان)"
                onChange={e => { setModalDept(e.target.value); setFormData(f => ({ ...f, employeeId: '' })); }}>
                <MenuItem value="All">هەموو بەشەکان</MenuItem>
                {uniqueDepartments.map(d => <MenuItem key={d} value={d}>{d}</MenuItem>)}
              </Select>
            </FormControl>
            <Autocomplete
              size="small"
              options={modalEmployees}
              getOptionLabel={(o) => `${o.firstName} ${o.lastName} — ${o.department?.name || 'بێ بەش'}`}
              value={modalEmployees.find(e => e.id === formData.employeeId) || null}
              onChange={(_, val) => setFormData(f => ({ ...f, employeeId: val ? val.id : '' }))}
              renderInput={(params) => <TextField {...params} label="کارمەند هەڵبژێرە (گەڕان بەدوای ناو)" required />}
              noOptionsText="هیچ کارمەندێک نەدۆزرایەوە"
            />
            <TextField size="small" label="ناوی بڕین / هۆکار" fullWidth required value={formData.name}
              onChange={e => setFormData(f => ({ ...f, name: e.target.value }))} />
            <TextField size="small" label="بڕی بڕین" type="number" fullWidth required
              InputProps={{ startAdornment: <InputAdornment position="start">IQD</InputAdornment> }}
              value={formData.amount} onChange={e => setFormData(f => ({ ...f, amount: e.target.value }))} dir="ltr" />
            <TextField size="small" label="بەروار" type="date" fullWidth required
              InputLabelProps={{ shrink: true }} value={formData.date}
              onChange={e => setFormData(f => ({ ...f, date: e.target.value }))} />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button onClick={() => setOpen(false)} color="inherit">گەڕانەوە</Button>
          <Button variant="contained"
            startIcon={saving ? <CircularProgress size={15} color="inherit" /> : <Save size={16} />}
            onClick={handleSave} disabled={saving} sx={{ fontWeight: 700 }}>
            {saving ? 'پاشەکەوتکردن...' : 'پاشەکەوتکردن'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
