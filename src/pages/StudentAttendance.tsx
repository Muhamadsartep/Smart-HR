import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
} from '@mui/material';
import {
  Printer,
  Filter,
  Search,
  RotateCcw,
  RefreshCw,
  Plus,
  Edit2,
  X,
  ClipboardCheck,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import {
  studentAttendanceApi,
  studentsApi,
  StudentAttendanceRow,
} from '../services/api';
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
import { toast } from '../lib/toast';

type StatusTab = 'ALL' | 'PRESENT' | 'ABSENT' | 'LATE';

const INPUT_CLS =
  'w-full h-9 px-3 text-xs sm:text-sm rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0d6e4f] dark:focus:border-emerald-500 transition-colors';

const DIALOG_PAPER_SX = {
  borderRadius: '12px',
  border: '1px solid #E2E8F0',
  boxShadow: '0 20px 50px rgba(15,23,42,0.12)',
};

function baghdadTodayKey(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
}

function fmtBaghdadTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function isoToInputTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export default function StudentAttendance() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = useMemo(() => baghdadTodayKey(), []);

  // Tabs & filters
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [classId, setClassId] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  // Manual attendance modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    studentId: '',
    date: today,
    status: 'PRESENT' as 'PRESENT' | 'LATE' | 'ABSENT',
    checkIn: '08:00',
    checkOut: '',
    notes: '',
  });

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (classId) count++;
    if (startDate !== today) count++;
    if (endDate !== today) count++;
    return count;
  }, [search, classId, startDate, endDate, today]);

  // Queries
  const attendanceQuery = useQuery({
    queryKey: [
      'student-attendance',
      startDate,
      endDate,
      classId,
      statusTab,
      search.trim(),
      page,
      limit,
    ],
    queryFn: () =>
      studentAttendanceApi.getAll({
        startDate,
        endDate,
        classId: classId || undefined,
        status: statusTab,
        search: search.trim() || undefined,
        page,
        limit,
      }),
    placeholderData: (prev) => prev,
  });

  const studentsPickerQuery = useQuery({
    queryKey: ['school-students-picker'],
    queryFn: () => studentsApi.getStudents({ status: 'ACTIVE' }),
    enabled: manualOpen,
  });

  const rows = attendanceQuery.data?.rows ?? [];
  const summary = attendanceQuery.data?.summary ?? {
    total: 0,
    present: 0,
    absent: 0,
    late: 0,
  };
  const pagination = attendanceQuery.data?.pagination ?? {
    page: 1,
    limit,
    total: 0,
    totalPages: 1,
  };
  const classes = attendanceQuery.data?.classes ?? [];
  const pickerStudents = studentsPickerQuery.data ?? [];

  const selectedClassName = useMemo(() => {
    if (!classId) return 'هەموو پۆلەکان';
    const cls = classes.find((c) => c.id === classId);
    return cls ? `${cls.name} (${cls.section})` : 'هەموو پۆلەکان';
  }, [classId, classes]);

  const saveManualMut = useMutation({
    mutationFn: () =>
      studentAttendanceApi.saveManual({
        studentId: manualForm.studentId,
        date: manualForm.date,
        status: manualForm.status,
        checkIn: manualForm.status === 'ABSENT' ? null : manualForm.checkIn || null,
        checkOut: manualForm.status === 'ABSENT' ? null : manualForm.checkOut || null,
        notes: manualForm.notes.trim() || null,
      }),
    onSuccess: () => {
      toast.success('ئامادەبوونی دەستی خوێندکار پاشەکەوتکرا');
      setManualOpen(false);
      queryClient.invalidateQueries({ queryKey: ['student-attendance'] });
    },
    onError: (e: any) =>
      toast.error(e?.message || 'پاشەکەوتکردنی ئامادەبوون سەرکەوتوو نەبوو'),
  });

  const resetFilters = () => {
    setSearch('');
    setStartDate(today);
    setEndDate(today);
    setClassId('');
    setPage(1);
  };

  const openNewManual = () => {
    setManualForm({
      studentId: '',
      date: startDate || today,
      status: 'PRESENT',
      checkIn: '08:00',
      checkOut: '',
      notes: '',
    });
    setManualOpen(true);
  };

  const openEditRow = (row: StudentAttendanceRow) => {
    setManualForm({
      studentId: row.studentId,
      date: row.date,
      status: row.status,
      checkIn: isoToInputTime(row.checkIn) || (row.status === 'ABSENT' ? '' : '08:00'),
      checkOut: isoToInputTime(row.checkOut),
      notes: row.notes || '',
    });
    setManualOpen(true);
  };

  const pageNumbers = useMemo(
    () => buildPageNumbers(pagination.page, pagination.totalPages),
    [pagination.page, pagination.totalPages],
  );

  const showingFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const showingTo = Math.min(pagination.total, pagination.page * pagination.limit);

  return (
    <SprintlyPageShell
      parentLabel="خوێندکاران"
      onParentClick={() => navigate('/students')}
      title="ئامادەبوونی خوێندکاران"
      actions={
        <>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`${SPRINTLY_SECONDARY_BTN_CLS} ${
              showFilters || activeFilterCount > 0
                ? '!border-[#0d6e4f]/50 !text-[#0d6e4f] dark:!text-emerald-400'
                : ''
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>فلتەر</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#0d6e4f] text-white text-[10px] font-semibold tabular-nums leading-none">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => queryClient.invalidateQueries({ queryKey: ['student-attendance'] })}
            title="نوێکردنەوە"
            className={`${SPRINTLY_SECONDARY_BTN_CLS} !px-2.5`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${attendanceQuery.isFetching ? 'animate-spin' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={openNewManual}
            className={SPRINTLY_SECONDARY_BTN_CLS}
          >
            <Plus className="w-3.5 h-3.5 text-[#0d6e4f] dark:text-emerald-400" />
            <span>تۆماری دەستی</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className={SPRINTLY_PRIMARY_BTN_CLS}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>چاپکردن</span>
          </button>
        </>
      }
    >
      {/* Print-Only A4 Header */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-3 text-right">
        <h1 className="text-lg font-bold text-slate-900">ئامادەبوونی خوێندکاران</h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 mt-1">
          <span>
            بەروار: <span dir="ltr" className="font-mono">{startDate}</span>
            {endDate !== startDate && (
              <>
                {' '}— <span dir="ltr" className="font-mono">{endDate}</span>
              </>
            )}
          </span>
          <span>پۆل: {selectedClassName}</span>
          <span>کۆی گشتی: {summary.total}</span>
          <span>هاتوو: {summary.present}</span>
          <span>نەهاتوو: {summary.absent}</span>
          <span>درەنگکەوتوو: {summary.late}</span>
        </div>
      </div>

      {/* Underline Status Tabs */}
      <div className="print:hidden border-b border-slate-200/70 dark:border-slate-800">
        <SprintlyUnderlineTabs<StatusTab>
          activeTab={statusTab}
          onChange={(next) => {
            setStatusTab(next);
            setPage(1);
          }}
          tabs={[
            { key: 'ALL', label: 'هەمووی', count: summary.total },
            { key: 'PRESENT', label: 'هاتوو', count: summary.present },
            { key: 'ABSENT', label: 'نەهاتوو', count: summary.absent },
            { key: 'LATE', label: 'درەنگکەوتوو', count: summary.late },
          ]}
        />
      </div>

      {/* Collapsible Filter Bar */}
      {showFilters && (
        <div className="print:hidden bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 p-3">
          <SprintlyFilterBar>
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="گەڕانی خوێندکار..."
                className={`${SPRINTLY_CONTROL_CLS} w-full pe-9`}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                لە بەرواری
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value || today;
                  setStartDate(val);
                  if (val > endDate) setEndDate(val);
                  setPage(1);
                }}
                className={SPRINTLY_CONTROL_CLS}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                تا بەرواری
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => {
                  setEndDate(e.target.value || startDate);
                  setPage(1);
                }}
                className={SPRINTLY_CONTROL_CLS}
              />
            </div>

            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setPage(1);
              }}
              className={`${SPRINTLY_CONTROL_CLS} min-w-[160px]`}
            >
              <option value="">هەموو پۆلەکان</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.section})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={resetFilters}
              className={SPRINTLY_SECONDARY_BTN_CLS}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>پاککردنەوە</span>
            </button>
          </SprintlyFilterBar>
        </div>
      )}

      {/* Floating Row Cards Table */}
      {attendanceQuery.isLoading ? (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 py-16 flex justify-center">
          <CircularProgress size={26} />
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 py-14 text-center space-y-2.5">
          <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
            <ClipboardCheck className="w-6 h-6 text-slate-400" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            هیچ تۆمارێکی ئامادەبوون نەدۆزرایەوە
          </p>
          <p className="text-xs text-slate-500">
            دڵنیابەوە خوێندکارەکان چالاکن یان فلتەرەکان بپشکنە.
          </p>
        </div>
      ) : (
        <SprintlyTable minWidthClass="min-w-[860px]">
          <SprintlyThead>
            <th className="px-4 pb-2 font-medium text-right w-12">#</th>
            <th className="px-4 pb-2 font-medium text-right">خوێندکار</th>
            <th className="px-4 pb-2 font-medium text-right">پۆل</th>
            <th className="px-4 pb-2 font-medium text-right">سەرچاوە</th>
            <th className="px-4 pb-2 font-medium text-right">بەروار</th>
            <th className="px-4 pb-2 font-medium text-right">هاتن (Check-In)</th>
            <th className="px-4 pb-2 font-medium text-right">دەرچوون (Check-Out)</th>
            <th className="px-4 pb-2 font-medium text-right">بارودۆخ</th>
          </SprintlyThead>
          <tbody>
            {rows.map((row, idx) => {
              const rowNumber = (pagination.page - 1) * pagination.limit + idx + 1;
              return (
                <SprintlyRow
                  key={row.id}
                  tone={row.status === 'ABSENT' ? 'rose' : 'default'}
                >
                  <SprintlyTd first className="text-xs text-slate-400 font-mono tabular-nums">
                    {rowNumber}
                  </SprintlyTd>
                  <SprintlyTd>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {row.studentName}
                    </div>
                    {(row.biometricEnrollId || row.studentCode) && (
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums" dir="ltr">
                        {row.biometricEnrollId ? `PIN #${row.biometricEnrollId}` : `#${row.studentCode}`}
                      </div>
                    )}
                  </SprintlyTd>
                  <SprintlyTd>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {row.className} ({row.classSection})
                    </span>
                  </SprintlyTd>
                  <SprintlyTd>
                    {row.source === 'MANUAL' ? (
                      <SprintlyDotBadge variant="indigo" label="دەستی" />
                    ) : (
                      <div className="flex flex-col items-start gap-0.5">
                        <SprintlyDotBadge
                          variant={row.punchCount > 0 ? 'emerald' : 'slate'}
                          label={`پەنجەمۆر (${row.punchCount})`}
                        />
                        {row.deviceName && (
                          <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
                            {row.deviceName}
                          </span>
                        )}
                      </div>
                    )}
                  </SprintlyTd>
                  <SprintlyTd className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <span dir="ltr">{row.date}</span>
                  </SprintlyTd>
                  <SprintlyTd className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100 whitespace-nowrap">
                    <span dir="ltr">{fmtBaghdadTime(row.checkIn)}</span>
                  </SprintlyTd>
                  <SprintlyTd className="font-mono text-xs sm:text-sm font-medium tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <span dir="ltr">{fmtBaghdadTime(row.checkOut)}</span>
                  </SprintlyTd>
                  <SprintlyTd last>
                    <div className="flex items-center justify-between gap-2">
                      {row.status === 'PRESENT' ? (
                        <SprintlyDotBadge variant="emerald" label="هاتوو" />
                      ) : row.status === 'LATE' ? (
                        <SprintlyDotBadge variant="amber" label="درەنگکەوتوو" />
                      ) : (
                        <SprintlyDotBadge variant="rose" label="نەهاتوو" />
                      )}
                      <button
                        type="button"
                        onClick={() => openEditRow(row)}
                        title="تۆماری دەستی / دەستکاری"
                        className="print:hidden inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-[#0d6e4f] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </SprintlyTd>
                </SprintlyRow>
              );
            })}
          </tbody>
        </SprintlyTable>
      )}

      {/* Numbered Pagination Footer */}
      {pagination.total > 0 && (
        <div className="print:hidden flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">
              پیشاندانی {showingFrom}–{showingTo} لە {pagination.total}
            </span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 px-2 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#0d6e4f]"
            >
              {[10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n} / پەڕە
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
              <span>پێشوو</span>
            </button>

            {pageNumbers.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`el-${idx}`} className="px-1.5 text-xs text-slate-400 select-none">
                  ...
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  onClick={() => setPage(item)}
                  className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    pagination.page === item
                      ? 'bg-[#0d6e4f] text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item}
                </button>
              ),
            )}

            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
            >
              <span>دواتر</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Manual Attendance Override Modal */}
      <Dialog
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle
          sx={{
            fontWeight: 700,
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>تۆماری دەستی ئامادەبوون</span>
          <button
            type="button"
            onClick={() => setManualOpen(false)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-3" dir="rtl">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                خوێندکار *
              </label>
              <select
                value={manualForm.studentId}
                onChange={(e) => setManualForm({ ...manualForm, studentId: e.target.value })}
                className={INPUT_CLS}
              >
                <option value="">هەڵبژاردنی خوێندکار...</option>
                {pickerStudents.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} — {s.schoolClass?.name} ({s.schoolClass?.section})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  بەروار *
                </label>
                <input
                  type="date"
                  value={manualForm.date}
                  onChange={(e) => setManualForm({ ...manualForm, date: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  بارودۆخ
                </label>
                <select
                  value={manualForm.status}
                  onChange={(e) =>
                    setManualForm({
                      ...manualForm,
                      status: e.target.value as 'PRESENT' | 'LATE' | 'ABSENT',
                    })
                  }
                  className={INPUT_CLS}
                >
                  <option value="PRESENT">هاتوو</option>
                  <option value="LATE">درەنگکەوتوو</option>
                  <option value="ABSENT">نەهاتوو</option>
                </select>
              </div>
            </div>

            {manualForm.status !== 'ABSENT' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    کاتی هاتن (Check-In)
                  </label>
                  <input
                    type="time"
                    value={manualForm.checkIn}
                    onChange={(e) => setManualForm({ ...manualForm, checkIn: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    کاتی دەرچوون (Check-Out)
                  </label>
                  <input
                    type="time"
                    value={manualForm.checkOut}
                    onChange={(e) => setManualForm({ ...manualForm, checkOut: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                تێبینی
              </label>
              <textarea
                rows={2}
                value={manualForm.notes}
                onChange={(e) => setManualForm({ ...manualForm, notes: e.target.value })}
                placeholder="نموونە: لەبیری چووبوو پەنجەمۆر بدات..."
                className="w-full p-2.5 text-xs sm:text-sm rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0d6e4f]"
              />
            </div>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            onClick={() => setManualOpen(false)}
            className={SPRINTLY_SECONDARY_BTN_CLS}
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={!manualForm.studentId || !manualForm.date || saveManualMut.isPending}
            onClick={() => saveManualMut.mutate()}
            className={SPRINTLY_PRIMARY_BTN_CLS}
          >
            {saveManualMut.isPending ? 'پاشەکەوتکردن...' : 'پاشەکەوتکردن'}
          </button>
        </DialogActions>
      </Dialog>
    </SprintlyPageShell>
  );
}
