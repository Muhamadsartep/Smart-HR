import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Fingerprint,
  Printer,
  FileSpreadsheet,
  Search,
  RefreshCw,
  Loader2,
  X,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import {
  SprintlyPageShell,
  SprintlyUnderlineTabs,
  SprintlyFilterBar,
  SprintlyTable,
  SprintlyThead,
  SprintlyRow,
  SprintlyTd,
  SprintlyDotBadge,
  SPRINTLY_CONTROL_CLS,
  SPRINTLY_PRIMARY_BTN_CLS,
  SPRINTLY_SECONDARY_BTN_CLS,
} from '../components/ui/SprintlyTable';
import {
  departmentsApi,
  employeesApi,
  reportsApi,
  DailyPunchReportRow,
} from '../services/api';
import { toast } from '../lib/toast';

const KU_MONTHS = [
  'کانوونی دووەم',
  'شوبات',
  'ئازار',
  'نیسان',
  'ئایار',
  'حوزەیران',
  'تەممووز',
  'ئاب',
  'ئەیلوول',
  'تشرینی یەکەم',
  'تشرینی دووەم',
  'کانوونی یەکەم',
];

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

type QuickFilter = 'all' | 'multi' | 'excess';

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis', total];
  }
  if (current >= total - 3) {
    return [1, 'ellipsis', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, 'ellipsis', current - 1, current, current + 1, 'ellipsis', total];
}

function baghdadTodayParts() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '01';
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    full: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

function fmtTimeBaghdad(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function fmtBreakIntervalsText(row: DailyPunchReportRow): string {
  if (row.breaks.length === 0) return '—';
  return row.breaks
    .map((b) => `${fmtTimeBaghdad(b.outTime)}→${fmtTimeBaghdad(b.inTime)} (${b.minutes}خ)`)
    .join(' | ');
}

const CONTROL_CLS =
  'h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-400 transition-colors';

export default function DailyPunchReport() {
  const today = useMemo(() => baghdadTodayParts(), []);

  const [month, setMonth] = useState(today.month);
  const [year, setYear] = useState(today.year);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [empSearch, setEmpSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(25);

  const [exporting, setExporting] = useState(false);
  const [preparingPrint, setPreparingPrint] = useState(false);
  const [printAllRows, setPrintAllRows] = useState<DailyPunchReportRow[] | null>(null);

  const hasCustomDates = Boolean(startDate || endDate);

  const yearOptions = useMemo(
    () => Array.from({ length: 5 }, (_, i) => today.year - 2 + i),
    [today.year],
  );

  // Reset to page 1 whenever any filter or page size changes
  useEffect(() => {
    setPage(1);
  }, [month, year, startDate, endDate, departmentId, employeeId, quickFilter, limit]);

  const filterParams = useMemo(
    () => ({
      month,
      year,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      departmentId: departmentId || undefined,
      employeeId: employeeId || undefined,
      onlyMultiPunch: quickFilter === 'multi',
      onlyExcessBreak: quickFilter === 'excess',
    }),
    [month, year, startDate, endDate, departmentId, employeeId, quickFilter],
  );

  const reportQuery = useQuery({
    queryKey: ['daily-punches-report', filterParams, page, limit],
    queryFn: () =>
      reportsApi.getDailyPunches({
        ...filterParams,
        page,
        limit,
      }),
    placeholderData: (prev) => prev,
  });

  const scope = reportQuery.data?.permissions?.scope || 'ALL';

  const departmentsQuery = useQuery({
    queryKey: ['departments-list'],
    queryFn: () => departmentsApi.getAll(),
    enabled: scope === 'ALL',
  });

  const employeesQuery = useQuery({
    queryKey: ['employees-for-daily-report'],
    queryFn: () => employeesApi.getAll({ limit: 500 }),
    enabled: scope !== 'SELF',
  });

  const departments = Array.isArray(departmentsQuery.data) ? departmentsQuery.data : [];
  const allEmployees = useMemo(() => {
    const raw: any = employeesQuery.data;
    const list: any[] = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.employees)
        ? raw.employees
        : Array.isArray(raw?.data)
          ? raw.data
          : [];
    return list.filter(
      (e) =>
        e?.isActive !== false &&
        (!departmentId || e.departmentId === departmentId),
    );
  }, [employeesQuery.data, departmentId]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return allEmployees;
    return allEmployees.filter((e) =>
      `${e.firstName || ''} ${e.lastName || ''} ${e.employeeId || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [allEmployees, empSearch]);

  const rows = reportQuery.data?.rows || [];
  const displayRows = printAllRows ?? rows;

  const summary = reportQuery.data?.summary || {
    totalRows: 0,
    totalPunches: 0,
    totalBreakMinutes: 0,
    totalExcessBreakMinutes: 0,
    totalLateMinutes: 0,
    totalEarlyLeaveMinutes: 0,
    totalDeductionIqd: 0,
    totalBreakDeductionIqd: 0,
  };
  const pagination = reportQuery.data?.pagination || {
    page,
    limit,
    total: rows.length,
    totalPages: 1,
  };
  const cycleConfig = reportQuery.data?.cycleConfig;

  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = pagination.total === 0 ? 0 : Math.min(pagination.page * pagination.limit, pagination.total);
  const pageNumbers = useMemo(
    () => getPageNumbers(pagination.page, pagination.totalPages),
    [pagination.page, pagination.totalPages],
  );

  const selectedEmpName = useMemo(() => {
    if (!employeeId) return 'هەموو کارمەندان';
    const found = allEmployees.find((e) => e.id === employeeId);
    return found ? `${found.firstName} ${found.lastName}` : 'کارمەند';
  }, [employeeId, allEmployees]);

  const selectedDeptName = useMemo(() => {
    if (!departmentId) return 'هەموو بەشەکان';
    const found = departments.find((d: any) => d.id === departmentId);
    return found?.name || 'بەش';
  }, [departmentId, departments]);

  // Trigger window.print() once printAllRows has rendered, then restore paginated view
  useEffect(() => {
    if (!printAllRows) return;
    const onAfterPrint = () => {
      setPrintAllRows(null);
    };
    window.addEventListener('afterprint', onAfterPrint, { once: true });
    const raf = window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
      }, 60);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [printAllRows]);

  const handleExportExcel = async () => {
    if (pagination.total === 0) return;
    setExporting(true);
    try {
      const fullRes = await reportsApi.getDailyPunches({
        ...filterParams,
        all: true,
      });
      const exportRows = fullRes.rows || [];
      if (exportRows.length === 0) {
        toast.error('هیچ تۆمارێک نییە بۆ دەرهێنان');
        return;
      }

      const XLSX = await import('xlsx');
      const sheetRows = exportRows.map((r) => ({
        'کارمەند': r.employeeName,
        'کۆدی کارمەند': r.employeeCode,
        'بەش': r.departmentName,
        'بەروار': r.date,
        'ژمارەی پەنجەمۆر': r.punchCount,
        'هاتن (١ەم)': fmtTimeBaghdad(r.checkIn),
        'دەرچوون (کۆتا)': fmtTimeBaghdad(r.checkOut),
        'پشووەکان (ناوەڕاست)': fmtBreakIntervalsText(r),
        'کۆی پشوو (خولەک)': r.totalBreakMinutes,
        'ڕێگەپێدراو (خولەک)': r.allowedBreakMinutes,
        'زیادەی پشوو (خولەک)': r.excessBreakMinutes,
        'دواکەوتن (خولەک)': r.lateMinutes,
        'زوودەرچوون (خولەک)': r.earlyLeaveMinutes,
        'بڕی لێبڕین (IQD)': r.estimatedDeductionIqd,
      }));

      const ws = XLSX.utils.json_to_sheet(sheetRows);
      ws['!views'] = [{ rightToLeft: true }];
      const keys = Object.keys(sheetRows[0] || {});
      ws['!cols'] = keys.map((k) => {
        const maxLen = Math.max(k.length, ...sheetRows.map((x: any) => String(x[k] ?? '').length));
        return { wch: Math.min(Math.max(maxLen + 5, 12), 46) };
      });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'وردەکاری پەنجەمۆر');
      const slug = hasCustomDates
        ? `${startDate || endDate}_to_${endDate || startDate}`
        : `${year}-${String(month).padStart(2, '0')}`;
      XLSX.writeFile(wb, `daily-punches-${slug}.xlsx`);
      toast.success(`فایلی Excel بە سەرکەوتوویی دەرهێنرا (${exportRows.length} تۆمار)`);
    } catch (err) {
      console.error('Excel export failed:', err);
      toast.error('دەرهێنان بۆ Excel سەرکەوتوو نەبوو');
    } finally {
      setExporting(false);
    }
  };

  const handlePrint = async () => {
    if (pagination.total === 0) return;
    if (pagination.totalPages <= 1) {
      window.print();
      return;
    }
    setPreparingPrint(true);
    try {
      const fullRes = await reportsApi.getDailyPunches({
        ...filterParams,
        all: true,
      });
      setPrintAllRows(fullRes.rows || []);
    } catch (err) {
      console.error('Print fetch failed:', err);
      toast.error('هێنانی هەموو تۆمارەکان بۆ چاپکردن سەرکەوتوو نەبوو');
    } finally {
      setPreparingPrint(false);
    }
  };

  const navigate = useNavigate();
  const clearDates = () => {
    setStartDate('');
    setEndDate('');
  };

  return (
    <SprintlyPageShell
      parentLabel="پەنجەمۆر"
      onParentClick={() => navigate('/biometric-history')}
      title="وردەکاریی پەنجەمۆر و پشوو"
      subtitle={
        cycleConfig ? (
          <span className="tabular-nums" dir="ltr">
            {cycleConfig.startKey} → {cycleConfig.endKey}
          </span>
        ) : undefined
      }
      actions={
        <>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={pagination.total === 0 || exporting}
            className={SPRINTLY_SECONDARY_BTN_CLS}
          >
            {exporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            )}
            دەرهێنان بۆ Excel
          </button>

          <button
            type="button"
            onClick={handlePrint}
            disabled={pagination.total === 0 || preparingPrint}
            className={SPRINTLY_PRIMARY_BTN_CLS}
          >
            {preparingPrint ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5" />
            )}
            چاپکردنی ڕاپۆرت
          </button>

          <button
            type="button"
            onClick={() => reportQuery.refetch()}
            disabled={reportQuery.isFetching}
            title="نوێکردنەوە"
            aria-label="نوێکردنەوە"
            className="h-9 w-9 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </>
      }
    >
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 10mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          header, nav, aside, .print-hidden {
            display: none !important;
          }
          table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 10px !important;
          }
          thead {
            display: table-header-group !important;
          }
          tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          th, td {
            border: 1px solid #cbd5e1 !important;
            padding: 5px 6px !important;
          }
        }
      `}</style>

      {/* Print-Only Formal Header */}
      <div className="hidden print:block border-b-2 border-slate-300 pb-3 mb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              ڕاپۆرتی وردەکاریی پەنجەمۆر و پشوو
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              کارمەند: <strong>{selectedEmpName}</strong> · بەش: <strong>{selectedDeptName}</strong>
            </p>
          </div>
          <div className="text-left text-xs text-slate-600 leading-relaxed tabular-nums">
            <div>
              ماوە:{' '}
              <strong dir="ltr">
                {cycleConfig ? `${cycleConfig.startKey} → ${cycleConfig.endKey}` : `${year}-${String(month).padStart(2, '0')}`}
              </strong>
            </div>
            <div>
              بەرواری چاپ: <strong dir="ltr">{today.full}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Unified Underline Tabs + Compact Flat Filter Toolbar */}
      <div className="print:hidden flex flex-col gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-2.5">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
          <SprintlyUnderlineTabs<QuickFilter>
            activeTab={quickFilter}
            onChange={setQuickFilter}
            tabs={[
              { key: 'all', label: 'هەمووی', count: quickFilter === 'all' ? pagination.total : undefined },
              { key: 'multi', label: 'چەند پەنجەمۆر (3+)', count: quickFilter === 'multi' ? pagination.total : undefined },
              { key: 'excess', label: 'تەنها پشووی زیادە', count: quickFilter === 'excess' ? pagination.total : undefined },
            ]}
          />

          <SprintlyFilterBar>
            <input
              id="dpr-start-date"
              type="date"
              dir="ltr"
              aria-label="لە بەرواری"
              title="لە بەرواری"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={`${SPRINTLY_CONTROL_CLS} tabular-nums w-[132px]`}
            />
            <span className="text-xs text-slate-300 dark:text-slate-700">—</span>
            <input
              id="dpr-end-date"
              type="date"
              dir="ltr"
              aria-label="بۆ بەرواری"
              title="بۆ بەرواری"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className={`${SPRINTLY_CONTROL_CLS} tabular-nums w-[132px]`}
            />
            {hasCustomDates && (
              <button
                type="button"
                onClick={clearDates}
                title="پاککردنەوەی بەروار"
                className="h-9 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs font-medium text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                پاککردنەوە
              </button>
            )}

            <div className={`flex items-center gap-1.5 ${hasCustomDates ? 'opacity-50' : ''}`}>
              <select
                value={month}
                onChange={(e) => {
                  setMonth(Number(e.target.value));
                  if (hasCustomDates) clearDates();
                }}
                aria-label="مانگ"
                className={SPRINTLY_CONTROL_CLS}
              >
                {KU_MONTHS.map((label, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  if (hasCustomDates) clearDates();
                }}
                aria-label="ساڵ"
                className={`${SPRINTLY_CONTROL_CLS} tabular-nums`}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {scope === 'ALL' && (
              <select
                id="dpr-dept"
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setEmployeeId('');
                }}
                aria-label="بەش"
                className={`${SPRINTLY_CONTROL_CLS} min-w-[130px]`}
              >
                <option value="">هەموو بەشەکان</option>
                {departments.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            {scope !== 'SELF' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    placeholder="گەڕانی کارمەند..."
                    className={`${SPRINTLY_CONTROL_CLS} w-36 pe-8`}
                  />
                </div>
                <select
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  aria-label="کارمەند"
                  className={`${SPRINTLY_CONTROL_CLS} min-w-[155px]`}
                >
                  <option value="">هەموو کارمەندان</option>
                  {filteredEmployees.map((emp: any) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName}
                    </option>
                  ))}
                </select>
              </>
            )}

            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums ms-1">
              {pagination.total} ڕۆژ
            </span>
          </SprintlyFilterBar>
        </div>
      </div>

      {/* Table Content */}
      {reportQuery.isLoading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-2.5 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#0d6e4f] dark:text-emerald-400" />
          <span className="text-xs">خەریکی هێنانی ڕاپۆرتە...</span>
        </div>
      ) : displayRows.length === 0 ? (
        <div className="py-24 px-6 flex flex-col items-center justify-center text-center bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
          <div className="h-12 w-12 rounded-lg bg-[#f4f8f6] dark:bg-slate-800 flex items-center justify-center mb-3">
            <Fingerprint className="w-5 h-5 text-slate-400" />
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            هیچ تۆمارێک بۆ ئەم فلتەرانە نەدۆزرایەوە
          </p>
          <p className="text-xs text-slate-400 mt-1">
            بەروار یان فلتەرەکە بگۆڕە بۆ بینینی پەنجەمۆر و پشووەکان.
          </p>
        </div>
      ) : (
        <SprintlyTable minWidthClass="min-w-[980px]">
          <SprintlyThead>
            <th className="px-4 pb-1.5 font-medium">کارمەند</th>
            <th className="px-4 pb-1.5 font-medium">بەروار</th>
            <th className="px-4 pb-1.5 font-medium text-center">ژمارەی پەنجەمۆر</th>
            <th className="px-4 pb-1.5 font-medium">هاتن (١ەم)</th>
            <th className="px-4 pb-1.5 font-medium">دەرچوون (کۆتا)</th>
            <th className="px-4 pb-1.5 font-medium">پشووەکان (ناوەڕاست)</th>
            <th className="px-4 pb-1.5 font-medium text-center">کۆی پشوو / ڕێگەپێدراو</th>
            <th className="px-4 pb-1.5 font-medium text-center">زیادە (لێبڕین)</th>
            <th className="px-4 pb-1.5 font-medium text-left">بڕی لێبڕین (IQD)</th>
          </SprintlyThead>
          <tbody>
            {displayRows.map((r) => {
              const hasExcess = r.excessBreakMinutes > 0;
              const isMulti = r.punchCount >= 3;
              return (
                <SprintlyRow key={r.id} tone={hasExcess ? 'rose' : 'default'}>
                  <SprintlyTd first className="whitespace-nowrap">
                    <div className="leading-snug">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {r.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {r.departmentName}
                      </div>
                    </div>
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums" dir="ltr">
                    <div className="text-right">{r.date}</div>
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-center">
                    <SprintlyDotBadge
                      variant={isMulti ? 'indigo' : 'slate'}
                      label={`${r.punchCount} پەنجەمۆر`}
                      className="tabular-nums"
                    />
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums" dir="ltr">
                    <div className="text-right">{fmtTimeBaghdad(r.checkIn)}</div>
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums" dir="ltr">
                    <div className="text-right">
                      {r.checkOut ? (
                        fmtTimeBaghdad(r.checkOut)
                      ) : (
                        <SprintlyDotBadge variant="amber" label="بێ دەرچوون" />
                      )}
                    </div>
                  </SprintlyTd>

                  <SprintlyTd>
                    {r.breaks.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {r.breaks.map((b, idx) => (
                          <span
                            key={idx}
                            dir="ltr"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700 tabular-nums whitespace-nowrap"
                          >
                            {fmtTimeBaghdad(b.outTime)}→{fmtTimeBaghdad(b.inTime)} ({b.minutes}خ)
                          </span>
                        ))}
                      </div>
                    ) : r.totalBreakMinutes > 0 ? (
                      <span className="text-xs text-slate-500 tabular-nums">
                        {r.totalBreakMinutes} خولەک
                      </span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600 text-xs">—</span>
                    )}
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-center text-xs tabular-nums">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {r.totalBreakMinutes}
                    </span>
                    <span className="text-slate-400 mx-1">/</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {r.allowedBreakMinutes} خ
                    </span>
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-center">
                    {hasExcess ? (
                      <SprintlyDotBadge variant="rose" label={`+${r.excessBreakMinutes} خ`} className="tabular-nums font-semibold" />
                    ) : (
                      <SprintlyDotBadge variant="emerald" label="0" className="tabular-nums" />
                    )}
                  </SprintlyTd>

                  <SprintlyTd last className="whitespace-nowrap text-left">
                    <div className="leading-snug tabular-nums" dir="ltr">
                      {r.estimatedDeductionIqd > 0 ? (
                        <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                          −{r.estimatedDeductionIqd.toLocaleString()} IQD
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">0</span>
                      )}
                      {(r.lateMinutes > 0 || r.earlyLeaveMinutes > 0) && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {r.lateMinutes > 0 ? `L:${r.lateMinutes}m` : ''}
                          {r.lateMinutes > 0 && r.earlyLeaveMinutes > 0 ? ' · ' : ''}
                          {r.earlyLeaveMinutes > 0 ? `E:${r.earlyLeaveMinutes}m` : ''}
                        </div>
                      )}
                    </div>
                  </SprintlyTd>
                </SprintlyRow>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              <td colSpan={2} className="py-3 px-4 bg-white/80 dark:bg-slate-900/80 border-y border-r border-slate-200/80 dark:border-slate-800 rounded-r-lg">
                کۆی گشتی ({summary.totalRows} ڕۆژ)
              </td>
              <td className="py-3 px-4 text-center bg-white/80 dark:bg-slate-900/80 border-y border-slate-200/80 dark:border-slate-800">
                {summary.totalPunches} پەنجەمۆر
              </td>
              <td colSpan={3} className="bg-white/80 dark:bg-slate-900/80 border-y border-slate-200/80 dark:border-slate-800" />
              <td className="py-3 px-4 text-center bg-white/80 dark:bg-slate-900/80 border-y border-slate-200/80 dark:border-slate-800">
                {summary.totalBreakMinutes} خ
              </td>
              <td className="py-3 px-4 text-center text-rose-600 dark:text-rose-400 bg-white/80 dark:bg-slate-900/80 border-y border-slate-200/80 dark:border-slate-800">
                {summary.totalExcessBreakMinutes} خ
              </td>
              <td className="py-3 px-4 text-left text-rose-600 dark:text-rose-400 bg-white/80 dark:bg-slate-900/80 border-y border-l border-slate-200/80 dark:border-slate-800 rounded-l-lg" dir="ltr">
                {summary.totalDeductionIqd.toLocaleString()} IQD
              </td>
            </tr>
          </tfoot>
        </SprintlyTable>
      )}

      {/* Server-Side Numbered Pagination Bar (Hidden on Print) */}
      <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span>پیشاندان:</span>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              aria-label="ژمارەی دێڕ لە پەڕەیەکدا"
              className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums focus:outline-none focus:border-[#0d6e4f]"
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <span className="h-4 w-px bg-slate-200 dark:bg-slate-700 hidden sm:inline-block" />

          <span className="tabular-nums">
            {pagination.total > 0 ? (
              <>
                پیشاندانی{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200" dir="ltr">
                  {rangeStart}–{rangeEnd}
                </span>{' '}
                لە کۆی{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {pagination.total}
                </span>
              </>
            ) : (
              '0 تۆمار'
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={pagination.page <= 1 || reportQuery.isFetching}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-8 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
            پێشوو
          </button>

          <div className="flex items-center gap-1">
            {pageNumbers.map((item, idx) =>
              item === 'ellipsis' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="h-8 min-w-[28px] px-1 inline-flex items-center justify-center text-xs text-slate-400 dark:text-slate-500 select-none"
                  aria-hidden="true"
                >
                  ...
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPage(item)}
                  aria-current={pagination.page === item ? 'page' : undefined}
                  aria-label={`پەڕەی ${item}`}
                  className={`h-8 min-w-[32px] px-2 rounded-lg border text-xs font-medium tabular-nums inline-flex items-center justify-center transition-colors cursor-pointer ${
                    pagination.page === item
                      ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
                      : 'bg-white text-slate-700 border-slate-200/80 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  {item}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages || reportQuery.isFetching}
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            className="h-8 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            دواتر
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Print-Only Signature Footer */}
      <div className="hidden print:grid grid-cols-3 gap-8 pt-12 text-center text-xs text-slate-700">
        <div>
          <div className="border-t border-slate-400 pt-2 font-semibold">ئامادەکردن (HR)</div>
        </div>
        <div>
          <div className="border-t border-slate-400 pt-2 font-semibold">واژووی کارمەند</div>
        </div>
        <div>
          <div className="border-t border-slate-400 pt-2 font-semibold">پەسەندکردنی بەڕێوەبەر</div>
        </div>
      </div>
    </SprintlyPageShell>
  );
}
