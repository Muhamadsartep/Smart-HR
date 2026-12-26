import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, Printer, RotateCcw, Building2,
  ArrowUpDown, ArrowUp, ArrowDown, AlertTriangle,
  Fingerprint, Timer, Loader2, Calendar,
} from 'lucide-react';
import { Tooltip, Alert, Snackbar } from '@mui/material';
import { useAuth } from '../contexts/AuthContext';
import { attendanceApi, departmentsApi } from '../services/api';
import { isPresentStatus, isLateStatus, penaltyMinutes } from '../utils/attendanceStatus';

const KU_MONTHS = ['کانوونی دووەم','شوبات','ئازار','نیسان','ئایار','حوزەیران','تەممووز','ئاب','ئەیلوول','تشرینی یەکەم','تشرینی دووەم','کانوونی یەکەم'];
const KU_DAYS   = ['یەکشەممە','دووشەممە','سێشەممە','چوارشەممە','پێنجشەممە','هەینی','شەممە'];

const fmtBaghdadDate = (isoStr: string) => {
  const d = new Date(new Date(isoStr).toLocaleString('en-US', { timeZone: 'Asia/Baghdad' }));
  return `${KU_DAYS[d.getDay()]} ${d.getDate()} ${KU_MONTHS[d.getMonth()]}`;
};

const fmtBaghdadTime = (isoStr: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(isoStr));

const MAX_REALISTIC_HOURS = 24;

function formatHours(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined || raw === '') return '—';
  const total = parseFloat(String(raw));
  if (!isFinite(total) || isNaN(total) || total > MAX_REALISTIC_HOURS) return '—';
  const clamped = Math.min(Math.max(total, 0), MAX_REALISTIC_HOURS);
  const h = Math.floor(clamped);
  const m = Math.round((clamped - h) * 60);
  return `${h}کژ ${m}خ`;
}

function getPageNumbers(current: number, total: number): Array<number | '...'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, '...', total];
  if (current >= total - 3) return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '...', current - 1, current, current + 1, '...', total];
}

type StatusTab = 'ALL' | 'PRESENT' | 'ABSENT' | 'LATE' | 'ON_LEAVE';

const AUTO_CHECKOUT_NOTE = 'Auto-checkout applied based on shift schedule';

function getStatusPillMeta(
  status: string,
  lateMinutes = 0,
  notes?: string | null,
): { label: string; dot: string; wrap: string } {
  const isAutoCheckout = typeof notes === 'string' && notes.includes(AUTO_CHECKOUT_NOTE);
  if (isAutoCheckout) {
    return {
      label: 'بەسمەی کۆتایی نەکردووە',
      dot: 'bg-amber-500',
      wrap: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    };
  }
  switch (status) {
    case 'ABSENT':
      return {
        label: 'نەهاتوو',
        dot: 'bg-rose-500',
        wrap: 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
      };
    case 'ON_LEAVE':
      return {
        label: 'لە مۆڵەتدا',
        dot: 'bg-violet-500',
        wrap: 'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
      };
    case 'DAY_OFF':
      return {
        label: 'ڕۆژی پشوو',
        dot: 'bg-slate-400',
        wrap: 'bg-slate-100 text-slate-600 border-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
    case 'OVERTIME':
      return {
        label: 'کاری زیادە',
        dot: 'bg-violet-500',
        wrap: 'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
      };
    case 'LATE':
      return {
        label: lateMinutes > 0 ? `درەنگکەوتوو (${lateMinutes}خ)` : 'درەنگکەوتوو',
        dot: 'bg-amber-500',
        wrap: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
      };
    case 'EARLY_LEAVE':
      return {
        label: 'زوو ڕۆیشتووە',
        dot: 'bg-amber-500',
        wrap: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
      };
    case 'LATE_AND_EARLY_LEAVE':
      return {
        label: 'درەنگ · زووڕۆیشتن',
        dot: 'bg-amber-500',
        wrap: 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
      };
    case 'EARLY':
      return {
        label: 'زوو هاتووە',
        dot: 'bg-emerald-500',
        wrap: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
      };
    case 'COMPLETED':
      return {
        label: 'هاتوو',
        dot: 'bg-emerald-500',
        wrap: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
      };
    case 'ON_TIME':
    case 'PRESENT':
    default:
      return {
        label: 'هاتوو',
        dot: 'bg-emerald-500',
        wrap: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
      };
  }
}

export default function Attendance() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDeptHead =
    user?.role === 'DEPT_HEAD' ||
    (user?.roleName || '').toUpperCase() === 'DEPARTMENT_HEAD' ||
    (user?.roleName || '').toUpperCase() === 'DEPT_HEAD';
  const isHrManager =
    user?.isTenantAdmin ||
    user?.isPlatformAdmin ||
    (user?.roleName || '').toUpperCase() === 'HR_MANAGER';
  const tableRef = useRef<HTMLDivElement>(null);

  const [attendanceData, setAttendanceData] = useState<any[]>([]);
  const [departments, setDepartments]       = useState<any[]>([]);
  const [loading, setLoading]               = useState(true);

  const todayBaghdad = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
  const [startDate,    setStartDate]    = useState(() => todayBaghdad());
  const [endDate,      setEndDate]      = useState(() => todayBaghdad());
  const [departmentId, setDepartmentId] = useState(() => (isDeptHead && user?.departmentId) ? user.departmentId : '');
  const [statusTab,    setStatusTab]    = useState<StatusTab>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'BIOMETRIC' | 'MANUAL'>('ALL');
  const [searchTerm,   setSearchTerm]   = useState('');

  useEffect(() => {
    if (isDeptHead && user?.departmentId) setDepartmentId(user.departmentId);
  }, [isDeptHead, user?.departmentId]);

  const [attPage, setAttPage] = useState(1);
  const attPageSize = 15;

  type SortKey = 'employee' | 'checkIn' | 'checkOut' | 'date' | 'status';
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };
  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown size={12} className="text-slate-400/80 print:hidden" />;
    return sortDir === 'asc'
      ? <ArrowUp size={12} className="text-[#0d6e4f] dark:text-emerald-400 print:hidden" />
      : <ArrowDown size={12} className="text-[#0d6e4f] dark:text-emerald-400 print:hidden" />;
  };

  const [snackbar, setSnackbar] = useState<{
    open: boolean; message: string; severity: 'success' | 'error' | 'info' | 'warning';
  }>({ open: false, message: '', severity: 'success' });

  useEffect(() => {
    departmentsApi.getAll()
      .then((depts) => setDepartments(Array.isArray(depts) ? depts : []))
      .catch(() => {});
  }, []);

  // Fetch all records for the selected date/department/source so tab counts stay accurate
  const loadData = async () => {
    try {
      setLoading(true);
      setAttPage(1);

      const params: {
        startDate?: string;
        endDate?: string;
        department?: string;
        source?: string;
      } = {};
      if (startDate)               params.startDate  = startDate;
      if (endDate)                 params.endDate    = endDate;
      if (departmentId)            params.department = departmentId;
      if (sourceFilter !== 'ALL')  params.source     = sourceFilter;

      const records = await attendanceApi.getAll(params);
      setAttendanceData(Array.isArray(records) ? records : []);
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'هەڵە لە بارکردنی ئامادەبوون', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, departmentId, sourceFilter]);

  const handleApproveEarlyLeave = async (id: string) => {
    try {
      await attendanceApi.approveEarlyLeave(id);
      setSnackbar({ open: true, message: 'زوو ڕۆیشتن پەسەند کرا و گۆڕدرا بۆ مۆڵەت', severity: 'success' });
      loadData();
    } catch (err: any) {
      setSnackbar({ open: true, message: err.message || 'پەسەندکردن سەرکەوتوو نەبوو', severity: 'error' });
    }
  };

  // Search-filtered base set for accurate tab counters
  const searchedData = useMemo(() => {
    if (!searchTerm.trim()) return attendanceData;
    const q = searchTerm.trim().toLowerCase();
    return attendanceData.filter(row => {
      const name = `${row.employee?.firstName || ''} ${row.employee?.lastName || ''}`.toLowerCase();
      const code = String(row.employee?.employeeId || '').toLowerCase();
      const job  = String(row.employee?.jobTitle || '').toLowerCase();
      const dept = String(row.employee?.department?.name || '').toLowerCase();
      return name.includes(q) || code.includes(q) || job.includes(q) || dept.includes(q);
    });
  }, [attendanceData, searchTerm]);

  const tabCounts = useMemo(() => ({
    ALL:      searchedData.length,
    PRESENT:  searchedData.filter(r => isPresentStatus(r.status)).length,
    ABSENT:   searchedData.filter(r => r.status === 'ABSENT').length,
    LATE:     searchedData.filter(r => isLateStatus(r.status)).length,
    ON_LEAVE: searchedData.filter(r => r.status === 'ON_LEAVE' || r.status === 'DAY_OFF').length,
  }), [searchedData]);

  const filteredData = useMemo(() => {
    let data = searchedData;
    if (statusTab === 'PRESENT')       data = data.filter(r => isPresentStatus(r.status));
    else if (statusTab === 'ABSENT')   data = data.filter(r => r.status === 'ABSENT');
    else if (statusTab === 'LATE')     data = data.filter(r => isLateStatus(r.status));
    else if (statusTab === 'ON_LEAVE') data = data.filter(r => r.status === 'ON_LEAVE' || r.status === 'DAY_OFF');

    if (sortKey) {
      data = [...data].sort((a, b) => {
        let aVal: any, bVal: any;
        if (sortKey === 'employee') {
          aVal = `${a.employee?.firstName || ''} ${a.employee?.lastName || ''}`;
          bVal = `${b.employee?.firstName || ''} ${b.employee?.lastName || ''}`;
        } else if (sortKey === 'checkIn') {
          aVal = a.checkIn ? new Date(a.checkIn).getTime() : 0;
          bVal = b.checkIn ? new Date(b.checkIn).getTime() : 0;
        } else if (sortKey === 'checkOut') {
          aVal = a.checkOut ? new Date(a.checkOut).getTime() : 0;
          bVal = b.checkOut ? new Date(b.checkOut).getTime() : 0;
        } else if (sortKey === 'date') {
          aVal = new Date(a.date).getTime();
          bVal = new Date(b.date).getTime();
        } else if (sortKey === 'status') {
          aVal = a.status || '';
          bVal = b.status || '';
        }
        if (aVal < bVal) return sortDir === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortDir === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return data;
  }, [searchedData, statusTab, sortKey, sortDir]);

  const handleReset = () => {
    setStartDate('');
    setEndDate('');
    setDepartmentId(isDeptHead && user?.departmentId ? user.departmentId : '');
    setStatusTab('ALL');
    setSourceFilter('ALL');
    setSearchTerm('');
    setSortKey(null);
    setAttPage(1);
  };

  const hasActiveFilters = Boolean(
    startDate ||
    endDate ||
    (!isDeptHead && departmentId) ||
    statusTab !== 'ALL' ||
    sourceFilter !== 'ALL' ||
    searchTerm.trim(),
  );

  const handlePrintIframe = () => {
    if (!tableRef.current) return;
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) return;

    doc.write(`
      <html dir="rtl" lang="ku">
        <head>
          <title>ڕاپۆرتی کات و ئامادەبوون</title>
          <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700&display=swap" rel="stylesheet">
          <style>
            @page { size: landscape; margin: 10mm; }
            body { direction: rtl; font-family: 'Vazirmatn', sans-serif; margin: 0; padding: 20px; }
            table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 6px; text-align: right; }
            th { background-color: #f1f5f9; font-weight: bold; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            .hidden { display: none !important; }
            h2 { font-size: 20px; font-weight: bold; margin-bottom: 4px; text-align: center; }
            p { font-size: 12px; color: #64748b; margin-top: 0; margin-bottom: 16px; text-align: center; }
          </style>
        </head>
        <body>
          ${tableRef.current.innerHTML}
        </body>
      </html>
    `);
    doc.close();

    iframe.contentWindow?.focus();
    setTimeout(() => {
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 500);
    }, 250);
  };

  const totalPages = Math.max(1, Math.ceil(filteredData.length / attPageSize));
  const safePage = Math.min(attPage, totalPages);
  const pagedRows = filteredData.slice((safePage - 1) * attPageSize, safePage * attPageSize);
  const pageNumbers = useMemo(() => getPageNumbers(safePage, totalPages), [safePage, totalPages]);

  const STATUS_TABS: Array<{ key: StatusTab; label: string; count: number }> = [
    { key: 'ALL',      label: 'هەمووی',      count: tabCounts.ALL },
    { key: 'PRESENT',  label: 'هاتوو',       count: tabCounts.PRESENT },
    { key: 'ABSENT',   label: 'نەهاتوو',     count: tabCounts.ABSENT },
    { key: 'LATE',     label: 'درەنگکەوتوو', count: tabCounts.LATE },
    { key: 'ON_LEAVE', label: 'لە مۆڵەتدا',  count: tabCounts.ON_LEAVE },
  ];

  const flatControl =
    'h-9 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-[#0d6e4f] dark:focus:border-emerald-500 transition-colors';

  const cellBase =
    'px-4 py-3 align-middle bg-white dark:bg-slate-900 border-y border-slate-200/60 dark:border-slate-800 group-hover:border-emerald-200 dark:group-hover:border-emerald-800/70 transition-colors print:border print:border-slate-300 print:px-2 print:py-1.5 print:rounded-none';

  return (
    <div dir="rtl" className="min-h-[calc(100vh-4rem)] bg-[#f4f8f6] dark:bg-slate-950">
      <Snackbar open={snackbar.open} autoHideDuration={5000} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>
        <Alert severity={snackbar.severity} onClose={() => setSnackbar(s => ({ ...s, open: false }))}>{snackbar.message}</Alert>
      </Snackbar>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {/* ── Breadcrumb Header ─────────────────────────────────────────── */}
        <header className="print:hidden flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-lg sm:text-xl tracking-tight min-w-0">
            <button
              type="button"
              onClick={() => navigate('/biometric-history')}
              className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              پەنجەمۆر
            </button>
            <span className="text-slate-300 dark:text-slate-700 font-light select-none">/</span>
            <h1 className="text-slate-900 dark:text-slate-100 font-bold truncate">
              کات و ئامادەبوون
            </h1>
          </div>

          <button
            type="button"
            onClick={handlePrintIframe}
            className="bg-[#0d6e4f] hover:bg-[#0a583f] text-white rounded-lg px-4 py-2 text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer size={15} />
            چاپکردن
          </button>
        </header>

        {/* ── Unified Underline Tabs + Compact Filter Toolbar ───────────── */}
        <div className="print:hidden flex flex-col xl:flex-row xl:items-end justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800">
          {/* Right (RTL): Underline Status Tabs with live counts */}
          <nav className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar -mb-px">
            {STATUS_TABS.map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => { setStatusTab(tab.key); setAttPage(1); }}
                  className={`relative pb-3 pt-1 px-2.5 sm:px-3 text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0d6e4f] text-[#0d6e4f] dark:border-emerald-400 dark:text-emerald-400 font-semibold'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums leading-none ${
                      active
                        ? 'bg-[#0d6e4f]/10 text-[#0d6e4f] dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'bg-slate-200/60 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Left (RTL): Compact Flat Filter Controls */}
          <div className="flex flex-wrap items-center gap-2 pb-2.5">
            {/* Search */}
            <div className="relative w-full sm:w-44">
              <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => { setSearchTerm(e.target.value); setAttPage(1); }}
                placeholder="گەڕانی کارمەند..."
                className={`${flatControl} w-full pr-8 pl-2.5`}
              />
            </div>

            {/* Start Date */}
            <div className="relative flex items-center" title="لە بەرواری">
              <Calendar size={12} className="hidden sm:block absolute right-2.5 text-slate-400 pointer-events-none" />
              <input
                type="date"
                aria-label="لە بەرواری"
                value={startDate}
                max={endDate || undefined}
                onChange={e => setStartDate(e.target.value)}
                className={`${flatControl} sm:pr-7 px-2.5 w-[132px] tabular-nums`}
              />
            </div>

            <span className="text-slate-300 dark:text-slate-700 text-xs select-none">—</span>

            {/* End Date */}
            <div className="relative flex items-center" title="تا بەرواری">
              <Calendar size={12} className="hidden sm:block absolute right-2.5 text-slate-400 pointer-events-none" />
              <input
                type="date"
                aria-label="تا بەرواری"
                value={endDate}
                min={startDate || undefined}
                onChange={e => setEndDate(e.target.value)}
                className={`${flatControl} sm:pr-7 px-2.5 w-[132px] tabular-nums`}
              />
            </div>

            {/* Department */}
            {!isDeptHead && (
              <div className="relative flex items-center">
                <Building2 size={12} className="absolute right-2.5 text-slate-400 pointer-events-none" />
                <select
                  aria-label="بەش"
                  value={departmentId}
                  onChange={e => { setDepartmentId(e.target.value); setAttPage(1); }}
                  className={`${flatControl} pr-7 pl-2.5 min-w-[130px] cursor-pointer`}
                >
                  <option value="">هەموو بەشەکان</option>
                  {departments.map((d: any) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Source */}
            <select
              aria-label="سەرچاوە"
              value={sourceFilter}
              onChange={e => { setSourceFilter(e.target.value as 'ALL' | 'BIOMETRIC' | 'MANUAL'); setAttPage(1); }}
              className={`${flatControl} px-2.5 min-w-[96px] cursor-pointer`}
            >
              <option value="ALL">هەمووی</option>
              <option value="BIOMETRIC">پەنجەمۆر</option>
              <option value="MANUAL">دەستی</option>
            </select>

            {/* Reset */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleReset}
                title="پاککردنەوەی فلتەرەکان"
                className="h-9 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 dark:hover:border-rose-800 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={12} />
                پاککردنەوە
              </button>
            )}
          </div>
        </div>

        {/* ── Floating Row Cards Table ──────────────────────────────────── */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2.5 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-[#0d6e4f] dark:text-emerald-400" />
            <span className="text-xs font-medium">خەریکی هێنانی تۆمارەکانە...</span>
          </div>
        ) : filteredData.length === 0 ? (
          <div className="py-24 px-6 flex flex-col items-center justify-center text-center bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
            <div className="h-12 w-12 rounded-lg bg-[#f4f8f6] dark:bg-slate-800 flex items-center justify-center mb-3">
              <Fingerprint className="w-5 h-5 text-slate-400" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              هیچ تۆمارێک نەدۆزرایەوە
            </p>
            <p className="text-xs text-slate-400 mt-1">
              {hasActiveFilters
                ? 'فلتەر یان بەروارەکە بگۆڕە بۆ بینینی تۆمارەکانی تر.'
                : 'هیچ تۆماری ئامادەبوونێک بۆ ئەم ماوەیە نییە.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="mt-4 h-8 px-3 rounded-lg bg-[#0d6e4f]/10 text-[#0d6e4f] dark:bg-emerald-500/15 dark:text-emerald-300 text-xs font-medium hover:bg-[#0d6e4f]/15 transition-colors cursor-pointer"
              >
                پاککردنەوە
              </button>
            )}
          </div>
        ) : (
          <>
            <div ref={tableRef} id="printable-area" className="w-full">
              <div className="hidden print:block text-center pb-4">
                <h2 className="text-xl font-bold text-slate-800">ڕاپۆرتی کات و ئامادەبوون</h2>
                <p className="text-slate-500 mt-1">بەرواری دەرکردن: {new Date().toLocaleDateString('en-GB')}</p>
              </div>

              <div className="overflow-x-auto print:overflow-visible -mx-1 px-1">
                <table className="w-full text-right border-separate border-spacing-y-2 min-w-[960px] print:border-collapse print:border-spacing-0 print:min-w-0">
                  <thead>
                    <tr className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <th className="px-4 pb-1.5 font-medium text-center w-11">#</th>
                      <th
                        className="px-4 pb-1.5 font-medium cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                        onClick={() => handleSort('employee')}
                      >
                        <span className="inline-flex items-center gap-1">کارمەند <SortIcon col="employee" /></span>
                      </th>
                      <th className="px-4 pb-1.5 font-medium">سەرچاوە</th>
                      <th
                        className="px-4 pb-1.5 font-medium cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                        onClick={() => handleSort('date')}
                      >
                        <span className="inline-flex items-center gap-1">بەروار <SortIcon col="date" /></span>
                      </th>
                      <th
                        className="px-4 pb-1.5 font-medium cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                        onClick={() => handleSort('checkIn')}
                      >
                        <span className="inline-flex items-center gap-1">دەستپێکردن <SortIcon col="checkIn" /></span>
                      </th>
                      <th
                        className="px-4 pb-1.5 font-medium cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                        onClick={() => handleSort('checkOut')}
                      >
                        <span className="inline-flex items-center gap-1">کۆتایی <SortIcon col="checkOut" /></span>
                      </th>
                      <th className="px-4 pb-1.5 font-medium">کۆی گشتی</th>
                      <th className="px-4 pb-1.5 font-medium">پشووەکان</th>
                      <th className="px-4 pb-1.5 font-medium">کاتی پوخت</th>
                      <th className="px-4 pb-1.5 font-medium">دواکەوتن</th>
                      <th
                        className="px-4 pb-1.5 font-medium cursor-pointer select-none hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                        onClick={() => handleSort('status')}
                      >
                        <span className="inline-flex items-center gap-1">بارودۆخ <SortIcon col="status" /></span>
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {pagedRows.map((row, index) => {
                      const pill = getStatusPillMeta(row.status, Number(row.lateMinutes ?? 0), row.notes);
                      const isVirtual = String(row.id).startsWith('virtual-');
                      const hasTimes = Boolean(row.checkIn || row.checkOut);
                      const src = row.source || row.method || 'MANUAL';
                      const pCount = Number(row.punchCount ?? 0);
                      const late = Number(row.lateMinutes ?? 0);
                      const early = Number(row.earlyLeaveMinutes ?? 0);
                      const penalty = penaltyMinutes(late, early, row.isEarlyLeaveApproved);

                      return (
                        <tr
                          key={row.id}
                          className="group shadow-[0_1px_2px_rgba(0,0,0,0.02)] rounded-lg print:shadow-none"
                        >
                          {/* # */}
                          <td className={`${cellBase} first:border-r first:rounded-r-lg text-center text-xs text-slate-400 tabular-nums`}>
                            {(safePage - 1) * attPageSize + index + 1}
                          </td>

                          {/* Employee */}
                          <td className={`${cellBase} whitespace-nowrap`}>
                            <div className="leading-snug">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {row.employee?.firstName} {row.employee?.lastName}
                              </div>
                              <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                {row.employee?.department?.name || row.employee?.jobTitle || '—'}
                              </div>
                            </div>
                          </td>

                          {/* Source dot-pill */}
                          <td className={`${cellBase} whitespace-nowrap`}>
                            {isVirtual || !hasTimes ? (
                              <span className="text-xs text-slate-300 dark:text-slate-700">—</span>
                            ) : src === 'BIOMETRIC' ? (
                              (() => {
                                const badge = (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60 tabular-nums whitespace-nowrap">
                                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-500 flex-shrink-0" />
                                    {pCount > 0 ? `پەنجەمۆر (${pCount})` : 'پەنجەمۆر'}
                                  </span>
                                );
                                return row.biometricDeviceName ? (
                                  <Tooltip title={`ئامێر: ${row.biometricDeviceName}${row.biometricDeviceSn ? ` (${row.biometricDeviceSn})` : ''}`}>
                                    {badge}
                                  </Tooltip>
                                ) : badge;
                              })()
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200/70 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 whitespace-nowrap">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400 flex-shrink-0" />
                                دەستی
                              </span>
                            )}
                          </td>

                          {/* Date */}
                          <td className={`${cellBase} whitespace-nowrap text-xs text-slate-600 dark:text-slate-300`}>
                            {fmtBaghdadDate(row.date)}
                          </td>

                          {/* Check-In */}
                          <td className={`${cellBase} whitespace-nowrap text-sm font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums`} dir="ltr">
                            <div className="text-right">
                              {row.checkIn ? fmtBaghdadTime(row.checkIn) : <span className="text-slate-300 dark:text-slate-700 font-normal">—</span>}
                            </div>
                          </td>

                          {/* Check-Out */}
                          <td className={`${cellBase} whitespace-nowrap text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums`} dir="ltr">
                            <div className="inline-flex items-center gap-1.5">
                              {row.checkOut ? fmtBaghdadTime(row.checkOut) : <span className="text-slate-300 dark:text-slate-700 font-normal">—</span>}
                              {row.notes?.includes(AUTO_CHECKOUT_NOTE) && (
                                <Tooltip title="بە شێوەی خۆکارانە داخراوە بەپێی کاتی شفت">
                                  <AlertTriangle size={12} className="text-amber-500 print:hidden" />
                                </Tooltip>
                              )}
                            </div>
                          </td>

                          {/* Gross Hours */}
                          <td className={`${cellBase} whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums`}>
                            {row.checkIn && row.checkOut
                              ? formatHours((new Date(row.checkOut).getTime() - new Date(row.checkIn).getTime()) / (1000 * 60 * 60))
                              : <span className="text-slate-300 dark:text-slate-700">—</span>}
                          </td>

                          {/* Multi-punch Breaks */}
                          <td className={cellBase}>
                            {(() => {
                              const breakItems: any[] = Array.isArray(row.breaks) ? row.breaks : [];
                              const totalBreak = Number(row.totalBreakMinutes ?? row.breakMinutes ?? 0);
                              const excessBreak = Number(row.excessBreakMinutes ?? 0);
                              const hasExcess = excessBreak > 0;

                              if (breakItems.length === 0 && totalBreak <= 0) {
                                return <span className="text-xs text-slate-300 dark:text-slate-700">—</span>;
                              }

                              return (
                                <div className="flex flex-col gap-1 items-start">
                                  {breakItems.length > 0 ? (
                                    <div className="flex flex-wrap gap-1">
                                      {breakItems.map((b: any, idx: number) => {
                                        const outIso = b?.outTime || b?.startTime;
                                        const inIso  = b?.inTime || b?.endTime;
                                        const mins =
                                          typeof b?.minutes === 'number' && b.minutes >= 0
                                            ? b.minutes
                                            : outIso && inIso
                                              ? Math.max(0, Math.round((new Date(inIso).getTime() - new Date(outIso).getTime()) / 60000))
                                              : null;
                                        return (
                                          <span
                                            key={b?.id || idx}
                                            dir="ltr"
                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border tabular-nums whitespace-nowrap ${
                                              hasExcess
                                                ? 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60'
                                                : 'bg-slate-50 text-slate-600 border-slate-200/70 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700'
                                            }`}
                                          >
                                            {outIso ? fmtBaghdadTime(outIso) : '—'}→{inIso ? fmtBaghdadTime(inIso) : 'ئێستا'}
                                            {mins != null ? ` (${mins}خ)` : ''}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <span className={`text-xs font-medium tabular-nums ${hasExcess ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`}>
                                      {totalBreak} خ
                                    </span>
                                  )}
                                  {hasExcess && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/70 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60 tabular-nums whitespace-nowrap">
                                      <span className="h-1 w-1 rounded-full bg-rose-500" />
                                      +{excessBreak}خ زیادە
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>

                          {/* Net Hours */}
                          <td className={`${cellBase} whitespace-nowrap text-xs font-semibold text-[#0d6e4f] dark:text-emerald-400 tabular-nums`}>
                            {row.netWorkMinutes != null && hasTimes
                              ? formatHours(row.netWorkMinutes / 60)
                              : hasTimes
                                ? formatHours(row.hoursWorked)
                                : <span className="text-slate-300 dark:text-slate-700 font-normal">—</span>}
                          </td>

                          {/* Late / Penalty */}
                          <td className={`${cellBase} whitespace-nowrap`}>
                            {penalty > 0 ? (
                              <Tooltip
                                title={[
                                  late > 0 ? `${late} خولەک درەنگ هاتووە` : null,
                                  early > 0 ? `${early} خولەک زوو ڕۆیشتووە` : null,
                                ].filter(Boolean).join(' + ')}
                              >
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200/70 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60 tabular-nums">
                                  <Timer size={10} />
                                  {penalty}خ
                                </span>
                              </Tooltip>
                            ) : (
                              <span className="text-xs text-slate-300 dark:text-slate-700">—</span>
                            )}
                          </td>

                          {/* Status dot-pill + HR early-leave action */}
                          <td className={`${cellBase} last:border-l last:rounded-l-lg whitespace-nowrap`}>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${pill.wrap}`}>
                                <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${pill.dot}`} />
                                {pill.label}
                              </span>
                              {isHrManager && (row.status === 'EARLY_LEAVE' || row.status === 'LATE_AND_EARLY_LEAVE') && !row.isEarlyLeaveApproved && row.checkOut && (
                                <button
                                  type="button"
                                  onClick={() => handleApproveEarlyLeave(row.id)}
                                  className="print:hidden px-2 py-0.5 rounded-md border border-[#0d6e4f]/30 text-[#0d6e4f] dark:text-emerald-300 hover:bg-[#0d6e4f]/10 text-[10px] font-medium transition-colors cursor-pointer"
                                >
                                  گۆڕین بۆ مۆڵەت
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Numbered Pagination */}
            {filteredData.length > attPageSize && (
              <div className="print:hidden flex flex-wrap gap-3 items-center justify-between pt-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  پیشاندانی {(safePage - 1) * attPageSize + 1}–{Math.min(safePage * attPageSize, filteredData.length)} لە {filteredData.length}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setAttPage(p => Math.max(1, p - 1))}
                    className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    پێشوو
                  </button>

                  {pageNumbers.map((item, idx) =>
                    item === '...' ? (
                      <span key={`e-${idx}`} className="w-8 h-8 flex items-center justify-center text-xs text-slate-400 select-none">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setAttPage(item)}
                        className={`w-8 h-8 rounded-lg text-xs font-medium transition-colors cursor-pointer tabular-nums ${
                          item === safePage
                            ? 'bg-[#0d6e4f] text-white'
                            : 'border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item}
                      </button>
                    ),
                  )}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setAttPage(p => Math.min(totalPages, p + 1))}
                    className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    دواتر
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
