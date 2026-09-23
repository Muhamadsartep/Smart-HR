import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Box, Typography, CircularProgress, MenuItem, FormControl, InputLabel, Select,
  ListSubheader, Divider,
} from '@mui/material';
import { FileText, Download, RefreshCw, BarChart3, Users, TrendingUp, Wallet, Receipt, Printer } from 'lucide-react';
import { reportsApi, departmentsApi } from '../services/api';
import { useLanguage } from '../contexts/LanguageContext';
import { PillButton, IconAction, Surface, EmptyState, StatCard, StatusPill } from '../components/ui';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

type ReportTypeOption = { value: number; label: string };
type ReportTypeGroup = { category: string; items: ReportTypeOption[] };

const REPORT_TYPE_GROUPS: ReportTypeGroup[] = [
  {
    category: 'دارایی و مووچە (Payroll & Finance)',
    items: [
      { value: 1, label: 'زۆرترین لێبڕین (Top Deductions)' },
      { value: 3, label: 'زۆرترین پاداشت (Highest Bonuses)' },
      { value: 4, label: 'بەرزترین مووچە (Highest Net Salaries)' },
      { value: 6, label: 'تێچووی مووچەی بەشەکان (Department Costs)' },
      { value: 10, label: 'ڕاپۆرتی گشتی مووچە (General Payroll Summary)' },
    ],
  },
  {
    category: 'کارمەندان و HR (Employees & HR)',
    items: [
      { value: 7, label: 'کارمەندە نوێیەکان (Newly Hired)' },
      { value: 8, label: 'کارمەندە ناچالاکەکان (Inactive/Terminated)' },
      { value: 9, label: 'ئاماری جۆری گرێبەست (Contract Types)' },
    ],
  },
  {
    category: 'دەوام و مۆڵەت (Attendance & Leaves)',
    items: [
      { value: 2, label: 'زۆرترین دواکەوتن (Top Late Arrivals)' },
      { value: 5, label: 'زۆرترین مۆڵەت (Most Leaves Taken)' },
    ],
  },
];

const ALL_REPORT_TYPES = REPORT_TYPE_GROUPS.flatMap(g => g.items);

const fmtIQD = (n: number) => `IQD ${Math.round(n || 0).toLocaleString('en-US')}`;
const fmtNum = (n: number) => Math.round(n || 0).toLocaleString('en-US');

const ReportChart = ({ data, type, isRTL }: { data: any[], type: number, isRTL: boolean }) => {
  if (!data || data.length === 0) return null;

  let xKey = 'employeeName';
  let yKey = '';
  let yName = '';
  let color = '#4F46E5';

  switch (type) {
    case 1: yKey = 'totalDeductions'; yName = 'کۆی لێبڕین (IQD)'; color = '#E11D48'; break;
    case 2: yKey = 'lateMinutes'; yName = 'دواکەوتن (خولەک)'; color = '#F59E0B'; break;
    case 3: yKey = 'bonuses'; yName = 'پاداشت (IQD)'; color = '#10B981'; break;
    case 4: yKey = 'netPay'; yName = 'مووچەی پوختە (IQD)'; color = '#3B82F6'; break;
    case 5: yKey = 'daysTaken'; yName = 'ڕۆژانی مۆڵەت'; color = '#8B5CF6'; break;
    case 6: xKey = 'department'; yKey = 'totalNet'; yName = 'پوختەی تێچوو (IQD)'; color = '#06B6D4'; break;
    case 9: xKey = 'contractType'; yKey = 'employeeCount'; yName = 'ژمارەی کارمەندان'; color = '#6366F1'; break;
    case 10: yKey = 'netPay'; yName = 'مووچەی پوختە (IQD)'; color = '#3B82F6'; break;
    default: return null;
  }

  return (
    <div className="h-[300px] w-full mb-8 print:hidden">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.slice(0, 20)} margin={{ top: 10, right: 30, left: 30, bottom: 20 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
          <XAxis 
            dataKey={xKey} 
            axisLine={false} 
            tickLine={false} 
            tick={{ fill: '#64748B', fontSize: 12 }} 
            dy={10} 
            reversed={isRTL}
          />
          <YAxis 
            axisLine={false} 
            tickLine={false} 
            tick={{ fill: '#64748B', fontSize: 12 }} 
            width={80}
            orientation={isRTL ? 'right' : 'left'}
            tickFormatter={(val) => {
              if (yName.includes('IQD')) return Math.round(val / 1000) + 'k';
              return val;
            }}
          />
          <Tooltip 
            cursor={{ fill: '#F1F5F9' }}
            contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontFamily: 'inherit' }}
          />
          <Bar dataKey={yKey} name={yName} fill={color} radius={[6, 6, 0, 0]} maxBarSize={50} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default function Reports() {
  const { isRTL } = useLanguage();
  
  const [reportType, setReportType] = useState(1);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [departmentId, setDepartmentId] = useState<string>('');
  
  const [data, setData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [headerImg, setHeaderImg] = useState<string | null>(null);
  const [footerImg, setFooterImg] = useState<string | null>(null);

  useEffect(() => {
    departmentsApi.getAll().then(setDepartments).catch(console.error);
    setHeaderImg(localStorage.getItem('shahd_hr_header'));
    setFooterImg(localStorage.getItem('shahd_hr_footer'));
  }, []);

  const yearOpts = useMemo(() => {
    const cy = new Date().getFullYear();
    return [cy - 2, cy - 1, cy, cy + 1];
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await reportsApi.getAdvancedReport({ type: reportType, month, year, departmentId: departmentId || undefined });
      setData(res.data || []);
      setSummary(res.summary || {});
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [reportType, month, year, departmentId]);

  useEffect(() => { loadReport(); }, [loadReport]);

  const currentReportLabel = ALL_REPORT_TYPES.find(r => r.value === reportType)?.label || 'ڕاپۆرت';

  const getColumns = () => {
    switch (reportType) {
      case 1: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'مووچەی بنەڕەتی', key: 'baseSalary', render: (v: any) => fmtIQD(v) },
        { label: 'لێبڕینەکان', key: 'otherDeductions', render: (v: any) => fmtIQD(v) },
        { label: 'سزای دواکەوتن', key: 'latePenalty', render: (v: any) => fmtIQD(v) },
        { label: 'کۆی لێبڕین', key: 'totalDeductions', render: (v: any) => <span className="text-rose-600 font-bold">{fmtIQD(v)}</span> }
      ];
      case 2: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'کۆی خولەکی دواکەوتن', key: 'lateMinutes', render: (v: any) => <span className="text-amber-600 font-bold">{v}</span> },
        { label: 'کۆی کاتژمێری دواکەوتن', key: 'lateHours', render: (v: any) => `${v} کاتژمێر` }
      ];
      case 3: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'مووچەی بنەڕەتی', key: 'baseSalary', render: (v: any) => fmtIQD(v) },
        { label: 'پاداشتەکان', key: 'bonuses', render: (v: any) => <span className="text-emerald-600 font-bold">{fmtIQD(v)}</span> },
        { label: 'پوختەی مووچە', key: 'netPay', render: (v: any) => <span className="font-medium text-slate-700 dark:text-slate-300">{fmtIQD(v)}</span> }
      ];
      case 4: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'کۆی گشتی', key: 'grossPay', render: (v: any) => fmtIQD(v) },
        { label: 'پوختەی مووچە', key: 'netPay', render: (v: any) => <span className="text-indigo-600 font-bold">{fmtIQD(v)}</span> }
      ];
      case 5: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'ڕۆژەکانی مۆڵەت', key: 'daysTaken', render: (v: any) => <span className="text-blue-600 font-bold">{v}</span> }
      ];
      case 6: return [
        { label: 'بەش', key: 'department' },
        { label: 'ژمارەی کارمەندان', key: 'employeeCount' },
        { label: 'تێچووی گشتی', key: 'totalGross', render: (v: any) => fmtIQD(v) },
        { label: 'پوختەی دەرچوو', key: 'totalNet', render: (v: any) => <span className="text-indigo-600 font-bold">{fmtIQD(v)}</span> }
      ];
      case 7: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'ناونیشانی کار', key: 'jobTitle' },
        { label: 'بەرواری دەستبەکاربوون', key: 'joiningDate', render: (v: any) => new Date(v).toLocaleDateString() }
      ];
      case 8: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'بارودۆخ', key: 'status', render: (v: any) => <StatusPill tone="danger">{v}</StatusPill> },
        { label: 'بەرواری دەستبەکاربوون', key: 'joiningDate', render: (v: any) => new Date(v).toLocaleDateString() }
      ];
      case 9: return [
        { label: 'جۆری گرێبەست', key: 'contractType' },
        { label: 'کۆی کارمەندان', key: 'employeeCount', render: (v: any) => <span className="font-bold">{v}</span> }
      ];
      case 10: return [
        { label: 'ناوی تەواو', key: 'employeeName' },
        { label: 'بەش', key: 'department' },
        { label: 'مووچەی بنەڕەتی', key: 'baseSalary', render: (v: any) => fmtIQD(v) },
        { label: 'پوختەی مووچە', key: 'netPay', render: (v: any) => <span className="text-emerald-700 font-bold">{fmtIQD(v)}</span> },
        { label: 'بارودۆخ', key: 'status', render: (v: any) => <StatusPill tone="success">{v}</StatusPill> }
      ];
      default: return [];
    }
  };

  const columns = getColumns();

  const exportToExcel = async () => {
    if (!data.length) return;
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    
    const exportData = data.map(row => {
      const exportRow: any = {};
      columns.forEach(col => {
        let val = row[col.key];
        if (col.key === 'joiningDate' && val) val = new Date(val).toLocaleDateString();
        exportRow[col.label] = val;
      });
      return exportRow;
    });

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(exportData), 'Report');
    XLSX.writeFile(wb, `Report_${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 4 } }}>
      {/* HEADER - STRICT FLEXBOX */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 print:hidden">
        <div className="flex flex-col gap-1">
          <Typography variant="h4" className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="text-indigo-600" size={28} />
            ڕاپۆرتەکان
          </Typography>
          <Typography variant="body2" className="text-slate-500 dark:text-slate-400">
            شیکاری داتا و دەرکردنی ڕاپۆرتەکانی مووچە و کارمەندان
          </Typography>
        </div>
        <div className="flex items-center gap-2 print:hidden">
          <IconAction title="نوێکردنەوە" onClick={loadReport} disabled={loading}>
            <RefreshCw size={16} />
          </IconAction>
          <PillButton onClick={() => window.print()} disabled={loading || !data.length}>
            <Printer size={16} /> چاپکردنی ڕاپۆرت
          </PillButton>
          <PillButton primary onClick={exportToExcel} disabled={loading || !data.length}>
            <Download size={16} /> Excel دەرکردنی
          </PillButton>
        </div>
      </div>

      {/* DYNAMIC CHART */}
      <ReportChart data={data} type={reportType} isRTL={isRTL} />

      <style>{`
        @media print {
          @page { margin: 10mm; }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          table { width: 100%; border-collapse: collapse; }
          tr { break-inside: avoid; page-break-inside: avoid; }
          thead { display: table-header-group; }
          tfoot { display: table-footer-group; }
        }
      `}</style>

      <Surface className="p-6 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl print:border-none print:shadow-none print:p-0">
        {/* FILTERS */}
        <div className="flex flex-col md:flex-row items-center gap-4 mb-6 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-700/50 print:hidden">
          <FormControl size="small" sx={{ minWidth: 280, flexGrow: 1 }}>
            <InputLabel>جۆری ڕاپۆرت</InputLabel>
            <Select
              value={reportType}
              label="جۆری ڕاپۆرت"
              onChange={e => setReportType(Number(e.target.value))}
              sx={{ borderRadius: '12px' }}
              MenuProps={{
                PaperProps: {
                  sx: { maxHeight: 440, borderRadius: '12px' },
                },
              }}
            >
              {REPORT_TYPE_GROUPS.flatMap((group, gi) => [
                ...(gi > 0
                  ? [<Divider key={`sep-${gi}`} sx={{ my: 0.5, borderColor: 'divider' }} />]
                  : []),
                <ListSubheader
                  key={`group-${gi}`}
                  disableSticky
                  sx={{
                    lineHeight: '36px',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    letterSpacing: '0.02em',
                    color: 'text.secondary',
                    bgcolor: (theme) =>
                      theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#F8FAFC',
                    pointerEvents: 'none',
                  }}
                >
                  {group.category}
                </ListSubheader>,
                ...group.items.map(opt => (
                  <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
                )),
              ])}
            </Select>
          </FormControl>
          
          <div className="flex gap-3">
            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel>بەش</InputLabel>
              <Select value={departmentId} label="بەش" onChange={e => setDepartmentId(e.target.value)} sx={{ borderRadius: '12px' }}>
                <MenuItem value="">هەموو بەشەکان</MenuItem>
                {departments.map((d: any) => <MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 120 }}>
              <InputLabel>مانگ</InputLabel>
              <Select value={month} label="مانگ" onChange={e => setMonth(Number(e.target.value))} sx={{ borderRadius: '12px' }}>
                {MONTHS.map((m, i) => <MenuItem key={i} value={i + 1}>{m}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 100 }}>
              <InputLabel>ساڵ</InputLabel>
              <Select value={year} label="ساڵ" onChange={e => setYear(Number(e.target.value))} sx={{ borderRadius: '12px' }}>
                {yearOpts.map(y => <MenuItem key={y} value={y}>{y}</MenuItem>)}
              </Select>
            </FormControl>
          </div>
        </div>

        {/* TABLE */}
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress /></Box>
        ) : !data.length ? (
          <EmptyState
            icon={<FileText size={28} />}
            title="هیچ داتایەک نەدۆزرایەوە"
            description="بۆ ئەم مانگ و ساڵە هیچ زانیارییەک بەردەست نییە"
          />
        ) : (
          <div className="overflow-x-auto -mx-6 px-6">
            <table className="table-premium w-full text-sm">
              <thead>
                <tr className="hidden print:table-row">
                  <th colSpan={columns.length} className="pb-6 font-normal text-center border-none">
                    {headerImg && <img src={headerImg} alt="Header" className="w-full object-contain mb-4" style={{ maxHeight: '140px' }} />}
                    <h2 className="text-2xl font-bold text-black border-b-2 border-black pb-2 inline-block">
                      {currentReportLabel}
                    </h2>
                    <div className="text-sm font-medium mt-2 text-black">
                      بەروار: {new Date().toLocaleDateString()} &nbsp;|&nbsp; {MONTHS[month - 1]} {year}
                    </div>
                  </th>
                </tr>
                <tr>
                  {columns.map(col => (
                    <th key={col.key} className={`py-3 px-4 uppercase tracking-wider text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50 dark:bg-slate-800/50 ${isRTL ? 'text-right' : 'text-left'}`}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {data.map((row, i) => (
                  <tr key={i} className="hover:bg-slate-50 dark:bg-slate-900/50 dark:hover:bg-slate-800/50 transition-colors print:break-inside-avoid">
                    {columns.map(col => (
                      <td key={col.key} className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {col.render ? col.render(row[col.key]) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="hidden print:table-footer-group">
                <tr>
                  <td colSpan={columns.length} className="pt-6 border-none">
                    {footerImg && <img src={footerImg} alt="Footer" className="w-full object-contain" style={{ maxHeight: '120px' }} />}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Surface>
    </Box>
  );
}
