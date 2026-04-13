import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Card, CardContent, Grid, Button, Table,
  TableBody, TableCell, TableHead, TableRow, TableContainer,
  Tabs, Tab, Chip, CircularProgress, MenuItem, TextField, Divider,
  FormControl, InputLabel, Select,
} from '@mui/material';
import { BarChart3, FileText, Download, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { reportsApi, adjustmentsApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { embedArabicFont, ARABIC_FONT, makeDidDrawPage, getHeaderFooter } from '../utils/pdfUtils';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

export default function Reports() {
  const { t } = useLanguage();
  const [tab, setTab] = useState(0);
  const [hrData, setHrData] = useState<any>(null);
  const [payrollData, setPayrollData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [hrPage, setHrPage] = useState(1);
  const [prPage, setPrPage] = useState(1);
  const rptPageSize = 20;

  // ── HR filter state ──────────────────────────────────────────────────────
  const [genderFilter,   setGenderFilter]   = useState<'ALL' | 'MALE' | 'FEMALE'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'MEDICAL' | 'NON_MEDICAL'>('ALL');

  // Keywords used to classify a department as "Medical".
  // NOTE: Update this list to match the actual department names in your database.
  // Ideally, add an `isMedical` boolean field to the Department model in Prisma
  // and populate it, then expose it through the /api/reports/hr endpoint.
  const MEDICAL_DEPT_KEYWORDS = [
    'medical', 'doctor', 'physician', 'surgery', 'clinic', 'cardio',
    'neuro', 'ortho', 'pediatric', 'gynaecol', 'obstetric', 'radiol',
    'pathol', 'laborator', 'pharmacy', 'pharmacist', 'anaesthes', 'anesthes',
    'icu', 'emergency', 'nursing', 'nurse', 'midwif', 'dental', 'ophthalm',
    'dermatol', 'psychiatr', 'oncol', 'nephrol', 'urol', 'gastro', 'pulmon',
    'endocrin', 'rheumatol', 'pزیشک', 'پزیشک', 'نەشتەرگەری',
  ];

  const isMedicalDept = (deptName: string) => {
    const lower = deptName.toLowerCase();
    return MEDICAL_DEPT_KEYWORDS.some(kw => lower.includes(kw));
  };

  const filteredEmployees = useMemo(() => {
    if (!hrData?.employees) return [];
    return hrData.employees.filter((e: any) => {
      // Gender filter — uses the `gender` field returned from the backend.
      // If gender is null/undefined (not yet populated in DB), the employee
      // passes the gender filter when 'ALL' is selected.
      if (genderFilter !== 'ALL') {
        const g = (e.gender ?? '').toUpperCase();
        if (genderFilter === 'MALE'   && g !== 'MALE')   return false;
        if (genderFilter === 'FEMALE' && g !== 'FEMALE') return false;
      }
      // Category filter — department-keyword heuristic (see MEDICAL_DEPT_KEYWORDS).
      if (categoryFilter !== 'ALL') {
        const med = isMedicalDept(e.department ?? '');
        if (categoryFilter === 'MEDICAL'     && !med) return false;
        if (categoryFilter === 'NON_MEDICAL' &&  med) return false;
      }
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hrData, genderFilter, categoryFilter]);

  const loadHR = useCallback(async () => {
    setLoading(true);
    try { setHrData(await reportsApi.getHR()); } finally { setLoading(false); }
  }, []);

  const loadPayroll = useCallback(async () => {
    setLoading(true);
    try { setPayrollData(await reportsApi.getPayroll({ month, year })); } finally { setLoading(false); }
  }, [month, year]);

  useEffect(() => { if (tab === 0) loadHR(); else loadPayroll(); }, [tab, loadHR, loadPayroll]);

  /* ── Export HR PDF ── */
  const exportHRPdf = async () => {
    if (!hrData) return;
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF({ orientation: 'landscape' });
    const pw = doc.internal.pageSize.getWidth();

    const fontOk = await embedArabicFont(doc);
    const fontName = fontOk ? ARABIC_FONT : 'helvetica';

    const imgs = getHeaderFooter();
    const headerH = imgs.header ? 22 : 0;
    const footerH = imgs.footer ? 18 : 0;
    const titleY = headerH + 10;

    doc.setFont(fontName, 'normal');
    doc.setFontSize(16);
    doc.text('ڕاپۆرتی HR — High Q Hospitals', pw - 14, titleY, { align: 'right' });
    doc.setFontSize(9);
    doc.text(
      `بەروار: ${new Date().toLocaleDateString()}  |  کۆی کارمەندان: ${hrData.summary?.total ?? 0}`,
      pw - 14, titleY + 8, { align: 'right' }
    );

    // Columns LTR order (logical): CODE | ناوی تەواو | ناونیشانی کار | بەش | بارودۆخ | جۆری دامەزراندن
    // Physically reverse so rightmost column on page = CODE (RTL visual order)
    const hrHead = ['جۆری دامەزراندن', 'بارودۆخ', 'بەش', 'ناونیشانی کار', 'ناوی تەواو', 'CODE'];
    // Use filteredEmployees so the exported PDF matches exactly what is on screen
    const hrBody = filteredEmployees.map((e: any) =>
      [e.employmentType, e.status, e.department, e.jobTitle, e.fullName, e.employeeId]
    );

    autoTable(doc, {
      startY: Math.max(imgs.header ? 45 : 28, titleY + 14),
      head: [hrHead],
      body: hrBody,
      styles: { fontSize: 8, cellPadding: 3, halign: 'right', font: fontName, fontStyle: 'normal' },
      headStyles: { fillColor: [43, 124, 238], textColor: 255, fontStyle: 'bold', halign: 'right', font: fontName },
      alternateRowStyles: { fillColor: [245, 248, 255] },
      margin: { bottom: footerH + 4 },
      didDrawPage: makeDidDrawPage(doc, imgs),
    });

    const pages = (doc as any).getNumberOfPages?.() ?? doc.internal.pages.length - 1;
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      makeDidDrawPage(doc, imgs)(null);
    }

    doc.save(`HR_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const exportHRExcel = async () => {
    if (!hrData) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    // Export only the filtered rows so Excel matches the on-screen table
    const ws = XLSX.utils.json_to_sheet(filteredEmployees);
    XLSX.utils.book_append_sheet(wb, ws, 'Employees');
    const ws2 = XLSX.utils.json_to_sheet(hrData.departments);
    XLSX.utils.book_append_sheet(wb, ws2, 'Departments');
    XLSX.writeFile(wb, `HR_Report_${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  const exportPayrollPdf = async () => {
    if (!payrollData) return;
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF({ orientation: 'landscape' });
    const pw = doc.internal.pageSize.getWidth();

    const fontOk = await embedArabicFont(doc);
    const fontName = fontOk ? ARABIC_FONT : 'helvetica';

    const imgs = getHeaderFooter();
    const headerH = imgs.header ? 22 : 0;
    const footerH = imgs.footer ? 18 : 0;
    const titleY = headerH + 10;

    const s = payrollData.summary;
    doc.setFont(fontName, 'normal');
    doc.setFontSize(16);
    doc.text(
      `ڕاپۆرتی مووچە — ${MONTHS[payrollData.month - 1]} ${payrollData.year}`,
      pw - 14, titleY, { align: 'right' }
    );
    doc.setFontSize(9);
    doc.text(
      `کۆی گشتی: $${s.totalGross.toFixed(2)}  |  پوختەی مووچە: $${s.totalNet.toFixed(2)}  |  کارمەندان: ${s.count}`,
      pw - 14, titleY + 8, { align: 'right' }
    );

    autoTable(doc, {
      startY: titleY + 14,
      head: [['ناوی تەواو', 'بەش', 'مووچەی بنەڕەتی', 'کاتی زیادە', 'کۆی گشتی', 'باج', 'بیمە', 'پوختەی مووچە', 'بارودۆخ']],
      body: payrollData.records.map((r: any) => [
        r.fullName, r.department,
        `$${r.baseSalary.toFixed(0)}`,
        `$${r.overtimePay.toFixed(0)}`,
        `$${r.grossPay.toFixed(0)}`,
        `$${r.taxDeduction.toFixed(0)}`,
        `$${r.insuranceDeduction.toFixed(0)}`,
        `$${r.netPay.toFixed(0)}`,
        r.status,
      ]),
      styles: { fontSize: 8, cellPadding: 3, halign: 'right', font: fontName },
      headStyles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: 'bold', halign: 'right', font: fontName },
      alternateRowStyles: { fillColor: [240, 255, 248] },
      foot: [[
        `کۆی گشتی (${s.count} تۆمار)`, '', '', '',
        `$${s.totalGross.toFixed(0)}`, `$${s.totalTax.toFixed(0)}`,
        `$${s.totalInsurance.toFixed(0)}`, `$${s.totalNet.toFixed(0)}`, '',
      ]],
      footStyles: { fillColor: [220, 252, 231], fontStyle: 'bold', halign: 'right', font: fontName },
      margin: { bottom: footerH + 4 },
      didDrawPage: makeDidDrawPage(doc, imgs),
    });

    const pages = (doc as any).getNumberOfPages?.() ?? doc.internal.pages.length - 1;
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      makeDidDrawPage(doc, imgs)(null);
    }

    doc.save(`Payroll_Report_${MONTHS[payrollData.month - 1]}_${payrollData.year}.pdf`);
  };

  const exportPayrollExcel = async () => {
    if (!payrollData) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(payrollData.records);
    XLSX.utils.book_append_sheet(wb, ws, 'Payroll');
    XLSX.writeFile(wb, `Payroll_Report_${MONTHS[payrollData.month-1]}_${payrollData.year}.xlsx`);
  };

  const statusColor = (s: string): 'success' | 'warning' | 'error' | 'default' => {
    if (s === 'ACTIVE' || s === 'PROCESSED') return 'success';
    if (s === 'ON_LEAVE' || s === 'READY') return 'warning';
    if (s === 'SUSPENDED') return 'error';
    return 'default';
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
        <BarChart3 size={28} color="#2b7cee" />
        <Typography variant="h4" fontWeight={700}>{t('reports')}</Typography>
      </Box>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        Export HR and Payroll data as PDF or Excel
      </Typography>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 3 }}>
        <Tab label={t('hrReport')} />
        <Tab label={t('payrollReport')} />
      </Tabs>

      {/* ─── HR REPORT TAB ─── */}
      {tab === 0 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          {/* Summary Cards */}
          {hrData?.summary && (
            <Grid container spacing={3} sx={{ mb: 4 }}>
              {[
                { label: t('totalStaff'), value: hrData.summary.total, color: '#2b7cee' },
                { label: t('active'), value: hrData.summary.active, color: '#10b981' },
                { label: t('onLeave'), value: hrData.summary.onLeave, color: '#f59e0b' },
                { label: t('fullTime'), value: hrData.summary.fullTime, color: '#8b5cf6' },
              ].map(c => (
                <Grid size={{ xs: 6, md: 3 }} key={c.label}>
                  <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 3, textAlign: 'center', p: 2 }}>
                    <Typography variant="h3" fontWeight={800} sx={{ color: c.color }}>{c.value}</Typography>
                    <Typography variant="body2" color="text.secondary">{c.label}</Typography>
                  </Card>
                </Grid>
              ))}
            </Grid>
          )}

          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
            <CardContent sx={{ p: 3 }}>

              {/* ── Toolbar: title + filters + export buttons ── */}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2.5, flexWrap: 'wrap', gap: 2 }}>

                {/* Left: title + filter dropdowns */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                  <Typography variant="h6" fontWeight={700}>{t('staffDirectory')}</Typography>

                  {/* Gender filter — ڕەگەز */}
                  <FormControl size="small" sx={{ minWidth: 120 }}>
                    <InputLabel sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>ڕەگەز</InputLabel>
                    <Select
                      value={genderFilter}
                      label="ڕەگەز"
                      onChange={e => { setGenderFilter(e.target.value as any); setHrPage(1); }}
                      sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif', direction: 'rtl' }}
                    >
                      <MenuItem value="ALL"    sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>هەمووی</MenuItem>
                      <MenuItem value="MALE"   sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>نێر</MenuItem>
                      <MenuItem value="FEMALE" sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>مێ</MenuItem>
                    </Select>
                  </FormControl>

                  {/* Category filter — پۆلێن */}
                  <FormControl size="small" sx={{ minWidth: 148 }}>
                    <InputLabel sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>پۆلێن</InputLabel>
                    <Select
                      value={categoryFilter}
                      label="پۆلێن"
                      onChange={e => { setCategoryFilter(e.target.value as any); setHrPage(1); }}
                      sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif', direction: 'rtl' }}
                    >
                      <MenuItem value="ALL"         sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>هەمووی</MenuItem>
                      <MenuItem value="MEDICAL"     sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>پزیشکی</MenuItem>
                      <MenuItem value="NON_MEDICAL" sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>ناپزیشکی</MenuItem>
                    </Select>
                  </FormControl>

                  {/* Active filter count badge */}
                  {(genderFilter !== 'ALL' || categoryFilter !== 'ALL') && (
                    <Chip
                      size="small"
                      label={`${filteredEmployees.length} / ${hrData?.employees?.length ?? 0}`}
                      color="primary"
                      variant="outlined"
                    />
                  )}
                </Box>

                {/* Right: export + refresh buttons */}
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Button variant="outlined" startIcon={<FileText size={16} />} onClick={exportHRPdf} disabled={loading || !hrData || filteredEmployees.length === 0}>{t('exportPdf')}</Button>
                  <Button variant="contained" startIcon={<Download size={16} />} onClick={exportHRExcel} disabled={loading || !hrData || filteredEmployees.length === 0}>{t('exportExcel')}</Button>
                  <Button variant="text" startIcon={<RefreshCw size={16} />} onClick={loadHR} disabled={loading}>{t('refresh')}</Button>
                </Box>
              </Box>

              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
              ) : filteredEmployees.length === 0 && hrData ? (
                <Box sx={{ py: 6, textAlign: 'center' }}>
                  <Typography color="text.secondary" sx={{ fontFamily: '"Vazirmatn","Noto Sans Arabic",sans-serif' }}>
                    هیچ کارمەندێک نەدۆزرایەوە بۆ فلتەری دیاریکراو
                  </Typography>
                </Box>
              ) : (
                <>
                  <TableContainer sx={{ overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 750 }}>
                      <TableHead>
                        <TableRow sx={{ bgcolor: 'action.hover' }}>
                          {[t('employeeId'), t('fullName'), t('jobTitle'), t('department'), t('status'), t('employmentType'), t('joiningDate')].map(h => (
                            <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {filteredEmployees.slice((hrPage - 1) * rptPageSize, hrPage * rptPageSize).map((e: any) => (
                          <TableRow key={e.id} hover>
                            <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{e.employeeId}</TableCell>
                            <TableCell sx={{ fontWeight: 600 }}>{e.fullName}</TableCell>
                            <TableCell>{e.jobTitle}</TableCell>
                            <TableCell>{e.department}</TableCell>
                            <TableCell><Chip label={e.status} size="small" color={statusColor(e.status)} /></TableCell>
                            <TableCell>{e.employmentType}</TableCell>
                            <TableCell>{new Date(e.joiningDate).toLocaleDateString()}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  {filteredEmployees.length > rptPageSize && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                      <Typography variant="caption" color="text.secondary">
                        {(hrPage - 1) * rptPageSize + 1}–{Math.min(hrPage * rptPageSize, filteredEmployees.length)} of {filteredEmployees.length}
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button size="small" disabled={hrPage === 1} onClick={() => setHrPage(p => p - 1)}>←</Button>
                        <Button size="small" disabled={hrPage * rptPageSize >= filteredEmployees.length} onClick={() => setHrPage(p => p + 1)}>→</Button>
                      </Box>
                    </Box>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* ─── PAYROLL REPORT TAB ─── */}
      {tab === 1 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <Card sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 4 }}>
            <CardContent sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
                <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Typography variant="h6" fontWeight={700}>{t('payrollReport')}</Typography>
                  <TextField select size="small" label={t('monthLabel')} value={month} onChange={e => setMonth(Number(e.target.value))} sx={{ width: 140 }}>
                    {MONTHS.map((m, i) => <MenuItem key={i} value={i+1}>{m}</MenuItem>)}
                  </TextField>
                  <TextField size="small" label={t('yearLabel')} type="number" value={year} onChange={e => setYear(Number(e.target.value))} sx={{ width: 100 }} />
                  <Button variant="outlined" size="small" onClick={loadPayroll} disabled={loading}>Go</Button>
                </Box>
                <Box sx={{ display: 'flex', gap: 1.5 }}>
                  <Button variant="outlined" startIcon={<FileText size={16} />} onClick={exportPayrollPdf} disabled={loading || !payrollData}>{t('exportPdf')}</Button>
                  <Button variant="contained" startIcon={<Download size={16} />} onClick={exportPayrollExcel} disabled={loading || !payrollData}>{t('exportExcel')}</Button>
                </Box>
              </Box>

              {payrollData?.summary && (
                <Grid container spacing={2} sx={{ mb: 3 }}>
                  {[
                    { label: t('grossPay'), value: `$${payrollData.summary.totalGross.toFixed(0)}`, color: '#2b7cee' },
                    { label: t('netPay'), value: `$${payrollData.summary.totalNet.toFixed(0)}`, color: '#10b981' },
                    { label: t('taxDeduction'), value: `$${payrollData.summary.totalTax.toFixed(0)}`, color: '#ef4444' },
                    { label: t('totalStaff'), value: payrollData.summary.count, color: '#8b5cf6' },
                  ].map(c => (
                    <Grid size={{ xs: 6, md: 3 }} key={c.label}>
                      <Box sx={{ p: 2, bgcolor: 'action.hover', borderRadius: 2, textAlign: 'center' }}>
                        <Typography variant="h5" fontWeight={800} sx={{ color: c.color }}>{c.value}</Typography>
                        <Typography variant="caption" color="text.secondary">{c.label}</Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              )}

              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
              ) : payrollData?.records?.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>
                  No payroll records for {MONTHS[month - 1]} {year}
                </Typography>
              ) : (
                <>
                  <TableContainer sx={{ overflowX: 'auto' }}>
                    <Table size="small" sx={{ minWidth: 850 }}>
                      <TableHead>
                        <TableRow sx={{ bgcolor: 'action.hover' }}>
                          {[t('fullName'), t('department'), t('baseSalary'), t('overtimePay'), t('grossPay'), t('taxDeduction'), t('insuranceDeduction'), t('netPay'), t('status')].map(h => (
                            <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {payrollData?.records?.slice((prPage - 1) * rptPageSize, prPage * rptPageSize).map((r: any, i: number) => (
                          <TableRow key={i} hover>
                            <TableCell sx={{ fontWeight: 600 }}>{r.fullName}</TableCell>
                            <TableCell>{r.department}</TableCell>
                            <TableCell>${r.baseSalary.toFixed(0)}</TableCell>
                            <TableCell>${r.overtimePay.toFixed(0)}</TableCell>
                            <TableCell sx={{ fontWeight: 600 }}>${r.grossPay.toFixed(0)}</TableCell>
                            <TableCell sx={{ color: 'error.main' }}>-${r.taxDeduction.toFixed(0)}</TableCell>
                            <TableCell sx={{ color: 'warning.main' }}>-${r.insuranceDeduction.toFixed(0)}</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: 'success.main' }}>${r.netPay.toFixed(0)}</TableCell>
                            <TableCell><Chip label={r.status} size="small" color={statusColor(r.status)} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                  {payrollData?.records?.length > rptPageSize && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 2, py: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
                      <Typography variant="caption" color="text.secondary">{(prPage - 1) * rptPageSize + 1}–{Math.min(prPage * rptPageSize, payrollData.records.length)} of {payrollData.records.length}</Typography>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button size="small" disabled={prPage === 1} onClick={() => setPrPage(p => p - 1)}>←</Button>
                        <Button size="small" disabled={prPage * rptPageSize >= payrollData.records.length} onClick={() => setPrPage(p => p + 1)}>→</Button>
                      </Box>
                    </Box>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}
    </Box>
  );
}
