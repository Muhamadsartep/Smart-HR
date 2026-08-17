import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import {
  CheckCircle2, FileText, DollarSign, ChevronLeft, ChevronRight,
  X, Users, TrendingUp, AlertCircle, Download, PlayCircle,
  Settings2, Printer, Calendar, Inbox, Clock
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { payrollApi, departmentsApi, adjustmentsApi } from '../services/api';
import { toast } from '../lib/toast';

const KU_MONTHS = [
  'کانوونی دووەم','شوبات','ئازار','نیسان','ئایار','حوزەیران',
  'تەمووز','ئاب','ئەیلوول','تشرینی یەکەم','تشرینی دووەم','کانوونی یەکەم',
];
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

// ─── Per-row payslip modal with print support ────────────────────────
const RowPayslipModal = ({
  isOpen,
  onClose,
  row,
}: {
  isOpen: boolean;
  onClose: () => void;
  row: any | null;
}) => {
  const { t, isRTL, language } = useLanguage();
  if (!row) return null;

  const emp = row.employee || {};
  const monthLabel = (language === 'ku' ? KU_MONTHS : EN_MONTHS_SHORT)[(row.periodMonth ?? 1) - 1];
  const period = `${monthLabel} ${row.periodYear ?? new Date().getFullYear()}`;
  const fmt = (n: any) =>
    Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const earningsRows: Array<[string, number]> = [
    [t('baseSalary'),          Number(row.baseSalary || 0)],
    [t('overtimePay'),         Number(row.overtimePay || 0)],
    [t('nightShiftAllowance'), Number(row.nightShiftAllowance || 0)],
    [t('hazardAllowance'),     Number(row.hazardAllowance || 0)],
    [t('otherAllowances'),     Number(row.otherAllowances || 0)],
  ];
  const otherDeductions    = Number(row.otherDeductions   || 0);
  const latePenalty        = Number(row.latePenalty        || 0);
  const totalLateMinutes   = Number(row.totalLateMinutes   || 0);
  const netPay             = Number(row.netPay             || 0);

  const handlePrint = () => {
    // give the dialog a tick to settle, then trigger native print
    setTimeout(() => window.print(), 50);
  };

  // numeric values: lock to LTR, tabular figures, no wrapping
  const numStyle: React.CSSProperties = {
    direction: 'ltr',
    unicodeBidi: 'isolate',
    fontVariantNumeric: 'tabular-nums',
    fontFeatureSettings: '"tnum"',
    whiteSpace: 'nowrap',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Print stylesheet — only the payslip prints */}
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #payslip-print-area, #payslip-print-area * { visibility: visible !important; }
              #payslip-print-area {
                position: fixed !important;
                inset: 0 !important;
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 24px !important;
                background: #ffffff !important;
                box-shadow: none !important;
                overflow: visible !important;
                z-index: 99999 !important;
              }
              .no-print { display: none !important; }
              @page { size: A4; margin: 12mm; }
            }
          `}</style>

          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 no-print"
            onClick={onClose}
          />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print-wrapper">
            <motion.div
              dir={isRTL ? 'rtl' : 'ltr'}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: 'spring', damping: 22, stiffness: 240 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto border border-slate-200"
            >
              {/* Header (hidden on print) */}
              <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70 sticky top-0">
                <div className="flex flex-col">
                  <h2 className="text-base font-bold text-slate-900">{t('payslip')}</h2>
                  <span className="text-xs text-slate-500" style={numStyle}>{period}</span>
                </div>
                <button
                  onClick={onClose}
                  className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-full transition"
                  aria-label="close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Printable area */}
              <div id="payslip-print-area" className="p-6">
                <h3 className="text-lg font-bold text-center text-slate-900 mb-1">
                  {t('payrollSlip')}
                </h3>
                <p className="text-xs text-center text-slate-500 mb-4" style={numStyle}>{period}</p>
                <div className="border-t border-slate-200 mb-3" />

                {/* Employee meta */}
                <div className="space-y-2 mb-4">
                  {[
                    [t('employee'),    `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim() || '—', false],
                    [t('employeeId'),  emp.employeeId ?? '—', true],
                    [t('jobTitle'),    emp.jobTitle ?? '—', false],
                    [t('department'),  emp.department?.name ?? '—', false],
                    [t('period'),      period, true],
                  ].map(([label, value, ltr]) => (
                    <div key={String(label)} className="flex justify-between items-baseline gap-3 py-1.5 border-b border-dashed border-slate-200">
                      <span className="text-sm font-semibold text-slate-600">{String(label)}</span>
                      <span className="text-sm font-medium text-slate-900" style={ltr ? numStyle : undefined}>{String(value)}</span>
                    </div>
                  ))}
                </div>

                {/* Earnings */}
                <h4 className="text-sm font-bold text-emerald-700 mb-2">{t('earnings')}</h4>
                <div className="space-y-1.5 mb-4">
                  {earningsRows.map(([label, val]) => (
                    <div key={label} className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200">
                      <span className="text-sm text-slate-700">{label}</span>
                      <span className="text-sm font-semibold text-slate-900" style={numStyle}>IQD {fmt(val)}</span>
                    </div>
                  ))}
                </div>

                {/* Deductions */}
                <h4 className="text-sm font-bold text-red-700 mb-2">{t('deductions')}</h4>
                <div className="space-y-1.5 mb-4">
                  {otherDeductions > 0 && (
                    <div className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200">
                      <span className="text-sm text-slate-700">{t('otherDeductions')}</span>
                      <span className="text-sm font-semibold text-red-600" style={numStyle}>−IQD {fmt(otherDeductions)}</span>
                    </div>
                  )}
                  {/* Late-arrival penalty — سزای دواکەوتن */}
                  <div className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200">
                    <span className="text-sm text-slate-700 flex items-center gap-1.5">
                      سزای دواکەوتن
                      {totalLateMinutes > 0 && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
                          {totalLateMinutes} خولەک
                        </span>
                      )}
                    </span>
                    <span className="text-sm font-semibold text-red-600" style={numStyle}>
                      {latePenalty > 0 ? `−IQD ${fmt(latePenalty)}` : '—'}
                    </span>
                  </div>
                </div>

                {/* Net pay */}
                <div className="flex justify-between items-center bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 mt-2">
                  <span className="text-base font-bold text-emerald-800">{t('netPay')}</span>
                  <span className="text-lg font-extrabold text-emerald-800" style={numStyle}>IQD {fmt(netPay)}</span>
                </div>

                <div className="border-t border-slate-200 mt-5 pt-3 space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{t('status')}</span>
                    <span style={numStyle}>{row.status ?? '—'}</span>
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{t('generatedOn')}</span>
                    <span style={numStyle}>{new Date().toLocaleDateString('en-GB')}</span>
                  </div>
                </div>
              </div>

              {/* Footer (hidden on print) */}
              <div className="no-print px-6 py-4 border-t border-slate-200 bg-white sticky bottom-0 flex items-center justify-end gap-2">
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 rounded-lg transition"
                >
                  {t('close')}
                </button>
                <button
                  onClick={handlePrint}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-sm transition flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  {t('downloadAsPdf')}
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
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
        await adjustmentsApi.createDeduction({ employeeId: row.employee.id, amount: Number(amount), name: reason } as any);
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

const PayslipSlideOver = ({
  isOpen,
  onClose,
  summary,
  onSaved,
  periodMonth,
  periodYear,
}: {
  isOpen: boolean;
  onClose: () => void;
  summary: any;
  onSaved: () => void;
  periodMonth: number;
  periodYear: number;
}) => {
  const { t, isRTL } = useLanguage();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    setIsSubmitting(true);
    try {
      await payrollApi.submitForApproval({ month: periodMonth, year: periodYear });
      toast.success(t('submittedToHR') || 'Successfully submitted to HR');
      onSaved();
      onClose();
    } catch (error: any) {
      toast.error(error.response?.data?.message || error.message || 'هەڵەیەک ڕوویدا لە ناردنی داتاکان');
    } finally {
      setIsSubmitting(false);
    }
  };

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
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold py-3 px-4 rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                {isSubmitting ? 'خەریکی ناردنە...' : t('submitForHRApproval')}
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
  const { t, isRTL, language } = useLanguage();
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

  // Guards against out-of-order responses when the user switches month rapidly.
  const reqSeqRef = useRef(0);

  const loadPayroll = async () => {
    const seq = ++reqSeqRef.current;
    try {
      setIsLoading(true);
      const [result, depts, bonuses, dedns, increases] = await Promise.all([
        payrollApi.getAll({ month: periodMonth, year: periodYear }),
        departmentsApi.getAll().catch(() => []),
        adjustmentsApi.getBonuses().catch(() => []),
        adjustmentsApi.getDeductions().catch(() => []),
        adjustmentsApi.getSalaryIncreases().catch(() => []),
      ]);
      // A newer request was kicked off — discard this stale payload.
      if (seq !== reqSeqRef.current) return;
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
    setPayPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodMonth, periodYear]);

  // Deprecated parent function now that SlideOver handles it locally
  const handleProcessAll = async () => {};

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

  const isCurrentPeriod = periodMonth === today.getMonth() + 1 && periodYear === today.getFullYear();
  const periodLongLabel = `${(language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG)[periodMonth - 1]} ${periodYear}`;

  return (
    <div className="w-full font-sans bg-gradient-to-b from-slate-50/60 to-transparent min-h-screen">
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
          <IconAction title={t('exportReport')}>
            <Download className="w-[18px] h-[18px]" />
          </IconAction>
          <IconAction primary disabled={isLoading || payrollData.length === 0} onClick={() => setIsSlideOverOpen(true)} title={t('processCurrentMonth')}>
            <PlayCircle className="w-4 h-4" />
            <span className="hidden sm:inline">{t('processCurrentMonth')}</span>
          </IconAction>
        </div>
      </div>

      {/* ── Summary cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-10">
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

        {/* Processed employees */}
        <div className="rounded-3xl p-6 bg-white shadow-[0_1px_3px_rgba(2,6,23,0.04),_0_4px_16px_rgba(2,6,23,0.05)]">
          <div className="flex items-center justify-between mb-5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
              <Users className="w-5 h-5 text-indigo-600" />
            </div>
          </div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">{t('processedEmployees')}</p>
          {isLoading
            ? <div className="h-9 bg-slate-100 rounded-lg animate-pulse w-32" />
            : <h3 className="text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
                {processedEmployees}
                <span className="text-base font-medium text-slate-400 ml-1.5">/ {totalEmployees}</span>
              </h3>}
        </div>

        {/* Requires review */}
        <div className="rounded-3xl p-6 bg-gradient-to-br from-amber-50 to-white shadow-[0_1px_3px_rgba(2,6,23,0.04),_0_8px_24px_rgba(245,158,11,0.07)]">
          <div className="flex items-center justify-between mb-5">
            <div className="w-10 h-10 rounded-xl bg-amber-100/80 flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-amber-600" />
            </div>
          </div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">{t('requiresReview')}</p>
          {isLoading
            ? <div className="h-9 bg-amber-100/40 rounded-lg animate-pulse w-24" />
            : <h3 className="text-3xl font-bold text-slate-900 tracking-tight tabular-nums">
                {requiresReview}
                <span className="text-sm font-medium text-slate-400 ml-1.5">{t('staffMembers')}</span>
              </h3>}
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-[0_1px_3px_rgba(2,6,23,0.04),_0_8px_30px_rgba(2,6,23,0.06)] overflow-hidden">
        <div className="px-7 py-5 border-b border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900 tracking-tight">{t('employeePayrollRoster')}</h3>
            <p className="text-xs text-slate-500 mt-0.5">{periodLongLabel}</p>
          </div>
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
              <tr className="border-b border-slate-100">
                <th className="px-7 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em]">{t('employee')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em]">{t('department')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right">{t('baseSalary')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right">{t('bonuses')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right">{t('deductions')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right">پاشەکەوتی دواکەوتن</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right">{t('annualIncrease')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] text-right">{t('netPay')}</th>
                <th className="px-6 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em]">{t('status')}</th>
                <th className={`px-7 py-3.5 text-[11px] font-bold text-slate-400 uppercase tracking-[0.08em] ${isRTL ? 'text-left' : 'text-right'}`}>{t('action')}</th>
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
                  <td colSpan={10} className="px-6 py-20 text-center">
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
              ) : filteredData.slice((payPage - 1) * payPageSize, payPage * payPageSize).map((emp) => {
                const empId = emp.employee?.id;
                const change = empId ? empChanges[empId] : undefined;
                // Prefer the period-scoped change map; fall back to whatever
                // was rolled into the payroll record's own allowance/deduction
                // totals so processed rows still display non-zero values.
                const bonusTotal = (change?.bonusTotal ?? 0) || Number(emp.otherAllowances || 0);
                const deductionTotal = (change?.deductionTotal ?? 0) || Number(emp.otherDeductions || 0);
                const incDelta = change?.incrementDelta ?? 0;
                const latePenalty = Number(emp.latePenalty || 0);
                const totalLateMinutes = Number(emp.totalLateMinutes || 0);
                return (
                <tr key={emp.id} className="group hover:bg-slate-50/60 transition-colors">
                  <td className="px-7 py-4">
                    <div className="flex flex-col">
                      <Link to={`/payroll/${emp.employee?.id}`} className="text-[14px] font-semibold text-blue-600 hover:text-blue-800 hover:underline transition-colors">{emp.employee?.firstName} {emp.employee?.lastName}</Link>
                      <span className="text-[11px] font-medium text-slate-400 mt-0.5 tabular-nums">{emp.employee?.employeeId} · {emp.employee?.jobTitle}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4"><span className="text-sm text-slate-600">{emp.employee?.department?.name || '—'}</span></td>
                  <td className="px-6 py-4 text-right"><span className="text-sm font-medium text-slate-700 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>IQD {Number(emp.baseSalary).toLocaleString()}</span></td>
                  <td className="px-6 py-4 text-right">
                    <span className={`text-sm font-medium tabular-nums ${bonusTotal > 0 ? 'text-emerald-700' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {bonusTotal > 0 ? `+IQD ${bonusTotal.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span className={`text-sm font-medium tabular-nums ${deductionTotal > 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {deductionTotal > 0 ? `−IQD ${deductionTotal.toLocaleString()}` : '—'}
                    </span>
                  </td>
                  {/* ── پاشەکەوتی دواکەوتن ── */}
                  <td className="px-6 py-4 text-right">
                    {latePenalty > 0 ? (
                      <div className="flex flex-col items-end gap-0.5">
                        <span className="text-sm font-bold text-red-600 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                          −IQD {latePenalty.toLocaleString()}
                        </span>
                        {totalLateMinutes > 0 && (
                          <span className="flex items-center gap-0.5 text-[10px] font-semibold text-amber-600">
                            <Clock size={10} />
                            {totalLateMinutes} خولەک
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-sm text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span className={`text-sm font-medium tabular-nums ${incDelta > 0 ? 'text-emerald-700' : incDelta < 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                      {incDelta !== 0 ? `${incDelta > 0 ? '+' : '−'}IQD ${Math.abs(incDelta).toLocaleString()}` : '—'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span
                      className="inline-flex items-center justify-end text-[15px] font-bold text-emerald-700 tabular-nums bg-emerald-50/60 px-2.5 py-1 rounded-md ring-1 ring-emerald-100/80"
                      style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                    >
                      IQD {Number(emp.netPay).toLocaleString()}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      emp.status === 'READY' || emp.status === 'PROCESSED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${
                        emp.status === 'READY' || emp.status === 'PROCESSED' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`} />
                      {emp.status === 'READY' || emp.status === 'PROCESSED' ? t('ready') : t('reviewNeeded')}
                    </span>
                  </td>
                  <td className={`px-7 py-4 flex items-center gap-1 ${isRTL ? 'justify-start' : 'justify-end'}`}>
                    <button
                      onClick={() => setAdjRow(emp)}
                      title={t('adjustments')}
                      aria-label={t('adjustments')}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-all"
                    >
                      <Settings2 size={17} />
                    </button>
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
        onSaved={loadPayroll}
        periodMonth={periodMonth}
        periodYear={periodYear}
      />

      <RowPayslipModal
        isOpen={!!slipRow}
        onClose={() => setSlipRow(null)}
        row={slipRow}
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
