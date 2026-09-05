import React, { useState, useEffect, useRef } from 'react';
import { PermissionGate } from '../hooks/usePermission';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import {
  CheckCircle2, FileText, DollarSign, ChevronLeft, ChevronRight,
  X, Users, TrendingUp, AlertCircle, AlertTriangle, Download, PlayCircle,
  Settings2, Printer, Calendar, Inbox, Clock, Lock
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { payrollApi, departmentsApi, adjustmentsApi } from '../services/api';
import { toast } from '../lib/toast';
import { PayslipModal } from '../components/PayslipModal';

const KU_MONTHS = Array.from({ length: 12 }, (_, i) => `مانگی ${i + 1}`);
const EN_MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const EN_MONTHS_LONG  = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// ─── Period (month/year) selector ───────────────────────────────────
const MonthYearPicker = ({
  month, year, onChange,
}: { month: number; year: number; onChange: (m: number, y: number) => void }) => {
  const { language, isRTL } = useLanguage();
  const months = language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG;
  const label = `${months[month - 1]} ${year}`;
  const [open, setOpen] = useState(false);

  const goPrev = () => {
    const m = month === 1 ? 12 : month - 1;
    const y = month === 1 ? year - 1 : year;
    onChange(m, y);
  };
  const goNext = () => {
    const m = month === 12 ? 1 : month + 1;
    const y = month === 12 ? year + 1 : year;
    onChange(m, y);
  };

  const years = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 2 + i);

  return (
    <div className="relative">
      <div className="inline-flex items-center bg-white/70 backdrop-blur border border-slate-200/80 rounded-full shadow-[0_4px_14px_rgb(2,6,23,0.04)] overflow-hidden">
        <button
          onClick={isRTL ? goNext : goPrev}
          className="p-2 hover:bg-slate-100/80 text-slate-500 hover:text-slate-900 transition-colors"
          aria-label="prev month"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={() => setOpen(o => !o)}
          className="px-3 py-2 text-sm font-semibold text-slate-800 hover:text-slate-950 hover:bg-slate-50/80 flex items-center gap-2 min-w-[160px] justify-center"
        >
          <Calendar className="w-4 h-4 text-slate-500" />
          <span className="tabular-nums">{label}</span>
        </button>
        <button
          onClick={isRTL ? goPrev : goNext}
          className="p-2 hover:bg-slate-100/80 text-slate-500 hover:text-slate-900 transition-colors"
          aria-label="next month"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            className="absolute z-40 mt-2 left-1/2 -translate-x-1/2 bg-white rounded-2xl shadow-[0_20px_50px_rgb(2,6,23,0.10)] border border-slate-100 p-4 w-[300px]"
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{year}</span>
              <select
                value={year}
                onChange={(e) => onChange(month, parseInt(e.target.value))}
                className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {years.map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {months.map((m, i) => {
                const v = i + 1;
                const active = v === month;
                return (
                  <button
                    key={m}
                    onClick={() => { onChange(v, year); setOpen(false); }}
                    className={`text-sm py-2 rounded-lg font-medium transition-all ${
                      active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// ─── Tiny icon-only button used in the header bar ───────────────────
const IconAction = ({
  onClick, title, children, primary = false, disabled = false,
}: { onClick?: () => void; title: string; children: React.ReactNode; primary?: boolean; disabled?: boolean }) => {
  const baseClass = primary
    ? 'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full text-sm font-semibold text-white shadow-[0_8px_20px_rgba(2,6,23,0.18)] transition-all'
    : 'inline-flex items-center justify-center w-10 h-10 rounded-full text-slate-500 hover:text-slate-900 bg-white/70 backdrop-blur border border-slate-200/80 shadow-[0_4px_14px_rgb(2,6,23,0.04)] transition-all';
  const stateClass = disabled
    ? 'opacity-50 cursor-not-allowed bg-slate-300 shadow-none'
    : primary
      ? 'bg-gradient-to-br from-slate-900 to-slate-700 hover:from-slate-800 hover:to-slate-600'
      : 'hover:bg-white';

  return (
    <button
      onClick={disabled ? undefined : onClick}
      title={title}
      disabled={disabled}
      aria-label={title}
      className={`${baseClass} ${stateClass}`}
    >
      {children}
    </button>
  );
};

const RowAdjustmentModal = ({
  isOpen, onClose, row, onSaved
}: { isOpen: boolean; onClose: () => void; row: any; onSaved: () => void }) => {
  const { t, isRTL } = useLanguage();
  const [type, setType] = useState('bonus');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);

  if (!row) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (type === 'bonus') {
        await adjustmentsApi.createBonus({ employeeId: row.employee.id, amount: Number(amount), reason, date: new Date().toISOString() });
      } else {
        await adjustmentsApi.createDeduction({ employeeId: row.employee.id, amount: Number(amount), name: reason, date: new Date().toISOString().slice(0, 10) });
      }
      onSaved();
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40" onClick={onClose} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div dir={isRTL ? 'rtl' : 'ltr'} initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }} className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-slate-900">{t('adjustments')} - {row.employee?.firstName}</h2>
                <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors"><X className="w-5 h-5" /></button>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">{t('type' as any)}</label>
                  <select value={type} onChange={e => setType(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none">
                    <option value="bonus">{t('bonuses') || 'Allowances'} (پاداشت)</option>
                    <option value="deduction">{t('deductions') || 'Deductions'} (غەرامە)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">{t('amount')} (IQD)</label>
                  <input type="number" required value={amount} onChange={e => setAmount(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="e.g. 50000" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">{t('reason')}</label>
                  <input type="text" required value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Reason for adjustment..." />
                </div>
                <div className="pt-2">
                  <button disabled={loading} type="submit" className="w-full py-2.5 bg-blue-600 text-white rounded-xl font-bold shadow-sm hover:bg-blue-700 disabled:opacity-50 transition-colors">
                    {loading ? 'Processing...' : t('save')}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

const PayrollListPrintModal = ({
  isOpen, onClose, data, periodLabel, totalNetPayout
}: { isOpen: boolean; onClose: () => void; data: any[]; periodLabel: string; totalNetPayout: number }) => {
  const { isRTL } = useLanguage();

  const handlePrint = () => {
    setTimeout(() => window.print(), 50);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #payroll-list-print-area, #payroll-list-print-area * { visibility: visible !important; }
              #payroll-list-print-area {
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
                background: #ffffff !important;
              }
              .no-print { display: none !important; }
              @page { size: A4 landscape; margin: 10mm; }
            }
          `}</style>
          
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] no-print" onClick={onClose} />
          
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 no-print-wrapper pointer-events-none">
            <motion.div
              dir={isRTL ? 'rtl' : 'ltr'}
              initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] overflow-y-auto border border-slate-300 pointer-events-auto flex flex-col"
            >
              <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-300 bg-white sticky top-0 z-[80] shadow-sm">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Printer className="w-5 h-5 text-slate-500" /> Export Payroll List</h2>
                  <span className="text-sm text-slate-500 font-medium">{periodLabel}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={handlePrint} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl shadow-sm transition flex items-center gap-2">
                    <Printer className="w-4 h-4" /> Print Document
                  </button>
                  <button onClick={onClose} className="p-2 bg-slate-100 text-slate-500 hover:text-slate-900 hover:bg-slate-200 rounded-full transition"><X className="w-5 h-5" /></button>
                </div>
              </div>

              <div id="payroll-list-print-area" className="p-8 bg-white" dir="rtl">
                <div className="text-center mb-8 pb-4 border-b-2 border-slate-800">
                  <h1 className="text-2xl font-bold text-slate-900 mb-2">لیستی مووچەی کارمەندان (Payroll List)</h1>
                  <p className="text-base text-slate-600 font-bold" style={{ direction: 'ltr' }}>Period: {periodLabel}</p>
                </div>

                <table className="w-full text-[13px] border-collapse border border-slate-800">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-slate-900">
                      <th className="border border-slate-800 p-2 text-right">#</th>
                      <th className="border border-slate-800 p-2 text-right">ناو (Name)</th>
                      <th className="border border-slate-800 p-2 text-right">بەش (Department)</th>
                      <th className="border border-slate-800 p-2 text-right">بنەڕەتی (Base)</th>
                      <th className="border border-slate-800 p-2 text-right">پاداشتەکان (Allowances)</th>
                      <th className="border border-slate-800 p-2 text-right">لێبڕینەکان (Deductions)</th>
                      <th className="border border-slate-800 p-2 text-right">نەهاتن (Absence)</th>
                      <th className="border border-slate-800 p-2 text-right">سزای دواکەوتن (Late Penalty)</th>
                      <th className="border border-slate-800 p-2 text-right bg-emerald-50">کۆی وەرگیراو (Net Pay)</th>
                      <th className="border border-slate-800 p-2 text-center w-40">واژوو (Signature)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((row, idx) => {
                      const base = Number(row.baseSalary || 0);
                      const allowances = Number(row.otherAllowances || 0) + Number(row.nightShiftAllowance || 0) + Number(row.hazardAllowance || 0) + Number(row.overtimePay || 0);
                      const penalty = Number(row.latePenalty || 0);
                      const deductions = Number(row.otherDeductions || 0) + Number(row.taxDeduction || 0) + Number(row.insuranceDeduction || 0) + penalty;
                      const absencePenalty = Number(row.absencePenalty || 0);
                      const net = Number(row.netPay || 0);

                      return (
                        <tr key={row.id || idx} className="text-slate-900 text-right">
                          <td className="border border-slate-800 p-2 text-slate-500">{idx + 1}</td>
                          <td className="border border-slate-800 p-2 font-bold">{row.employee?.firstName} {row.employee?.lastName}</td>
                          <td className="border border-slate-800 p-2 text-slate-700">{row.employee?.department?.name || '—'}</td>
                          <td className="border border-slate-800 p-2 font-mono" dir="ltr">{base.toLocaleString()}</td>
                          <td className="border border-slate-800 p-2 font-mono text-emerald-800" dir="ltr">{allowances > 0 ? allowances.toLocaleString() : '—'}</td>
                          <td className="border border-slate-800 p-2 font-mono text-red-800" dir="ltr">{deductions > 0 ? deductions.toLocaleString() : '—'}</td>
                          <td className="border border-slate-800 p-2 font-mono text-red-800" dir="ltr">{absencePenalty > 0 ? absencePenalty.toLocaleString() : '—'}</td>
                          <td className="border border-slate-800 p-2 font-mono text-red-800" dir="ltr">{penalty > 0 ? penalty.toLocaleString() : '—'}</td>
                          <td className="border border-slate-800 p-2 font-mono font-bold bg-emerald-50/50" dir="ltr">{net.toLocaleString()}</td>
                          <td className="border border-slate-800 p-2"></td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-800 text-white font-bold text-right text-[15px]">
                      <td colSpan={8} className="border border-slate-800 p-3 text-left">کۆی گشتی (Total):</td>
                      <td className="border border-slate-800 p-3 text-emerald-300 font-mono" dir="ltr">
                        {totalNetPayout.toLocaleString()} IQD
                      </td>
                      <td className="border border-slate-800 p-3"></td>
                    </tr>
                  </tfoot>
                </table>

                <div className="mt-20 flex justify-between px-16 text-sm font-bold text-slate-800">
                  <div className="text-center">
                    <p>ژمێریار (Accountant)</p>
                    <p className="mt-12 border-t border-slate-800 w-48"></p>
                  </div>
                  <div className="text-center">
                    <p>سەرچاوە مرۆییەکان (HR Manager)</p>
                    <p className="mt-12 border-t border-slate-800 w-48"></p>
                  </div>
                  <div className="text-center">
                    <p>بەڕێوەبەری گشتی (General Manager)</p>
                    <p className="mt-12 border-t border-slate-800 w-48"></p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

const PayslipSlideOver = ({
  isOpen,
  onClose,
  summary,
  onSaved,
  periodMonth,
  periodYear,
  tooEarly,
}: {
  isOpen: boolean;
  onClose: () => void;
  summary: any;
  onSaved: () => void;
  periodMonth: number;
  periodYear: number;
  tooEarly: boolean;
}) => {
  const { t, isRTL } = useLanguage();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (tooEarly) return;
    setIsSubmitting(true);
    try {
      await payrollApi.submitForApproval({ month: periodMonth, year: periodYear });
      toast.success(t('submittedToHR') || 'Successfully submitted to HR');
      onSaved();
      onClose();
    } catch (error: any) {
      toast.error(error.message || t('payrollTooEarly') || 'هەڵەیەک ڕوویدا لە ناردنی داتاکان');
    } finally {
      setIsSubmitting(false);
    }
  };

  const chartData = summary ? [
    { name: 'Net Payout', value: summary.totalNet, color: '#10b981' },
    { name: 'Total Deductions', value: summary.totalDeductions, color: '#ef4444' },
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
            className={`fixed top-0 ${isRTL ? 'left-0 border-r' : 'right-0 border-l'} h-full w-full max-w-[360px] bg-white shadow-2xl z-50 overflow-y-auto border-slate-200 flex flex-col`}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 sticky top-0 z-10">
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

            <div className="p-4 flex-1">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm mb-5">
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
                      <span className="text-xs font-medium text-slate-600">{item.name === 'Net Payout' ? 'پوختەی مووچە' : 'کۆی لێبڕینەکان'}</span>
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
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-slate-600">کۆی زیادبوونی ساڵانە</span>
                    <span className="text-sm font-semibold text-emerald-600">+IQD {(summary?.totalAnnualIncreases || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-200">
                    <span className="text-sm text-slate-600">کۆی پاداشتەکان</span>
                    <span className="text-sm font-semibold text-emerald-600">+IQD {(summary?.totalBonuses || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-200">
                    <span className="text-sm text-slate-600">کۆی لێبڕینەکان / سزادانەکان</span>
                    <span className="text-sm font-semibold text-red-600">-IQD {(summary?.totalDeductions || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-base font-bold text-slate-900">{t('totalNetPayout')}</span>
                    <span className="text-lg font-bold text-emerald-600">IQD {(summary?.totalNet || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 bg-white sticky bottom-0 space-y-3">
              {tooEarly && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-amber-800">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <p className="text-xs font-semibold leading-relaxed">{t('payrollTooEarly')}</p>
                </div>
              )}
              <button
                onClick={handleSubmit}
                disabled={isSubmitting || tooEarly}
                title={tooEarly ? t('payrollTooEarly') : t('savePayroll')}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 text-sm"
              >
                <CheckCircle2 className="w-5 h-5" />
                {isSubmitting ? 'خەریکی ناردنە...' : t('savePayroll')}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

const PAYROLL_SAVE_DAY = 28;

function isPayrollWindowOpen(month: number, year: number, now = new Date()): boolean {
  if (now.getFullYear() > year) return true;
  if (now.getFullYear() < year) return false;
  if (now.getMonth() + 1 > month) return true;
  if (now.getMonth() + 1 < month) return false;
  return now.getDate() >= PAYROLL_SAVE_DAY;
}

export default function Payroll() {
  const navigate = useNavigate();
  const { t, isRTL, language } = useLanguage();
  const [isLoading, setIsLoading] = useState(true);
  const [isSlideOverOpen, setIsSlideOverOpen] = useState(false);
  const [isPrintListOpen, setIsPrintListOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [payrollData, setPayrollData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [processing, setProcessing] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [payPage, setPayPage] = useState(1);
  const payPageSize = 15;

  // Per-row payslip modal state
  const [slipRow, setSlipRow] = useState<any | null>(null);
  const [adjRow, setAdjRow] = useState<any | null>(null);

  // Real departments from backend
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);

  // Per-employee changes for the current month: bonuses (allowances), monthly
  // deductions, and annual increments effective in this period
  const [empChanges, setEmpChanges] = useState<Record<string, { bonusTotal: number; deductionTotal: number; incrementDelta: number }>>({});
  const [changesOnly, setChangesOnly] = useState(false);

  // Selected payroll period (default = current month)
  const today = new Date();
  const [periodMonth, setPeriodMonth] = useState<number>(today.getMonth() + 1);
  const [periodYear, setPeriodYear]   = useState<number>(today.getFullYear());
  const [isInitialized, setIsInitialized] = useState(false);

  // Guards against out-of-order responses when the user switches month rapidly.
  const reqSeqRef = useRef(0);

  const loadPayroll = async () => {
    const seq = ++reqSeqRef.current;
    try {
      setIsLoading(true);
      const [result, depts, bonuses, dedns, increases] = await Promise.all([
        payrollApi.getAll({ month: periodMonth, year: periodYear, limit: 500 }),
        departmentsApi.getAll().catch(() => []),
        adjustmentsApi.getBonuses(undefined, periodMonth, periodYear).catch(() => []),
        adjustmentsApi.getDeductions().catch(() => []),
        adjustmentsApi.getSalaryIncreases().catch(() => []),
      ]);
      // A newer request was kicked off — discard this stale payload.
      if (seq !== reqSeqRef.current) return;
      setPayrollData(result.records || []);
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
      const totalAnnualIncreases = Object.values(map).reduce((s, c) => s + c.incrementDelta, 0);
      const totalBonuses = Object.values(map).reduce((s, c) => s + c.bonusTotal, 0);

      setSummary({
        ...result.summary,
        totalAnnualIncreases,
        totalBonuses,
      });
    } catch (err) {
      console.error('Failed to load payroll:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isInitialized) {
      payrollApi.getLatestPeriod().then((res) => {
        setPeriodMonth(res.periodMonth);
        setPeriodYear(res.periodYear);
        setIsInitialized(true);
      }).catch(() => {
        setIsInitialized(true);
      });
      return;
    }
    loadPayroll();
    setPayPage(1);
  }, [periodMonth, periodYear, isInitialized]);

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

  const isLocked = filteredData.length > 0 && filteredData.every(e => e.status === 'PROCESSED');

  // Deprecated parent function now that SlideOver handles it locally
  const handleProcessAll = async () => {};

  const totalNetPayout = summary?.totalNet || 0;
  const totalEmployees = filteredData.length;
  const processedEmployees = filteredData.filter(e => e.status === 'READY' || e.status === 'PROCESSED').length;
  const requiresReview = filteredData.filter(e => e.status === 'REVIEW_NEEDED').length;

  const totalDeductionsSum = filteredData.reduce((s, emp) => {
    const empId = emp.employee?.id;
    const change = empId ? empChanges[empId] : undefined;
    const deductionTotal = (change?.deductionTotal ?? 0) || Number(emp.otherDeductions || 0);
    const latePenalty = Number(emp.latePenalty || 0);
    return s + deductionTotal + latePenalty;
  }, 0);

  const isCurrentPeriod = periodMonth === today.getMonth() + 1 && periodYear === today.getFullYear();
  const periodLongLabel = `${(language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG)[periodMonth - 1]} ${periodYear}`;
  const payrollTooEarly = !isPayrollWindowOpen(periodMonth, periodYear, today);
  const yearOpts = Array.from({ length: 5 }, (_, i) => today.getFullYear() - 2 + i);
  const monthOpts = language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG;
  const saveDisabled = isLoading || payrollData.length === 0 || isLocked || payrollTooEarly;

  return (
    <div className="w-full font-sans bg-gradient-to-b from-slate-50/60 to-transparent min-h-screen px-4 sm:px-6 lg:px-8 py-8" dir={isRTL ? 'rtl' : 'ltr'}>
      {notification && (
        <div className="mb-4 p-4 bg-blue-50/80 backdrop-blur border border-blue-100 text-blue-900 rounded-2xl text-sm font-medium flex justify-between items-center shadow-[0_4px_14px_rgb(2,6,23,0.04)]">
          <span>{notification}</span>
          <button onClick={() => setNotification(null)} className="ml-4 text-blue-500 hover:text-blue-700">✕</button>
        </div>
      )}

      {/* ── Page header ───────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 mb-10">
        <div className="flex items-center gap-4 flex-wrap">
          <div>
            <h1 className="text-[28px] leading-tight font-bold text-slate-900 tracking-tight">{t('payrollDashboard')}</h1>
            <p className="text-sm text-slate-500 font-medium mt-1.5">{t('managePayroll')}</p>
          </div>
          <MonthYearPicker
            month={periodMonth}
            year={periodYear}
            onChange={(m, y) => { setPeriodMonth(m); setPeriodYear(y); }}
          />
          {!isCurrentPeriod && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
              {t('historical') || 'Historical'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <IconAction onClick={() => navigate('/payroll/adjustments')} title={t('adjustments')}>
            <Settings2 className="w-[18px] h-[18px]" />
          </IconAction>
          
          <button
            onClick={() => setIsPrintListOpen(true)}
            disabled={isLoading || filteredData.length === 0}
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-full text-sm font-bold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 transition-all shadow-[0_4px_14px_rgb(2,6,23,0.04)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">لیستی مووچە</span>
          </button>

          {isLocked ? (
            <div className="inline-flex items-center gap-2 h-10 px-4 rounded-full text-sm font-bold bg-slate-100 text-slate-500 border border-slate-200 shadow-sm cursor-not-allowed">
              <Lock className="w-4 h-4" />
              <span className="hidden sm:inline">قفڵ کراوە</span>
            </div>
          ) : (
            <PermissionGate permission="action:payroll:edit">
              <span title={payrollTooEarly ? t('payrollTooEarly') : t('savePayroll')} className="inline-flex">
                <IconAction
                  primary
                  disabled={saveDisabled}
                  onClick={() => setIsSlideOverOpen(true)}
                  title={payrollTooEarly ? t('payrollTooEarly') : t('savePayroll')}
                >
                  <PlayCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('savePayroll')}</span>
                </IconAction>
              </span>
            </PermissionGate>
          )}
        </div>
      </div>

      {/* ── Summary cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-10">
        {/* Estimated Net Payout — feature card */}
        <div className="relative overflow-hidden rounded-3xl p-6 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-white shadow-[0_20px_50px_rgb(2,6,23,0.18)]">
          <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-blue-500/20 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-16 -left-10 w-44 h-44 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
          <div className="relative">
            <div className="flex items-center justify-between mb-5">
              <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center ring-1 ring-white/15">
                <DollarSign className="w-5 h-5 text-emerald-300" />
              </div>
              <span className="text-[11px] font-bold tracking-wider uppercase text-emerald-300 bg-emerald-500/15 px-2.5 py-1 rounded-full flex items-center gap-1 ring-1 ring-emerald-400/20">
                <TrendingUp className="w-3 h-3" /> {isCurrentPeriod ? 'Live' : periodLongLabel}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-300 uppercase tracking-wider mb-2">{t('estimatedNetPayout')}</p>
            {isLoading
              ? <div className="h-9 bg-white/10 rounded-lg animate-pulse w-48" />
              : <h3 className="text-3xl font-bold tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                  IQD {totalNetPayout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </h3>}
          </div>
        </div>

        {/* Total Deductions Card */}
        <div className="rounded-3xl p-6 bg-gradient-to-br from-red-50 to-white shadow-[0_1px_3px_rgba(2,6,23,0.04),_0_8px_24px_rgba(239,68,68,0.07)]">
          <div className="flex items-center justify-between mb-5">
            <div className="w-10 h-10 rounded-xl bg-red-100/80 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-600" />
            </div>
          </div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">کۆی گشتیی لێبڕینەکان</p>
          {isLoading
            ? <div className="h-9 bg-red-100/40 rounded-lg animate-pulse w-32" />
            : <h3 className="text-3xl font-bold text-slate-900 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                IQD {totalDeductionsSum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </h3>}
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-[0_1px_3px_rgba(2,6,23,0.04),_0_8px_30px_rgba(2,6,23,0.06)] overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-100 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 tracking-tight">خشتەی مووچەی کارمەندان</h3>
            <p className="text-sm text-slate-500 mt-1">{periodLongLabel}</p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full xl:w-auto">
            <select
              aria-label={t('month')}
              value={periodMonth}
              onChange={(e) => { setPeriodMonth(Number(e.target.value)); setPayPage(1); }}
              className="px-4 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white w-full sm:w-44 shadow-sm h-11 font-medium text-slate-700"
            >
              {monthOpts.map((label, i) => (
                <option key={label} value={i + 1}>{label}</option>
              ))}
            </select>
            <select
              aria-label={t('year')}
              value={periodYear}
              onChange={(e) => { setPeriodYear(Number(e.target.value)); setPayPage(1); }}
              className="px-4 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white w-full sm:w-28 shadow-sm h-11 font-medium text-slate-700"
            >
              {yearOpts.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 select-none cursor-pointer px-4 py-2 border border-slate-200 rounded-xl bg-white hover:bg-slate-50 transition shadow-sm h-11">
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
              className="px-4 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 bg-white w-full sm:w-48 shadow-sm h-11 font-medium text-slate-700"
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
              className="px-4 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 w-full sm:w-64 shadow-sm h-11 font-medium placeholder-slate-400"
            />
          </div>
        </div>
        {payrollTooEarly && (
          <div
            role="status"
            title={t('payrollTooEarly')}
            className="mx-6 mt-4 mb-1 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            <p className="text-sm font-semibold leading-relaxed">{t('payrollTooEarly')}</p>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead className="bg-slate-50/80 border-y border-slate-200">
              <tr>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-right' : 'text-left'} w-12`}>#</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-right' : 'text-left'}`}>{t('employee')}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-right' : 'text-left'}`}>{t('department')}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('baseSalary')}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('otherAllowances') || 'Allowances'}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('otherDeductions') || 'Deductions'}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>نەهاتن (Absences)</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>
                  <div className={`flex items-center gap-1.5 ${isRTL ? 'justify-end' : 'justify-start'}`}>
                    پاشەکەوتی دواکەوتن
                    <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                  </div>
                </th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('annualIncrease')}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('netPay')}</th>
                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'}`}>{t('action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-4" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-36" /><div className="h-3 bg-slate-100 rounded animate-pulse w-24 mt-1" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-24" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-20" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-20" /></td>
                    <td className="px-6 py-4"><div className="h-4 bg-slate-200 rounded animate-pulse w-10 ml-auto" /></td>
                  </tr>
                ))
              ) : filteredData.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-20 text-center">
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl bg-slate-50 flex items-center justify-center ring-1 ring-slate-100">
                        <Inbox className="w-7 h-7 text-slate-300" strokeWidth={1.5} />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-semibold text-slate-600">{t('noDataAvailable')}</p>
                        <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                          {changesOnly
                            ? t('noDataAvailable')
                            : t('processCurrentMonth')}
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : filteredData.slice((payPage - 1) * payPageSize, payPage * payPageSize).map((emp, index) => {
                const globalIndex = (payPage - 1) * payPageSize + index + 1;
                const empId = emp.employee?.id;
                const change = empId ? empChanges[empId] : undefined;
                // Prefer the period-scoped change map; fall back to whatever
                // was rolled into the payroll record's own allowance/deduction
                // totals so processed rows still display non-zero values.
                const bonusTotal = (change?.bonusTotal ?? 0) || Number(emp.otherAllowances || 0);
                const manualDeductions = (change?.deductionTotal ?? 0) || Number(emp.otherDeductions || 0);
                const incDelta = change?.incrementDelta ?? 0;
                const latePenalty = Number(emp.latePenalty || 0);
                const totalLateMinutes = Number(emp.totalLateMinutes || 0);
                const deductionTotal = manualDeductions + latePenalty;
                return (
                <tr key={emp.id} className="group hover:bg-slate-50/60 transition-colors">
                  <td className="px-6 py-4 text-sm font-medium text-slate-400">{globalIndex}</td>
                  <td className="px-7 py-4">
                    <div className="flex flex-col">
                      <span className="text-[14px] font-semibold text-slate-900">{emp.employee?.firstName} {emp.employee?.lastName}</span>
                      <span className="text-[11px] font-medium text-slate-400 mt-0.5 tabular-nums">{emp.employee?.employeeId} · {emp.employee?.jobTitle}</span>
                    </div>
                  </td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-right' : 'text-left'}`}><span className="text-sm font-medium text-slate-700">{emp.employee?.department?.name || '—'}</span></td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}><span className="text-sm font-medium text-slate-700 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>IQD {Number(emp.baseSalary).toLocaleString()}</span></td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    <span className={`text-sm font-medium tabular-nums ${bonusTotal > 0 ? 'text-emerald-700' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {bonusTotal > 0 ? `+IQD ${bonusTotal.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    <span className={`text-sm font-medium tabular-nums ${deductionTotal > 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {deductionTotal > 0 ? `−IQD ${deductionTotal.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  {/* Absent Penalty */}
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    {Number(emp.absentDays) > 0 ? (
                      <div className={`flex flex-col gap-0.5 ${isRTL ? 'items-start' : 'items-end'}`}>
                        <span className="text-[14px] font-bold text-red-600 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                          −IQD {Number(emp.absencePenalty).toLocaleString()}
                        </span>
                        <span className={`flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded mt-0.5 ${isRTL ? 'justify-start' : 'justify-end'}`}>
                          {emp.absentDays} ڕۆژ (Days)
                        </span>
                      </div>
                    ) : (
                      <span className="text-sm font-medium text-slate-300">—</span>
                    )}
                  </td>
                  {/* ── پاشەکەوتی دواکەوتن ── */}
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    {latePenalty > 0 ? (
                      <div className={`flex flex-col gap-0.5 ${isRTL ? 'items-start' : 'items-end'}`}>
                        <span className="text-[14px] font-bold text-red-600 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                          −IQD {latePenalty.toLocaleString()}
                        </span>
                        {totalLateMinutes > 0 && (
                          <span className={`flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded mt-0.5 ${isRTL ? 'justify-start' : 'justify-end'}`}>
                            {totalLateMinutes} خولەک
                            <Clock size={11} strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-sm font-medium text-slate-300">—</span>
                    )}
                  </td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    <span className={`text-sm font-medium tabular-nums ${incDelta > 0 ? 'text-emerald-700' : incDelta < 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {incDelta !== 0 ? `${incDelta > 0 ? '+' : '−'}IQD ${Math.abs(incDelta).toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'}`}>
                    <span
                      className="inline-flex items-center justify-center text-[15px] font-bold text-emerald-700 tabular-nums bg-emerald-50/80 px-3 py-1.5 rounded-lg ring-1 ring-emerald-200"
                      style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                    >
                      IQD {Number(emp.netPay).toLocaleString()}
                    </span>
                  </td>
                  <td className={`px-7 py-4 flex items-center gap-1 ${isRTL ? 'justify-start' : 'justify-end'}`}>
                    <PermissionGate permission="action:payroll:edit">
                      <button
                        onClick={() => setAdjRow(emp)}
                        title={t('adjustments')}
                        aria-label={t('adjustments')}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-all"
                      >
                        <Settings2 size={17} />
                      </button>
                    </PermissionGate>
                    <button
                      onClick={() => setSlipRow(emp)}
                      title={t('payslip')}
                      aria-label={t('payslip')}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-all"
                    >
                      <FileText size={17} />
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
              {(payPage - 1) * payPageSize + 1}–{Math.min(payPage * payPageSize, filteredData.length)} لە {filteredData.length}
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
        periodMonth={periodMonth}
        periodYear={periodYear}
        tooEarly={payrollTooEarly}
        onSaved={() => {
          setNotification(t('payrollSaved'));
          const nextMonth = periodMonth === 12 ? 1 : periodMonth + 1;
          const nextYear = periodMonth === 12 ? periodYear + 1 : periodYear;
          setPeriodMonth(nextMonth);
          setPeriodYear(nextYear);
        }}
      />

      <PayslipModal
        isOpen={!!slipRow}
        onClose={() => setSlipRow(null)}
        row={slipRow}
      />

      <PayrollListPrintModal
        isOpen={isPrintListOpen}
        onClose={() => setIsPrintListOpen(false)}
        data={filteredData}
        periodLabel={periodLongLabel}
        totalNetPayout={totalNetPayout}
      />

      <RowAdjustmentModal
        isOpen={!!adjRow}
        onClose={() => setAdjRow(null)}
        row={adjRow}
        onSaved={loadPayroll}
      />
    </div>
  );
}
