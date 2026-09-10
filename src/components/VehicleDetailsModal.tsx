import React, { useState, useEffect, useMemo } from 'react';
import { Dialog, CircularProgress } from '@mui/material';
import {
  Car, Wrench, Fuel, AlertTriangle, Receipt,
  Calendar, User, Gauge, CheckCircle2, KeyRound,
  ShieldAlert, X, Plus, History, TrendingUp,
  Sparkles, HelpCircle, Filter, Download, RefreshCw
} from 'lucide-react';
import { vehiclesApi, VehicleWithDetails, VehicleExpenseItem, VehicleAssignment } from '../services/vehiclesApi';
import { toast } from 'sonner';

interface VehicleDetailsModalProps {
  open: boolean;
  onClose: () => void;
  vehicleId: string | null;
  onOpenExpenseModal?: (vehicle: VehicleWithDetails) => void;
}

// ── Inline SVG Sparkline ───────────────────────────────────────────────────
function Sparkline({
  data,
  color,
  height = 36,
  width = 80
}: { data: number[]; color: string; height?: number; width?: number }) {
  if (!data || data.length < 2) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke={color} strokeWidth="1.5" strokeDasharray="3,3" opacity="0.4" />
      </svg>
    );
  }
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const pad = 2;
  const pts = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (width - 2 * pad);
    const y = pad + (1 - (v - min) / range) * (height - 2 * pad);
    return `${x},${y}`;
  });
  const polyline = pts.join(' ');
  // Area fill
  const areaPath = `M${pts[0]} ${pts.join(' L')} L${pad + (width - 2 * pad)},${height - pad} L${pad},${height - pad} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      <defs>
        <linearGradient id={`sg-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#sg-${color.replace('#', '')})`} />
      <polyline points={polyline} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {/* End dot */}
      <circle cx={pts[pts.length - 1].split(',')[0]} cy={pts[pts.length - 1].split(',')[1]} r="2.5" fill={color} />
    </svg>
  );
}

// ── Build monthly-grouped sparkline data from expense array ────────────────
function buildMonthlySparkline(items: VehicleExpenseItem[]): number[] {
  if (!items.length) return [0, 0, 0, 0, 0, 0];
  const now = new Date();
  const months: Record<string, number> = {};
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    months[k] = 0;
  }
  items.forEach(item => {
    const d = new Date(item.date);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    if (k in months) months[k] += Number(item.amount) || 0;
  });
  return Object.values(months);
}

export default function VehicleDetailsModal({
  open,
  onClose,
  vehicleId,
  onOpenExpenseModal
}: VehicleDetailsModalProps) {
  const [vehicle, setVehicle] = useState<VehicleWithDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'expenses' | 'assignments'>('expenses');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'FUEL' | 'MAINTENANCE' | 'FINE' | 'OTHER'>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [driverFilter, setDriverFilter] = useState('');

  useEffect(() => {
    if (open && vehicleId) {
      fetchVehicleDetails(vehicleId);
    } else {
      setVehicle(null);
      setDateFrom('');
      setDateTo('');
      setDriverFilter('');
      setCategoryFilter('ALL');
    }
  }, [open, vehicleId]);

  const fetchVehicleDetails = async (id: string) => {
    try {
      setLoading(true);
      const data = await vehiclesApi.getById(id);
      setVehicle(data);
    } catch (error: any) {
      toast.error(error.message || 'هەڵەیەک ڕوویدا لە هێنانی وردەکارییەکانی ئۆتۆمبێل');
    } finally {
      setLoading(false);
    }
  };

  // ── Core data ───────────────────────────────────────────────────────────
  const expenses = vehicle?.expenses || [];
  const assignments = vehicle?.assignments || [];

  // ── Unique drivers for filter dropdown ──────────────────────────────────
  const uniqueDrivers = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    expenses.forEach(e => {
      if (e.driver) {
        const id = e.driver.id;
        if (!map.has(id)) {
          map.set(id, { id, name: `${e.driver.firstName} ${e.driver.lastName}` });
        }
      }
    });
    return Array.from(map.values());
  }, [expenses]);

  // ── KPI totals ───────────────────────────────────────────────────────────
  const totalExpenses = useMemo(() => expenses.reduce((s, i) => s + (Number(i.amount) || 0), 0), [expenses]);
  const fuelExpenses = useMemo(() => expenses.filter(e => e.expenseType === 'FUEL'), [expenses]);
  const maintenanceExpenses = useMemo(() => expenses.filter(e => e.expenseType === 'MAINTENANCE'), [expenses]);
  const fineOtherExpenses = useMemo(() => expenses.filter(e => e.expenseType === 'FINE' || e.expenseType === 'OTHER'), [expenses]);

  const fuelTotal = useMemo(() => fuelExpenses.reduce((s, i) => s + (Number(i.amount) || 0), 0), [fuelExpenses]);
  const maintenanceTotal = useMemo(() => maintenanceExpenses.reduce((s, i) => s + (Number(i.amount) || 0), 0), [maintenanceExpenses]);
  const fineOtherTotal = useMemo(() => fineOtherExpenses.reduce((s, i) => s + (Number(i.amount) || 0), 0), [fineOtherExpenses]);

  // ── Sparkline data per category ──────────────────────────────────────────
  const totalSparkline = useMemo(() => buildMonthlySparkline(expenses), [expenses]);
  const fuelSparkline = useMemo(() => buildMonthlySparkline(fuelExpenses), [fuelExpenses]);
  const maintenanceSparkline = useMemo(() => buildMonthlySparkline(maintenanceExpenses), [maintenanceExpenses]);
  const fineSparkline = useMemo(() => buildMonthlySparkline(fineOtherExpenses), [fineOtherExpenses]);

  // ── Multi-filter logic ───────────────────────────────────────────────────
  const filteredExpenses = useMemo(() => {
    return expenses.filter(item => {
      if (categoryFilter !== 'ALL' && item.expenseType !== categoryFilter) return false;
      if (dateFrom) {
        const d = new Date(item.date);
        if (d < new Date(dateFrom)) return false;
      }
      if (dateTo) {
        const d = new Date(item.date);
        if (d > new Date(dateTo + 'T23:59:59')) return false;
      }
      if (driverFilter && item.driver?.id !== driverFilter) return false;
      return true;
    });
  }, [expenses, categoryFilter, dateFrom, dateTo, driverFilter]);

  const hasActiveFilters = categoryFilter !== 'ALL' || dateFrom || dateTo || driverFilter;

  const clearFilters = () => {
    setCategoryFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setDriverFilter('');
  };

  // ── Helpers ───────────────────────────────────────────────────────────────
  const getCategoryBadge = (type: string) => {
    switch (type) {
      case 'FUEL': return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-sm">
          <Fuel className="w-3 h-3 text-amber-600" /> سووتەمەنی
        </span>
      );
      case 'MAINTENANCE': return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shadow-sm">
          <Wrench className="w-3 h-3 text-blue-600" /> چاککردنەوە
        </span>
      );
      case 'FINE': return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-sm">
          <AlertTriangle className="w-3 h-3 text-rose-600" /> غەرامە
        </span>
      );
      default: return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200 shadow-sm">
          <Receipt className="w-3 h-3 text-purple-600" /> خەرجی تر
        </span>
      );
    }
  };

  const getStatusBadge = (status?: string) => {
    switch (status) {
      case 'AVAILABLE': return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-sm">
          <CheckCircle2 className="w-3.5 h-3.5" /> بەردەست
        </span>
      );
      case 'IN_USE': return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-sm">
          <KeyRound className="w-3.5 h-3.5" /> لە کاردایە
        </span>
      );
      case 'MAINTENANCE': return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-sm">
          <Wrench className="w-3.5 h-3.5" /> لە چاككردنەوەدایە
        </span>
      );
      case 'OUT_OF_SERVICE': return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shadow-sm">
          <ShieldAlert className="w-3.5 h-3.5" /> لەکارکەوتوو
        </span>
      );
      default: return null;
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: '28px',
          p: 0,
          overflow: 'hidden',
          boxShadow: '0 32px 64px -16px rgba(15,23,42,0.32), 0 0 0 1px rgba(226,232,240,0.7)',
          border: 'none',
          background: '#f8fafc'
        }
      }}
    >
      <div className="flex flex-col max-h-[90vh]" dir="rtl">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="bg-white dark:bg-gray-800 px-6 sm:px-8 py-5 border-b border-slate-200 dark:border-slate-700 shadow-sm flex items-center justify-between gap-4 flex-shrink-0">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-[0_4px_16px_rgba(59,130,246,0.35)]">
              <Car className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <code className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white font-mono font-black text-sm tracking-widest shadow-md" dir="ltr">
                  {vehicle?.plateNumber || '···'}
                </code>
                <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight">
                  {vehicle?.model}{vehicle?.year ? ` — ${vehicle.year}` : ''}
                </h2>
                {getStatusBadge(vehicle?.status)}
              </div>
              <p className="text-xs font-medium text-slate-400 mt-1.5 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                مێژووی وردی خەرجییەکان و بەکارهێنانی ئۆتۆمبێل
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => vehicleId && fetchVehicleDetails(vehicleId)}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-600 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-all cursor-pointer border border-slate-200 dark:border-slate-700"
              title="نوێکردنەوە"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 hover:text-rose-600 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-all cursor-pointer border border-slate-200 dark:border-slate-700"
              title="داخستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Body ───────────────────────────────────────────────────────── */}
        <div className="overflow-y-auto flex-1 p-5 sm:p-7 space-y-6">

          {loading ? (
            <div className="py-28 flex flex-col items-center gap-4 text-slate-400">
              <CircularProgress size={40} thickness={3.5} />
              <p className="text-sm font-bold text-slate-500 dark:text-slate-400">بارکردنی وردەکارییەکان...</p>
            </div>
          ) : !vehicle ? (
            <div className="py-24 text-center text-slate-500 dark:text-slate-400 flex flex-col items-center gap-3">
              <HelpCircle className="w-14 h-14 text-slate-300" />
              <p className="font-black text-slate-700 dark:text-slate-300 text-lg">هیچ زانیارییەک نەدۆزرایەوە</p>
            </div>
          ) : (
            <>
              {/* ── KPI Cards ──────────────────────────────────────────────── */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

                {/* 1. Total Expenses — Dark Gradient Feature Card */}
                <div className="relative overflow-hidden rounded-[22px] p-5 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white shadow-[0_8px_32px_rgba(15,23,42,0.28),_0_1px_0_rgba(255,255,255,0.05)_inset]">
                  <div className="absolute -top-10 -left-10 w-32 h-32 rounded-full bg-blue-500/15 blur-2xl pointer-events-none" />
                  <div className="absolute -bottom-10 -right-10 w-32 h-32 rounded-full bg-indigo-500/15 blur-2xl pointer-events-none" />
                  <div className="relative">
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center ring-1 ring-white/20 shadow-inner">
                        <Receipt className="w-4 h-4 text-blue-300" />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-blue-300 bg-blue-500/20 px-2.5 py-1 rounded-full flex items-center gap-1 ring-1 ring-blue-400/20">
                        <Sparkles className="w-2.5 h-2.5" /> TOTAL
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400 mb-0.5">کۆی گشتی خەرجییەکان</p>
                    <div className="flex items-baseline gap-1.5 mb-1">
                      <span className="text-2xl font-black tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                        {totalExpenses.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-blue-400">IQD</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mb-3">{expenses.length} خەرجی تۆمارکراو</p>
                    {/* Sparkline */}
                    <div className="flex justify-end opacity-80">
                      <Sparkline data={totalSparkline} color="#60a5fa" width={80} height={34} />
                    </div>
                  </div>
                </div>

                {/* 2. Fuel Card */}
                <div className="relative overflow-hidden rounded-[22px] p-5 bg-white dark:bg-gray-800 border border-amber-100 shadow-[0_2px_8px_rgba(245,158,11,0.08),_0_8px_24px_rgba(245,158,11,0.06)]">
                  <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-amber-100/60 blur-xl pointer-events-none" />
                  <div className="relative">
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center ring-1 ring-amber-200 shadow-sm">
                        <Fuel className="w-4 h-4 text-amber-600" />
                      </div>
                      <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        {fuelExpenses.length} جار
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400 mb-0.5">سووتەمەنی (بەنزین/گاز)</p>
                    <div className="flex items-baseline gap-1.5 mb-1">
                      <span className="text-2xl font-black text-amber-900 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                        {fuelTotal.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-amber-600">IQD</span>
                    </div>
                    <p className="text-[10px] text-amber-500/80 mb-3">سووتەمەنی بەکارهاتوو</p>
                    <div className="flex justify-end opacity-80">
                      <Sparkline data={fuelSparkline} color="#f59e0b" width={80} height={34} />
                    </div>
                  </div>
                </div>

                {/* 3. Maintenance Card */}
                <div className="relative overflow-hidden rounded-[22px] p-5 bg-white dark:bg-gray-800 border border-blue-100 shadow-[0_2px_8px_rgba(59,130,246,0.08),_0_8px_24px_rgba(59,130,246,0.06)]">
                  <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-blue-100/60 blur-xl pointer-events-none" />
                  <div className="relative">
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center ring-1 ring-blue-200 shadow-sm">
                        <Wrench className="w-4 h-4 text-blue-600" />
                      </div>
                      <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                        {maintenanceExpenses.length} جار
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400 mb-0.5">چاككردنەوە و سێرڤس</p>
                    <div className="flex items-baseline gap-1.5 mb-1">
                      <span className="text-2xl font-black text-blue-900 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                        {maintenanceTotal.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-blue-600">IQD</span>
                    </div>
                    <p className="text-[10px] text-blue-500/80 mb-3">گۆڕینی ڕۆن و چاکسازی</p>
                    <div className="flex justify-end opacity-80">
                      <Sparkline data={maintenanceSparkline} color="#3b82f6" width={80} height={34} />
                    </div>
                  </div>
                </div>

                {/* 4. Fines & Other Card */}
                <div className="relative overflow-hidden rounded-[22px] p-5 bg-white dark:bg-gray-800 border border-rose-100 shadow-[0_2px_8px_rgba(244,63,94,0.08),_0_8px_24px_rgba(244,63,94,0.06)]">
                  <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-rose-100/60 blur-xl pointer-events-none" />
                  <div className="relative">
                    <div className="flex items-center justify-between mb-3">
                      <div className="w-9 h-9 rounded-xl bg-rose-100 flex items-center justify-center ring-1 ring-rose-200 shadow-sm">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                      </div>
                      <span className="text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                        غەرامە + تر
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400 mb-0.5">غەرامەی هاتووچۆ و خەرجی تر</p>
                    <div className="flex items-baseline gap-1.5 mb-1">
                      <span className="text-2xl font-black text-rose-900 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                        {fineOtherTotal.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-rose-600">IQD</span>
                    </div>
                    <p className="text-[10px] text-rose-500/80 mb-3">سزا و خەرجییە لاوەکییەکان</p>
                    <div className="flex justify-end opacity-80">
                      <Sparkline data={fineSparkline} color="#f43f5e" width={80} height={34} />
                    </div>
                  </div>
                </div>

              </div>

              {/* ── Tabs + Add Button ───────────────────────────────────────── */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 rounded-2xl p-1">
                  <button
                    onClick={() => setActiveTab('expenses')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      activeTab === 'expenses'
                        ? 'bg-white dark:bg-gray-800 text-slate-900 dark:text-slate-100 shadow-[0_2px_8px_rgba(15,23,42,0.1)]'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    خەرجییەکان
                    <span className={`px-1.5 py-0.5 rounded-lg text-[10px] font-bold ${activeTab === 'expenses' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600 dark:text-slate-400'}`}>
                      {expenses.length}
                    </span>
                  </button>
                  <button
                    onClick={() => setActiveTab('assignments')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      activeTab === 'assignments'
                        ? 'bg-white dark:bg-gray-800 text-slate-900 dark:text-slate-100 shadow-[0_2px_8px_rgba(15,23,42,0.1)]'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    مێژووی بەکارهێنان
                    <span className={`px-1.5 py-0.5 rounded-lg text-[10px] font-bold ${activeTab === 'assignments' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600 dark:text-slate-400'}`}>
                      {assignments.length}
                    </span>
                  </button>
                </div>

                {onOpenExpenseModal && (
                  <button
                    onClick={() => onOpenExpenseModal(vehicle)}
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-[0_4px_14px_rgba(59,130,246,0.3)] hover:shadow-[0_6px_20px_rgba(59,130,246,0.4)] transition-all transform hover:-translate-y-0.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    تۆمارکردنی خەرجی نوێ
                  </button>
                )}
              </div>

              {/* ── EXPENSES TAB ─────────────────────────────────────────────── */}
              {activeTab === 'expenses' && (
                <div className="bg-white dark:bg-gray-800 rounded-[22px] border border-slate-200 dark:border-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.06),_0_8px_32px_rgba(15,23,42,0.04)] overflow-hidden">

                  {/* Advanced Filter Bar */}
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
                    <div className="flex flex-wrap items-center gap-3">

                      {/* Category Pills */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                          <Filter className="w-3 h-3" /> جۆر:
                        </span>
                        {(['ALL', 'FUEL', 'MAINTENANCE', 'FINE', 'OTHER'] as const).map((cat) => (
                          <button
                            key={cat}
                            onClick={() => setCategoryFilter(cat)}
                            className={`px-3 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                              categoryFilter === cat
                                ? 'bg-slate-900 text-white shadow-sm'
                                : 'bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {cat === 'ALL' && 'هەموو'}
                            {cat === 'FUEL' && 'سووتەمەنی'}
                            {cat === 'MAINTENANCE' && 'چاككردنەوە'}
                            {cat === 'FINE' && 'غەرامە'}
                            {cat === 'OTHER' && 'تر'}
                          </button>
                        ))}
                      </div>

                      <div className="w-px h-6 bg-slate-200 hidden sm:block" />

                      {/* Date From */}
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        <input
                          type="date"
                          value={dateFrom}
                          onChange={e => setDateFrom(e.target.value)}
                          className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all shadow-sm"
                          title="لە بەروار"
                        />
                        <span className="text-[10px] text-slate-400 font-medium">بۆ</span>
                        <input
                          type="date"
                          value={dateTo}
                          onChange={e => setDateTo(e.target.value)}
                          className="h-8 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-xs font-medium text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all shadow-sm"
                          title="بۆ بەروار"
                        />
                      </div>

                      {/* Driver Filter */}
                      {uniqueDrivers.length > 0 && (
                        <>
                          <div className="w-px h-6 bg-slate-200 hidden sm:block" />
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <select
                              value={driverFilter}
                              onChange={e => setDriverFilter(e.target.value)}
                              className="h-8 px-2.5 pr-7 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all shadow-sm cursor-pointer appearance-none"
                              title="شۆفێر فلتەر"
                            >
                              <option value="">هەموو شۆفێرەکان</option>
                              {uniqueDrivers.map(d => (
                                <option key={d.id} value={d.id}>{d.name}</option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}

                      {/* Clear filters + count */}
                      <div className="flex items-center gap-2 mr-auto">
                        {hasActiveFilters && (
                          <button
                            onClick={clearFilters}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-all cursor-pointer"
                          >
                            <X className="w-3 h-3" /> پاককردنەوەی فلتەر
                          </button>
                        )}
                        <span className="text-[11px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                          {filteredExpenses.length} تۆمار
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">بەروار</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">جۆری خەرجی</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">بڕی پارە</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">شۆفێر / کارمەند</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">تێبینی</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredExpenses.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-6 py-14 text-center">
                              <div className="flex flex-col items-center gap-3">
                                <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                                  <Receipt className="w-7 h-7 text-slate-400" />
                                </div>
                                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">هیچ خەرجییەک نەدۆزرایەوە</p>
                                <p className="text-xs text-slate-400">
                                  {hasActiveFilters ? 'فلتەرەکانت بگۆڕە یان پاکبکەوە' : 'تا ئێستا هیچ خەرجییەک تۆمار نەکراوە'}
                                </p>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          filteredExpenses.map((item) => {
                            const dateStr = item.date
                              ? new Date(item.date).toLocaleDateString('ku', { year: 'numeric', month: 'short', day: 'numeric' })
                              : '—';
                            return (
                              <tr key={item.id} className="hover:bg-blue-50/30 transition-colors group">
                                <td className="px-5 py-4 whitespace-nowrap">
                                  <div className="flex items-center gap-2">
                                    <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 group-hover:bg-white dark:bg-gray-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shadow-sm transition-colors">
                                      <Calendar className="w-3.5 h-3.5" />
                                    </div>
                                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">{dateStr}</span>
                                  </div>
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  {getCategoryBadge(item.expenseType)}
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  <div className="inline-flex items-baseline gap-1 font-mono font-black text-sm text-slate-900 dark:text-slate-100" dir="ltr">
                                    <span>{Number(item.amount).toLocaleString()}</span>
                                    <span className="text-[11px] font-sans text-slate-400">د.ع</span>
                                  </div>
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  {item.driver ? (
                                    <div className="flex items-center gap-2">
                                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                                        {item.driver.firstName?.[0] || '?'}
                                      </div>
                                      <div>
                                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{item.driver.firstName} {item.driver.lastName}</div>
                                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                                          <span className="font-mono" dir="ltr">{item.driver.employeeId}</span>
                                          {item.shiftType && (
                                            <span className={`px-1.5 rounded-md text-[9px] font-bold ${item.shiftType === 'NIGHT' ? 'bg-indigo-100 text-indigo-700' : 'bg-amber-100 text-amber-700'}`}>
                                              {item.shiftType === 'NIGHT' ? 'شەو' : 'ڕۆژ'}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-xs text-slate-400 italic">دیاری نەکراوە</span>
                                  )}
                                </td>
                                <td className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
                                  {item.description || <span className="text-slate-300">—</span>}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Table Footer Summary */}
                  {filteredExpenses.length > 0 && (
                    <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-400">
                        نیشاندانی {filteredExpenses.length} لە {expenses.length} خەرجی
                      </span>
                      <div className="flex items-center gap-1.5 text-xs font-black text-slate-700 dark:text-slate-300">
                        <span>کۆی فلتەرکراوە:</span>
                        <span className="tabular-nums font-mono text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100" dir="ltr">
                          {filteredExpenses.reduce((s, i) => s + (Number(i.amount) || 0), 0).toLocaleString()} IQD
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── ASSIGNMENTS TAB ───────────────────────────────────────────── */}
              {activeTab === 'assignments' && (
                <div className="bg-white dark:bg-gray-800 rounded-[22px] border border-slate-200 dark:border-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.06),_0_8px_32px_rgba(15,23,42,0.04)] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-right border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">کارمەند</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">شەفت</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">وەرگرتن</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">هێنانەوە</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">کیلۆمەتر</th>
                          <th className="px-5 py-3.5 text-[11px] font-black text-slate-500 dark:text-slate-400 uppercase tracking-wider">تێبینی</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {assignments.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="px-6 py-14 text-center">
                              <div className="flex flex-col items-center gap-3">
                                <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                                  <KeyRound className="w-7 h-7 text-slate-400" />
                                </div>
                                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">هیچ بەکارهێنانێک تۆمار نەکراوە</p>
                              </div>
                            </td>
                          </tr>
                        ) : (
                          assignments.map((assign) => {
                            const emp = assign.employee;
                            const fmtDate = (s: string) => new Date(s).toLocaleString('ku', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                            const diffKm = assign.endMileage && assign.startMileage ? assign.endMileage - assign.startMileage : null;
                            return (
                              <tr key={assign.id} className="hover:bg-blue-50/30 transition-colors group">
                                <td className="px-5 py-4 whitespace-nowrap">
                                  {emp ? (
                                    <div className="flex items-center gap-2">
                                      <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                                        {emp.firstName?.[0]}
                                      </div>
                                      <div>
                                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{emp.firstName} {emp.lastName}</div>
                                        <div className="text-[10px] font-mono text-slate-400" dir="ltr">{emp.employeeId}</div>
                                      </div>
                                    </div>
                                  ) : <span className="text-slate-300 text-xs">—</span>}
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-sm ${
                                    assign.shiftType === 'NIGHT'
                                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}>
                                    {assign.shiftType === 'NIGHT' ? 'شەفتی شەو' : 'شەفتی ڕۆژ'}
                                  </span>
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap text-xs font-semibold text-slate-600 dark:text-slate-400">
                                  {assign.checkOutTime ? fmtDate(assign.checkOutTime) : '—'}
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  {assign.checkInTime ? (
                                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">{fmtDate(assign.checkInTime)}</span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                      چالاک
                                    </span>
                                  )}
                                </td>
                                <td className="px-5 py-4 whitespace-nowrap">
                                  <div className="flex items-center gap-1 font-mono text-xs text-slate-700 dark:text-slate-300" dir="ltr">
                                    <Gauge className="w-3.5 h-3.5 text-slate-400" />
                                    <span>{assign.startMileage.toLocaleString()}</span>
                                    <span className="text-slate-300">→</span>
                                    <span>{assign.endMileage ? assign.endMileage.toLocaleString() : '···'}</span>
                                    {diffKm !== null && (
                                      <span className="mr-1 text-[10px] font-sans font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-lg border border-emerald-200">
                                        +{diffKm.toLocaleString()} km
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-5 py-4 text-xs text-slate-400 max-w-[140px] truncate">
                                  {assign.notes || <span className="text-slate-200">—</span>}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Footer Action Bar ───────────────────────────────────────────── */}
        <div className="bg-white dark:bg-gray-800 px-6 sm:px-8 py-4 border-t border-slate-200 dark:border-slate-700 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] flex items-center justify-between gap-4 flex-shrink-0">
          <p className="text-[11px] text-slate-400 font-medium hidden sm:block">
            دەتوانیت خەرجی و مێژووی بەکارهێنانی ئەم ئۆتۆمبێلە لێرەوە بە وردی چاودێری بکەیت.
          </p>
          <div className="flex items-center gap-2.5 mr-auto">
            {onOpenExpenseModal && vehicle && (
              <button
                onClick={() => onOpenExpenseModal(vehicle)}
                className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-[0_4px_12px_rgba(59,130,246,0.3)] hover:shadow-[0_6px_20px_rgba(59,130,246,0.4)] transition-all transform hover:-translate-y-0.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                تۆمارکردن
              </button>
            )}
            <button
              onClick={onClose}
              className="h-10 px-5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm transition-all cursor-pointer"
            >
              داخستن
            </button>
          </div>
        </div>

      </div>
    </Dialog>
  );
}
