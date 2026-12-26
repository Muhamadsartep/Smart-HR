import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Plus,
  Check,
  X,
  Trash2,
  RefreshCw,
  Search,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Timer,
} from 'lucide-react';
import {
  departmentsApi,
  employeesApi,
  overtimeApi,
  OvertimeRequestRow,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { toast } from '../lib/toast';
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
} from '../components/ui/SprintlyTable';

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
    iso: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

function fmtDateKey(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

function getInitials(first?: string, last?: string): string {
  const f = (first || '').trim()[0] || '';
  const l = (last || '').trim()[0] || '';
  return `${f}${l}` || '؟';
}

function StatusBadge({ status }: { status: OvertimeRequestRow['status'] }) {
  if (status === 'PENDING') return <SprintlyDotBadge variant="amber" label="چاوەڕوانە" />;
  if (status === 'APPROVED') return <SprintlyDotBadge variant="emerald" label="پەسەندکراو" />;
  return <SprintlyDotBadge variant="rose" label="ڕەتکراوەتەوە" />;
}

const CONTROL_CLS =
  'h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 focus:border-slate-400 transition-colors';

export default function Overtime() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const today = useMemo(() => baghdadTodayParts(), []);

  const [month, setMonth] = useState(today.month);
  const [year, setYear] = useState(today.year);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  // Add / Request modal
  const [modalOpen, setModalOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');
  const [formEmployeeId, setFormEmployeeId] = useState('');
  const [formDate, setFormDate] = useState(today.iso);
  const [formHours, setFormHours] = useState('2');
  const [formMultiplier, setFormMultiplier] = useState<number>(1.5);
  const [formReason, setFormReason] = useState('');

  // Reject modal
  const [rejectTarget, setRejectTarget] = useState<OvertimeRequestRow | null>(null);
  const [rejectionNote, setRejectionNote] = useState('');

  const yearOptions = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => today.year - 2 + i);
  }, [today.year]);

  const overtimeQuery = useQuery({
    queryKey: ['overtime-requests', month, year, departmentFilter, statusFilter],
    queryFn: () =>
      overtimeApi.getAll({
        month,
        year,
        departmentId: departmentFilter || undefined,
        status: statusFilter || undefined,
      }),
  });

  const departmentsQuery = useQuery({
    queryKey: ['departments-list'],
    queryFn: () => departmentsApi.getAll(),
  });

  const employeesQuery = useQuery({
    queryKey: ['employees-for-overtime'],
    queryFn: () => employeesApi.getAll({ limit: 500 }),
    enabled: modalOpen,
  });

  const canApprove = Boolean(overtimeQuery.data?.permissions?.canApprove);
  const departmentLockedId = overtimeQuery.data?.permissions?.departmentLockedId || null;

  const departments = Array.isArray(departmentsQuery.data) ? departmentsQuery.data : [];
  const allEmployees = useMemo(() => {
    const raw: any = employeesQuery.data;
    const list: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.employees) ? raw.employees : Array.isArray(raw?.data) ? raw.data : [];
    return list.filter((e) => e?.isActive !== false && (!departmentLockedId || e.departmentId === departmentLockedId));
  }, [employeesQuery.data, departmentLockedId]);

  const filteredModalEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return allEmployees;
    return allEmployees.filter((e) => {
      const name = `${e.firstName || ''} ${e.lastName || ''} ${e.employeeId || ''}`.toLowerCase();
      return name.includes(q);
    });
  }, [allEmployees, empSearch]);

  const records = useMemo(() => {
    const list = overtimeQuery.data?.records || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => {
      const hay = `${r.employee?.firstName || ''} ${r.employee?.lastName || ''} ${r.employee?.employeeId || ''} ${r.employee?.department?.name || ''} ${r.reason || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [overtimeQuery.data?.records, search]);

  const summary = overtimeQuery.data?.summary || {
    pendingCount: 0,
    approvedCount: 0,
    totalApprovedHours: 0,
    totalPendingHours: 0,
    totalHours: 0,
  };
  const cycleConfig = overtimeQuery.data?.cycleConfig;

  const createMutation = useMutation({
    mutationFn: () =>
      overtimeApi.create({
        employeeId: formEmployeeId,
        date: formDate,
        hours: Number(formHours),
        rateMultiplier: formMultiplier,
        reason: formReason.trim() || null,
      }),
    onSuccess: (res) => {
      toast.success(
        res.status === 'APPROVED'
          ? 'زیادەکاری تۆمارکرا و ڕاستەوخۆ پەسەندکرا'
          : 'داواکاری زیادەکاری بە سەرکەوتوویی نێردرا بۆ HR',
      );
      setModalOpen(false);
      setFormEmployeeId('');
      setFormHours('2');
      setFormMultiplier(1.5);
      setFormReason('');
      setEmpSearch('');
      queryClient.invalidateQueries({ queryKey: ['overtime-requests'] });
    },
    onError: (err: any) => {
      toast.error(err?.message || 'تۆمارکردن سەرکەوتوو نەبوو');
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => overtimeApi.approve(id),
    onSuccess: () => {
      toast.success('داواکاری زیادەکاری پەسەندکرا');
      queryClient.invalidateQueries({ queryKey: ['overtime-requests'] });
    },
    onError: (err: any) => toast.error(err?.message || 'پەسەندکردن سەرکەوتوو نەبوو'),
  });

  const rejectMutation = useMutation({
    mutationFn: () => overtimeApi.reject(rejectTarget!.id, rejectionNote.trim()),
    onSuccess: () => {
      toast.success('داواکاری زیادەکاری ڕەتکرایەوە');
      setRejectTarget(null);
      setRejectionNote('');
      queryClient.invalidateQueries({ queryKey: ['overtime-requests'] });
    },
    onError: (err: any) => toast.error(err?.message || 'ڕەتکردنەوە سەرکەوتوو نەبوو'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => overtimeApi.remove(id),
    onSuccess: () => {
      toast.success('تۆمارەکە سڕایەوە');
      queryClient.invalidateQueries({ queryKey: ['overtime-requests'] });
    },
    onError: (err: any) => toast.error(err?.message || 'سڕینەوە سەرکەوتوو نەبوو'),
  });

  useEffect(() => {
    if (!modalOpen && !rejectTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
        setRejectTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, rejectTarget]);

  const roleUpper = (user?.roleName || (user as any)?.role || '').toString().toUpperCase();
  const isLikelyHrOrAdmin =
    canApprove ||
    Boolean((user as any)?.isTenantAdmin) ||
    Boolean((user as any)?.isPlatformAdmin) ||
    roleUpper === 'HR_MANAGER' ||
    roleUpper === 'ADMIN' ||
    roleUpper === 'SUPER_ADMIN';

  return (
    <SprintlyPageShell
      parentLabel="دارایی و مووچە"
      title="زیادەکاری"
      subtitle={
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          {cycleConfig && (
            <span className="tabular-nums" dir="ltr">
              {cycleConfig.startKey} → {cycleConfig.endKey}
            </span>
          )}
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="tabular-nums">
            پەسەندکراو: <strong className="text-[#0d6e4f] dark:text-emerald-400">{summary.totalApprovedHours}</strong> کاتژمێر
          </span>
          {summary.totalPendingHours > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="tabular-nums">
                چاوەڕوانە: <strong className="text-amber-600 dark:text-amber-400">{summary.totalPendingHours}</strong> کاتژمێر
              </span>
            </>
          )}
        </div>
      }
      actions={
        <>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={SPRINTLY_PRIMARY_BTN_CLS}
          >
            <Plus className="w-4 h-4" />
            {isLikelyHrOrAdmin ? 'زیادکردنی زیادەکاری (HR)' : 'داواکردنی زیادەکاری'}
          </button>
          <button
            type="button"
            onClick={() => overtimeQuery.refetch()}
            disabled={overtimeQuery.isFetching}
            title="نوێکردنەوە"
            aria-label="نوێکردنەوە"
            className="h-9 w-9 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${overtimeQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </>
      }
    >
      {/* Unified Underline Tabs + Compact Filter Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800">
        <SprintlyUnderlineTabs
          activeTab={statusFilter || 'ALL'}
          onChange={(k) => setStatusFilter(k === 'ALL' ? '' : k)}
          tabs={[
            { key: 'ALL', label: 'هەمووی', count: statusFilter === '' ? records.length : undefined },
            { key: 'PENDING', label: 'چاوەڕوانە', count: summary.pendingCount },
            { key: 'APPROVED', label: 'پەسەندکراو', count: summary.approvedCount },
            { key: 'REJECTED', label: 'ڕەتکراوەتەوە' },
          ]}
        />

        <SprintlyFilterBar className="pb-2.5">
          <div className="relative w-full sm:w-48">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-2.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="گەڕان بە ناو یان #ID..."
              className={`${SPRINTLY_CONTROL_CLS} w-full pe-8`}
            />
          </div>

          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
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
            onChange={(e) => setYear(Number(e.target.value))}
            aria-label="ساڵ"
            className={`${SPRINTLY_CONTROL_CLS} tabular-nums`}
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          {!departmentLockedId && (
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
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
        </SprintlyFilterBar>
      </div>

      {/* Table */}
      {overtimeQuery.isLoading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-2.5 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#0d6e4f] dark:text-emerald-400" />
          <span className="text-xs">خەریکی هێنانی داتایە...</span>
        </div>
      ) : overtimeQuery.isError ? (
        <div className="py-24 px-6 flex flex-col items-center justify-center text-center bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-rose-200 dark:border-rose-900/60">
          <AlertCircle className="w-8 h-8 text-rose-400 mb-2" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {(overtimeQuery.error as any)?.message || 'دەسەڵاتی بینینی ئەم پەڕەیەت نییە'}
          </p>
        </div>
      ) : records.length === 0 ? (
        <div className="py-24 px-6 flex flex-col items-center justify-center text-center bg-white/70 dark:bg-slate-900/50 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
          <div className="h-12 w-12 rounded-lg bg-[#f4f8f6] dark:bg-slate-800 flex items-center justify-center mb-3">
            <Clock className="w-5 h-5 text-slate-400" />
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            هیچ داواکارییەکی زیادەکاری نەدۆزرایەوە
          </p>
          <p className="text-xs text-slate-400 mt-1">
            بۆ ئەم مانگە هیچ زیادەکارییەک تۆمار نەکراوە.
          </p>
        </div>
      ) : (
        <SprintlyTable minWidthClass="min-w-[880px]">
          <SprintlyThead>
            <th className="px-4 pb-1.5 font-medium">کارمەند</th>
            <th className="px-4 pb-1.5 font-medium">بەش</th>
            <th className="px-4 pb-1.5 font-medium">بەروار</th>
            <th className="px-4 pb-1.5 font-medium">کاتژمێر</th>
            <th className="px-4 pb-1.5 font-medium">نرخ</th>
            <th className="px-4 pb-1.5 font-medium">هۆکار</th>
            <th className="px-4 pb-1.5 font-medium">دۆخ</th>
            <th className="px-4 pb-1.5 font-medium text-center">کردارەکان</th>
          </SprintlyThead>
          <tbody>
            {records.map((r) => {
              const fullName = r.employee
                ? `${r.employee.firstName} ${r.employee.lastName}`
                : '—';
              const canDeleteRow = canApprove || r.status === 'PENDING';

              return (
                <SprintlyRow key={r.id}>
                  <SprintlyTd first className="whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      {r.employee?.avatar ? (
                        <img
                          src={r.employee.avatar}
                          alt={fullName}
                          className="h-9 w-9 rounded-lg object-cover object-top border border-slate-200 dark:border-slate-700"
                        />
                      ) : (
                        <div className="h-9 w-9 rounded-lg bg-[#f4f8f6] dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center justify-center flex-shrink-0">
                          {getInitials(r.employee?.firstName, r.employee?.lastName)}
                        </div>
                      )}
                      <div className="leading-snug min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {fullName}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums" dir="ltr">
                          {r.employee?.employeeId || ''}
                        </div>
                      </div>
                    </div>
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                    {r.employee?.department?.name || '—'}
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums" dir="ltr">
                    <div className="text-right">{fmtDateKey(r.date)}</div>
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {r.hours} کاتژمێر
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap">
                    <SprintlyDotBadge
                      variant={r.rateMultiplier >= 2 ? 'violet' : 'slate'}
                      label={`${r.rateMultiplier}×`}
                      className="tabular-nums font-semibold"
                    />
                  </SprintlyTd>

                  <SprintlyTd className="max-w-[220px]">
                    <div className="text-xs text-slate-600 dark:text-slate-300 truncate" title={r.reason || ''}>
                      {r.reason || <span className="text-slate-300 dark:text-slate-600">—</span>}
                    </div>
                    {r.status === 'REJECTED' && r.rejectionNote && (
                      <div className="text-[11px] text-rose-500 mt-0.5 truncate" title={r.rejectionNote}>
                        هۆکاری ڕەتکردنەوە: {r.rejectionNote}
                      </div>
                    )}
                  </SprintlyTd>

                  <SprintlyTd className="whitespace-nowrap">
                    <StatusBadge status={r.status} />
                  </SprintlyTd>

                  <SprintlyTd last className="whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1.5">
                      {canApprove && r.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            disabled={approveMutation.isPending}
                            onClick={() => approveMutation.mutate(r.id)}
                            title="پەسەندکردن"
                            aria-label="پەسەندکردن"
                            className="h-8 w-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectTarget(r);
                              setRejectionNote('');
                            }}
                            title="ڕەتکردنەوە"
                            aria-label="ڕەتکردنەوە"
                            className="h-8 w-8 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800 inline-flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {canDeleteRow && (
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(r.id)}
                          title="سڕینەوە"
                          aria-label="سڕینەوە"
                          className="h-8 w-8 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-600 border border-slate-200/80 dark:border-slate-700 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </SprintlyTd>
                </SprintlyRow>
              );
            })}
          </tbody>
        </SprintlyTable>
      )}

      {/* Add / Request Overtime Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => !createMutation.isPending && setModalOpen(false)}
          dir="rtl"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isLikelyHrOrAdmin ? 'زیادکردنی زیادەکاری (HR)' : 'داواکردنی زیادەکاری'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Role info strip */}
              <div
                className={`rounded-xl px-3 py-2 text-[11px] font-medium border ${
                  isLikelyHrOrAdmin
                    ? 'bg-emerald-50/70 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60'
                    : 'bg-amber-50/70 text-amber-700 border-amber-200/80 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/60'
                }`}
              >
                {isLikelyHrOrAdmin
                  ? 'ئەم زیادەکارییە ڕاستەوخۆ وەک پەسەندکراو (APPROVED) خەزن دەکرێت و دەچێتە ناو مووچەوە.'
                  : 'داواکارییەکە وەک چاوەڕوانە (PENDING) دەنێردرێت بۆ پەسەندکردنی HR.'}
              </div>

              {/* Employee Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  کارمەند *
                </label>
                <input
                  type="text"
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="گەڕان بە ناوی کارمەند..."
                  className={`${CONTROL_CLS} w-full`}
                />
                <select
                  value={formEmployeeId}
                  onChange={(e) => setFormEmployeeId(e.target.value)}
                  className={`${CONTROL_CLS} w-full`}
                >
                  <option value="">کارمەند هەڵبژێرە...</option>
                  {filteredModalEmployees.map((emp: any) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName}
                      {emp.department?.name ? ` — ${emp.department.name}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    بەروار *
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className={`${CONTROL_CLS} w-full tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    کاتژمێر *
                  </label>
                  <input
                    type="number"
                    min="0.25"
                    max="24"
                    step="0.25"
                    dir="ltr"
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value)}
                    className={`${CONTROL_CLS} w-full tabular-nums text-right`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  نرخی زیادەکاری (Multiplier)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 1.5, label: '1.5× — ئاسایی' },
                    { value: 2, label: '2× — پشوو / دووقات' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFormMultiplier(opt.value)}
                      className={`h-9 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        formMultiplier === opt.value
                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  هۆکار (ئارەزوومەندانە)
                </label>
                <textarea
                  rows={2}
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="هۆکاری کارکردنی زیادە..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/20 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={
                  createMutation.isPending ||
                  !formEmployeeId ||
                  !formDate ||
                  !Number.isFinite(Number(formHours)) ||
                  Number(formHours) < 0.25
                }
                onClick={() => createMutation.mutate()}
                className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {createMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                پاشەکەوتکردن
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Confirmation Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={() => !rejectMutation.isPending && setRejectTarget(null)}
          dir="rtl"
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ڕەتکردنەوەی داواکاری زیادەکاری
              </h2>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                ڕەتکردنەوەی <span className="font-semibold">{rejectTarget.hours}</span> کاتژمێر بۆ{' '}
                <span className="font-semibold">
                  {rejectTarget.employee?.firstName} {rejectTarget.employee?.lastName}
                </span>
              </p>
              <textarea
                rows={2}
                value={rejectionNote}
                onChange={(e) => setRejectionNote(e.target.value)}
                placeholder="تێبینی یان هۆکاری ڕەتکردنەوە (ئارەزوومەندانە)..."
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={rejectMutation.isPending}
                onClick={() => rejectMutation.mutate()}
                className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {rejectMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                ڕەتکردنەوە
              </button>
            </div>
          </div>
        </div>
      )}
    </SprintlyPageShell>
  );
}
