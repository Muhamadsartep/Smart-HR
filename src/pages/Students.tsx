import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
} from '@mui/material';
import {
  GraduationCap,
  Users,
  BookOpen,
  Wallet,
  Plus,
  Search,
  Edit2,
  Trash2,
  Bus,
  MapPin,
  Phone,
  RefreshCw,
  X,
  Receipt,
  ArrowUpRight,
  Calendar,
  Fingerprint,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { studentsApi, schoolTransportApi, biometricApi } from '../services/api';
import BiometricEnrollModal, {
  InlineUsbEnrollBox,
  InlineUsbCaptureValue,
} from '../components/BiometricEnrollModal';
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

const PANEL_CLS =
  'bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800';

const INPUT_CLS =
  'w-full h-9 px-3 text-xs sm:text-sm rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0d6e4f] dark:focus:border-emerald-500 transition-colors';

const TH_CLS =
  'px-4 py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200/70 dark:border-slate-800 whitespace-nowrap text-right';

const TD_CLS =
  'px-4 py-3 text-sm text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800/80';

const DIALOG_PAPER_SX = {
  borderRadius: '12px',
  border: '1px solid #E2E8F0',
  boxShadow: '0 20px 50px rgba(15,23,42,0.12)',
};

function fmtMoney(n: number | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { timeZone: 'Asia/Baghdad' });
}

function toInputDate(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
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

function SimplePagination({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (nextPage: number) => void;
}) {
  if (total <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);
  const pageNumbers = buildPageNumbers(safePage, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        پیشاندانی {from}–{to} لە کۆی {total}
      </span>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onChange(Math.max(1, safePage - 1))}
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
              onClick={() => onChange(item)}
              className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                safePage === item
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
          disabled={safePage >= totalPages}
          onClick={() => onChange(Math.min(totalPages, safePage + 1))}
          className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
        >
          <span>دواتر</span>
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

const PAGE_SIZE = 20;

export default function Students() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialRouteId = searchParams.get('routeId') || '';
  const [tab, setTab] = useState<0 | 1 | 2>(0);

  // Filters
  const [showFilters, setShowFilters] = useState(Boolean(initialRouteId));
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [routeFilter, setRouteFilter] = useState(initialRouteId);
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [financeFilter, setFinanceFilter] = useState<'OVERDUE' | 'UNPAID' | 'ALL'>('OVERDUE');
  const [studentsPage, setStudentsPage] = useState(1);
  const [financePage, setFinancePage] = useState(1);

  useEffect(() => {
    const r = searchParams.get('routeId') || '';
    if (r !== routeFilter) {
      setRouteFilter(r);
      setStudentsPage(1);
    }
    if (r) setShowFilters(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (search.trim()) n++;
    if (classFilter) n++;
    if (routeFilter) n++;
    if (paymentFilter !== 'ALL') n++;
    return n;
  }, [search, classFilter, routeFilter, paymentFilter]);

  // Student Modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any | null>(null);
  const [studentForm, setStudentForm] = useState({
    studentCode: '',
    biometricEnrollId: '',
    fullName: '',
    classId: '',
    guardianName: '',
    guardianPhone: '',
    secondaryPhone: '',
    address: '',
    status: 'ACTIVE',
    notes: '',
    routeId: '',
    stopId: '',
  });
  const [studentUsbEnroll, setStudentUsbEnroll] = useState<InlineUsbCaptureValue>({
    usbTemplateBase64: '',
    fingerIndex: 6,
    cardNo: '',
    fpVersion: '10.0',
    autoSyncBiometrics: true,
  });
  const [enrollStudentTarget, setEnrollStudentTarget] = useState<{
    id: string;
    name: string;
    enrollId?: string | null;
  } | null>(null);

  // Class Modal & Roster Modal
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<any | null>(null);
  const [classForm, setClassForm] = useState({
    name: '',
    section: 'A',
    academicYear: '2026-2027',
    capacity: '30',
    homeroomTeacher: '',
  });
  const [viewingClassId, setViewingClassId] = useState<string | null>(null);

  // Installment & Payment Modal
  const [installmentStudentId, setInstallmentStudentId] = useState<string | null>(null);
  const [feeForm, setFeeForm] = useState({
    academicYear: '2026-2027',
    tuitionAmount: '',
    transportFee: '0',
    discountAmount: '0',
    installmentCount: '4',
    firstDueDate: toInputDate(),
    notes: '',
  });
  const [payingInstallment, setPayingInstallment] = useState<any | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentMethod: 'CASH' as 'CASH' | 'CARD' | 'TRANSFER',
    receiptNumber: '',
    paidAt: toInputDate(),
    notes: '',
  });

  // Queries
  const classesQuery = useQuery({
    queryKey: ['school-classes'],
    queryFn: () => studentsApi.getClasses(),
  });

  const routesQuery = useQuery({
    queryKey: ['st-routes-for-students'],
    queryFn: () => schoolTransportApi.getRoutes(),
  });

  const studentsQuery = useQuery({
    queryKey: ['school-students', classFilter, routeFilter, paymentFilter, search],
    queryFn: () =>
      studentsApi.getStudents({
        classId: classFilter || undefined,
        routeId: routeFilter || undefined,
        paymentStatus: paymentFilter,
        search: search.trim() || undefined,
      }),
  });

  const classDetailsQuery = useQuery({
    queryKey: ['school-class-details', viewingClassId],
    queryFn: () => studentsApi.getClassDetails(viewingClassId!),
    enabled: Boolean(viewingClassId),
  });

  const financeQuery = useQuery({
    queryKey: ['students-finance-summary', financeFilter, classFilter],
    queryFn: () => studentsApi.getFinanceSummary(financeFilter, classFilter || undefined),
    enabled: tab === 2,
  });

  const studentInstallmentsQuery = useQuery({
    queryKey: ['student-installments', installmentStudentId],
    queryFn: () => studentsApi.getInstallments(installmentStudentId!),
    enabled: Boolean(installmentStudentId),
  });

  const classes = classesQuery.data ?? [];
  const visibleClasses = useMemo(
    () => (classFilter ? classes.filter((c: any) => c.id === classFilter) : classes),
    [classes, classFilter],
  );
  const routes = routesQuery.data ?? [];
  const students = studentsQuery.data ?? [];
  const financeKpis = financeQuery.data?.kpis ?? {
    totalStudents: 0,
    totalExpected: 0,
    totalCollected: 0,
    totalRemaining: 0,
    overdueInstallmentsCount: 0,
    overdueAmount: 0,
  };
  const financeInstallments = financeQuery.data?.installments ?? [];

  const selectedRouteForForm = useMemo(
    () => routes.find((r: any) => r.id === studentForm.routeId) ?? null,
    [routes, studentForm.routeId],
  );

  // Sync feeForm when opening an existing student's installment modal
  useEffect(() => {
    const plan = studentInstallmentsQuery.data?.feePlan;
    if (plan) {
      setFeeForm({
        academicYear: plan.academicYear || '2026-2027',
        tuitionAmount: String(plan.tuitionAmount ?? ''),
        transportFee: String(plan.transportFee ?? 0),
        discountAmount: String(plan.discountAmount ?? 0),
        installmentCount: String(studentInstallmentsQuery.data?.installments?.length || 4),
        firstDueDate: toInputDate(studentInstallmentsQuery.data?.installments?.[0]?.dueDate),
        notes: plan.notes || '',
      });
    }
  }, [studentInstallmentsQuery.data?.feePlan?.id]);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['school-classes'] });
    queryClient.invalidateQueries({ queryKey: ['school-students'] });
    queryClient.invalidateQueries({ queryKey: ['school-class-details'] });
    queryClient.invalidateQueries({ queryKey: ['students-finance-summary'] });
    queryClient.invalidateQueries({ queryKey: ['student-installments'] });
    // Keep /school-transport in sync automatically
    queryClient.invalidateQueries({ queryKey: ['st-buses'] });
    queryClient.invalidateQueries({ queryKey: ['st-routes'] });
    queryClient.invalidateQueries({ queryKey: ['st-routes-for-students'] });
  };

  // Mutations
  const saveClassMut = useMutation({
    mutationFn: () => {
      const payload = {
        name: classForm.name.trim(),
        section: classForm.section.trim() || 'A',
        academicYear: classForm.academicYear.trim(),
        capacity: Number(classForm.capacity) || 30,
        homeroomTeacher: classForm.homeroomTeacher.trim() || undefined,
      };
      return editingClass
        ? studentsApi.updateClass(editingClass.id, payload)
        : studentsApi.createClass(payload);
    },
    onSuccess: () => {
      toast.success(editingClass ? 'پۆل نوێکرایەوە' : 'پۆلی نوێ زیادکرا');
      setClassModalOpen(false);
      setEditingClass(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'هەڵە لە پاشەکەوتکردنی پۆل'),
  });

  const deleteClassMut = useMutation({
    mutationFn: (id: string) => studentsApi.deleteClass(id),
    onSuccess: () => {
      toast.success('پۆل سڕایەوە');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'سڕینەوەی پۆل سەرکەوتوو نەبوو'),
  });

  const saveStudentMut = useMutation({
    mutationFn: () => {
      const payload = {
        studentCode: studentForm.studentCode.trim() || undefined,
        biometricEnrollId: studentForm.biometricEnrollId.trim() || null,
        fullName: studentForm.fullName.trim(),
        classId: studentForm.classId,
        guardianName: studentForm.guardianName.trim(),
        guardianPhone: studentForm.guardianPhone.trim(),
        secondaryPhone: studentForm.secondaryPhone.trim() || undefined,
        address: studentForm.address.trim() || undefined,
        status: studentForm.status,
        notes: studentForm.notes.trim() || undefined,
        routeId: studentForm.routeId || null,
        stopId: studentForm.routeId ? studentForm.stopId || null : null,
        ...(studentUsbEnroll.usbTemplateBase64.trim()
          ? { usbTemplateBase64: studentUsbEnroll.usbTemplateBase64.trim() }
          : {}),
        ...(studentUsbEnroll.cardNo.trim() ? { cardNo: studentUsbEnroll.cardNo.trim() } : {}),
        fingerIndex: studentUsbEnroll.fingerIndex,
        fpVersion: studentUsbEnroll.fpVersion || '10.0',
        autoSyncBiometrics: studentUsbEnroll.autoSyncBiometrics,
      };
      return editingStudent
        ? studentsApi.updateStudent(editingStudent.id, payload)
        : studentsApi.createStudent(payload);
    },
    onSuccess: () => {
      toast.success(editingStudent ? 'زانیاری خوێندکار نوێکرایەوە' : 'خوێندکار زیادکرا');
      setStudentModalOpen(false);
      setEditingStudent(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'پاشەکەوتکردنی خوێندکار سەرکەوتوو نەبوو'),
  });

  const deleteStudentMut = useMutation({
    mutationFn: (id: string) => studentsApi.deleteStudent(id),
    onSuccess: () => {
      toast.success('خوێندکار سڕایەوە');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'سڕینەوەی خوێندکار سەرکەوتوو نەبوو'),
  });

  const saveFeePlanMut = useMutation({
    mutationFn: () =>
      studentsApi.saveFeePlan(installmentStudentId!, {
        academicYear: feeForm.academicYear.trim() || '2026-2027',
        tuitionAmount: Number(feeForm.tuitionAmount) || 0,
        transportFee: Number(feeForm.transportFee) || 0,
        discountAmount: Number(feeForm.discountAmount) || 0,
        installmentCount: Math.max(1, Math.min(12, Number(feeForm.installmentCount) || 1)),
        firstDueDate: feeForm.firstDueDate,
        notes: feeForm.notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('پلانی قستەکان بە سەرکەوتوویی دروستکرا');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'دروستکردنی قستەکان سەرکەوتوو نەبوو'),
  });

  const payInstallmentMut = useMutation({
    mutationFn: () =>
      studentsApi.payInstallment(payingInstallment.id, {
        amount: Number(payForm.amount),
        paymentMethod: payForm.paymentMethod,
        receiptNumber: payForm.receiptNumber.trim() || undefined,
        paidAt: payForm.paidAt,
        notes: payForm.notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('پارەدان تۆمارکرا');
      setPayingInstallment(null);
      setPayForm({
        amount: '',
        paymentMethod: 'CASH',
        receiptNumber: '',
        paidAt: toInputDate(),
        notes: '',
      });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'تۆمارکردنی پارەدان سەرکەوتوو نەبوو'),
  });

  // Helpers
  const openAddStudent = (presetClassId?: string) => {
    setEditingStudent(null);
    setStudentForm({
      studentCode: '',
      biometricEnrollId: '',
      fullName: '',
      classId: presetClassId || classes[0]?.id || '',
      guardianName: '',
      guardianPhone: '',
      secondaryPhone: '',
      address: '',
      status: 'ACTIVE',
      notes: '',
      routeId: routeFilter || '',
      stopId: '',
    });
    setStudentUsbEnroll({
      usbTemplateBase64: '',
      fingerIndex: 6,
      cardNo: '',
      fpVersion: '10.0',
      autoSyncBiometrics: true,
    });
    setStudentModalOpen(true);
    biometricApi.getNextEnrollId('student')
      .then((res) => {
        if (res?.nextEnrollId) {
          setStudentForm((prev) =>
            prev.biometricEnrollId ? prev : { ...prev, biometricEnrollId: res.nextEnrollId },
          );
        }
      })
      .catch(() => {});
  };

  const openEditStudent = (s: any) => {
    setEditingStudent(s);
    setStudentForm({
      studentCode: s.studentCode || '',
      biometricEnrollId: s.biometricEnrollId || '',
      fullName: s.fullName || '',
      classId: s.classId || '',
      guardianName: s.guardianName || '',
      guardianPhone: s.guardianPhone || '',
      secondaryPhone: s.secondaryPhone || '',
      address: s.address || '',
      status: s.status || 'ACTIVE',
      notes: s.notes || '',
      routeId: s.transportPassenger?.routeId || '',
      stopId: s.transportPassenger?.stopId || '',
    });
    setStudentUsbEnroll({
      usbTemplateBase64: '',
      fingerIndex: 6,
      cardNo: '',
      fpVersion: '10.0',
      autoSyncBiometrics: true,
    });
    setStudentModalOpen(true);
  };

  const openAddClass = () => {
    setEditingClass(null);
    setClassForm({
      name: '',
      section: 'A',
      academicYear: '2026-2027',
      capacity: '30',
      homeroomTeacher: '',
    });
    setClassModalOpen(true);
  };

  const openEditClass = (c: any) => {
    setEditingClass(c);
    setClassForm({
      name: c.name || '',
      section: c.section || 'A',
      academicYear: c.academicYear || '2026-2027',
      capacity: String(c.capacity ?? 30),
      homeroomTeacher: c.homeroomTeacher || '',
    });
    setClassModalOpen(true);
  };

  const openInstallmentsFor = (studentId: string) => {
    setPayingInstallment(null);
    setFeeForm({
      academicYear: '2026-2027',
      tuitionAmount: '',
      transportFee: '0',
      discountAmount: '0',
      installmentCount: '4',
      firstDueDate: toInputDate(),
      notes: '',
    });
    setInstallmentStudentId(studentId);
  };

  const computedNetTotal = Math.max(
    0,
    (Number(feeForm.tuitionAmount) || 0) +
      (Number(feeForm.transportFee) || 0) -
      (Number(feeForm.discountAmount) || 0),
  );

  const renderPaymentBadge = (fs: any) => {
    if (!fs || fs.paymentStatus === 'NO_PLAN') {
      return <SprintlyDotBadge variant="slate" label="بێ پلان" />;
    }
    if (fs.paymentStatus === 'PAID') {
      return <SprintlyDotBadge variant="emerald" label="تەواودراو" />;
    }
    if (fs.paymentStatus === 'OVERDUE') {
      return (
        <SprintlyDotBadge
          variant="rose"
          label={`دواکەوتوو • ${fmtMoney(fs.remaining)}`}
          className="tabular-nums"
        />
      );
    }
    return (
      <SprintlyDotBadge
        variant="amber"
        label={`قەرزدار • ${fmtMoney(fs.remaining)}`}
        className="tabular-nums"
      />
    );
  };

  return (
    <SprintlyPageShell
      parentLabel="خوێندکاران"
      title="بەڕێوەبردنی خوێندکاران و قست"
      actions={
        <>
          <button
            type="button"
            onClick={() => navigate('/school-transport')}
            className={SPRINTLY_SECONDARY_BTN_CLS}
          >
            <Bus className="w-3.5 h-3.5 text-slate-500" />
            <span>پاسی مەکتەب</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={invalidateAll}
            title="نوێکردنەوە"
            className={`${SPRINTLY_SECONDARY_BTN_CLS} !px-2.5`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${studentsQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={openAddClass}
            className={SPRINTLY_SECONDARY_BTN_CLS}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#0d6e4f] dark:text-emerald-400" />
            <span>پۆلی نوێ</span>
          </button>

          <button
            type="button"
            onClick={() => openAddStudent()}
            className={SPRINTLY_PRIMARY_BTN_CLS}
          >
            <Plus className="w-4 h-4" />
            <span>خوێندکاری نوێ</span>
          </button>
        </>
      }
    >
      {/* Underline Tabs + Collapsible Filter Trigger */}
      <div className="border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-end justify-between gap-2">
        <SprintlyUnderlineTabs<'0' | '1' | '2'>
          activeTab={String(tab) as '0' | '1' | '2'}
          onChange={(k) => setTab(Number(k) as 0 | 1 | 2)}
          tabs={[
            {
              key: '0',
              label: 'خوێندکاران',
              count: students.length,
              icon: <Users className="w-3.5 h-3.5" />,
            },
            {
              key: '1',
              label: 'پۆلەکان',
              count: classes.length,
              icon: <BookOpen className="w-3.5 h-3.5" />,
            },
            {
              key: '2',
              label: 'قست و پارەدان',
              count: tab === 2 ? financeInstallments.length : undefined,
              icon: <Wallet className="w-3.5 h-3.5" />,
            },
          ]}
        />

        {tab === 0 && (
          <div className="pb-2">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`${SPRINTLY_SECONDARY_BTN_CLS} !h-8 !px-2.5 ${
                showFilters || activeFilterCount > 0
                  ? '!border-[#0d6e4f]/50 !text-[#0d6e4f] dark:!text-emerald-400'
                  : ''
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فلتەر</span>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#0d6e4f] text-white text-[10px] font-semibold tabular-nums leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 0: STUDENTS                                                   */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {tab === 0 && (
        <div className="space-y-4">
          {/* Collapsible Filter Bar */}
          {showFilters && (
            <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 p-3">
              <SprintlyFilterBar>
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setStudentsPage(1);
                    }}
                    placeholder="گەڕان بە ناو، کۆد، یان تەلەفۆن..."
                    className={`${SPRINTLY_CONTROL_CLS} w-full pe-9`}
                  />
                </div>

                <select
                  value={classFilter}
                  onChange={(e) => {
                    setClassFilter(e.target.value);
                    setStudentsPage(1);
                  }}
                  className={`${SPRINTLY_CONTROL_CLS} min-w-[160px]`}
                >
                  <option value="">هەموو پۆلەکان</option>
                  {classes.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.section}) — {c.academicYear}
                    </option>
                  ))}
                </select>

                <select
                  value={routeFilter}
                  onChange={(e) => {
                    const v = e.target.value;
                    setRouteFilter(v);
                    setStudentsPage(1);
                    if (v) setSearchParams({ routeId: v });
                    else setSearchParams({});
                  }}
                  className={`${SPRINTLY_CONTROL_CLS} min-w-[160px]`}
                >
                  <option value="">هەموو هێڵەکانی پاس</option>
                  {routes.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>

                <select
                  value={paymentFilter}
                  onChange={(e) => {
                    setPaymentFilter(e.target.value);
                    setStudentsPage(1);
                  }}
                  className={`${SPRINTLY_CONTROL_CLS} min-w-[155px]`}
                >
                  <option value="ALL">دۆخی قست: هەمووان</option>
                  <option value="OWING">قەرزدار (ماوەی هەیە)</option>
                  <option value="OVERDUE">دواکەوتوو</option>
                  <option value="PAID">تەواودراو</option>
                </select>

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setClassFilter('');
                      setRouteFilter('');
                      setPaymentFilter('ALL');
                      setStudentsPage(1);
                      setSearchParams({});
                    }}
                    className={SPRINTLY_SECONDARY_BTN_CLS}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>پاککردنەوە</span>
                  </button>
                )}
              </SprintlyFilterBar>
            </div>
          )}

          {/* Students Floating Table */}
          {studentsQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-16 flex justify-center`}>
              <CircularProgress size={26} />
            </div>
          ) : students.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 text-center space-y-3`}>
              <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <GraduationCap className="w-6 h-6 text-slate-400" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                هیچ خوێندکارێک نەدۆزرایەوە
              </p>
              <p className="text-xs text-slate-500">
                بۆ دەستپێک پۆلێک دروست بکە و پاشان خوێندکار زیاد بکە.
              </p>
            </div>
          ) : (
            <>
              <SprintlyTable minWidthClass="min-w-[820px]">
                <SprintlyThead>
                  <th className="px-4 pb-2 font-medium text-right">ناوی خوێندکار</th>
                  <th className="px-4 pb-2 font-medium text-right">پۆل</th>
                  <th className="px-4 pb-2 font-medium text-right">سەرپەرشتیار و تەلەفۆن</th>
                  <th className="px-4 pb-2 font-medium text-right">پاس / وێستگە</th>
                  <th className="px-4 pb-2 font-medium text-right">دۆخی قست</th>
                  <th className="px-4 pb-2 font-medium text-right">کردارەکان</th>
                </SprintlyThead>
                <tbody>
                  {students
                    .slice(
                      (Math.min(studentsPage, Math.max(1, Math.ceil(students.length / PAGE_SIZE))) - 1) * PAGE_SIZE,
                      Math.min(studentsPage, Math.max(1, Math.ceil(students.length / PAGE_SIZE))) * PAGE_SIZE,
                    )
                    .map((s: any) => (
                      <SprintlyRow key={s.id}>
                        <SprintlyTd first>
                          <div className="font-semibold text-slate-900 dark:text-white">{s.fullName}</div>
                          {s.studentCode && (
                            <span
                              dir="ltr"
                              title="کۆدی چوونەژوورەوەی دایک و باوک (/parent)"
                              className="inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200 tabular-nums"
                            >
                              {s.studentCode}
                            </span>
                          )}
                        </SprintlyTd>
                        <SprintlyTd>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {s.schoolClass?.name} ({s.schoolClass?.section})
                          </span>
                        </SprintlyTd>
                        <SprintlyTd>
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {s.guardianName}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 font-mono tabular-nums inline-flex items-center gap-1 mt-0.5"
                            dir="ltr"
                          >
                            <Phone className="w-3 h-3" />
                            {s.guardianPhone}
                          </div>
                        </SprintlyTd>
                        <SprintlyTd>
                          {s.transportPassenger?.route ? (
                            <div className="space-y-0.5">
                              <div className="inline-flex items-center gap-1 text-xs font-medium text-[#0d6e4f] dark:text-emerald-400">
                                <Bus className="w-3.5 h-3.5" />
                                <span>{s.transportPassenger.route.name}</span>
                              </div>
                              {s.transportPassenger.stop?.name && (
                                <div className="text-[11px] text-slate-500 flex items-center gap-1">
                                  <MapPin className="w-3 h-3" />
                                  <span>{s.transportPassenger.stop.name}</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">بێ پاس</span>
                          )}
                        </SprintlyTd>
                        <SprintlyTd>{renderPaymentBadge(s.feeSummary)}</SprintlyTd>
                        <SprintlyTd last>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openInstallmentsFor(s.id)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium text-[#0d6e4f] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/80 transition-colors cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>قستەکان</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEnrollStudentTarget({
                                  id: s.id,
                                  name: s.fullName,
                                  enrollId: s.biometricEnrollId || null,
                                })
                              }
                              title="تۆمارکردنی پەنجەمۆر"
                              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                            >
                              <Fingerprint className="w-3.5 h-3.5" />
                              <span>پەنجەمۆر</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStudent(s)}
                              title="دەستکاری"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-slate-800 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`دڵنیایت لە سڕینەوەی ${s.fullName}؟`)) {
                                  deleteStudentMut.mutate(s.id);
                                }
                              }}
                              title="سڕینەوە"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </SprintlyTd>
                      </SprintlyRow>
                    ))}
                </tbody>
              </SprintlyTable>
              <SimplePagination
                page={studentsPage}
                total={students.length}
                pageSize={PAGE_SIZE}
                onChange={setStudentsPage}
              />
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: CLASSES                                                    */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {tab === 1 && (
        <div className="space-y-4">
          {classes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  value={classFilter}
                  onChange={(e) => {
                    setClassFilter(e.target.value);
                    setStudentsPage(1);
                    setFinancePage(1);
                  }}
                  className={`${SPRINTLY_CONTROL_CLS} min-w-[180px]`}
                >
                  <option value="">هەموو پۆلەکان</option>
                  {classes.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.section}) — {c.academicYear}
                    </option>
                  ))}
                </select>
                {classFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setClassFilter('');
                      setStudentsPage(1);
                      setFinancePage(1);
                    }}
                    className={SPRINTLY_SECONDARY_BTN_CLS}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>پاککردنەوە</span>
                  </button>
                )}
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {visibleClasses.length} پۆل
              </span>
            </div>
          )}

          {classesQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-16 flex justify-center`}>
              <CircularProgress size={26} />
            </div>
          ) : classes.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 text-center space-y-3`}>
              <div className="w-12 h-12 mx-auto rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                <BookOpen className="w-6 h-6 text-slate-400" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                هیچ پۆلێک زیاد نەکراوە
              </p>
              <button
                type="button"
                onClick={openAddClass}
                className={SPRINTLY_PRIMARY_BTN_CLS}
              >
                <Plus className="w-4 h-4" />
                <span>زیادکردنی یەکەم پۆل</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleClasses.map((c: any) => {
                const pct = c.capacityUsagePct ?? 0;
                const barColor =
                  pct >= 95 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-[#0d6e4f] dark:bg-emerald-500';
                return (
                  <div
                    key={c.id}
                    className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 overflow-hidden flex flex-col justify-between hover:border-emerald-300 dark:hover:border-emerald-700/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setViewingClassId(c.id)}
                      className="p-5 text-right flex-1 space-y-3.5 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                            {c.name} — بەشی {c.section}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{c.academicYear}</p>
                        </div>
                        <span
                          className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-[#0d6e4f] border border-emerald-200/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 tabular-nums"
                          dir="ltr"
                        >
                          {c.totalStudents} / {c.capacity}
                        </span>
                      </div>

                      {/* Capacity Bar */}
                      <div className="space-y-1.5">
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>توانای پۆل</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                            {pct}%
                          </span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                        <span className="text-slate-400">مامۆستای پۆل: </span>
                        <span className="font-medium">{c.homeroomTeacher || 'دیاری نەکراوە'}</span>
                      </div>
                    </button>

                    <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingClassId(c.id)}
                        className="text-xs font-medium text-[#0d6e4f] dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        بینینی خوێندکارانی پۆل
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditClass(c)}
                          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                          title="دەستکاری"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`دڵنیایت لە سڕینەوەی ${c.name}؟`)) {
                              deleteClassMut.mutate(c.id);
                            }
                          }}
                          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="سڕینەوە"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: INSTALLMENTS & FINANCE                                     */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {tab === 2 && (
        <div className="space-y-4">
          {/* Compact Inline Summary Strip + Quick Filters */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400">کۆی چاوەڕوانکراو:</span>
                <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                  {fmtMoney(financeKpis.totalExpected)}
                </span>
              </div>
              <span className="hidden sm:inline h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                <span className="text-slate-500 dark:text-slate-400">وەرگیراو:</span>
                <span className="font-bold text-[#0d6e4f] dark:text-emerald-400 tabular-nums">
                  {fmtMoney(financeKpis.totalCollected)}
                </span>
              </div>
              <span className="hidden sm:inline h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                <span className="text-slate-500 dark:text-slate-400">ماوە:</span>
                <span className="font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                  {fmtMoney(financeKpis.totalRemaining)}
                </span>
              </div>
              <span className="hidden sm:inline h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                <span className="text-slate-500 dark:text-slate-400">دواکەوتوو:</span>
                <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {financeKpis.overdueInstallmentsCount}{' '}
                  <span className="font-medium text-rose-500">
                    ({fmtMoney(financeKpis.overdueAmount)})
                  </span>
                </span>
              </div>
            </div>

            <SprintlyFilterBar>
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setFinancePage(1);
                  setStudentsPage(1);
                }}
                className={`${SPRINTLY_CONTROL_CLS} min-w-[165px]`}
              >
                <option value="">هەموو پۆلەکان</option>
                {classes.map((c: any) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.section}) — {c.academicYear}
                  </option>
                ))}
              </select>

              {[
                { key: 'OVERDUE' as const, label: 'دواکەوتووەکان' },
                { key: 'UNPAID' as const, label: 'نەدراوەکان' },
                { key: 'ALL' as const, label: 'هەمووان' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    setFinanceFilter(f.key);
                    setFinancePage(1);
                  }}
                  className={`h-9 px-3.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    financeFilter === f.key
                      ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </SprintlyFilterBar>
          </div>

          {/* Installments Floating Table */}
          {financeQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-16 flex justify-center`}>
              <CircularProgress size={26} />
            </div>
          ) : financeInstallments.length === 0 ? (
            <div className={`${PANEL_CLS} py-12 text-center text-sm text-slate-500`}>
              هیچ قستێک لەم بەشەدا نییە.
            </div>
          ) : (
            <>
              <SprintlyTable minWidthClass="min-w-[840px]">
                <SprintlyThead>
                  <th className="px-4 pb-2 font-medium text-right">خوێندکار</th>
                  <th className="px-4 pb-2 font-medium text-right">پۆل</th>
                  <th className="px-4 pb-2 font-medium text-right">قست</th>
                  <th className="px-4 pb-2 font-medium text-right">بەرواری دان</th>
                  <th className="px-4 pb-2 font-medium text-right">بڕی قست</th>
                  <th className="px-4 pb-2 font-medium text-right">دراوە / ماوە</th>
                  <th className="px-4 pb-2 font-medium text-right">دۆخ</th>
                  <th className="px-4 pb-2 font-medium text-right">کردار</th>
                </SprintlyThead>
                <tbody>
                  {financeInstallments
                    .slice(
                      (Math.min(financePage, Math.max(1, Math.ceil(financeInstallments.length / PAGE_SIZE))) - 1) * PAGE_SIZE,
                      Math.min(financePage, Math.max(1, Math.ceil(financeInstallments.length / PAGE_SIZE))) * PAGE_SIZE,
                    )
                    .map((inst: any) => (
                      <SprintlyRow
                        key={inst.id}
                        tone={
                          inst.status === 'OVERDUE'
                            ? 'rose'
                            : inst.status === 'PAID'
                              ? 'emerald'
                              : 'default'
                        }
                      >
                        <SprintlyTd first>
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {inst.student?.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums" dir="ltr">
                            {inst.student?.guardianPhone}
                          </div>
                        </SprintlyTd>
                        <SprintlyTd>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            {inst.student?.schoolClass?.name} ({inst.student?.schoolClass?.section})
                          </span>
                        </SprintlyTd>
                        <SprintlyTd className="text-slate-700 dark:text-slate-200">{inst.title}</SprintlyTd>
                        <SprintlyTd className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300" dir="ltr">
                          {fmtDate(inst.dueDate)}
                        </SprintlyTd>
                        <SprintlyTd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                          {fmtMoney(inst.amount)}
                        </SprintlyTd>
                        <SprintlyTd className="text-xs tabular-nums">
                          <div className="text-[#0d6e4f] dark:text-emerald-400 font-medium">
                            دراو: {fmtMoney(inst.paidAmount)}
                          </div>
                          <div className="text-amber-700 dark:text-amber-400 font-medium">
                            ماوە: {fmtMoney(inst.remaining)}
                          </div>
                        </SprintlyTd>
                        <SprintlyTd>
                          {inst.status === 'PAID' ? (
                            <SprintlyDotBadge variant="emerald" label="تەواودراو" />
                          ) : inst.status === 'OVERDUE' ? (
                            <SprintlyDotBadge variant="rose" label="دواکەوتوو" />
                          ) : inst.status === 'PARTIAL' ? (
                            <SprintlyDotBadge variant="amber" label="قەرزدار" />
                          ) : (
                            <SprintlyDotBadge variant="slate" label="چاوەڕوان" />
                          )}
                        </SprintlyTd>
                        <SprintlyTd last>
                          <button
                            type="button"
                            onClick={() => openInstallmentsFor(inst.studentId)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium text-[#0d6e4f] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/80 transition-colors cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>وەرگرتن</span>
                          </button>
                        </SprintlyTd>
                      </SprintlyRow>
                    ))}
                </tbody>
              </SprintlyTable>
              <SimplePagination
                page={financePage}
                total={financeInstallments.length}
                pageSize={PAGE_SIZE}
                onChange={setFinancePage}
              />
            </>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: ADD / EDIT STUDENT                                         */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <Dialog
        open={studentModalOpen}
        onClose={() => setStudentModalOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          {editingStudent ? 'دەستکاریکردنی خوێندکار' : 'زیادکردنی خوێندکاری نوێ'}
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-3" dir="rtl">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">ناوی سیانی خوێندکار *</label>
                <input
                  type="text"
                  value={studentForm.fullName}
                  onChange={(e) => setStudentForm({ ...studentForm, fullName: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  کۆدی خوێندکار (پۆرتاڵی دایک و باوک)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="خۆکار"
                  value={studentForm.studentCode}
                  onChange={(e) => setStudentForm({ ...studentForm, studentCode: e.target.value })}
                  className={`${INPUT_CLS} text-right font-mono tabular-nums`}
                />
                {editingStudent && studentForm.studentCode && (
                  <p className="text-[10px] text-slate-400 mt-1">
                    لینک: <span dir="ltr" className="font-mono">/parent</span>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  پۆل *
                </label>
                <select
                  value={studentForm.classId}
                  onChange={(e) => setStudentForm({ ...studentForm, classId: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەڵبژاردنی پۆل...</option>
                  {classes.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.section}) — {c.academicYear}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  دۆخی خوێندکار
                </label>
                <select
                  value={studentForm.status}
                  onChange={(e) => setStudentForm({ ...studentForm, status: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="ACTIVE">چالاک</option>
                  <option value="INACTIVE">ناچالاک</option>
                  <option value="GRADUATED">دەرچوو</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  ژمارەی پەنجەمۆر (10001+)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  placeholder="10001"
                  value={studentForm.biometricEnrollId}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, biometricEnrollId: e.target.value })
                  }
                  className={`${INPUT_CLS} text-right font-mono`}
                />
              </div>
            </div>

            <div className="pt-0.5">
              <InlineUsbEnrollBox
                value={studentUsbEnroll}
                onChange={setStudentUsbEnroll}
                enrollHint="خوێندکارەکان لە 10001+ ژمارە دەدرێن و پەنجەمۆریان ناچێتە ناو مووچەی کارمەندان."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">ناوی سەرپەرشتیار *</label>
                <input
                  type="text"
                  value={studentForm.guardianName}
                  onChange={(e) => setStudentForm({ ...studentForm, guardianName: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">تەلەفۆنی سەرپەرشتیار *</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={studentForm.guardianPhone}
                  onChange={(e) => setStudentForm({ ...studentForm, guardianPhone: e.target.value })}
                  className={`${INPUT_CLS} text-right`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">تەلەفۆنی دووەم</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={studentForm.secondaryPhone}
                  onChange={(e) => setStudentForm({ ...studentForm, secondaryPhone: e.target.value })}
                  className={`${INPUT_CLS} text-right`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">ناونیشان</label>
                <input
                  type="text"
                  value={studentForm.address}
                  onChange={(e) => setStudentForm({ ...studentForm, address: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
            </div>

            {/* Optional Bus Transport Sync */}
            <div className="p-3 rounded-[10px] bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-800/40 space-y-2.5">
              <div className="text-xs font-bold text-indigo-800 dark:text-indigo-300 inline-flex items-center gap-1.5">
                <Bus className="w-3.5 h-3.5" />
                <span>بەستنەوەی خۆکار بە پاسی مەکتەب (ئارەزوومەندانە)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">هێڵی پاس</label>
                  <select
                    value={studentForm.routeId}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, routeId: e.target.value, stopId: '' })
                    }
                    className={INPUT_CLS}
                  >
                    <option value="">بێ پاس</option>
                    {routes.map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">وێستگە</label>
                  <select
                    value={studentForm.stopId}
                    disabled={!studentForm.routeId}
                    onChange={(e) => setStudentForm({ ...studentForm, stopId: e.target.value })}
                    className={`${INPUT_CLS} disabled:opacity-50`}
                  >
                    <option value="">بێ وێستگەی دیاریکراو</option>
                    {(selectedRouteForForm?.stops ?? []).map((st: any) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                        {st.scheduledTime ? ` (${st.scheduledTime})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            onClick={() => setStudentModalOpen(false)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={
              !studentForm.fullName.trim() ||
              !studentForm.classId ||
              !studentForm.guardianName.trim() ||
              !studentForm.guardianPhone.trim() ||
              saveStudentMut.isPending
            }
            onClick={() => saveStudentMut.mutate()}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            پاشەکەوتکردن
          </button>
        </DialogActions>
      </Dialog>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: ADD / EDIT CLASS                                           */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <Dialog
        open={classModalOpen}
        onClose={() => setClassModalOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          {editingClass ? 'دەستکاریکردنی پۆل' : 'زیادکردنی پۆلی نوێ'}
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-3" dir="rtl">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">ناوی پۆل *</label>
                <input
                  type="text"
                  value={classForm.name}
                  onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                  placeholder="نموونە: پۆلی ١"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">بەش</label>
                <input
                  type="text"
                  value={classForm.section}
                  onChange={(e) => setClassForm({ ...classForm, section: e.target.value })}
                  placeholder="A / أ"
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">ساڵی خوێندن *</label>
                <input
                  type="text"
                  dir="ltr"
                  value={classForm.academicYear}
                  onChange={(e) => setClassForm({ ...classForm, academicYear: e.target.value })}
                  className={`${INPUT_CLS} text-right`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">توانای پۆل</label>
                <input
                  type="number"
                  min={1}
                  dir="ltr"
                  value={classForm.capacity}
                  onChange={(e) => setClassForm({ ...classForm, capacity: e.target.value })}
                  className={`${INPUT_CLS} text-right`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">مامۆستای پۆل</label>
              <input
                type="text"
                value={classForm.homeroomTeacher}
                onChange={(e) => setClassForm({ ...classForm, homeroomTeacher: e.target.value })}
                className={INPUT_CLS}
              />
            </div>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            onClick={() => setClassModalOpen(false)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={!classForm.name.trim() || !classForm.academicYear.trim() || saveClassMut.isPending}
            onClick={() => saveClassMut.mutate()}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            پاشەکەوتکردن
          </button>
        </DialogActions>
      </Dialog>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: VIEW CLASS ROSTER                                          */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <Dialog
        open={Boolean(viewingClassId)}
        onClose={() => setViewingClassId(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            خوێندکارانی {classDetailsQuery.data?.name || ''}{' '}
            {classDetailsQuery.data?.section ? `(${classDetailsQuery.data.section})` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              const cid = viewingClassId!;
              setViewingClassId(null);
              openAddStudent(cid);
            }}
            className="inline-flex items-center gap-1 h-8 px-3 rounded-[6px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>خوێندکاری نوێ</span>
          </button>
        </DialogTitle>
        <DialogContent dividers>
          {classDetailsQuery.isLoading ? (
            <div className="py-10 flex justify-center">
              <CircularProgress size={24} />
            </div>
          ) : (classDetailsQuery.data?.students?.length ?? 0) === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">هیچ خوێندکارێک لەم پۆلەدا نییە.</p>
          ) : (
            <div className="overflow-x-auto" dir="rtl">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr>
                    <th className={TH_CLS}>ناو</th>
                    <th className={TH_CLS}>سەرپەرشتیار</th>
                    <th className={TH_CLS}>پاس</th>
                    <th className={TH_CLS}>دۆخی قست</th>
                    <th className={TH_CLS}>قست</th>
                  </tr>
                </thead>
                <tbody>
                  {classDetailsQuery.data.students.map((st: any) => (
                    <tr key={st.id} className="hover:bg-[#F8FAFC]">
                      <td className={`${TD_CLS} font-bold`}>{st.fullName}</td>
                      <td className={TD_CLS}>
                        <div className="text-xs">{st.guardianName}</div>
                        <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                          {st.guardianPhone}
                        </div>
                      </td>
                      <td className={TD_CLS}>{st.transportPassenger?.route?.name || 'بێ پاس'}</td>
                      <td className={TD_CLS}>{renderPaymentBadge(st.feeSummary)}</td>
                      <td className={TD_CLS}>
                        <button
                          type="button"
                          onClick={() => openInstallmentsFor(st.id)}
                          className="h-7 px-2.5 rounded-[6px] text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 cursor-pointer"
                        >
                          قستەکان
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <button
            type="button"
            onClick={() => setViewingClassId(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-700 bg-[#F1F5F9] hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: STUDENT INSTALLMENTS & PAYMENT                             */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <Dialog
        open={Boolean(installmentStudentId)}
        onClose={() => {
          setInstallmentStudentId(null);
          setPayingInstallment(null);
        }}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            قست و پارەدان — {studentInstallmentsQuery.data?.student?.fullName || '...'}
          </span>
          <button
            type="button"
            onClick={() => {
              setInstallmentStudentId(null);
              setPayingInstallment(null);
            }}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </DialogTitle>
        <DialogContent dividers>
          {studentInstallmentsQuery.isLoading ? (
            <div className="py-10 flex justify-center">
              <CircularProgress size={24} />
            </div>
          ) : (
            <div className="space-y-5" dir="rtl">
              {/* Fee Plan Builder */}
              <div className="p-4 rounded-[10px] bg-[#F8FAFC] dark:bg-slate-900/50 border border-[#E2E8F0] space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="text-xs font-bold text-[#0F172A] dark:text-white inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                    <span>پلانی کرێ و دابەشکردنی قست</span>
                  </h4>
                  <span className="text-xs font-bold text-indigo-700 tabular-nums">
                    کۆی گشتی: {fmtMoney(computedNetTotal)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">کرێی خوێندن</label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={feeForm.tuitionAmount}
                      onChange={(e) => setFeeForm({ ...feeForm, tuitionAmount: e.target.value })}
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">کرێی پاس</label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={feeForm.transportFee}
                      onChange={(e) => setFeeForm({ ...feeForm, transportFee: e.target.value })}
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">داشکاندن</label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={feeForm.discountAmount}
                      onChange={(e) => setFeeForm({ ...feeForm, discountAmount: e.target.value })}
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">ژمارەی قست (1-12)</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      dir="ltr"
                      value={feeForm.installmentCount}
                      onChange={(e) => setFeeForm({ ...feeForm, installmentCount: e.target.value })}
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">ساڵی خوێندن</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={feeForm.academicYear}
                      onChange={(e) => setFeeForm({ ...feeForm, academicYear: e.target.value })}
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">بەرواری یەکەم قست</label>
                    <input
                      type="date"
                      dir="ltr"
                      value={feeForm.firstDueDate}
                      onChange={(e) => setFeeForm({ ...feeForm, firstDueDate: e.target.value })}
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={computedNetTotal <= 0 || saveFeePlanMut.isPending}
                    onClick={() => saveFeePlanMut.mutate()}
                    className="h-10 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    دروستکردن / دابەشکردنی قست
                  </button>
                </div>
              </div>

              {/* Record Payment Sub-panel */}
              {payingInstallment && (
                <div className="p-4 rounded-[10px] bg-emerald-50/70 border border-emerald-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-emerald-800">
                      تۆمارکردنی پارەدان بۆ {payingInstallment.title} (ماوە: {fmtMoney(payingInstallment.remaining)})
                    </h4>
                    <button
                      type="button"
                      onClick={() => setPayingInstallment(null)}
                      className="text-xs font-bold text-slate-500 cursor-pointer"
                    >
                      پاشگەزبوونەوە
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">بڕی پارەدان *</label>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        dir="ltr"
                        value={payForm.amount}
                        onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                        className={`${INPUT_CLS} text-right`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">شێواز</label>
                      <select
                        value={payForm.paymentMethod}
                        onChange={(e) =>
                          setPayForm({ ...payForm, paymentMethod: e.target.value as any })
                        }
                        className={INPUT_CLS}
                      >
                        <option value="CASH">کاش (Cash)</option>
                        <option value="TRANSFER">حەواڵە (Transfer)</option>
                        <option value="CARD">کارت (Card)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">ژمارەی پسوولە</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={payForm.receiptNumber}
                        onChange={(e) => setPayForm({ ...payForm, receiptNumber: e.target.value })}
                        className={`${INPUT_CLS} text-right`}
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={!payForm.amount || Number(payForm.amount) <= 0 || payInstallmentMut.isPending}
                        onClick={() => payInstallmentMut.mutate()}
                        className="w-full h-10 rounded-[8px] text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        تۆمارکردنی پارەدان
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Installments Table */}
              <div>
                <h4 className="text-xs font-bold text-[#0F172A] mb-2">لیستی قستەکان</h4>
                {(studentInstallmentsQuery.data?.installments?.length ?? 0) === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-[8px] border border-dashed border-[#CBD5E1] text-center">
                    هێشتا هیچ قستێک بۆ ئەم خوێندکارە دروست نەکراوە.
                  </p>
                ) : (
                  <div className="rounded-[10px] border border-[#E2E8F0] overflow-x-auto">
                    <table className="w-full text-right border-collapse">
                      <thead>
                        <tr>
                          <th className={TH_CLS}>قست</th>
                          <th className={TH_CLS}>بەروار</th>
                          <th className={TH_CLS}>بڕ</th>
                          <th className={TH_CLS}>دراو</th>
                          <th className={TH_CLS}>ماوە</th>
                          <th className={TH_CLS}>دۆخ</th>
                          <th className={TH_CLS}>کردار</th>
                        </tr>
                      </thead>
                      <tbody>
                        {studentInstallmentsQuery.data.installments.map((inst: any) => (
                          <tr key={inst.id}>
                            <td className={`${TD_CLS} font-bold`}>{inst.title}</td>
                            <td className={`${TD_CLS} font-mono text-xs`} dir="ltr">
                              {fmtDate(inst.dueDate)}
                            </td>
                            <td className={`${TD_CLS} tabular-nums`}>{fmtMoney(inst.amount)}</td>
                            <td className={`${TD_CLS} text-emerald-700 font-semibold tabular-nums`}>
                              {fmtMoney(inst.paidAmount)}
                            </td>
                            <td className={`${TD_CLS} text-amber-700 font-semibold tabular-nums`}>
                              {fmtMoney(inst.remaining)}
                            </td>
                            <td className={TD_CLS}>
                              {inst.status === 'PAID'
                                ? 'دراوە'
                                : inst.status === 'OVERDUE'
                                ? 'دواکەوتوو'
                                : inst.status === 'PARTIAL'
                                ? 'نیوەی دراوە'
                                : 'چاوەڕوان'}
                            </td>
                            <td className={TD_CLS}>
                              {inst.status !== 'PAID' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayingInstallment(inst);
                                    setPayForm({
                                      amount: String(inst.remaining),
                                      paymentMethod: 'CASH',
                                      receiptNumber: '',
                                      paidAt: toInputDate(),
                                      notes: '',
                                    });
                                  }}
                                  className="h-7 px-2.5 rounded-[6px] text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
                                >
                                  پارەدان
                                </button>
                              ) : (
                                <span className="text-xs text-emerald-600 font-bold">✓</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Payment History */}
              {(studentInstallmentsQuery.data?.payments?.length ?? 0) > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-[#0F172A] mb-2">مێژووی پارەدانەکان</h4>
                  <div className="space-y-1.5">
                    {studentInstallmentsQuery.data.payments.map((p: any) => (
                      <div
                        key={p.id}
                        className="px-3 py-2 rounded-[8px] border border-[#E2E8F0] flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#0F172A]">{p.installment?.title}</span>
                          <span className="text-slate-400 mx-2">•</span>
                          <span className="font-mono text-slate-500" dir="ltr">{fmtDate(p.paidAt)}</span>
                          {p.receiptNumber && (
                            <span className="text-slate-500 mx-2">پسوولە: {p.receiptNumber}</span>
                          )}
                        </div>
                        <span className="font-bold text-emerald-700 tabular-nums">
                          {fmtMoney(p.amount)} ({p.paymentMethod})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <BiometricEnrollModal
        open={Boolean(enrollStudentTarget)}
        onClose={() => setEnrollStudentTarget(null)}
        entityType="student"
        employee={enrollStudentTarget}
      />
    </SprintlyPageShell>
  );
}
