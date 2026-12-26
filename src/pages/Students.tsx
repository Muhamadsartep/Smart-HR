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
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  X,
  Receipt,
  ArrowUpRight,
  Calendar,
  Fingerprint,
} from 'lucide-react';
import { studentsApi, schoolTransportApi, biometricApi } from '../services/api';
import BiometricEnrollModal, {
  InlineUsbEnrollBox,
  InlineUsbCaptureValue,
} from '../components/BiometricEnrollModal';
import { toast } from '../lib/toast';

const PANEL_CLS =
  'bg-white dark:bg-[#1a1d24] rounded-[12px] border border-[#E2E8F0] dark:border-slate-700/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

const INPUT_CLS =
  'w-full h-10 px-3 text-sm rounded-[8px] border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors';

const TH_CLS =
  'px-4 py-3 text-xs font-bold text-[#0F172A] dark:text-slate-200 bg-[#F8FAFC] dark:bg-slate-900/80 border-b border-[#E2E8F0] dark:border-slate-700 whitespace-nowrap text-right';

const TD_CLS =
  'px-4 py-3 text-sm text-[#1E293B] dark:text-slate-200 border-b border-[#F1F5F9] dark:border-slate-800/80';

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

export default function Students() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialRouteId = searchParams.get('routeId') || '';
  const [tab, setTab] = useState<0 | 1 | 2>(0);

  // Filters
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [routeFilter, setRouteFilter] = useState(initialRouteId);
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [financeFilter, setFinanceFilter] = useState<'OVERDUE' | 'UNPAID' | 'ALL'>('OVERDUE');

  useEffect(() => {
    const r = searchParams.get('routeId') || '';
    if (r !== routeFilter) setRouteFilter(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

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
    queryKey: ['students-finance-summary', financeFilter],
    queryFn: () => studentsApi.getFinanceSummary(financeFilter),
    enabled: tab === 2,
  });

  const studentInstallmentsQuery = useQuery({
    queryKey: ['student-installments', installmentStudentId],
    queryFn: () => studentsApi.getInstallments(installmentStudentId!),
    enabled: Boolean(installmentStudentId),
  });

  const classes = classesQuery.data ?? [];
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
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
          بێ پلان
        </span>
      );
    }
    if (fs.paymentStatus === 'PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          تەواودراو
        </span>
      );
    }
    if (fs.paymentStatus === 'OVERDUE') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
          <AlertTriangle className="w-3 h-3" />
          دواکەوتوو • {fmtMoney(fs.remaining)}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
        <Clock className="w-3 h-3" />
        ماوە: {fmtMoney(fs.remaining)}
      </span>
    );
  };

  return (
    <div dir="rtl" className="p-4 sm:p-6 max-w-[1440px] mx-auto font-sans">
      {/* Header */}
      <div className="mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[12px] bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-100 dark:border-indigo-800/50 flex items-center justify-center flex-shrink-0">
            <GraduationCap className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-white tracking-tight">
              خوێندکاران، پۆلەکان و قستەکان
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 mt-0.5">
              بەڕێوەبردنی خوێندکاران، بەستنەوەی خۆکار بە پاسی مەکتەب، پۆلەکان و قیستی خوێندن
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/school-transport')}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[10px] text-xs font-semibold text-[#334155] dark:text-slate-200 bg-white dark:bg-[#1a1d24] border border-[#E2E8F0] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Bus className="w-3.5 h-3.5 text-slate-500" />
            <span>پاسی مەکتەب</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={invalidateAll}
            title="نوێکردنەوە"
            className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] text-[#334155] dark:text-slate-200 bg-white dark:bg-[#1a1d24] border border-[#E2E8F0] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${studentsQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={openAddClass}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[10px] text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200/80 dark:border-indigo-700/50 hover:bg-indigo-100 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>پۆلی نوێ</span>
          </button>

          <button
            type="button"
            onClick={() => openAddStudent()}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[10px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>خوێندکاری نوێ</span>
          </button>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="mb-6">
        <div className="inline-flex p-1 rounded-[10px] bg-[#F1F5F9] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700/70 w-fit max-w-full overflow-x-auto">
          {[
            { id: 0 as const, label: 'خوێندکاران', icon: Users, count: students.length },
            { id: 1 as const, label: 'پۆلەکان', icon: BookOpen, count: classes.length },
            { id: 2 as const, label: 'قست و پارەدان', icon: Wallet },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 h-9 px-4 rounded-[8px] text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#1a1d24] text-[#0F172A] dark:text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] rounded-full tabular-nums ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 0: STUDENTS                                                   */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {tab === 0 && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className={`${PANEL_CLS} p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5`}>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="گەڕان بە ناو، کۆد، یان تەلەفۆن..."
                className={`${INPUT_CLS} pe-9`}
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className={INPUT_CLS}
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
                if (v) setSearchParams({ routeId: v });
                else setSearchParams({});
              }}
              className={INPUT_CLS}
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
              onChange={(e) => setPaymentFilter(e.target.value)}
              className={INPUT_CLS}
            >
              <option value="ALL">دۆخی قست: هەمووان</option>
              <option value="OWING">قەرزدار (ماوەی هەیە)</option>
              <option value="OVERDUE">دواکەوتوو</option>
              <option value="PAID">تەواودراو</option>
            </select>
          </div>

          {/* Students Table */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            {studentsQuery.isLoading ? (
              <div className="py-16 flex justify-center">
                <CircularProgress size={26} />
              </div>
            ) : students.length === 0 ? (
              <div className="py-14 text-center space-y-3">
                <div className="w-12 h-12 mx-auto rounded-[12px] bg-[#F1F5F9] dark:bg-slate-800 flex items-center justify-center">
                  <GraduationCap className="w-6 h-6 text-slate-400" />
                </div>
                <p className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  هیچ خوێندکارێک نەدۆزرایەوە
                </p>
                <p className="text-xs text-slate-500">
                  بۆ دەستپێک پۆلێک دروست بکە و پاشان خوێندکار زیاد بکە.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>ناوی خوێندکار</th>
                      <th className={TH_CLS}>پۆل</th>
                      <th className={TH_CLS}>سەرپەرشتیار و تەلەفۆن</th>
                      <th className={TH_CLS}>پاس / وێستگە</th>
                      <th className={TH_CLS}>دۆخی قست</th>
                      <th className={TH_CLS}>کردارەکان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((s: any) => (
                      <tr key={s.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-900/40 transition-colors">
                        <td className={TD_CLS}>
                          <div className="font-bold text-[#0F172A] dark:text-white">{s.fullName}</div>
                          {s.studentCode && (
                            <div className="text-[11px] text-slate-400 font-mono" dir="ltr">
                              #{s.studentCode}
                            </div>
                          )}
                        </td>
                        <td className={TD_CLS}>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] text-xs font-bold bg-[#F1F5F9] dark:bg-slate-800 text-[#334155] dark:text-slate-200">
                            {s.schoolClass?.name} ({s.schoolClass?.section})
                          </span>
                        </td>
                        <td className={TD_CLS}>
                          <div className="text-xs font-semibold">{s.guardianName}</div>
                          <div className="text-[11px] text-slate-500 font-mono inline-flex items-center gap-1" dir="ltr">
                            <Phone className="w-3 h-3" />
                            {s.guardianPhone}
                          </div>
                        </td>
                        <td className={TD_CLS}>
                          {s.transportPassenger?.route ? (
                            <div className="space-y-0.5">
                              <div className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                                <Bus className="w-3.5 h-3.5" />
                                <span>{s.transportPassenger.route.name}</span>
                              </div>
                              {s.transportPassenger.stop?.name && (
                                <div className="text-[11px] text-slate-500 inline-flex items-center gap-1 block">
                                  <MapPin className="w-3 h-3" />
                                  <span>{s.transportPassenger.stop.name}</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">بێ پاس</span>
                          )}
                        </td>
                        <td className={TD_CLS}>{renderPaymentBadge(s.feeSummary)}</td>
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openInstallmentsFor(s.id)}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200/70 hover:bg-emerald-100 cursor-pointer"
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
                              className="inline-flex items-center gap-1 h-7 px-2 rounded-[6px] text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Fingerprint className="w-3.5 h-3.5" />
                              <span>پەنجەمۆر</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStudent(s)}
                              title="دەستکاری"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                              className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: CLASSES                                                    */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {tab === 1 && (
        <div>
          {classesQuery.isLoading ? (
            <div className="py-16 flex justify-center">
              <CircularProgress size={26} />
            </div>
          ) : classes.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 text-center space-y-3`}>
              <div className="w-12 h-12 mx-auto rounded-[12px] bg-[#F1F5F9] dark:bg-slate-800 flex items-center justify-center">
                <BookOpen className="w-6 h-6 text-slate-400" />
              </div>
              <p className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                هیچ پۆلێک زیاد نەکراوە
              </p>
              <button
                type="button"
                onClick={openAddClass}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>زیادکردنی یەکەم پۆل</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {classes.map((c: any) => {
                const pct = c.capacityUsagePct ?? 0;
                const barColor = pct >= 95 ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-indigo-600';
                return (
                  <div
                    key={c.id}
                    className={`${PANEL_CLS} overflow-hidden flex flex-col justify-between hover:border-indigo-300 dark:hover:border-indigo-700/70 transition-colors`}
                  >
                    <button
                      type="button"
                      onClick={() => setViewingClassId(c.id)}
                      className="p-5 text-right flex-1 space-y-3 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                            {c.name} — بەشی {c.section}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">{c.academicYear}</p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 tabular-nums" dir="ltr">
                          {c.totalStudents} / {c.capacity}
                        </span>
                      </div>

                      {/* Capacity Bar */}
                      <div className="space-y-1">
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>توانای پۆل</span>
                          <span className="font-bold tabular-nums">{pct}%</span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                        <span className="text-slate-400">مامۆستای پۆل: </span>
                        <span className="font-semibold">{c.homeroomTeacher || 'دیاری نەکراوە'}</span>
                      </div>
                    </button>

                    <div className="px-4 py-2.5 bg-[#F8FAFC] dark:bg-slate-900/50 border-t border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingClassId(c.id)}
                        className="text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                      >
                        بینینی خوێندکارانی پۆل
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditClass(c)}
                          className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-slate-600 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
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
                          className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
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
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className={`${PANEL_CLS} p-4`}>
              <div className="text-xs font-semibold text-slate-500 mb-1">کۆی کرێی چاوەڕوانکراو</div>
              <div className="text-2xl font-bold text-[#0F172A] dark:text-white tabular-nums">
                {fmtMoney(financeKpis.totalExpected)}
              </div>
            </div>
            <div className={`${PANEL_CLS} p-4`}>
              <div className="text-xs font-semibold text-slate-500 mb-1">کۆی وەرگیراو</div>
              <div className="text-2xl font-bold text-emerald-600 tabular-nums">
                {fmtMoney(financeKpis.totalCollected)}
              </div>
            </div>
            <div className={`${PANEL_CLS} p-4`}>
              <div className="text-xs font-semibold text-slate-500 mb-1">کۆی ماوە</div>
              <div className="text-2xl font-bold text-amber-600 tabular-nums">
                {fmtMoney(financeKpis.totalRemaining)}
              </div>
            </div>
            <div className={`${PANEL_CLS} p-4`}>
              <div className="text-xs font-semibold text-slate-500 mb-1">قستی دواکەوتوو</div>
              <div className="text-2xl font-bold text-rose-600 tabular-nums">
                {financeKpis.overdueInstallmentsCount}{' '}
                <span className="text-xs font-semibold text-rose-500">
                  ({fmtMoney(financeKpis.overdueAmount)})
                </span>
              </div>
            </div>
          </div>

          {/* Quick Filters */}
          <div className="flex items-center gap-2 flex-wrap">
            {[
              { key: 'OVERDUE' as const, label: 'دواکەوتووەکان' },
              { key: 'UNPAID' as const, label: 'نەدراوەکان' },
              { key: 'ALL' as const, label: 'هەمووان' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFinanceFilter(f.key)}
                className={`h-9 px-4 rounded-[8px] text-xs font-bold border transition-colors cursor-pointer ${
                  financeFilter === f.key
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-[#1a1d24] text-slate-600 dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Installments Table */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            {financeQuery.isLoading ? (
              <div className="py-16 flex justify-center">
                <CircularProgress size={26} />
              </div>
            ) : financeInstallments.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                هیچ قستێک لەم بەشەدا نییە.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>خوێندکار</th>
                      <th className={TH_CLS}>پۆل</th>
                      <th className={TH_CLS}>قست</th>
                      <th className={TH_CLS}>بەرواری دان</th>
                      <th className={TH_CLS}>بڕی قست</th>
                      <th className={TH_CLS}>دراوە / ماوە</th>
                      <th className={TH_CLS}>دۆخ</th>
                      <th className={TH_CLS}>کردار</th>
                    </tr>
                  </thead>
                  <tbody>
                    {financeInstallments.map((inst: any) => (
                      <tr key={inst.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-900/40">
                        <td className={TD_CLS}>
                          <div className="font-bold text-[#0F172A] dark:text-white">
                            {inst.student?.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono" dir="ltr">
                            {inst.student?.guardianPhone}
                          </div>
                        </td>
                        <td className={TD_CLS}>
                          {inst.student?.schoolClass?.name} ({inst.student?.schoolClass?.section})
                        </td>
                        <td className={TD_CLS}>{inst.title}</td>
                        <td className={`${TD_CLS} font-mono tabular-nums`} dir="ltr">
                          {fmtDate(inst.dueDate)}
                        </td>
                        <td className={`${TD_CLS} font-bold tabular-nums`}>{fmtMoney(inst.amount)}</td>
                        <td className={`${TD_CLS} text-xs tabular-nums`}>
                          <div className="text-emerald-700 font-semibold">دراو: {fmtMoney(inst.paidAmount)}</div>
                          <div className="text-amber-700 font-semibold">ماوە: {fmtMoney(inst.remaining)}</div>
                        </td>
                        <td className={TD_CLS}>
                          {inst.status === 'PAID' ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              دراوە
                            </span>
                          ) : inst.status === 'OVERDUE' ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              دواکەوتوو
                            </span>
                          ) : inst.status === 'PARTIAL' ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              نیوەی دراوە
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
                              چاوەڕوان
                            </span>
                          )}
                        </td>
                        <td className={TD_CLS}>
                          <button
                            type="button"
                            onClick={() => openInstallmentsFor(inst.studentId)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>وەرگرتن</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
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
                <label className="block text-xs font-bold text-slate-600 mb-1">کۆدی خوێندکار</label>
                <input
                  type="text"
                  dir="ltr"
                  value={studentForm.studentCode}
                  onChange={(e) => setStudentForm({ ...studentForm, studentCode: e.target.value })}
                  className={`${INPUT_CLS} text-right`}
                />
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
    </div>
  );
}
