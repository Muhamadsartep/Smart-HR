import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import {
  CheckCircle2, ChevronRight, ChevronLeft, FileText, DollarSign,
  X, Users, TrendingUp, AlertCircle, Download, PlayCircle,
  Building, ShieldCheck, Landmark, Settings2
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { payrollApi, departmentsApi, adjustmentsApi } from '../services/api';

const PayslipSlideOver = ({
  isOpen,
  onClose,
  summary,
  onProcessAll,
  processing,
}: {
  isOpen: boolean;
  onClose: () => void;
  summary: any;
  onProcessAll: () => void;
  processing: boolean;
}) => {
  const { t, isRTL } = useLanguage();

  const chartData = summary ? [
    { name: 'Total Earnings', value: summary.totalGross, color: '#10b981' },
    { name: 'Total Deductions', value: summary.totalGross - summary.totalNet, color: '#ef4444' },
  ] : [];

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-40"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: isRTL ? '-100%' : '100%' }} animate={{ x: 0 }} exit={{ x: isRTL ? '-100%' : '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className={`fixed top-0 ${isRTL ? 'left-0 border-r' : 'right-0 border-l'} h-full w-full max-w-md bg-white shadow-2xl z-50 overflow-y-auto border-slate-200 flex flex-col`}
          >
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 sticky top-0 z-10">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{t('payrollRunPreview')}</h2>
                <p className="text-xs text-slate-500 font-medium mt-1">
                  {new Date().toLocaleString('default', { month: 'long', year: 'numeric' })} • {summary?.count || 0} {t('employee')}
                </p>
              </div>
              <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 flex-1">
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm mb-6">
                <h3 className="text-sm font-semibold text-slate-800 mb-4">{t('earningsVsDeductions')}</h3>
                <div className="h-[200px] w-full relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={chartData} cx="50%" cy="50%" innerRadius={65} outerRadius={85} paddingAngle={5} dataKey="value" stroke="none">
                        {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(value: number) => `IQD ${value.toLocaleString()}`} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-xs text-slate-500 font-medium">{t('netPay')}</span>
                    <span className="text-lg font-bold text-slate-900">IQD {((summary?.totalNet || 0) / 1000).toFixed(0)}K</span>
                  </div>
                </div>
                <div className="flex justify-center gap-6 mt-2">
                  {chartData.map(item => (
                    <div key={item.name} className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-xs font-medium text-slate-600">{item.name === 'Total Earnings' ? t('totalEarnings') : t('totalDeductions')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-800">{t('runBreakdown')}</h3>
                <div className="bg-slate-50 rounded-lg p-4 border border-slate-100">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-slate-600">{t('baseSalaries')}</span>
                    <span className="text-sm font-semibold text-slate-900">IQD {(summary?.totalBase || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-200">
                    <span className="text-sm text-slate-600">{t('totalEarnings')}</span>
                    <span className="text-sm font-semibold text-slate-900">IQD {(summary?.totalGross || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  {(summary?.totalDeductions || 0) > 0 && (
                    <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-200">
                      <span className="text-sm text-slate-600">{t('totalDeductions')}</span>
                      <span className="text-sm font-semibold text-red-600">-IQD {(summary?.totalDeductions || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-base font-bold text-slate-900">{t('totalNetPayout')}</span>
                    <span className="text-lg font-bold text-emerald-600">IQD {(summary?.totalNet || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-200 bg-white sticky bottom-0">
              <button
                onClick={onProcessAll}
                disabled={processing}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold py-3 px-4 rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                {processing ? 'Processing...' : t('submitForHRApproval')}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default function Payroll() {
  const navigate = useNavigate();
  const { t, isRTL } = useLanguage();
  const [isLoading, setIsLoading] = useState(true);
  const [isSlideOverOpen, setIsSlideOverOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [payrollData, setPayrollData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [processing, setProcessing] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [payPage, setPayPage] = useState(1);
  const payPageSize = 15;

  // Real departments from backend
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);

  // Per-employee changes for the current month: bonuses (allowances), monthly
  // deductions, and annual increments effective in this period
  const [empChanges, setEmpChanges] = useState<Record<string, { bonusTotal: number; deductionTotal: number; incrementDelta: number }>>({});
  const [changesOnly, setChangesOnly] = useState(false);

  const now = new Date();
  const periodMonth = now.getMonth() + 1;
  const periodYear  = now.getFullYear();

  const loadPayroll = async () => {
    try {
      setIsLoading(true);
      const [result, depts, bonuses, dedns, increases] = await Promise.all([
        payrollApi.getAll(),
        departmentsApi.getAll().catch(() => []),
        adjustmentsApi.getBonuses().catch(() => []),
        adjustmentsApi.getDeductions().catch(() => []),
        adjustmentsApi.getSalaryIncreases().catch(() => []),
      ]);
      setPayrollData(result.records || []);
      setSummary(result.summary);
      setDepartments(Array.isArray(depts) ? depts : []);

      // Build per-employee change map for the current period
      const map: Record<string, { bonusTotal: number; deductionTotal: number; incrementDelta: number }> = {};
      const ensure = (id: string) => {
        if (!map[id]) map[id] = { bonusTotal: 0, deductionTotal: 0, incrementDelta: 0 };
        return map[id];
      };
      for (const b of bonuses as any[]) {
        if (!b?.employeeId) continue;
        const d = b.date ? new Date(b.date) : null;
        if (d && d.getUTCFullYear() === periodYear && d.getUTCMonth() + 1 === periodMonth) {
          ensure(b.employeeId).bonusTotal += parseFloat(b.amount?.toString() ?? '0');
        }
      }
      for (const d of dedns as any[]) {
        if (!d?.employeeId || !d.active) continue;
        ensure(d.employeeId).deductionTotal += parseFloat(d.amount?.toString() ?? '0');
      }
      for (const inc of increases as any[]) {
        if (!inc?.employeeId) continue;
        const d = inc.effectiveDate ? new Date(inc.effectiveDate) : null;
        if (d && d.getUTCFullYear() === periodYear && d.getUTCMonth() + 1 === periodMonth) {
          ensure(inc.employeeId).incrementDelta +=
            parseFloat(inc.newSalary?.toString() ?? '0') - parseFloat(inc.oldSalary?.toString() ?? '0');
        }
      }
      setEmpChanges(map);
    } catch (err) {
      console.error('Failed to load payroll:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPayroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleProcessAll = async () => {
    setProcessing(true);
    try {
      const result = await payrollApi.processAll();
      setNotification(`✅ Payroll processed for ${result.count} employees. Total net: IQD ${result.totalNet.toLocaleString()}`);
      await loadPayroll();
      setTimeout(() => setIsSlideOverOpen(false), 1500);
    } catch (err: any) {
      setNotification(`❌ Error: ${err.message}`);
    } finally {
      setProcessing(false);
    }
  };

  const filteredData = payrollData.filter(emp => {
    const name = `${emp.employee?.firstName} ${emp.employee?.lastName}`.toLowerCase();
    const matchesSearch = name.includes(searchQuery.toLowerCase()) || emp.employee?.employeeId?.toLowerCase().includes(searchQuery.toLowerCase());
    // Match by id when present; fall back to name for older records that may
    // not include the nested department id
    const dept = emp.employee?.department;
    const matchesDept = selectedDepartment === 'All'
      || dept?.id === selectedDepartment
      || dept?.name === departments.find(d => d.id === selectedDepartment)?.name;
    if (!matchesSearch || !matchesDept) return false;
    if (changesOnly) {
      const empId = emp.employee?.id;
      if (!empId) return false;
      const c = empChanges[empId];
      const hasChange = !!c && (c.bonusTotal > 0 || c.deductionTotal > 0 || c.incrementDelta !== 0);
      if (!hasChange) return false;
    }
    return true;
  });

  const totalNetPayout = filteredData.reduce((s, e) => s + Number(e.netPay), 0);
  const totalEmployees = filteredData.length;
  const processedEmployees = filteredData.filter(e => e.status === 'READY' || e.status === 'PROCESSED').length;
  const requiresReview = filteredData.filter(e => e.status === 'REVIEW_NEEDED').length;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto font-sans">
      {notification && (
        <div className="mb-4 p-4 bg-blue-50 border border-blue-200 text-blue-900 rounded-xl text-sm font-medium flex justify-between items-center">
          <span>{notification}</span>
          <button onClick={() => setNotification(null)} className="ml-4 text-blue-500 hover:text-blue-700">✕</button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{t('payrollDashboard')}</h1>
          <p className="text-sm text-slate-500 font-medium mt-1">{t('managePayroll')}</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/payroll/adjustments')}
            className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2 shadow-sm"
          >
            <Settings2 className="w-4 h-4" /> {t('adjustments')}
          </button>
          <button className="px-4 py-2.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2 shadow-sm">
            <Download className="w-4 h-4" /> {t('exportReport')}
          </button>
          <button
            onClick={() => { setIsSlideOverOpen(true); }}
            className="px-4 py-2.5 bg-slate-900 text-white rounded-lg text-sm font-semibold hover:bg-slate-800 transition-colors flex items-center gap-2 shadow-sm"
          >
            <PlayCircle className="w-4 h-4" /> {t('processCurrentMonth')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-blue-600" />
            </div>
            <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md flex items-center gap-1">
              <TrendingUp className="w-3 h-3" /> Live
            </span>
          </div>
          <p className="text-sm font-medium text-slate-500 mb-1">{t('estimatedNetPayout')}</p>
          {isLoading ? <div className="h-7 bg-slate-200 rounded animate-pulse w-40 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900 tracking-tight">IQD {totalNetPayout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</h3>}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
              <Users className="w-5 h-5 text-indigo-600" />
            </div>
          </div>
          <p className="text-sm font-medium text-slate-500 mb-1">{t('processedEmployees')}</p>
          {isLoading ? <div className="h-7 bg-slate-200 rounded animate-pulse w-24 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900 tracking-tight">{processedEmployees} <span className="text-sm font-medium text-slate-400">/ {totalEmployees}</span></h3>}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-amber-600" />
            </div>
          </div>
          <p className="text-sm font-medium text-slate-500 mb-1">{t('requiresReview')}</p>
          {isLoading ? <div className="h-7 bg-slate-200 rounded animate-pulse w-20 mt-1" /> : <h3 className="text-2xl font-bold text-slate-900 tracking-tight">{requiresReview} <span className="text-sm font-medium text-slate-400">{t('staffMembers')}</span></h3>}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between bg-slate-50/50 gap-4">
          <h3 className="text-base font-bold text-slate-900">{t('employeePayrollRoster')}</h3>
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 select-none cursor-pointer px-3 py-2 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 transition">
              <input
                type="checkbox"
                checked={changesOnly}
                onChange={(e) => { setChangesOnly(e.target.checked); setPayPage(1); }}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
              <span>{t('changesOnly')}</span>
            </label>
            <select
              value={selectedDepartment}
              onChange={(e) => { setSelectedDepartment(e.target.value); setPayPage(1); }}
              className="py-2 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white w-full sm:w-44"
            >
              <option value="All">{t('allDepartments')}</option>
              {departments.map(dept => (
                <option key={dept.id} value={dept.id}>{dept.name}</option>
              ))}
            </select>
            <input
              type="text" value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchEmployees')}
              className="py-2 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-full sm:w-64"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className={`w-full border-collapse ${isRTL ? 'text-right' : 'text-left'}`}>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('employee')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('department')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('baseSalary')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('bonuses')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('deductions')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('annualIncrease')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('netPay')}</th>
                <th className="px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider">{t('status')}</th>
                <th className={`px-6 py-3 text-xs font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-36" /><div className="h-3 bg-slate-100 rounded animate-pulse w-24 mt-1" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-24" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-20" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-20" /></td>
                    <td className="px-6 py-4"><div className="h-5 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-10 ml-auto" /></td>
                  </tr>
                ))
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-slate-400 text-sm">
                    {changesOnly
                      ? t('noDataAvailable')
                      : `${t('noDataAvailable')}. ${t('processCurrentMonth')}.`}
                  </td>
                </tr>
              ) : filteredData.slice((payPage - 1) * payPageSize, payPage * payPageSize).map((emp) => {
                const empId = emp.employee?.id;
                const change = empId ? empChanges[empId] : undefined;
                // Prefer the period-scoped change map; fall back to whatever
                // was rolled into the payroll record's own allowance/deduction
                // totals so processed rows still display non-zero values.
                const bonusTotal = (change?.bonusTotal ?? 0) || Number(emp.otherAllowances || 0);
                const deductionTotal = (change?.deductionTotal ?? 0) || Number(emp.otherDeductions || 0);
                const incDelta = change?.incrementDelta ?? 0;
                return (
                <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-slate-900">{emp.employee?.firstName} {emp.employee?.lastName}</span>
                      <span className="text-xs font-medium text-slate-500">{emp.employee?.employeeId} • {emp.employee?.jobTitle}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4"><span className="text-sm font-medium text-slate-700">{emp.employee?.department?.name || '—'}</span></td>
                  <td className="px-6 py-4"><span className="text-sm font-medium text-slate-700">IQD {Number(emp.baseSalary).toLocaleString()}</span></td>
                  <td className="px-6 py-4">
                    <span className={`text-sm font-medium ${bonusTotal > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {bonusTotal > 0 ? `+IQD ${bonusTotal.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`text-sm font-medium ${deductionTotal > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                      {deductionTotal > 0 ? `-IQD ${deductionTotal.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`text-sm font-medium ${incDelta > 0 ? 'text-emerald-700' : incDelta < 0 ? 'text-red-600' : 'text-slate-400'}`}>
                      {incDelta !== 0 ? `${incDelta > 0 ? '+' : ''}IQD ${incDelta.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className="px-6 py-4"><span className="text-sm font-bold text-slate-900">IQD {Number(emp.netPay).toLocaleString()}</span></td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold ${
                      emp.status === 'READY' || emp.status === 'PROCESSED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}>
                      {emp.status === 'READY' || emp.status === 'PROCESSED' ? t('ready') : t('reviewNeeded')}
                    </span>
                  </td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    <button
                      onClick={() => navigate('/payroll/adjustments', { state: { employeeId: emp.employee?.id } })}
                      className={`text-blue-600 hover:text-blue-800 text-sm font-semibold flex items-center gap-1 ${isRTL ? 'mr-auto' : 'ml-auto justify-end'}`}
                    >
                      {t('view')} {isRTL ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  </td>
                </tr>
              );
              })}
            </tbody>
          </table>
        </div>
        {filteredData.length > payPageSize && (
          <div className="flex justify-between items-center px-6 py-3 border-t border-slate-200">
            <span className="text-xs text-slate-500">
              {(payPage - 1) * payPageSize + 1}–{Math.min(payPage * payPageSize, filteredData.length)} of {filteredData.length}
            </span>
            <div className="flex gap-2">
              <button disabled={payPage === 1} onClick={() => setPayPage(p => p - 1)} className="px-3 py-1 text-sm border rounded disabled:opacity-30">←</button>
              <button disabled={payPage * payPageSize >= filteredData.length} onClick={() => setPayPage(p => p + 1)} className="px-3 py-1 text-sm border rounded disabled:opacity-30">→</button>
            </div>
          </div>
        )}
      </div>

      <PayslipSlideOver
        isOpen={isSlideOverOpen}
        onClose={() => setIsSlideOverOpen(false)}
        summary={summary}
        onProcessAll={handleProcessAll}
        processing={processing}
      />
    </div>
  );
}
