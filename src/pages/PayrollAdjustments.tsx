import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Box, Typography, Grid, Card, CardContent, Button, Avatar, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Chip, IconButton, Dialog,
  DialogTitle, DialogContent, DialogActions, FormControl, InputLabel, Select,
  MenuItem, Divider, SelectChangeEvent, TextField, InputAdornment,
  CircularProgress, Skeleton, Switch, Tooltip
} from '@mui/material';
import { Plus, DollarSign, TrendingUp, TrendingDown, Edit, Trash2, X, Save, History, User, ArrowLeft } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { employeesApi, adjustmentsApi, payrollApi } from '../services/api';
import { useConfirm } from '../contexts/ConfirmContext';
import { toast } from '../lib/toast';

const fmt = (n: number) =>
  `IQD ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export default function PayrollAdjustments() {
  const { t, isRTL } = useLanguage();
  const location = useLocation();

  // ─── Employee list ────────────────────────────────────────
  const [employees, setEmployees] = useState<any[]>([]);
  const [empLoading, setEmpLoading] = useState(true);
  const [selectedDepartment, setSelectedDepartment] = useState('All Departments');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');

  // ─── Per-employee data ────────────────────────────────────
  const [bonuses, setBonuses] = useState<any[]>([]);
  const [increases, setIncreases] = useState<any[]>([]);
  const [deductions, setDeductions] = useState<any[]>([]);
  const [payrollHistory, setPayrollHistory] = useState<any[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  // ─── Dialog ───────────────────────────────────────────────
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogType, setDialogType] = useState<'bonus' | 'increase' | 'deduction'>('bonus');
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    reason: '', amount: '', date: '',
    name: '',
    newSalary: '', effectiveDate: '', increaseReason: ''
  });

  // ─── Payslip / snackbar ───────────────────────────────────
  const [slipDialogOpen, setSlipDialogOpen] = useState(false);
  const [selectedSlip, setSelectedSlip] = useState<any | null>(null);
  const [processingPayroll, setProcessingPayroll] = useState(false);
  const confirm = useConfirm();
  const notify = (message: string, severity: 'success' | 'error' = 'success') =>
    severity === 'error' ? toast.error(message) : toast.success(message);

  // ─── Boot: load employees ─────────────────────────────────
  useEffect(() => {
    employeesApi.getAll().then(data => {
      setEmployees(data);
      const firstId = data[0]?.id ?? '';
      const fromNav = location.state?.employeeId;
      setSelectedEmployeeId(fromNav || firstId);
      setEmpLoading(false);
    }).catch(() => setEmpLoading(false));
  }, [location.state?.employeeId]);

  // ─── Load per-employee data whenever selection changes ────
  const loadEmployeeData = useCallback(async (empId: string) => {
    if (!empId) return;
    setDataLoading(true);
    try {
      const [b, d, s, p] = await Promise.all([
        adjustmentsApi.getBonuses(empId),
        adjustmentsApi.getDeductions(empId),
        adjustmentsApi.getSalaryIncreases(empId),
        payrollApi.getAll({ employeeId: empId }),
      ]);
      setBonuses(b);
      setDeductions(d);
      setIncreases(s);
      setPayrollHistory(p.records || []);
    } catch {
      notify('Failed to load employee data', 'error');
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedEmployeeId) loadEmployeeData(selectedEmployeeId);
  }, [selectedEmployeeId, loadEmployeeData]);

  // ─── Derived ──────────────────────────────────────────────
  const departments = ['All Departments', ...Array.from(new Set(employees.map(e => e.department?.name).filter(Boolean)))];

  const filteredEmployees = selectedDepartment === 'All Departments'
    ? employees
    : employees.filter(e => e.department?.name === selectedDepartment);

  const selectedEmployee = employees.find(e => e.id === selectedEmployeeId);

  // ─── Department change ────────────────────────────────────
  const handleDepartmentChange = (e: SelectChangeEvent) => {
    const dept = e.target.value;
    setSelectedDepartment(dept);
    const inDept = dept === 'All Departments' ? employees : employees.filter(e => e.department?.name === dept);
    if (inDept.length > 0 && !inDept.find(e => e.id === selectedEmployeeId)) {
      setSelectedEmployeeId(inDept[0].id);
    }
  };

  // ─── Dialog helpers ───────────────────────────────────────
  const handleOpenDialog = (type: 'bonus' | 'increase' | 'deduction') => {
    setDialogType(type);
    setFormData({
      reason: '', amount: '', date: new Date().toISOString().slice(0, 10),
      name: '',
      newSalary: '', effectiveDate: new Date().toISOString().slice(0, 10), increaseReason: ''
    });
    setOpenDialog(true);
  };

  const handleCloseDialog = () => { setOpenDialog(false); };

  const handleSave = async () => {
    if (!selectedEmployee) return;
    setSaving(true);
    try {
      if (dialogType === 'bonus') {
        if (!formData.reason || !formData.amount || !formData.date) {
          notify('Please fill in reason, amount, and date', 'error');
          return;
        }
        await adjustmentsApi.createBonus({
          employeeId: selectedEmployee.id,
          amount: parseFloat(formData.amount),
          reason: formData.reason,
          date: formData.date,
        });
        notify(t('adjustmentAdded'));
      } else if (dialogType === 'deduction') {
        if (!formData.name || !formData.amount) {
          notify('Please fill in name and amount', 'error');
          return;
        }
        await adjustmentsApi.createDeduction({
          employeeId: selectedEmployee.id,
          name: formData.name,
          amount: parseFloat(formData.amount),
        });
        notify(t('adjustmentAdded'));
      } else if (dialogType === 'increase') {
        if (!formData.newSalary || !formData.effectiveDate || !formData.increaseReason) {
          notify('Please fill in new salary, effective date, and reason', 'error');
          return;
        }
        // Use ?? '0' to guard against null/undefined baseSalary (e.g. new employees
        // with no salary set yet), which would produce NaN and fail backend validation.
        const currentSalary = parseFloat(selectedEmployee.baseSalary?.toString() ?? '0');
        await adjustmentsApi.createSalaryIncrease({
          employeeId: selectedEmployee.id,
          oldSalary: currentSalary,
          newSalary: parseFloat(formData.newSalary),
          effectiveDate: formData.effectiveDate,
          reason: formData.increaseReason,
        });
        // Refresh employee list so new base salary shows
        const updated = await employeesApi.getAll();
        setEmployees(updated);
        notify(t('adjustmentAdded'));
      }
      handleCloseDialog();
      await loadEmployeeData(selectedEmployee.id);
    } catch (err: any) {
      notify(err.message || 'Failed to save. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBonus = async (id: string) => {
    const ok = await confirm();
    if (!ok) return;
    try {
      await adjustmentsApi.deleteBonus(id);
      setBonuses(prev => prev.filter(b => b.id !== id));
      toast.deleted();
    } catch {
      toast.error();
    }
  };

  const handleDeleteDeduction = async (id: string) => {
    const ok = await confirm();
    if (!ok) return;
    try {
      await adjustmentsApi.deleteDeduction(id);
      setDeductions(prev => prev.filter(d => d.id !== id));
      toast.deleted();
    } catch {
      toast.error();
    }
  };

  const handleToggleDeduction = async (id: string) => {
    try {
      const updated = await adjustmentsApi.toggleDeduction(id);
      setDeductions(prev => prev.map(d => d.id === id ? { ...d, active: updated.active } : d));
    } catch {
      notify('Failed to toggle deduction', 'error');
    }
  };

  const handleDeleteIncrease = async (id: string) => {
    const ok = await confirm({
      title: 'ئایا دڵنیایت لە سڕینەوەی ئەم زیادبوونە؟',
      message: 'مووچەی کارمەندەکە دەگەڕێتەوە بۆ بڕی پێشوو.',
      confirmLabel: 'بەڵێ، بسڕەوە',
      cancelLabel: 'نەخێر، پەشیمانم',
    });
    if (!ok) return;
    try {
      await adjustmentsApi.deleteSalaryIncrease(id);
      setIncreases(prev => prev.filter(i => i.id !== id));
      // Refresh employee list so the reverted baseSalary is reflected in the UI
      const updated = await employeesApi.getAll();
      setEmployees(updated);
      toast.deleted();
    } catch (err: any) {
      notify(err?.message || 'Failed to revert salary increase', 'error');
    }
  };

  // ─── Process Payroll ──────────────────────────────────────
  const handleProcessPayroll = async () => {
    if (!selectedEmployee) return;
    setProcessingPayroll(true);
    try {
      const activeBonusTotal = bonuses.reduce((s, b) => s + parseFloat(b.amount.toString()), 0);
      const activeDeductionTotal = deductions
        .filter(d => d.active)
        .reduce((s, d) => s + parseFloat(d.amount.toString()), 0);

      await payrollApi.calculate({
        employeeId: selectedEmployee.id,
        otherAllowances: activeBonusTotal,
        otherDeductions: activeDeductionTotal,
      });
      await loadEmployeeData(selectedEmployee.id);
      notify(t('payrollProcessedSuccess'));
    } catch (err: any) {
      notify(err.message || t('payrollProcessError'), 'error');
    } finally {
      setProcessingPayroll(false);
    }
  };

  // ─── Download CSV ─────────────────────────────────────────
  const handleDownloadHistory = () => {
    if (!selectedEmployee || payrollHistory.length === 0) return;
    const rows = payrollHistory.map(h => [
      `${MONTHS[(h.periodMonth ?? 1) - 1]} ${h.periodYear}`,
      h.baseSalary, h.otherAllowances, h.otherDeductions, h.netPay, h.status
    ]);
    const csv = [['Period','Base','Allowances','Deductions','Net Pay','Status'], ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Payroll_${selectedEmployee.firstName}_${selectedEmployee.lastName}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }} dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Header & Selectors */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexDirection: { xs: 'column', md: 'row' }, gap: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>{t('employeePayrollProfile')}</Typography>
          <Typography variant="body1" color="text.secondary">{t('manageIndividualAdjustments')} · Live database</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, flexDirection: { xs: 'column', sm: 'row' } }}>
          <FormControl sx={{ minWidth: 200 }}>
            <InputLabel>{t('department')}</InputLabel>
            <Select value={selectedDepartment} label={t('department')} onChange={handleDepartmentChange}>
              {departments.map(d => <MenuItem key={d} value={d}>{d}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl sx={{ minWidth: 250 }}>
            <InputLabel>{t('selectEmployee')}</InputLabel>
            <Select
              value={selectedEmployeeId}
              label={t('selectEmployee')}
              onChange={e => setSelectedEmployeeId(e.target.value as string)}
              startAdornment={<User size={18} style={{ marginRight: 8, color: '#64748b' }} />}
              disabled={empLoading}
            >
              {filteredEmployees.map(emp => (
                <MenuItem key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>
      </Box>

      {/* Employee Summary Card */}
      {empLoading ? (
        <Skeleton variant="rectangular" height={120} sx={{ borderRadius: 3, mb: 4 }} />
      ) : selectedEmployee ? (
        <Card sx={{ mb: 4, bgcolor: 'primary.main', color: 'white', borderRadius: 3 }}>
          <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 3, p: 3, flexDirection: { xs: 'column', sm: 'row' }, textAlign: { xs: 'center', sm: 'left' } }}>
            <Avatar
              src={selectedEmployee.avatar || undefined}
              sx={{ width: 80, height: 80, border: '3px solid white', bgcolor: 'primary.light', fontSize: 28, fontWeight: 700 }}
            >
              {selectedEmployee.firstName[0]}{selectedEmployee.lastName[0]}
            </Avatar>
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                {selectedEmployee.firstName} {selectedEmployee.lastName}
              </Typography>
              <Typography variant="body1" sx={{ opacity: 0.9 }}>{selectedEmployee.jobTitle}</Typography>
              <Typography variant="caption" sx={{ opacity: 0.75 }}>
                {selectedEmployee.department?.name} · #{selectedEmployee.employeeId}
              </Typography>
            </Box>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="caption" sx={{ textTransform: 'uppercase', opacity: 0.8, fontWeight: 600 }}>
                {t('currentBaseSalary')}
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 700 }}>
                {fmt(parseFloat(selectedEmployee.baseSalary?.toString() ?? '0'))}
              </Typography>
            </Box>
          </CardContent>
        </Card>
      ) : null}

      {/* 3 Adjustment Panels */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {/* Bonuses */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: '100%', borderRadius: 3 }}>
            <Box sx={{ p: 2, borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: 'grey.50' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <DollarSign size={18} color="#2563eb" />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{t('bonuses')}</Typography>
              </Box>
              <Button size="small" startIcon={<Plus size={14} />} onClick={() => handleOpenDialog('bonus')} disabled={!selectedEmployee}>{t('add')}</Button>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {dataLoading ? (
                <Box sx={{ p: 2 }}><Skeleton height={48} /><Skeleton height={48} /></Box>
              ) : bonuses.length > 0 ? (
                <TableContainer sx={{ overflowX: 'auto' }}>
                  <Table size="small">
                    <TableBody>
                      {bonuses.map(b => (
                        <TableRow key={b.id} hover>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{b.reason}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {typeof b.date === 'string' ? b.date.slice(0, 10) : new Date(b.date).toISOString().slice(0, 10)}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" color="success.main" fontWeight={600}>
                              {fmt(parseFloat(b.amount.toString()))}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" width={60}>
                            <IconButton size="small" color="error" onClick={() => handleDeleteBonus(b.id)}>
                              <Trash2 size={14} />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>
                  <Typography variant="body2">{t('noBonusesFound')}</Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Salary Increases */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: '100%', borderRadius: 3 }}>
            <Box sx={{ p: 2, borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: 'grey.50' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <TrendingUp size={18} color="#16a34a" />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{t('annualIncreases')}</Typography>
              </Box>
              <Button size="small" startIcon={<Plus size={14} />} onClick={() => handleOpenDialog('increase')} disabled={!selectedEmployee}>{t('add')}</Button>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {dataLoading ? (
                <Box sx={{ p: 2 }}><Skeleton height={48} /><Skeleton height={48} /></Box>
              ) : increases.length > 0 ? (
                <TableContainer sx={{ overflowX: 'auto' }}>
                  <Table size="small">
                    <TableBody>
                      {increases.map(inc => {
                        const oldS = parseFloat(inc.oldSalary.toString());
                        const newS = parseFloat(inc.newSalary.toString());
                        const pct = oldS > 0 ? (((newS - oldS) / oldS) * 100).toFixed(1) : '—';
                        return (
                          <TableRow key={inc.id} hover>
                            <TableCell>
                              {/* DOM order is logical [Old → New]. The RTL parent context
                                  visually reverses flex children, so it renders on screen as
                                  [New Salary] ← [Old Salary] — correct for RTL readers. */}
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                <Typography variant="body2" fontWeight={600}>{fmt(oldS)}</Typography>
                                <ArrowLeft size={12} />
                                <Typography variant="body2" fontWeight={700} color="success.main">{fmt(newS)}</Typography>
                              </Box>
                              <Typography variant="caption" color="text.secondary">
                                {t('effective')}: {typeof inc.effectiveDate === 'string' ? inc.effectiveDate.slice(0, 10) : new Date(inc.effectiveDate).toISOString().slice(0, 10)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Chip label={`+${pct}%`} size="small" color="success" sx={{ height: 20, fontSize: 10, fontWeight: 700 }} />
                            </TableCell>
                            <TableCell align="right" width={60}>
                              <IconButton size="small" color="error" onClick={() => handleDeleteIncrease(inc.id)}>
                                <Trash2 size={14} />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>
                  <Typography variant="body2">{t('noSalaryIncreasesRecorded')}</Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        {/* Recurring Deductions */}
        <Grid size={{ xs: 12, lg: 4 }}>
          <Card sx={{ height: '100%', borderRadius: 3 }}>
            <Box sx={{ p: 2, borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', bgcolor: 'grey.50' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <TrendingDown size={18} color="#dc2626" />
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{t('monthlyDeductions')}</Typography>
              </Box>
              <Button size="small" startIcon={<Plus size={14} />} onClick={() => handleOpenDialog('deduction')} disabled={!selectedEmployee}>{t('add')}</Button>
            </Box>
            <CardContent sx={{ p: 0 }}>
              {dataLoading ? (
                <Box sx={{ p: 2 }}><Skeleton height={48} /><Skeleton height={48} /></Box>
              ) : deductions.length > 0 ? (
                <TableContainer sx={{ overflowX: 'auto' }}>
                  <Table size="small">
                    <TableBody>
                      {deductions.map(d => (
                        <TableRow key={d.id} hover>
                          <TableCell>
                            <Typography variant="body2" fontWeight={600}>{d.name}</Typography>
                            <Chip
                              label={d.active ? 'Active' : 'Paused'}
                              size="small"
                              color={d.active ? 'success' : 'default'}
                              variant="outlined"
                              sx={{ height: 18, fontSize: 10, mt: 0.5 }}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" color="error.main" fontWeight={600}>
                              {fmt(parseFloat(d.amount.toString()))}
                            </Typography>
                          </TableCell>
                          <TableCell align="right" width={80}>
                            <Tooltip title={d.active ? 'Pause' : 'Activate'}>
                              <Switch
                                size="small"
                                checked={d.active}
                                onChange={() => handleToggleDeduction(d.id)}
                                color="success"
                              />
                            </Tooltip>
                            <IconButton size="small" color="error" onClick={() => handleDeleteDeduction(d.id)}>
                              <Trash2 size={14} />
                            </IconButton>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Box sx={{ p: 3, textAlign: 'center', color: 'text.secondary' }}>
                  <Typography variant="body2">{t('noActiveDeductions')}</Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Payroll History */}
      <Card sx={{ borderRadius: 3 }}>
        <Box sx={{ p: 3, borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexDirection: { xs: 'column', sm: 'row' }, gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <History size={20} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>{t('payrollHistory')}</Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 2, flexDirection: { xs: 'column', sm: 'row' } }}>
            <Button
              variant="outlined"
              startIcon={<Save size={16} />}
              onClick={handleDownloadHistory}
              disabled={!selectedEmployee || payrollHistory.length === 0}
            >
              {t('downloadHistory')}
            </Button>
            <Button
              variant="contained"
              color="primary"
              startIcon={processingPayroll ? <CircularProgress size={16} color="inherit" /> : <Save size={16} />}
              onClick={handleProcessPayroll}
              disabled={!selectedEmployee || processingPayroll}
            >
              {processingPayroll ? 'Processing…' : t('processCurrentMonth')}
            </Button>
          </Box>
        </Box>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table>
            <TableHead sx={{ bgcolor: 'grey.50' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>{t('period')}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t('baseSalary')}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t('bonuses')}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t('deductions')}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t('netPay')}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{t('status')}</TableCell>
                <TableCell align="right">{t('actions')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {dataLoading ? (
                [1,2,3].map(i => (
                  <TableRow key={i}>
                    {[1,2,3,4,5,6,7].map(j => <TableCell key={j}><Skeleton /></TableCell>)}
                  </TableRow>
                ))
              ) : payrollHistory.length > 0 ? (
                payrollHistory.map(row => {
                  const month = MONTHS[(row.periodMonth ?? 1) - 1];
                  return (
                    <TableRow key={row.id} hover>
                      <TableCell sx={{ fontWeight: 500 }}>{month} {row.periodYear}</TableCell>
                      <TableCell>{fmt(parseFloat(row.baseSalary?.toString() ?? '0'))}</TableCell>
                      <TableCell sx={{ color: 'success.main' }}>{fmt(parseFloat(row.otherAllowances?.toString() ?? '0'))}</TableCell>
                      <TableCell sx={{ color: 'error.main' }}>{fmt(parseFloat(row.otherDeductions?.toString() ?? '0'))}</TableCell>
                      <TableCell sx={{ fontWeight: 700 }}>{fmt(parseFloat(row.netPay?.toString() ?? '0'))}</TableCell>
                      <TableCell>
                        <Chip label={row.status} size="small" color={row.status === 'PROCESSED' ? 'success' : 'default'} variant="outlined" sx={{ fontSize: 10 }} />
                      </TableCell>
                      <TableCell align="right">
                        <Button size="small" variant="text" onClick={() => { setSelectedSlip(row); setSlipDialogOpen(true); }}>
                          {t('viewSlip')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    {t('noPayrollHistory')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Add/Edit Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="sm" fullWidth dir={isRTL ? 'rtl' : 'ltr'}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {t('add')} {dialogType === 'bonus' && t('bonuses')}
          {dialogType === 'increase' && t('annualIncreases')}
          {dialogType === 'deduction' && t('monthlyDeductions')}
          <IconButton onClick={handleCloseDialog} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            <TextField
              label={t('selectEmployee')}
              value={selectedEmployee ? `${selectedEmployee.firstName} ${selectedEmployee.lastName}` : ''}
              disabled fullWidth
            />

            {dialogType === 'bonus' && (
              <>
                <TextField
                  label={t('bonusType')}
                  placeholder={t('bonusType')}
                  fullWidth required
                  value={formData.reason}
                  onChange={e => setFormData(f => ({ ...f, reason: e.target.value }))}
                />
                <TextField
                  label={t('amount')} placeholder="0.00" fullWidth required
                  InputProps={{ startAdornment: <InputAdornment position="start">IQD</InputAdornment> }}
                  type="number"
                  value={formData.amount}
                  onChange={e => setFormData(f => ({ ...f, amount: e.target.value }))}
                />
                <TextField
                  label={t('date')} type="date" fullWidth required
                  InputLabelProps={{ shrink: true }}
                  value={formData.date}
                  onChange={e => setFormData(f => ({ ...f, date: e.target.value }))}
                />
              </>
            )}

            {dialogType === 'increase' && (
              <>
                <TextField
                  label={t('currentBaseSalary')} disabled fullWidth
                  value={selectedEmployee ? fmt(parseFloat(selectedEmployee.baseSalary?.toString() ?? '0')) : ''}
                />
                <TextField
                  label={t('newSalary')} placeholder="0.00" fullWidth required
                  InputProps={{ startAdornment: <InputAdornment position="start">IQD</InputAdornment> }}
                  type="number"
                  value={formData.newSalary}
                  onChange={e => setFormData(f => ({ ...f, newSalary: e.target.value }))}
                  helperText={
                    formData.newSalary && selectedEmployee
                      ? (() => {
                          const curr = parseFloat(selectedEmployee.baseSalary?.toString() ?? '0');
                          const next = parseFloat(formData.newSalary);
                          // Guard against divide-by-zero when curr === 0 (new/unset salary).
                          // Show absolute amount instead of a meaningless percentage.
                          if (curr === 0) return `First salary assignment: ${fmt(next)}`;
                          const pct = (((next - curr) / curr) * 100).toFixed(1);
                          return `${next > curr ? '+' : ''}${pct}% change`;
                        })()
                      : undefined
                  }
                />
                <TextField
                  label={t('effectiveDate')} type="date" fullWidth required
                  InputLabelProps={{ shrink: true }}
                  value={formData.effectiveDate}
                  onChange={e => setFormData(f => ({ ...f, effectiveDate: e.target.value }))}
                />
                <TextField
                  label={t('reasonForIncrease')} fullWidth required
                  value={formData.increaseReason}
                  onChange={e => setFormData(f => ({ ...f, increaseReason: e.target.value }))}
                />
              </>
            )}

            {dialogType === 'deduction' && (
              <>
                <TextField
                  label={t('deductionName')}
                  placeholder={t('deductionPlaceholder')}
                  fullWidth required
                  value={formData.name}
                  onChange={e => setFormData(f => ({ ...f, name: e.target.value }))}
                />
                <TextField
                  label={t('amount')} placeholder="0.00" fullWidth required
                  InputProps={{ startAdornment: <InputAdornment position="start">IQD</InputAdornment> }}
                  type="number"
                  value={formData.amount}
                  onChange={e => setFormData(f => ({ ...f, amount: e.target.value }))}
                />
              </>
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog}>{t('cancel')}</Button>
          <Button variant="contained" startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Save size={16} />} onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : t('save')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Payslip Dialog */}
      <Dialog open={slipDialogOpen} onClose={() => setSlipDialogOpen(false)} maxWidth="sm" fullWidth dir={isRTL ? 'rtl' : 'ltr'}>
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <span>
            {t('payslip')} — {selectedSlip ? `${MONTHS[(selectedSlip.periodMonth ?? 1) - 1]} ${selectedSlip.periodYear}` : ''}
          </span>
          <IconButton onClick={() => setSlipDialogOpen(false)} size="small"><X size={20} /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {selectedSlip && selectedEmployee && (() => {
            // ── helpers ───────────────────────────────────────────────
            const labelSx = {
              fontWeight: 600,
              color: 'text.secondary',
              textAlign: (isRTL ? 'right' : 'left') as 'right' | 'left',
            };
            const valueSx = {
              fontWeight: 500,
              color: 'text.primary',
              textAlign: (isRTL ? 'left' : 'right') as 'left' | 'right',
              fontVariantNumeric: 'tabular-nums',
              fontFeatureSettings: '"tnum"',
              direction: 'ltr' as const,
              unicodeBidi: 'isolate' as const,
              whiteSpace: 'nowrap' as const,
            };
            const rowSx = {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: 2,
              py: 0.75,
              borderBottom: '1px dashed',
              borderColor: 'divider',
            };
            const Money = ({ n, negative = false, bold = false, color }: { n: number; negative?: boolean; bold?: boolean; color?: string }) => (
              <Box component="span" sx={{ ...valueSx, fontWeight: bold ? 700 : 500, color: color ?? (negative ? 'error.main' : 'text.primary') }}>
                {negative ? '−' : ''}IQD {n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </Box>
            );
            const InfoRow = ({ label, value, ltrValue = false }: { label: string; value: React.ReactNode; ltrValue?: boolean }) => (
              <Box sx={rowSx}>
                <Typography variant="body2" sx={labelSx}>{label}</Typography>
                <Typography variant="body2" component="div" sx={ltrValue ? valueSx : { ...valueSx, direction: 'inherit' as const, unicodeBidi: 'normal' as const, whiteSpace: 'normal' as const, overflowWrap: 'anywhere' as const, textAlign: (isRTL ? 'left' : 'right') as 'left' | 'right' }}>
                  {value}
                </Typography>
              </Box>
            );

            const earningsRows: Array<[string, number]> = [
              [t('baseSalary'),         parseFloat(selectedSlip.baseSalary?.toString() ?? '0')],
              [t('overtimePay'),        parseFloat(selectedSlip.overtimePay?.toString() ?? '0')],
              [t('nightShiftAllowance'),parseFloat(selectedSlip.nightShiftAllowance?.toString() ?? '0')],
              [t('hazardAllowance'),    parseFloat(selectedSlip.hazardAllowance?.toString() ?? '0')],
              [t('otherAllowances'),    parseFloat(selectedSlip.otherAllowances?.toString() ?? '0')],
            ];
            const otherDeductions = parseFloat(selectedSlip.otherDeductions?.toString() ?? '0');
            const netPay          = parseFloat(selectedSlip.netPay?.toString() ?? '0');

            return (
              <Box sx={{ p: { xs: 2, sm: 3 }, bgcolor: 'grey.50', borderRadius: 2 }}>
                <Typography variant="h6" sx={{ textAlign: 'center', mb: 2, fontWeight: 'bold' }}>
                  {t('payrollSlip')}
                </Typography>
                <Divider sx={{ mb: 2 }} />

                {/* Employee meta */}
                <Box sx={{ mb: 2 }}>
                  <InfoRow label={t('employee')}    value={`${selectedEmployee.firstName} ${selectedEmployee.lastName}`} />
                  <InfoRow label={t('employeeId')}  value={selectedEmployee.employeeId} ltrValue />
                  <InfoRow label={t('jobTitle')}    value={selectedEmployee.jobTitle} />
                  <InfoRow label={t('department')}  value={selectedEmployee.department?.name ?? '—'} />
                  <InfoRow label={t('period')}
                           value={`${MONTHS[(selectedSlip.periodMonth ?? 1) - 1]} ${selectedSlip.periodYear}`}
                           ltrValue />
                </Box>

                <Divider sx={{ mb: 1 }} />
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1, color: 'success.dark' }}>
                  {t('earnings')}
                </Typography>
                <Box sx={{ mb: 2 }}>
                  {earningsRows.map(([label, val]) => (
                    <InfoRow key={label} label={label} value={<Money n={val} />} ltrValue />
                  ))}
                </Box>

                <Divider sx={{ mb: 1 }} />
                <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 1, color: 'error.dark' }}>
                  {t('deductions')}
                </Typography>
                <Box sx={{ mb: 2 }}>
                  <InfoRow label={t('otherDeductions')} value={<Money n={otherDeductions} negative />} ltrValue />
                </Box>

                <Divider sx={{ mb: 1 }} />
                {/* Net pay highlighted */}
                <Box sx={{
                  ...rowSx,
                  borderBottom: 'none',
                  bgcolor: 'success.light',
                  px: 1.5, py: 1.25, borderRadius: 1.5, mb: 2,
                  opacity: 0.95,
                }}>
                  <Typography variant="subtitle1" fontWeight={700} sx={{ ...labelSx, color: 'success.dark' }}>
                    {t('netPay')}
                  </Typography>
                  <Money n={netPay} bold color="success.dark" />
                </Box>

                <Divider sx={{ mb: 2 }} />
                <Box>
                  <InfoRow label={t('status')}      value={selectedSlip.status} />
                  <InfoRow label={t('generatedOn')} value={new Date().toLocaleDateString(isRTL ? 'en-GB' : undefined)} ltrValue />
                </Box>
              </Box>
            );
          })()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSlipDialogOpen(false)}>{t('close')}</Button>
        </DialogActions>
      </Dialog>

    </Box>
  );
}
