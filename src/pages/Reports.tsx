import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, Tabs, Tab, Chip, CircularProgress, MenuItem, FormControl, InputLabel, Select,
} from '@mui/material';
import { BarChart3, FileText, Download, RefreshCw, Users, UserCheck, Sun, Briefcase, Wallet, TrendingUp, Receipt, Hash, ChevronLeft, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';
import { reportsApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { embedArabicFont, ARABIC_FONT, makeDidDrawPage, getHeaderFooter } from '../utils/pdfUtils';
import { PageHeader, PillButton, IconAction, StatCard, StatusPill, EmptyState, Surface } from '../components/ui';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

/* ── IQD currency formatter (no decimals, comma thousands) ─────────────── */
const fmtIQD = (n: number) =>
  `IQD ${Math.round(n || 0).toLocaleString('en-US')}`;
const fmtNum = (n: number) => Math.round(n || 0).toLocaleString('en-US');

export default function Reports() {
  const { t, isRTL } = useLanguage();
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

  const [genderFilter,   setGenderFilter]   = useState<'ALL' | 'MALE' | 'FEMALE'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'MEDICAL' | 'NON_MEDICAL'>('ALL');

  const MEDICAL_DEPT_KEYWORDS = [
    'medical','doctor','physician','surgery','clinic','cardio','neuro','ortho','pediatric',
    'gynaecol','obstetric','radiol','pathol','laborator','pharmacy','pharmacist','anaesthes',
    'anesthes','icu','emergency','nursing','nurse','midwif','dental','ophthalm','dermatol',
    'psychiatr','oncol','nephrol','urol','gastro','pulmon','endocrin','rheumatol',
    'پزیشک','نەشتەرگەری',
  ];
  const isMedicalDept = (d: string) => MEDICAL_DEPT_KEYWORDS.some(k => (d||'').toLowerCase().includes(k));

  const filteredEmployees = useMemo(() => {
    if (!hrData?.employees) return [];
    return hrData.employees.filter((e: any) => {
      if (genderFilter !== 'ALL') {
        const g = (e.gender ?? '').toUpperCase();
        if (g !== genderFilter) return false;
      }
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

  // Auto-fetch when tab changes OR month/year changes (loadPayroll changes ref)
  useEffect(() => { if (tab === 0) loadHR(); else loadPayroll(); }, [tab, loadHR, loadPayroll]);

  /* ── PDF / Excel exports (use IQD) ── */
  const exportHRPdf = async () => {
    if (!hrData) return;
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF({ orientation: 'landscape' });
    const pw = doc.internal.pageSize.getWidth();
    const fontOk = await embedArabicFont(doc);
    const fontName = fontOk ? ARABIC_FONT : 'helvetica';
    const imgs = getHeaderFooter();
    const headerH = imgs.header ? 22 : 0; const footerH = imgs.footer ? 18 : 0;
    const titleY = headerH + 10;
    doc.setFont(fontName, 'normal');
    doc.setFontSize(16);
    doc.text('ڕاپۆرتی HR — High Q Hospitals', pw - 14, titleY, { align: 'right' });
    doc.setFontSize(9);
    doc.text(`بەروار: ${new Date().toLocaleDateString()}  |  کۆی کارمەندان: ${filteredEmployees.length}`, pw - 14, titleY + 8, { align: 'right' });

    const hrHead = ['جۆری دامەزراندن', 'بارودۆخ', 'بەش', 'ناونیشانی کار', 'ناوی تەواو', 'CODE'];
    const hrBody = filteredEmployees.map((e: any) => [e.employmentType, e.status, e.department, e.jobTitle, e.fullName, e.employeeId]);
    autoTable(doc, {
      startY: Math.max(imgs.header ? 45 : 28, titleY + 14),
      head: [hrHead], body: hrBody,
      styles: { fontSize: 8, cellPadding: 3, halign: 'right', font: fontName, fontStyle: 'normal' },
      headStyles: { fillColor: [43, 124, 238], textColor: 255, fontStyle: 'bold', halign: 'right', font: fontName },
      alternateRowStyles: { fillColor: [245, 248, 255] },
      margin: { bottom: footerH + 4 },
      didDrawPage: makeDidDrawPage(doc, imgs),
    });
    doc.save(`HR_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const exportHRExcel = async () => {
    if (!hrData) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filteredEmployees), 'Employees');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hrData.departments), 'Departments');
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
    const headerH = imgs.header ? 22 : 0; const footerH = imgs.footer ? 18 : 0;
    const titleY = headerH + 10;
    const s = payrollData.summary;
    doc.setFont(fontName, 'normal');
    doc.setFontSize(16);
    doc.text(`ڕاپۆرتی مووچە — ${MONTHS[payrollData.month - 1]} ${payrollData.year}`, pw - 14, titleY, { align: 'right' });
    doc.setFontSize(9);
    doc.text(
      `کۆی گشتی: ${fmtIQD(s.totalGross)}  |  پوختەی مووچە: ${fmtIQD(s.totalNet)}  |  کارمەندان: ${s.count}`,
      pw - 14, titleY + 8, { align: 'right' }
    );
    autoTable(doc, {
      startY: titleY + 14,
      head: [['ناوی تەواو','بەش','مووچەی بنەڕەتی','کاتی زیادە','کۆی گشتی','باج','بیمە','پوختەی مووچە','بارودۆخ']],
      body: payrollData.records.map((r: any) => [
        r.fullName, r.department,
        fmtIQD(r.baseSalary), fmtIQD(r.overtimePay), fmtIQD(r.grossPay),
        fmtIQD(r.taxDeduction), fmtIQD(r.insuranceDeduction), fmtIQD(r.netPay),
        r.status,
      ]),
      styles: { fontSize: 8, cellPadding: 3, halign: 'right', font: fontName },
      headStyles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: 'bold', halign: 'right', font: fontName },
      alternateRowStyles: { fillColor: [240, 255, 248] },
      foot: [[`کۆی گشتی (${s.count} تۆمار)`, '', '', '', fmtIQD(s.totalGross), fmtIQD(s.totalTax), fmtIQD(s.totalInsurance), fmtIQD(s.totalNet), '']],
      footStyles: { fillColor: [220, 252, 231], fontStyle: 'bold', halign: 'right', font: fontName },
      margin: { bottom: footerH + 4 },
      didDrawPage: makeDidDrawPage(doc, imgs),
    });
    doc.save(`Payroll_Report_${MONTHS[payrollData.month - 1]}_${payrollData.year}.pdf`);
  };

  const exportPayrollExcel = async () => {
    if (!payrollData) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payrollData.records), 'Payroll');
    XLSX.writeFile(wb, `Payroll_Report_${MONTHS[payrollData.month-1]}_${payrollData.year}.xlsx`);
  };

  const statusTone = (s: string): 'success'|'warning'|'danger'|'neutral' => {
    if (s === 'ACTIVE' || s === 'PROCESSED') return 'success';
    if (s === 'ON_LEAVE' || s === 'READY')   return 'warning';
    if (s === 'SUSPENDED')                   return 'danger';
    return 'neutral';
  };

  /* ── Year list (current, ±2) ── */
  const yearOpts = useMemo(() => {
    const cy = new Date().getFullYear();
    return [cy - 2, cy - 1, cy, cy + 1];
  }, []);

  const currentLoad = tab === 0 ? loadHR : loadPayroll;

  return (
    <Box>
      <PageHeader
        eyebrow={t('reports')}
        title={t('reports')}
        subtitle={'Export HR and Payroll data as PDF or Excel — IQD currency'}
        actions={
          <>
            <IconAction title={t('refresh')} onClick={() => currentLoad()}>
              <RefreshCw size={16} />
            </IconAction>
            <PillButton onClick={tab === 0 ? exportHRPdf : exportPayrollPdf}
              disabled={loading || (tab === 0 ? !hrData : !payrollData)}>
              <FileText size={16} /> {t('exportPdf')}
            </PillButton>
            <PillButton primary onClick={tab === 0 ? exportHRExcel : exportPayrollExcel}
              disabled={loading || (tab === 0 ? !hrData : !payrollData)}>
              <Download size={16} /> {t('exportExcel')}
            </PillButton>
          </>
        }
      />

      {/* Tabs strip */}
      <div className="surface px-4 py-1 mb-6 inline-flex">
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          sx={{
            minHeight: 44,
            '& .MuiTab-root': {
              textTransform: 'none', fontWeight: 600, fontSize: '0.875rem',
              minHeight: 44, px: 2.5, color: '#64748B',
              '&.Mui-selected': { color: '#0F172A' },
            },
            '& .MuiTabs-indicator': { backgroundColor: '#0F172A', height: 3, borderRadius: 999 },
          }}
        >
          <Tab icon={<Users size={16} />} iconPosition="start" label={t('hrReport')} />
          <Tab icon={<Wallet size={16} />} iconPosition="start" label={t('payrollReport')} />
        </Tabs>
      </div>

      {/* ─── HR REPORT ─── */}
      {tab === 0 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          {hrData?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <StatCard icon={<Users size={18} />} label={t('totalStaff')} value={fmtNum(hrData.summary.total)} accent="indigo" />
              <StatCard icon={<UserCheck size={18} />} label={t('active')} value={fmtNum(hrData.summary.active)} accent="emerald" />
              <StatCard icon={<Sun size={18} />} label={t('onLeave')} value={fmtNum(hrData.summary.onLeave)} accent="amber" />
              <StatCard icon={<Briefcase size={18} />} label={t('fullTime')} value={fmtNum(hrData.summary.fullTime)} accent="blue" />
            </div>
          )}

          <Surface className="p-6">
            {/* Toolbar */}
            <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
              <div className="flex items-center gap-3 flex-wrap">
                <h3 className="section-title">{t('staffDirectory')}</h3>
                <FormControl size="small" sx={{ minWidth: 130 }}>
                  <InputLabel>ڕەگەز</InputLabel>
                  <Select value={genderFilter} label="ڕەگەز"
                    onChange={e => { setGenderFilter(e.target.value as any); setHrPage(1); }}
                    sx={{ borderRadius: '999px', '& .MuiOutlinedInput-notchedOutline': { borderRadius: '999px' } }}>
                    <MenuItem value="ALL">هەمووی</MenuItem>
                    <MenuItem value="MALE">نێر</MenuItem>
                    <MenuItem value="FEMALE">مێ</MenuItem>
                  </Select>
                </FormControl>
                <FormControl size="small" sx={{ minWidth: 150 }}>
                  <InputLabel>پۆلێن</InputLabel>
                  <Select value={categoryFilter} label="پۆلێن"
                    onChange={e => { setCategoryFilter(e.target.value as any); setHrPage(1); }}
                    sx={{ borderRadius: '999px', '& .MuiOutlinedInput-notchedOutline': { borderRadius: '999px' } }}>
                    <MenuItem value="ALL">هەمووی</MenuItem>
                    <MenuItem value="MEDICAL">پزیشکی</MenuItem>
                    <MenuItem value="NON_MEDICAL">ناپزیشکی</MenuItem>
                  </Select>
                </FormControl>
                {(genderFilter !== 'ALL' || categoryFilter !== 'ALL') && (
                  <Chip size="small" label={`${filteredEmployees.length} / ${hrData?.employees?.length ?? 0}`} color="primary" variant="outlined" />
                )}
              </div>
            </div>

            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
            ) : filteredEmployees.length === 0 && hrData ? (
              <EmptyState
                icon={<Users size={28} />}
                title="هیچ کارمەندێک نەدۆزرایەوە"
                description="فلتەرەکە بگۆڕە یان دووبارە بارکردنەوە بکە"
              />
            ) : (
              <>
                <div className="overflow-x-auto -mx-6 px-6">
                  <table className="table-premium" style={{ minWidth: 760 }}>
                    <thead>
                      <tr>
                        {[t('employeeId'), t('fullName'), t('jobTitle'), t('department'), t('status'), t('employmentType'), t('joiningDate')].map(h => (
                          <th key={h} className={isRTL ? 'text-right' : 'text-left'}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEmployees.slice((hrPage - 1) * rptPageSize, hrPage * rptPageSize).map((e: any) => (
                        <tr key={e.id}>
                          <td className="font-mono text-xs text-slate-500">{e.employeeId}</td>
                          <td className="font-semibold">{e.fullName}</td>
                          <td>{e.jobTitle}</td>
                          <td>{e.department}</td>
                          <td><StatusPill tone={statusTone(e.status)}>{e.status}</StatusPill></td>
                          <td>{e.employmentType}</td>
                          <td>{new Date(e.joiningDate).toLocaleDateString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredEmployees.length > rptPageSize && (
                  <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-100 dark:border-white/5">
                    <span className="text-xs text-slate-500 tabular">
                      {(hrPage - 1) * rptPageSize + 1}–{Math.min(hrPage * rptPageSize, filteredEmployees.length)} of {filteredEmployees.length}
                    </span>
                    <div className="flex gap-2">
                      <IconAction title="Previous" onClick={() => setHrPage(p => p - 1)} disabled={hrPage === 1}>
                        {isRTL ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                      </IconAction>
                      <IconAction title="Next" onClick={() => setHrPage(p => p + 1)} disabled={hrPage * rptPageSize >= filteredEmployees.length}>
                        {isRTL ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                      </IconAction>
                    </div>
                  </div>
                )}
              </>
            )}
          </Surface>
        </motion.div>
      )}

      {/* ─── PAYROLL REPORT ─── */}
      {tab === 1 && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          {/* Period picker — top right */}
          <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-slate-400" />
              <span className="section-eyebrow">{t('payrollReport')}</span>
              <span className="section-title ms-2">{MONTHS[month - 1]} {year}</span>
            </div>
            <div className="flex items-center gap-2">
              <FormControl size="small" sx={{ minWidth: 140 }}>
                <InputLabel>{t('monthLabel')}</InputLabel>
                <Select value={month} label={t('monthLabel')} onChange={e => setMonth(Number(e.target.value))}
                  sx={{ borderRadius: '999px', '& .MuiOutlinedInput-notchedOutline': { borderRadius: '999px' } }}>
                  {MONTHS.map((m, i) => <MenuItem key={i} value={i + 1}>{m}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 110 }}>
                <InputLabel>{t('yearLabel')}</InputLabel>
                <Select value={year} label={t('yearLabel')} onChange={e => setYear(Number(e.target.value))}
                  sx={{ borderRadius: '999px', '& .MuiOutlinedInput-notchedOutline': { borderRadius: '999px' } }}>
                  {yearOpts.map(y => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                </Select>
              </FormControl>
            </div>
          </div>

          {/* Summary stats — IQD */}
          {payrollData?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <StatCard icon={<TrendingUp size={18} />} label={t('grossPay')} value={fmtIQD(payrollData.summary.totalGross)} accent="indigo" />
              <StatCard icon={<Wallet size={18} />} label={t('netPay')} value={fmtIQD(payrollData.summary.totalNet)} accent="emerald" />
              <StatCard icon={<Receipt size={18} />} label={t('taxDeduction')} value={fmtIQD(payrollData.summary.totalTax)} accent="rose" />
              <StatCard icon={<Hash size={18} />} label={t('totalStaff')} value={fmtNum(payrollData.summary.count)} accent="blue" />
            </div>
          )}

          <Surface className="p-6">
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
            ) : !payrollData?.records?.length ? (
              <EmptyState
                icon={<Wallet size={28} />}
                title={`No payroll records for ${MONTHS[month - 1]} ${year}`}
                description="Try a different month/year, or generate payroll first."
              />
            ) : (
              <>
                <div className="overflow-x-auto -mx-6 px-6">
                  <table className="table-premium" style={{ minWidth: 880 }}>
                    <thead>
                      <tr>
                        {[t('fullName'), t('department'), t('baseSalary'), t('overtimePay'), t('grossPay'), t('taxDeduction'), t('insuranceDeduction'), t('netPay'), t('status')].map(h => (
                          <th key={h} className={isRTL ? 'text-right' : 'text-left'}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {payrollData.records.slice((prPage - 1) * rptPageSize, prPage * rptPageSize).map((r: any, i: number) => (
                        <tr key={i}>
                          <td className="font-semibold">{r.fullName}</td>
                          <td>{r.department}</td>
                          <td dir="ltr" style={{ unicodeBidi: 'isolate' }}>{fmtIQD(r.baseSalary)}</td>
                          <td dir="ltr" style={{ unicodeBidi: 'isolate' }}>{fmtIQD(r.overtimePay)}</td>
                          <td className="font-semibold" dir="ltr" style={{ unicodeBidi: 'isolate' }}>{fmtIQD(r.grossPay)}</td>
                          <td className="text-rose-600" dir="ltr" style={{ unicodeBidi: 'isolate' }}>−{fmtIQD(r.taxDeduction)}</td>
                          <td className="text-amber-600" dir="ltr" style={{ unicodeBidi: 'isolate' }}>−{fmtIQD(r.insuranceDeduction)}</td>
                          <td>
                            <span dir="ltr" style={{ unicodeBidi: 'isolate' }}
                              className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold tabular text-[13px]">
                              {fmtIQD(r.netPay)}
                            </span>
                          </td>
                          <td><StatusPill tone={statusTone(r.status)}>{r.status}</StatusPill></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {payrollData.records.length > rptPageSize && (
                  <div className="flex items-center justify-between pt-4 mt-2 border-t border-slate-100 dark:border-white/5">
                    <span className="text-xs text-slate-500 tabular">
                      {(prPage - 1) * rptPageSize + 1}–{Math.min(prPage * rptPageSize, payrollData.records.length)} of {payrollData.records.length}
                    </span>
                    <div className="flex gap-2">
                      <IconAction title="Previous" onClick={() => setPrPage(p => p - 1)} disabled={prPage === 1}>
                        {isRTL ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                      </IconAction>
                      <IconAction title="Next" onClick={() => setPrPage(p => p + 1)} disabled={prPage * rptPageSize >= payrollData.records.length}>
                        {isRTL ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                      </IconAction>
                    </div>
                  </div>
                )}
              </>
            )}
          </Surface>
        </motion.div>
      )}
    </Box>
  );
}
