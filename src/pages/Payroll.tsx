import React, { useState, useEffect, useRef, useMemo } from 'react';
import { PermissionGate } from '../hooks/usePermission';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import {
  CheckCircle2, FileText, DollarSign, ChevronLeft, ChevronRight,
  X, Users, TrendingUp, AlertCircle, AlertTriangle, Download, PlayCircle,
  Settings2, Printer, Calendar, Inbox, Clock, Lock, RefreshCw,
  Wallet, Building2, Receipt, Search, Check
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { payrollApi, departmentsApi, adjustmentsApi } from '../services/api';
import { toast } from '../lib/toast';
import { PayslipModal } from '../components/PayslipModal';
import { PayrollHistoryTab } from '../components/PayrollHistoryTab';

const KU_MONTHS = Array.from({ length: 12 }, (_, i) => `مانگی ${i + 1}`);
const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EN_MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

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
      <div className="inline-flex items-center bg-white/70 backdrop-blur border border-slate-200 dark:border-slate-700/80 rounded-full shadow-[0_4px_14px_rgb(2,6,23,0.04)] overflow-hidden">
        <button
          onClick={isRTL ? goNext : goPrev}
          className="p-2 hover:bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 transition-colors"
          aria-label="prev month"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={() => setOpen(o => !o)}
          className="px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:text-slate-950 hover:bg-slate-50 dark:bg-slate-900/80 flex items-center gap-2 min-w-[160px] justify-center"
        >
          <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <span className="tabular-nums">{label}</span>
        </button>
        <button
          onClick={isRTL ? goPrev : goNext}
          className="p-2 hover:bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 transition-colors"
          aria-label="next month"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            className="absolute z-40 mt-2 left-1/2 -translate-x-1/2 bg-white dark:bg-gray-800 rounded-2xl shadow-[0_20px_50px_rgb(2,6,23,0.10)] border border-slate-100 dark:border-slate-800 p-4 w-[300px]"
            dir={isRTL ? 'rtl' : 'ltr'}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">{year}</span>
              <select
                value={year}
                onChange={(e) => onChange(month, parseInt(e.target.value))}
                className="text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {years.map((y, i) => <option key={`year-${y}-${i}`} value={y}>{y}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {months.map((m, i) => {
                const v = i + 1;
                const active = v === month;
                return (
                  <button
                    key={`month-${m}-${i}`}
                    onClick={() => { onChange(v, year); setOpen(false); }}
                    className={`text-sm py-2 rounded-lg font-medium transition-all ${active
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:bg-slate-800'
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
    : 'inline-flex items-center justify-center w-10 h-10 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 bg-white/70 backdrop-blur border border-slate-200 dark:border-slate-700/80 shadow-[0_4px_14px_rgb(2,6,23,0.04)] transition-all';
  const stateClass = disabled
    ? 'opacity-50 cursor-not-allowed bg-slate-300 shadow-none'
    : primary
      ? 'bg-gradient-to-br from-slate-900 to-slate-700 hover:from-slate-800 hover:to-slate-600'
      : 'hover:bg-white dark:bg-gray-800';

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
            <motion.div dir={isRTL ? 'rtl' : 'ltr'} initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }} className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200 dark:border-slate-700">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t('adjustments')} - {row.employee?.firstName}</h2>
                <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:bg-slate-800 rounded-full transition-colors"><X className="w-5 h-5" /></button>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{t('type' as any)}</label>
                  <select value={type} onChange={e => setType(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none">
                    <option value="bonus">{t('bonuses') || 'Allowances'} (پاداشت)</option>
                    <option value="deduction">{t('deductions') || 'Deductions'} (غەرامە)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{t('amount')} (IQD)</label>
                  <input type="number" required value={amount} onChange={e => setAmount(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="e.g. 50000" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{t('reason')}</label>
                  <input type="text" required value={reason} onChange={e => setReason(e.target.value)} className="w-full p-2.5 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none" placeholder="Reason for adjustment..." />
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

const CashierBatchReceiptModal = ({
  isOpen,
  onClose,
  data,
  initialRow,
  periodLabel,
  periodMonth,
  periodYear,
  empChanges = {},
}: {
  isOpen: boolean;
  onClose: () => void;
  data: any[];
  initialRow?: any | null;
  periodLabel: string;
  periodMonth: number;
  periodYear: number;
  empChanges?: Record<string, { bonusTotal: number; deductionTotal: number; incrementDelta: number }>;
}) => {
  const { isRTL } = useLanguage();
  const [scope, setScope] = useState<'all' | 'single'>('all');
  const [printLayout, setPrintLayout] = useState<'thermal' | 'a4'>('thermal');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [receiptHeader, setReceiptHeader] = useState('');
  const [headerImg, setHeaderImg] = useState<string | null>(null);
  const [footerImg, setFooterImg] = useState<string | null>(null);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReceiptHeader(localStorage.getItem('receipt_header_text') || 'GMC Specialized Hospital');
    setHeaderImg(localStorage.getItem('shahd_hr_header'));
    setFooterImg(localStorage.getItem('shahd_hr_footer'));
  }, [isOpen]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (initialRow?.employee?.id) {
      setSelectedEmpId(initialRow.employee.id);
      setScope('single');
    } else {
      setScope('all');
      if (data.length > 0) {
        setSelectedEmpId(data[0].employee?.id || '');
      }
    }
  }, [isOpen, initialRow, data]);

  const searchedEmployees = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return data;
    return data.filter((r) => {
      const name = `${r.employee?.firstName || ''} ${r.employee?.lastName || ''}`.toLowerCase();
      const code = (r.employee?.employeeId || '').toLowerCase();
      const dept = (r.employee?.department?.name || '').toLowerCase();
      return name.includes(q) || code.includes(q) || dept.includes(q);
    });
  }, [data, searchTerm]);

  const selectedEmp = data.find(r => r.employee?.id === selectedEmpId) || data[0] || initialRow;

  const handlePrint = () => {
    setTimeout(() => window.print(), 50);
  };

  const currentEmpIndex = data.findIndex(r => r.employee?.id === selectedEmpId);
  const goToPrevEmployee = () => {
    if (data.length === 0) return;
    const prevIdx = currentEmpIndex <= 0 ? data.length - 1 : currentEmpIndex - 1;
    setSelectedEmpId(data[prevIdx].employee?.id || '');
    setScope('single');
  };
  const goToNextEmployee = () => {
    if (data.length === 0) return;
    const nextIdx = currentEmpIndex >= data.length - 1 ? 0 : currentEmpIndex + 1;
    setSelectedEmpId(data[nextIdx].employee?.id || '');
    setScope('single');
  };

  const basePrintItems = scope === 'single'
    ? (selectedEmp ? [selectedEmp] : [])
    : (searchTerm.trim() ? searchedEmployees : data);

  const printItems = [...basePrintItems].sort((a, b) => {
    const deptA = a.employee?.department?.name || '';
    const deptB = b.employee?.department?.name || '';
    return deptA.localeCompare(deptB);
  });

  const now = new Date();
  const printTimestamp = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const totalNet = printItems.reduce((acc, row) => acc + Number(row.netPay || 0), 0);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <style>{`
            ${printLayout === 'a4' ? `
            @media print {
              @page { size: A4; margin: 15mm; }
            }
            ` : ''}
            @media print {
              .no-print { display: none !important; }
              #cashier-thermal-print-area, #cashier-thermal-print-area * {
                color: #000000 !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              #cashier-thermal-print-area {
                position: relative !important;
                ${printLayout === 'thermal' ? `
                width: 76mm !important;
                max-width: 76mm !important;
                ` : `
                width: 100% !important;
                max-width: 100% !important;
                `}
                margin: 0 auto !important;
                padding: 1mm 2mm !important;
                background: #ffffff !important;
                color: #000000 !important;
                box-shadow: none !important;
                border: none !important;
                z-index: 99999 !important;
                font-family: 'Courier New', Courier, monospace, system-ui, sans-serif !important;
              }
              .cashier-receipt-card {
                page-break-after: always !important;
                break-after: page !important;
                margin-bottom: 8mm !important;
                padding-bottom: 4mm !important;
                border: none !important;
                background: #ffffff !important;
                color: #000000 !important;
                box-shadow: none !important;
                border-radius: 0 !important;
                width: 100% !important;
                max-width: 100% !important;
              }
              .cashier-receipt-card:last-child {
                page-break-after: auto !important;
                break-after: auto !important;
              }
              .no-print { display: none !important; }
              @page {
                size: 80mm auto;
                margin: 0;
              }
            }
          `}</style>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[70] no-print"
            onClick={onClose}
          />

          <div className="fixed print:static inset-0 z-[80] flex print:block items-center print:items-start justify-center print:justify-start p-3 sm:p-4 print:p-0 print:m-0 no-print-wrapper pointer-events-none">
            <motion.div
              dir={isRTL ? 'rtl' : 'ltr'}
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-white print:bg-transparent dark:bg-gray-800 rounded-2xl print:rounded-none shadow-2xl print:shadow-none w-full max-w-2xl print:max-w-none max-h-[92vh] print:max-h-none print:h-auto border border-slate-300 print:border-none dark:border-slate-600 pointer-events-auto flex flex-col print:block overflow-hidden print:overflow-visible print:m-0 print:p-0"
            >
              {/* Header Bar */}
              <div className="no-print p-4 sm:p-5 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 sticky top-0 z-20 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                      <Receipt className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <span>وەسڵی کاشێر (Cashier POS)</span>
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-extrabold">
                          {printItems.length} وەسڵ
                        </span>
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold">{periodLabel} · کۆی گشتی: {totalNet.toLocaleString()} IQD</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handlePrint}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>چاپکردن</span>
                    </button>
                    <button
                      onClick={onClose}
                      className="p-2 text-slate-400 hover:text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:bg-slate-800 rounded-full transition cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* Scope selector & Search Controls */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setScope('all')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${scope === 'all'
                          ? 'bg-white dark:bg-gray-800 text-emerald-800 shadow-xs font-extrabold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100'
                        }`}
                    >
                      وەسڵی بە کۆمەڵ ({data.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setScope('single')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${scope === 'single'
                          ? 'bg-white dark:bg-gray-800 text-emerald-800 shadow-xs font-extrabold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100'
                        }`}
                    >
                      وەسڵی تاک (Searchable)
                    </button>
                  </div>
                  
                  {/* Print Layout Toggle */}
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setPrintLayout('a4')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${printLayout === 'a4'
                          ? 'bg-white dark:bg-gray-800 text-indigo-800 shadow-xs font-extrabold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100'
                        }`}
                    >
                      A4 (2 per row)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintLayout('thermal')}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${printLayout === 'thermal'
                          ? 'bg-white dark:bg-gray-800 text-indigo-800 shadow-xs font-extrabold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100'
                        }`}
                    >
                      Thermal (1 per row)
                    </button>
                  </div>

                  {/* Searchable employee picker */}
                  <div className="relative flex-1 sm:max-w-xs" ref={searchDropdownRef}>
                    <div className="relative flex items-center">
                      <Search className="w-4 h-4 text-slate-400 absolute start-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => {
                          setSearchTerm(e.target.value);
                          setIsDropdownOpen(true);
                        }}
                        onFocus={() => setIsDropdownOpen(true)}
                        placeholder="گەڕان بەپێی ناو، کۆد، یان بەش..."
                        className="w-full h-9 ps-8 pe-7 text-xs font-bold text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all placeholder:text-slate-400 placeholder:font-medium"
                      />
                      {searchTerm && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchTerm('');
                          }}
                          className="absolute end-2 p-0.5 text-slate-400 hover:text-slate-600 dark:text-slate-400 rounded-full cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Search Results Dropdown */}
                    {isDropdownOpen && (
                      <div className="absolute z-50 mt-1.5 w-full max-h-64 overflow-y-auto bg-white dark:bg-gray-800 border border-slate-300 dark:border-slate-600 rounded-xl shadow-xl p-1 divide-y divide-slate-100">
                        <div className="px-2.5 py-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider flex justify-between">
                          <span>لیستی کارمەندان</span>
                          <span>{searchedEmployees.length} کارمەند</span>
                        </div>
                        {searchedEmployees.length === 0 ? (
                          <div className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400 font-semibold">
                            هیچ کارمەندێک نەدۆزرایەوە بە &quot;{searchTerm}&quot;
                          </div>
                        ) : (
                          searchedEmployees.map((r, i) => {
                            const isSelected = r.employee?.id === selectedEmpId;
                            return (
                              <button
                                key={`search-emp-${r.employee?.id || 'x'}-${i}`}
                                type="button"
                                onClick={() => {
                                  setSelectedEmpId(r.employee?.id);
                                  setScope('single');
                                  setIsDropdownOpen(false);
                                }}
                                className={`w-full text-start px-2.5 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-between gap-2 cursor-pointer ${isSelected
                                    ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300'
                                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:bg-slate-800'
                                  }`}
                              >
                                <div className="flex flex-col">
                                  <span className="font-extrabold text-slate-900 dark:text-slate-100">
                                    {r.employee?.firstName} {r.employee?.lastName}
                                  </span>
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                                    {r.employee?.employeeId} · {r.employee?.department?.name || '—'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-black text-emerald-700 tabular-nums" dir="ltr">
                                    IQD {Number(r.netPay || 0).toLocaleString()}
                                  </span>
                                  {isSelected && <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Previous / Next flip buttons for single slip */}
                  {scope === 'single' && data.length > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={goToPrevEmployee}
                        title="کارمەندی پێشوو (Previous Slip)"
                        className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
                      >
                        {isRTL ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                        <span className="hidden sm:inline">پێشوو</span>
                      </button>
                      <button
                        type="button"
                        onClick={goToNextEmployee}
                        title="کارمەندی دواتر (Next Slip)"
                        className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-800 hover:bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer transition-colors"
                      >
                        <span className="hidden sm:inline">دواتر</span>
                        {isRTL ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Scrollable Receipt Preview Roll */}
              <div className="flex-1 print:flex-none overflow-y-auto print:overflow-visible print:h-auto print:max-h-none print:block print:m-0 print:p-0 p-4 sm:p-6 bg-slate-200/80 print:bg-transparent flex flex-col items-center print:items-start gap-5 print:gap-0">
                <div 
                  id="cashier-thermal-print-area" 
                  className={`w-full print:m-0 print:p-0 flex gap-5 ${
                    printLayout === 'a4'
                      ? 'flex-row flex-wrap justify-center print:!block print:!text-center'
                      : 'flex-col items-center print:!block print:!text-start'
                  }`}
                >
                  {printLayout === 'a4' ? (
                    <div className="print-section block w-full bg-white p-4 print:p-0">
                      {headerImg && (
                        <img src={headerImg} alt="Header" className="h-24 w-auto mx-auto object-contain mb-4 print-header hidden print:block" />
                      )}
                      <div className="block w-full mb-32">
                        <table className="w-full text-sm text-black border-collapse print:w-full print:border-collapse" style={{ direction: 'rtl' }}>
                          <thead className="bg-slate-100 dark:bg-slate-800 print:bg-transparent">
                          <tr>
                            <th className="border border-black p-2 print:p-2 text-start font-black">#</th>
                            <th className="border border-black p-2 print:p-2 text-start font-black">ناو</th>
                            <th className="border border-black p-2 print:p-2 text-start font-black">کۆدی کارمەند</th>
                            <th className="border border-black p-2 print:p-2 text-start font-black">بەش</th>
                            <th className="border border-black p-2 print:p-2 text-start font-black">مووچە</th>
                            <th className="border border-black p-2 print:p-2 text-start font-black">لێبڕینەکان</th>
                            <th className="border border-black p-2 print:p-2 text-start font-black">پووختەی مووچە</th>
                          </tr>
                        </thead>
                        <tbody>
                        {printItems.map((row, idx) => {
                          const emp = row.employee || {};
                          const empName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || '—';
                          const empId = emp.employeeId || '—';
                          const deptName = emp.department?.name || '—';

                          const base = Number(row.baseSalary || 0);
                          const c = emp.id && empChanges ? empChanges[emp.id] : undefined;
                          const bonuses = (c?.bonusTotal ?? 0) || Number(row.otherAllowances || 0);
                          const incDelta = c?.incrementDelta ?? 0;
                          const bonusTotal = bonuses || (incDelta > 0 ? incDelta : 0);
                          const overtimePay = Number(row.overtimePay || 0);
                          const otherAllowances = Number(row.nightShiftAllowance || 0) + Number(row.hazardAllowance || 0);
                          const totalEarnings = base + bonusTotal + overtimePay + otherAllowances;

                          const manualDeductions = (c?.deductionTotal ?? 0) || Number(row.otherDeductions || 0);
                          const deductionsTotal = manualDeductions + Number(row.taxDeduction || 0) + Number(row.insuranceDeduction || 0);
                          const absencePenalty = Number(row.absencePenalty || 0);
                          const latePenalty = Number(row.latePenalty || 0);
                          const totalDeductions = deductionsTotal + absencePenalty + latePenalty;
                          const netPay = Number(row.netPay || 0);

                          return (
                            <tr key={`a4-row-${row.id || emp.id || 'x'}-${idx}`} className="print:break-inside-avoid print:page-break-inside-avoid">
                              <td className="border border-black p-2 print:p-2 font-bold tabular-nums">{idx + 1}</td>
                              <td className="border border-black p-2 print:p-2 font-bold">{empName}</td>
                              <td className="border border-black p-2 print:p-2 font-bold tabular-nums" dir="ltr">{empId}</td>
                              <td className="border border-black p-2 print:p-2 font-bold">{deptName}</td>
                              <td className="border border-black p-2 print:p-2 font-black tabular-nums text-green-700 print:text-black" dir="ltr">
                                {totalEarnings.toLocaleString()}
                              </td>
                              <td className="border border-black p-2 print:p-2 font-black tabular-nums text-red-700 print:text-black" dir="ltr">
                                {totalDeductions.toLocaleString()}
                              </td>
                              <td className="border border-black p-2 print:p-2 font-black tabular-nums" dir="ltr">
                                {netPay.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                        </tbody>
                      </table>
                    </div>
                    {footerImg && (
                      <div className="fixed bottom-0 left-0 w-full flex justify-center print:fixed print:bottom-0 print:left-0">
                        <img src={footerImg} alt="Footer" className="h-24 w-auto object-contain print-footer hidden print:block" />
                      </div>
                    )}
                  </div>
                ) : (
                    printItems.map((row, idx) => {
                      const emp = row.employee || {};
                      const empName = `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || '—';
                      const empId = emp.employeeId || '—';
                      const deptName = emp.department?.name || '—';
                      const jobTitle = emp.jobTitle || '—';

                      const base = Number(row.baseSalary || 0);
                      const c = emp.id && empChanges ? empChanges[emp.id] : undefined;
                      const bonuses = (c?.bonusTotal ?? 0) || Number(row.otherAllowances || 0);
                      const incDelta = c?.incrementDelta ?? 0;
                      const bonusTotal = bonuses || (incDelta > 0 ? incDelta : 0);
                      const overtimePay = Number(row.overtimePay || 0);
                      const otherAllowances = Number(row.nightShiftAllowance || 0) + Number(row.hazardAllowance || 0);

                      const manualDeductions = (c?.deductionTotal ?? 0) || Number(row.otherDeductions || 0);
                      const deductionsTotal = manualDeductions + Number(row.taxDeduction || 0) + Number(row.insuranceDeduction || 0);
                      const absencePenalty = Number(row.absencePenalty || 0);
                      const latePenalty = Number(row.latePenalty || 0);
                      const totalLateMinutes = Number(row.totalLateMinutes || 0);
                      const netPay = Number(row.netPay || 0);
                      const rcpNum = `RCP-${periodYear}${String(periodMonth).padStart(2, '0')}-${String(idx + 1).padStart(4, '0')}`;

                    return (
                      <div
                        key={`receipt-${row.id || row.employee?.id || 'x'}-${idx}`}
                        className="cashier-receipt-card bg-white dark:bg-gray-800 p-4 print:p-0 w-[76mm] max-w-[76mm] min-w-[76mm] border-2 border-black text-black font-mono text-[12px] select-text shadow-sm mx-auto print:border-none print:shadow-none print:break-inside-avoid print:page-break-inside-avoid print:mb-8 print:!block print:mx-0 print:!w-full print:!max-w-full print:min-w-[76mm]"
                        style={{ direction: 'rtl' }}
                      >
                        {/* Header */}
                        <div className="text-center border-b-2 border-black pb-2 mb-2 print:!pb-0 print:!mb-1">
                          <h2 className="text-[16px] print:!text-[13px] font-black tracking-tight text-black">{receiptHeader}</h2>
                          <div className="inline-block mt-1 px-3 py-0.5 bg-black text-white text-[11px] print:!text-[9px] font-black tracking-wide print:!mt-0">
                            وەسڵی مووچەی کاشێر
                          </div>
                        </div>

                        {/* Meta */}
                        <div className="space-y-1 print:!space-y-0 pb-2 mb-2 print:!pb-1 print:!mb-1 border-b border-dashed border-black text-[11px] print:!text-[9px] font-bold text-black leading-tight">
                          <div className="flex justify-between items-baseline">
                            <span className="font-extrabold text-black">ژمارەی وەسڵ:</span>
                            <span className="font-black text-black tabular-nums" dir="ltr">{rcpNum}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="font-extrabold text-black">بەروار:</span>
                            <span className="font-black text-black tabular-nums" dir="ltr">{printTimestamp}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="font-extrabold text-black">ماوەی مووچە:</span>
                            <span className="font-black text-black">{periodLabel}</span>
                          </div>
                        </div>

                        {/* Employee Details */}
                        <div className="space-y-1 print:!space-y-0 pb-2.5 mb-2.5 print:!pb-1 print:!mb-1 border-b-2 border-black text-[12px] print:!text-[9px] leading-snug font-bold text-black">
                          <div className="flex justify-between items-baseline">
                            <span className="font-extrabold text-black">ناو:</span>
                            <span className="font-black text-black text-[13px]">{empName}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="font-extrabold text-black">کۆدی کارمەند:</span>
                            <span className="font-black text-black tabular-nums" dir="ltr">{empId}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="font-extrabold text-black">بەش:</span>
                            <span className="font-black text-black">{deptName}</span>
                          </div>
                          {jobTitle !== '—' && (
                            <div className="flex justify-between items-baseline">
                              <span className="font-extrabold text-black">ناونیشان:</span>
                              <span className="font-bold text-black">{jobTitle}</span>
                            </div>
                          )}
                        </div>

                        {/* Earnings */}
                        <div className="mb-2 print:!mb-1">
                          <div className="flex justify-between text-[11px] print:!text-[9px] font-black text-black border-b-2 border-black pb-1 mb-1 print:!pb-0 print:!mb-0">
                            <span>داهاتەکان (Earnings)</span>
                            <span>بڕ (IQD)</span>
                          </div>
                          <div className="space-y-1 print:!space-y-0 text-[12px] print:!text-[9px] font-bold text-black">
                            <div className="flex justify-between items-baseline">
                              <span className="font-bold text-black">مووچەی بنەڕەتی</span>
                              <span className="font-black text-black tabular-nums" dir="ltr">{base.toLocaleString()}</span>
                            </div>
                            {bonusTotal > 0 && (
                              <div className="flex justify-between items-baseline">
                                <span className="font-bold text-black">پاداشت / زیادبوون</span>
                                <span className="font-black text-black tabular-nums" dir="ltr">+{bonusTotal.toLocaleString()}</span>
                              </div>
                            )}
                            {overtimePay > 0 && (
                              <div className="flex justify-between items-baseline">
                                <span className="font-bold text-black">زیادەکاری (Overtime)</span>
                                <span className="font-black text-black tabular-nums" dir="ltr">+{overtimePay.toLocaleString()}</span>
                              </div>
                            )}
                            {otherAllowances > 0 && (
                              <div className="flex justify-between items-baseline">
                                <span className="font-bold text-black">دەرماڵەی تر</span>
                                <span className="font-black text-black tabular-nums" dir="ltr">+{otherAllowances.toLocaleString()}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Deductions */}
                        {(deductionsTotal > 0 || absencePenalty > 0 || latePenalty > 0) && (
                          <div className="mb-2 print:!mb-1 pt-1 print:!pt-0 border-t border-dashed border-black">
                            <div className="flex justify-between text-[11px] print:!text-[9px] font-black text-black border-b-2 border-black pb-1 mb-1 print:!pb-0 print:!mb-0">
                              <span>لێبڕینەکان (Deductions)</span>
                              <span>بڕ (IQD)</span>
                            </div>
                            <div className="space-y-1 print:!space-y-0 text-[12px] print:!text-[9px] font-bold text-black">
                              {deductionsTotal > 0 && (
                                <div className="flex justify-between items-baseline">
                                  <span className="font-bold text-black">لێبڕینەکان</span>
                                  <span className="font-black text-black tabular-nums" dir="ltr">-{deductionsTotal.toLocaleString()}</span>
                                </div>
                              )}
                              {absencePenalty > 0 && (
                                <div className="flex justify-between items-baseline">
                                  <span className="font-bold text-black">سزای نەهاتن</span>
                                  <span className="font-black text-black tabular-nums" dir="ltr">-{absencePenalty.toLocaleString()}</span>
                                </div>
                              )}
                              {latePenalty > 0 && (
                                <div className="flex justify-between items-baseline">
                                  <span className="font-bold text-black">سزای دواکەوتن {totalLateMinutes > 0 ? `(${totalLateMinutes} خ)` : ''}</span>
                                  <span className="font-black text-black tabular-nums" dir="ltr">-{latePenalty.toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Net Pay Box */}
                        <div className="border-2 border-black p-3 my-2 print:!p-1 print:!my-1 text-center bg-white dark:bg-gray-800">
                          <div className="text-[11px] print:!text-[9px] font-black text-black uppercase tracking-wider mb-0.5 print:!mb-0">
                            تەواوی مووچەی وەرگیراو (NET PAY)
                          </div>
                          <div className="text-[20px] print:!text-[15px] font-black tabular-nums tracking-tight text-black" dir="ltr">
                            IQD {netPay.toLocaleString()}
                          </div>
                        </div>

                        {/* Tear line strictly after the final receipt */}
                        {idx === printItems.length - 1 && (
                          <div className="text-center mt-3 pt-1 text-[10px] font-black text-black select-none tracking-wider" dir="ltr">
                            ✂ - - - [ بپچڕێنە / TEAR HERE ] - - - ✂
                          </div>
                        )}
                      </div>
                    );
                  })
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

const DepartmentPayrollPrintModal = ({
  isOpen, onClose, data, departments, initialDeptId, periodLabel
}: {
  isOpen: boolean;
  onClose: () => void;
  data: any[];
  departments: { id: string; name: string }[];
  initialDeptId?: string;
  periodLabel: string;
}) => {
  const { isRTL } = useLanguage();
  const [selectedDeptId, setSelectedDeptId] = useState<string>(initialDeptId || 'All');
  const [headerImg, setHeaderImg] = useState<string | null>(null);
  const [footerImg, setFooterImg] = useState<string | null>(null);

  useEffect(() => {
    if (initialDeptId) setSelectedDeptId(initialDeptId);
    setHeaderImg(localStorage.getItem('shahd_hr_header'));
    setFooterImg(localStorage.getItem('shahd_hr_footer'));
  }, [initialDeptId]);

  const handlePrint = () => {
    setTimeout(() => window.print(), 50);
  };

  const deptData = data.filter((row: any) => {
    if (isTestFixtureUser(row)) return false;
    if (selectedDeptId === 'All') return true;
    return row.employee?.departmentId === selectedDeptId || row.employee?.department?.id === selectedDeptId;
  });

  const selectedDeptName = selectedDeptId === 'All'
    ? 'گشت بەشەکان (All Departments)'
    : (departments.find(d => d.id === selectedDeptId)?.name || 'بەش');

  const deptTotalBase = deptData.reduce((s, r) => s + Number(r.baseSalary || 0), 0);
  const deptTotalAllowances = deptData.reduce((s, r) => s + Number(r.otherAllowances || 0), 0);
  const deptTotalNet = deptData.reduce((s, r) => s + Number(r.netPay || 0), 0);
  const deptTotalDeductions = deptData.reduce((s, r) =>
    s + Number(r.otherDeductions || 0) + Number(r.latePenalty || 0) + Number(r.absencePenalty || 0) + Number(r.taxDeduction || 0) + Number(r.insuranceDeduction || 0), 0);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <style>{`
            @media print {
              .no-print { display: none !important; }
              table { border-collapse: collapse; width: 100%; }
              thead { display: table-header-group; }
              tfoot { display: table-footer-group; }
              tr { break-inside: avoid; page-break-inside: avoid; }
              td, th { break-inside: avoid; page-break-inside: avoid; }
              @page { size: A4 landscape; margin: 10mm; }
            }
          `}</style>

          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] no-print" onClick={onClose} />

          <div className="fixed print:static inset-0 z-[70] flex print:block items-center justify-center p-4 print:p-0 no-print-wrapper pointer-events-none">
            <motion.div
              dir={isRTL ? 'rtl' : 'ltr'}
              initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="bg-slate-100 print:bg-white dark:bg-slate-800 rounded-2xl print:rounded-none shadow-2xl print:shadow-none w-full max-w-6xl print:max-w-none max-h-[92vh] print:max-h-none print:h-auto overflow-y-auto print:overflow-visible border border-slate-300 print:border-none dark:border-slate-600 pointer-events-auto flex flex-col print:block print:m-0 print:p-0"
            >
              <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-800 sticky top-0 z-[80] shadow-sm flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
                    <Printer className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">چاپکردنی لیستی بەش (Department Payroll)</h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">{periodLabel}</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-400">بەش:</label>
                    <select
                      value={selectedDeptId}
                      onChange={(e) => setSelectedDeptId(e.target.value)}
                      className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-gray-800 shadow-sm text-slate-800 dark:text-slate-200"
                    >
                      <option value="All">گشت بەشەکان (All Departments)</option>
                      {departments.map((dept, i) => (
                        <option key={`print-dept-${dept.id || 'x'}-${i}`} value={dept.id}>{dept.name}</option>
                      ))}
                    </select>
                  </div>

                  <button onClick={handlePrint} className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl shadow-sm transition flex items-center gap-2">
                    <Printer className="w-4 h-4" /> چاپکردنی بەڵگەنامە
                  </button>
                  <button onClick={onClose} className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-200 rounded-full transition"><X className="w-5 h-5" /></button>
                </div>
              </div>

              <div id="dept-payroll-print-area" className="p-8 bg-white dark:bg-gray-800" dir="rtl">
                <table className="w-full text-[13px] border-collapse border border-slate-800">
                  <thead>
                    <tr className="hidden print:table-row border-none bg-white">
                      <th colSpan={10} className="border-none pb-6 pt-4 font-normal text-center align-bottom">
                        {headerImg && <img src={headerImg} alt="Header" className="w-full object-contain mb-4" style={{ maxHeight: '140px' }} />}
                        <div className="text-center mb-2 pb-4 border-b-2 border-slate-800">
                          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mb-1">لیستی مووچەی کارمەندانی بەش</h1>
                          <h2 className="text-xl font-bold text-indigo-700 mb-2">بەشی: {selectedDeptName}</h2>
                          <div className="flex justify-center items-center gap-6 text-sm text-slate-600 dark:text-slate-400 font-bold" style={{ direction: 'ltr' }}>
                            <span>Period: {periodLabel}</span>
                            <span>•</span>
                            <span>Total Employees: {deptData.length}</span>
                          </div>
                        </div>
                        {/* Chrome overlap spacer fix */}
                        <div style={{ height: '15px' }}></div>
                      </th>
                    </tr>
                    <tr className="print:hidden border-none bg-white dark:bg-gray-800">
                      <th colSpan={10} className="border-none pb-4 font-normal text-center">
                        <div className="text-center mb-4 pb-4 border-b-2 border-slate-800">
                          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mb-1">لیستی مووچەی کارمەندانی بەش</h1>
                          <h2 className="text-xl font-bold text-indigo-700 mb-2">بەشی: {selectedDeptName}</h2>
                          <div className="flex justify-center items-center gap-6 text-sm text-slate-600 dark:text-slate-400 font-bold" style={{ direction: 'ltr' }}>
                            <span>Period: {periodLabel}</span>
                            <span>•</span>
                            <span>Total Employees: {deptData.length}</span>
                          </div>
                        </div>
                      </th>
                    </tr>
                    <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-100">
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
                    {deptData.map((row, idx) => {
                      const base = Number(row.baseSalary || 0);
                      const allowances = Number(row.otherAllowances || 0);
                      const penalty = Number(row.latePenalty || 0);
                      const deductions = Number(row.otherDeductions || 0) + Number(row.taxDeduction || 0) + Number(row.insuranceDeduction || 0);
                      const absencePenalty = Number(row.absencePenalty || 0);
                      const net = Number(row.netPay || 0);

                      return (
                        <tr key={`dept-row-${row.id || row.employee?.id || 'x'}-${idx}`} className="text-slate-900 dark:text-slate-100 text-right print:break-inside-avoid">
                          <td className="border border-slate-800 p-2 text-slate-500 dark:text-slate-400">{idx + 1}</td>
                          <td className="border border-slate-800 p-2 font-bold">{row.employee?.firstName} {row.employee?.lastName}</td>
                          <td className="border border-slate-800 p-2 text-slate-700 dark:text-slate-300">{row.employee?.department?.name || '—'}</td>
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
                  <tfoot className="hidden print:table-footer-group">
                    <tr>
                      <td colSpan={10} className="pt-6 border-none text-center bg-white">
                        {footerImg && <img src={footerImg} alt="Footer" className="w-full object-contain" style={{ maxHeight: '120px' }} />}
                      </td>
                    </tr>
                  </tfoot>
                  <tfoot className="print:hidden">
                    <tr className="bg-slate-800 text-white font-bold text-right text-[15px]">
                      <td colSpan={8} className="border border-slate-800 p-3 text-left">کۆی گشتی بەش (Total):</td>
                      <td className="border border-slate-800 p-3 text-emerald-300 font-mono" dir="ltr">
                        {deptTotalNet.toLocaleString()} IQD
                      </td>
                      <td className="border border-slate-800 p-3"></td>
                    </tr>
                  </tfoot>
                </table>

                <div className="mt-20 flex justify-between px-16 text-sm font-bold text-slate-800 dark:text-slate-200">
                  <div className="text-center">
                    <p>سەرۆکی بەش (Head of Department)</p>
                    <p className="mt-12 border-t border-slate-800 w-48"></p>
                  </div>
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
      toast.error(error.message || 'هەڵەیەک ڕوویدا لە ناردنی داتاکان');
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
            className={`fixed top-0 ${isRTL ? 'left-0 border-r' : 'right-0 border-l'} h-full w-full max-w-[360px] bg-white dark:bg-gray-800 shadow-2xl z-50 overflow-y-auto border-slate-200 dark:border-slate-700 flex flex-col`}
          >
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900/50 sticky top-0 z-10">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t('payrollRunPreview')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
                  {new Date().toLocaleString('default', { month: 'long', year: 'numeric' })} • {summary?.count || 0} {t('employee')}
                </p>
              </div>
              <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors text-slate-500 dark:text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 flex-1">
              <div className="bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 shadow-sm mb-5">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-4">{t('earningsVsDeductions')}</h3>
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
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">{t('netPay')}</span>
                    <span className="text-lg font-bold text-slate-900 dark:text-slate-100">IQD {((summary?.totalNet || 0) / 1000).toFixed(0)}K</span>
                  </div>
                </div>
                <div className="flex justify-center gap-6 mt-2">
                  {chartData.map((item, idx) => (
                    <div key={`chart-legend-${item.name}-${idx}`} className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{item.name === 'Net Payout' ? 'پوختەی مووچە' : 'کۆی لێبڕینەکان'}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">{t('runBreakdown')}</h3>
                <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-4 border border-slate-100 dark:border-slate-800">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-slate-600 dark:text-slate-400">{t('baseSalaries')}</span>
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">IQD {(summary?.totalBase || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-slate-600 dark:text-slate-400">کۆی زیادبوونی ساڵانە</span>
                    <span className="text-sm font-semibold text-emerald-600">+IQD {(summary?.totalAnnualIncreases || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-200 dark:border-slate-700">
                    <span className="text-sm text-slate-600 dark:text-slate-400">کۆی پاداشتەکان</span>
                    <span className="text-sm font-semibold text-emerald-600">+IQD {(summary?.totalBonuses || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center mb-4 pb-4 border-b border-slate-200 dark:border-slate-700">
                    <span className="text-sm text-slate-600 dark:text-slate-400">کۆی لێبڕینەکان / سزادانەکان</span>
                    <span className="text-sm font-semibold text-red-600">-IQD {(summary?.totalDeductions || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-base font-bold text-slate-900 dark:text-slate-100">{t('totalNetPayout')}</span>
                    <span className="text-lg font-bold text-emerald-600">IQD {(summary?.totalNet || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 sticky bottom-0 space-y-3">
              <button
                onClick={handleSubmit}
                disabled={isSubmitting}
                title={t('savePayroll')}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 dark:text-slate-400 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2 text-sm"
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

const ForgiveDeductionsModal = ({
  isOpen, onClose, departments, periodMonth, periodYear, onRefresh
}: {
  isOpen: boolean; onClose: () => void; departments: { id: string; name: string }[];
  periodMonth: number; periodYear: number; onRefresh: () => void;
}) => {
  const { t, isRTL } = useLanguage();
  const { user } = useAuth();
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const toggleDept = (id: string) => {
    if (id === 'ALL') {
      if (selectedDepts.includes('ALL')) setSelectedDepts([]);
      else setSelectedDepts(['ALL']);
      return;
    }
    let newSet = selectedDepts.filter(d => d !== 'ALL');
    if (newSet.includes(id)) {
      newSet = newSet.filter(d => d !== id);
    } else {
      newSet.push(id);
    }
    setSelectedDepts(newSet);
  };

  const handleForgive = async () => {
    if (selectedDepts.length === 0) return;
    try {
      setIsSubmitting(true);
      const res = await payrollApi.forgiveDeductions({
        departmentIds: selectedDepts.includes('ALL') ? departments.map(d => d.id) : selectedDepts,
        adminId: user?.id || 'unknown',
        month: periodMonth,
        year: periodYear
      });
      toast.success(`Successfully forgave deductions for ${res.count} records.`);
      onRefresh();
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Failed to forgive deductions.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div key="forgive-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40" onClick={onClose} />
          <div key="forgive-modal-wrapper" className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
            <motion.div key="forgive-modal-content" dir={isRTL ? 'rtl' : 'ltr'} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md p-6 border border-slate-200 dark:border-slate-700 pointer-events-auto">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">لێخۆشبوون لە بڕینەکان (Forgive Deductions)</h2>
                <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"><X className="w-5 h-5" /></button>
              </div>
              <p className="text-sm text-slate-500 mb-4">Select departments to waive absence and lateness penalties.</p>
              <div className="max-h-60 overflow-y-auto space-y-2 mb-4">
                <label className="flex items-center gap-3 p-2 rounded hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer">
                  <input type="checkbox" checked={selectedDepts.includes('ALL')} onChange={() => toggleDept('ALL')} className="w-4 h-4 accent-indigo-600" />
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">هەموو بەشەکان (All Departments)</span>
                </label>
                {departments.map((dept, index) => (
                  <label key={`new-forgive-dept-${index}`} className="flex items-center gap-3 p-2 rounded hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer">
                    <input type="checkbox" checked={selectedDepts.includes('ALL') || selectedDepts.includes(dept.id)} disabled={selectedDepts.includes('ALL')} onChange={() => toggleDept(dept.id)} className="w-4 h-4 accent-indigo-600" />
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{dept.name}</span>
                  </label>
                ))}
              </div>
              <button onClick={handleForgive} disabled={isSubmitting || selectedDepts.length === 0} className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-sm transition">
                {isSubmitting ? 'Processing...' : 'Forgive'}
              </button>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
};

const DEFAULT_CYCLE_START_DAY = 26;
const DEFAULT_CYCLE_END_DAY = 25;
const CYCLE_STORAGE_KEY = 'gmc.payrollCycle';
const DAY_OPTS = Array.from({ length: 31 }, (_, i) => i + 1);

function clampDay(year: number, month: number, day: number): number {
  const last = new Date(year, month, 0).getDate();
  return Math.min(Math.max(1, day), last);
}

function resolveCycleWindow(year: number, month: number, startDay: number, endDay: number) {
  let startYear = year;
  let startMonth = month;
  if (startDay > endDay) {
    startMonth -= 1;
    if (startMonth < 1) {
      startMonth = 12;
      startYear -= 1;
    }
  }
  const start = clampDay(startYear, startMonth, startDay);
  const end = clampDay(year, month, endDay);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    startKey: `${startYear}-${pad(startMonth)}-${pad(start)}`,
    endKey: `${year}-${pad(month)}-${pad(end)}`,
    startDay: start,
    endDay: end,
    startMonth,
    startYear,
  };
}

function loadCyclePrefs() {
  try {
    const raw = localStorage.getItem(CYCLE_STORAGE_KEY);
    if (!raw) return { cycleStartDay: DEFAULT_CYCLE_START_DAY, cycleEndDay: DEFAULT_CYCLE_END_DAY, fridayAsRest: true };
    const parsed = JSON.parse(raw);
    const cycleStartDay = Math.min(31, Math.max(1, Number(parsed.cycleStartDay) || DEFAULT_CYCLE_START_DAY));
    const cycleEndDay = Math.min(31, Math.max(1, Number(parsed.cycleEndDay) || DEFAULT_CYCLE_END_DAY));
    return { cycleStartDay, cycleEndDay, fridayAsRest: parsed.fridayAsRest !== false };
  } catch {
    return { cycleStartDay: DEFAULT_CYCLE_START_DAY, cycleEndDay: DEFAULT_CYCLE_END_DAY, fridayAsRest: true };
  }
}

export const PAGE_SIZE = 8;

export function isTestFixtureUser(emp: any): boolean {
  const e = emp?.employee || emp;
  if (!e) return false;
  const firstName = String(e.firstName || '').trim().toLowerCase();
  const lastName = String(e.lastName || '').trim().toLowerCase();
  const fullName = `${firstName} ${lastName}`.trim();
  const employeeId = String(e.employeeId || '').toUpperCase();
  const jobTitle = String(e.jobTitle || '').toLowerCase();
  const email = String(e.email || '').toLowerCase();

  return (
    fullName === 'jest fixture' ||
    (firstName === 'jest' && lastName === 'fixture') ||
    employeeId.includes('__JEST') ||
    employeeId.includes('FIXTURE') ||
    jobTitle.includes('automated test') ||
    jobTitle.includes('test account') ||
    email.includes('jest.fixture') ||
    email.includes('@invalid.test')
  );
}

const getPageNumbers = (current: number, total: number) => {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | string)[] = [];
  if (current <= 4) {
    for (let i = 1; i <= 5; i++) pages.push(i);
    pages.push('...');
    pages.push(total);
  } else if (current >= total - 3) {
    pages.push(1);
    pages.push('...');
    for (let i = total - 4; i <= total; i++) pages.push(i);
  } else {
    pages.push(1);
    pages.push('...');
    pages.push(current - 1);
    pages.push(current);
    pages.push(current + 1);
    pages.push('...');
    pages.push(total);
  }
  return pages;
};

export default function Payroll() {
  const navigate = useNavigate();
  const { t, isRTL, language } = useLanguage();
  const confirm = useConfirm();
  const [isLoading, setIsLoading] = useState(true);
  const [isSlideOverOpen, setIsSlideOverOpen] = useState(false);
  const [isCashierReceiptOpen, setIsCashierReceiptOpen] = useState(false);
  const [cashierTargetRow, setCashierTargetRow] = useState<any | null>(null);
  const [isPrintDeptOpen, setIsPrintDeptOpen] = useState(false);
  const [deptPrintFilter, setDeptPrintFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [payrollData, setPayrollData] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [processing, setProcessing] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [cycleStartDay, setCycleStartDay] = useState(() => loadCyclePrefs().cycleStartDay);
  const [cycleEndDay, setCycleEndDay] = useState(() => loadCyclePrefs().cycleEndDay);
  const [fridayAsRest, setFridayAsRest] = useState(() => loadCyclePrefs().fridayAsRest);
  const [notification, setNotification] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'current' | 'history'>('current');
  const [payPage, setPayPage] = useState(1);
  const payPageSize = PAGE_SIZE;

  // Per-row payslip modal state
  const [slipRow, setSlipRow] = useState<any | null>(null);
  const [adjRow, setAdjRow] = useState<any | null>(null);

  // Real departments from backend
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [isForgiveModalOpen, setIsForgiveModalOpen] = useState(false);
  const [headerImg, setHeaderImg] = useState<string | null>(null);
  const [footerImg, setFooterImg] = useState<string | null>(null);

  useEffect(() => {
    setHeaderImg(localStorage.getItem('shahd_hr_header'));
    setFooterImg(localStorage.getItem('shahd_hr_footer'));
  }, []);

  // Per-employee changes for the current month: bonuses (allowances), monthly
  // deductions, and annual increments effective in this period
  const [empChanges, setEmpChanges] = useState<Record<string, { bonusTotal: number; deductionTotal: number; incrementDelta: number }>>({});
  const [changesOnly, setChangesOnly] = useState(false);

  // Selected payroll period (default = current month)
  const today = new Date();
  const [periodMonth, setPeriodMonth] = useState<number>(today.getMonth() + 1);
  const [periodYear, setPeriodYear] = useState<number>(today.getFullYear());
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
      const rawRecords = result.records || [];
      const records = rawRecords.filter((r: any) => !isTestFixtureUser(r));
      setPayrollData(records);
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

      // Recompute summary totals without any test accounts
      const totalBase = records.reduce((s: number, r: any) => s + Number(r.baseSalary || 0), 0);
      const totalGross = records.reduce((s: number, r: any) => s + Number(r.grossPay || 0), 0);
      const totalNet = records.reduce((s: number, r: any) => s + Number(r.netPay || 0), 0);
      const totalDeductions = records.reduce((s: number, r: any) => {
        const c = r.employee?.id ? map[r.employee.id] : undefined;
        const deductions = (c?.deductionTotal ?? 0) || Number(r.otherDeductions || 0);
        return s + deductions + Number(r.absencePenalty || 0) + Number(r.latePenalty || 0) + Number(r.taxDeduction || 0) + Number(r.insuranceDeduction || 0);
      }, 0);

      setSummary({
        ...result.summary,
        count: records.length,
        totalBase,
        totalGross,
        totalNet,
        totalDeductions,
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
    localStorage.setItem(CYCLE_STORAGE_KEY, JSON.stringify({ cycleStartDay, cycleEndDay, fridayAsRest }));
  }, [cycleStartDay, cycleEndDay, fridayAsRest]);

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
    if (isTestFixtureUser(emp)) return false;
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

  const totalPayPages = Math.max(1, Math.ceil(filteredData.length / payPageSize));

  useEffect(() => {
    setPayPage(1);
  }, [searchQuery, selectedDepartment, changesOnly]);

  useEffect(() => {
    if (payPage > totalPayPages) {
      setPayPage(totalPayPages);
    }
  }, [payPage, totalPayPages]);

  const isLocked = filteredData.length > 0 && filteredData.every(e => e.status === 'PROCESSED');

  // Deprecated parent function now that SlideOver handles it locally
  const handleProcessAll = async () => { };

  const handleRecalculate = async () => {
    // Build a strict calendar-month range: 1st → last day of the selected month.
    const pad = (n: number) => String(n).padStart(2, '0');
    const lastDay = new Date(periodYear, periodMonth, 0).getDate();
    const startKey = `${periodYear}-${pad(periodMonth)}-01`;
    const endKey   = `${periodYear}-${pad(periodMonth)}-${pad(lastDay)}`;
    const range = `${startKey} → ${endKey}`;
    const ok = await confirm({
      title: t('recalculatePayroll'),
      message: `${t('recalculatePayrollConfirm')} (${range})`,
      confirmLabel: t('recalculatePayroll'),
      cancelLabel: language === 'ku' ? 'نەخێر، پەشیمانم' : 'Cancel',
    });
    if (!ok) return;
    try {
      setRecalculating(true);
      const result = await payrollApi.recalculate({
        month: periodMonth,
        year: periodYear,
        cycleStartDay,
        cycleEndDay,
        includeFridays: !fridayAsRest,
      });
      toast.success(t('recalculatePayrollDone'));
      setNotification(
        result?.message
          ? `${t('recalculatePayrollDone')} (${result.count ?? 0})`
          : t('recalculatePayrollDone'),
      );
      await loadPayroll();
    } catch (err: any) {
      toast.error(err?.message || t('recalculatePayroll'));
    } finally {
      setRecalculating(false);
    }
  };

  const totalNetPayout = summary?.totalNet || 0;
  const totalNetSalarySum = filteredData.reduce((s, emp) => s + Number(emp.netPay || 0), 0);
  const totalEmployees = filteredData.length;
  const processedEmployees = filteredData.filter(e => e.status === 'READY' || e.status === 'PROCESSED').length;
  const requiresReview = filteredData.filter(e => e.status === 'REVIEW_NEEDED').length;

  const totalDeductionsSum = filteredData.reduce((s, emp) => {
    if (emp.isDeductionForgiven) return s;
    const empId = emp.employee?.id;
    const change = empId ? empChanges[empId] : undefined;
    const otherDeductions = (change?.deductionTotal ?? 0) || Number(emp.otherDeductions || 0);
    const latePenalty = Number(emp.latePenalty || 0);
    const absencePenalty = Number(emp.absencePenalty || 0);
    return s + otherDeductions + latePenalty + absencePenalty;
  }, 0);

  const isCurrentPeriod = periodMonth === today.getMonth() + 1 && periodYear === today.getFullYear();
  const periodLongLabel = `${(language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG)[periodMonth - 1]} ${periodYear}`;
  const monthNames = language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG;
  const cycleWindow = resolveCycleWindow(periodYear, periodMonth, cycleStartDay, cycleEndDay);
  const yearOpts = Array.from({ length: 5 }, (_, i) => today.getFullYear() - 2 + i);
  const monthOpts = language === 'ku' ? KU_MONTHS : EN_MONTHS_LONG;
  const saveDisabled = isLoading || payrollData.length === 0 || isLocked;

  return (
    <div className="w-full font-sans bg-gradient-to-b from-slate-50/60 to-transparent min-h-screen print:min-h-0 print:bg-none px-4 sm:px-6 lg:px-8 print:px-0 py-8 print:py-0" dir={isRTL ? 'rtl' : 'ltr'}>
      <div className="print:hidden">
      {notification && (
        <div className="mb-4 p-4 bg-blue-50/80 backdrop-blur border border-blue-100 text-blue-900 rounded-2xl text-sm font-medium flex justify-between items-center shadow-[0_4px_14px_rgb(2,6,23,0.04)]">
          <span>{notification}</span>
          <button onClick={() => setNotification(null)} className="ml-4 text-blue-500 hover:text-blue-700">✕</button>
        </div>
      )}

      {/* ── Unified Action Bar ───────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 mb-8 bg-white dark:bg-gray-800 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="flex items-center gap-4 flex-wrap">
          {/* TABS */}
          <div className="flex bg-slate-100 dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700/50">
            <button
              onClick={() => setActiveTab('current')}
              className={`px-4 py-2 text-sm font-bold rounded-lg transition-all duration-200 ${activeTab === 'current' ? 'bg-white dark:bg-gray-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}
            >
              مانگی ئێستا
            </button>
            <button
              onClick={() => setActiveTab('history')}
              className={`px-4 py-2 text-sm font-bold rounded-lg transition-all duration-200 ${activeTab === 'history' ? 'bg-white dark:bg-gray-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:text-slate-300'}`}
            >
              مێژووی مووچەکان
            </button>
          </div>

          {/* Compact Friday Toggle */}
          {activeTab === 'current' && (
            <div className="h-10 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block mx-2" />
          )}
          {activeTab === 'current' && (
            <label
              title={t('countFridayAsRestHint')}
              className="inline-flex items-center gap-3 h-10 px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer select-none hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('countFridayAsRest')}</span>
              <div className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={fridayAsRest}
                  onChange={(e) => setFridayAsRest(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white dark:bg-gray-800 after:border-slate-300 dark:border-slate-600 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-slate-800 dark:peer-checked:bg-slate-100" />
              </div>
            </label>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <IconAction onClick={() => navigate('/payroll/adjustments')} title={t('adjustments')}>
            <Settings2 className="w-5 h-5" />
          </IconAction>

          <PermissionGate permission="action:payroll:edit">
            <button
              onClick={() => setIsForgiveModalOpen(true)}
              title="لێخۆشبوون لە بڕینەکان (Forgive Deductions)"
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-all shadow-sm"
            >
              <span className="hidden sm:inline">{language === 'ku' ? 'لێخۆشبوون' : 'Forgive'}</span>
            </button>
          </PermissionGate>

          <PermissionGate permission="action:payroll:edit">
            <button
              onClick={handleRecalculate}
              disabled={recalculating || isLoading}
              title={t('recalculatePayroll')}
              className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${recalculating ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t('recalculatePayroll')}</span>
            </button>
          </PermissionGate>

          <button
            onClick={() => {
              setDeptPrintFilter(selectedDepartment !== 'All' ? selectedDepartment : (departments[0]?.id || 'All'));
              setIsPrintDeptOpen(true);
            }}
            disabled={isLoading || payrollData.length === 0}
            title="چاپکردنی لیستی مووچە بەپێی بەش (Print by Department)"
            className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden xl:inline">لیستی بەش</span>
          </button>

          {isLocked ? (
            <div className="inline-flex items-center gap-2 h-10 px-5 rounded-xl text-sm font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shadow-sm cursor-not-allowed">
              <Lock className="w-4 h-4" />
              <span className="hidden sm:inline">قفڵ کراوە</span>
            </div>
          ) : (
            <PermissionGate permission="action:payroll:edit">
              <span title={t('savePayroll')} className="inline-flex">
                <button
                  disabled={saveDisabled}
                  onClick={() => setIsSlideOverOpen(true)}
                  title={t('savePayroll')}
                  className="inline-flex items-center justify-center gap-2 h-10 px-6 rounded-xl text-sm font-bold text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">{t('savePayroll')}</span>
                </button>
              </span>
            </PermissionGate>
          )}
        </div>
      </div>

      {activeTab === 'history' ? (
        <PayrollHistoryTab periodMonth={periodMonth} periodYear={periodYear} />
      ) : (
        <>

          {/* ── Summary cards ─────────────────────────────────────── */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            {/* Estimated Net Payout — feature card */}
            <div className="rounded-2xl p-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm relative overflow-hidden flex flex-col justify-between group hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div className="w-12 h-12 rounded-xl bg-slate-50 dark:bg-slate-700/50 flex items-center justify-center border border-slate-100 dark:border-slate-600">
                  <DollarSign className="w-6 h-6 text-slate-700 dark:text-slate-300" />
                </div>
                <span className="text-[11px] font-bold tracking-wider uppercase text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-slate-200 dark:border-slate-600">
                  <TrendingUp className="w-3.5 h-3.5" /> {isCurrentPeriod ? 'Live' : periodLongLabel}
                </span>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">{t('estimatedNetPayout')}</p>
                {isLoading
                  ? <div className="h-10 bg-slate-100 dark:bg-slate-700 rounded-lg animate-pulse w-48" />
                  : <h3 className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                    IQD {totalNetPayout.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h3>}
              </div>
            </div>

            {/* Total Net Salary Card — تەواوی مووچە */}
            <div className="rounded-2xl p-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between group hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 flex items-center justify-center border border-emerald-100 dark:border-emerald-800/30">
                  <Wallet className="w-6 h-6 text-emerald-600 dark:text-emerald-500" />
                </div>
                <span className="text-[11px] font-bold tracking-wider uppercase text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-emerald-100 dark:border-emerald-800/30">
                  {filteredData.length} {language === 'ku' ? 'کارمەند' : 'Staff'}
                </span>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">تەواوی مووچە (Total Net Salary)</p>
                {isLoading
                  ? <div className="h-10 bg-slate-100 dark:bg-slate-700 rounded-lg animate-pulse w-36" />
                  : <h3 className="text-3xl font-extrabold text-emerald-700 dark:text-emerald-400 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                    IQD {totalNetSalarySum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h3>}
              </div>
            </div>

            {/* Total Deductions Card */}
            <div className="rounded-2xl p-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col justify-between group hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-4">
                <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-900/20 flex items-center justify-center border border-red-100 dark:border-red-800/30">
                  <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-500" />
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">کۆی گشتیی لێبڕینەکان (Total Deductions)</p>
                {isLoading
                  ? <div className="h-10 bg-slate-100 dark:bg-slate-700 rounded-lg animate-pulse w-32" />
                  : <h3 className="text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                    IQD {totalDeductionsSum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h3>}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-5">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 tracking-tight">خشتەی مووچەی کارمەندان (Employee Payroll)</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{periodLongLabel}</p>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full xl:w-auto">
                <select
                  aria-label={t('month')}
                  value={periodMonth}
                  onChange={(e) => { setPeriodMonth(Number(e.target.value)); setPayPage(1); }}
                  className="px-4 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 bg-white dark:bg-slate-800 w-full sm:w-44 shadow-sm h-11 font-medium text-slate-700 dark:text-slate-300"
                >
                  {monthOpts.map((label, i) => (
                    <option key={`month-opt-${label}-${i}`} value={i + 1}>{label}</option>
                  ))}
                </select>
                <select
                  aria-label={t('year')}
                  value={periodYear}
                  onChange={(e) => { setPeriodYear(Number(e.target.value)); setPayPage(1); }}
                  className="px-4 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 bg-white dark:bg-slate-800 w-full sm:w-28 shadow-sm h-11 font-medium text-slate-700 dark:text-slate-300"
                >
                  {yearOpts.map((y, i) => (
                    <option key={`year-opt-${y}-${i}`} value={y}>{y}</option>
                  ))}
                </select>
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 select-none cursor-pointer px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition shadow-sm h-11">
                  <input
                    type="checkbox"
                    checked={changesOnly}
                    onChange={(e) => { setChangesOnly(e.target.checked); setPayPage(1); }}
                    className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 dark:border-slate-600 dark:bg-slate-700 dark:checked:bg-slate-100 dark:checked:border-slate-100 cursor-pointer"
                  />
                  <span>{t('changesOnly')}</span>
                </label>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <select
                    value={selectedDepartment}
                    onChange={(e) => { setSelectedDepartment(e.target.value); setPayPage(1); }}
                    className="px-4 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 bg-white dark:bg-slate-800 w-full sm:w-44 shadow-sm h-11 font-medium text-slate-700 dark:text-slate-300"
                  >
                    <option value="All">{t('allDepartments')}</option>
                    {departments.map((dept, i) => (
                      <option key={`filter-dept-${dept.id || 'x'}-${i}`} value={dept.id}>{dept.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setDeptPrintFilter(selectedDepartment);
                      setIsPrintDeptOpen(true);
                    }}
                    title="چاپکردنی لیستی ئەم بەشە (Print Department Payroll)"
                    className="h-11 w-11 flex-shrink-0 flex items-center justify-center border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 shadow-sm transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCashierTargetRow(null);
                      setIsCashierReceiptOpen(true);
                    }}
                    disabled={isLoading || filteredData.length === 0}
                    title="وەسڵی کاشێر - بە کۆمەڵ بۆ ئەم لیستە (Batch Cashier POS Receipts)"
                    className="h-11 px-4 flex-shrink-0 flex items-center gap-2 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 shadow-sm font-semibold text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Receipt className="w-4 h-4" />
                    <span className="hidden md:inline">وەسڵی کاشێر (POS)</span>
                  </button>
                </div>
                <input
                  type="text" value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchEmployees')}
                  className="px-4 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900/10 dark:focus:ring-slate-100/10 w-full sm:w-64 shadow-sm h-11 font-medium placeholder-slate-400 bg-white dark:bg-slate-800"
                />
              </div>
            </div>

            {/* Top Pagination and Indicator Bar */}
            <div className="px-6 py-3 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                <span>
                  {isRTL
                    ? `پیشاندانی ${(payPage - 1) * payPageSize + 1} تا ${Math.min(payPage * payPageSize, filteredData.length)} لە ${filteredData.length} کارمەند`
                    : `Showing ${(payPage - 1) * payPageSize + 1} to ${Math.min(payPage * payPageSize, filteredData.length)} of ${filteredData.length} employees`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-white dark:bg-gray-800 text-indigo-700 border border-slate-200 dark:border-slate-700 shadow-xs">
                  {isRTL ? `لاپەڕە ${payPage} لە ${totalPayPages}` : `Page ${payPage} of ${totalPayPages}`}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPayPage((prev) => Math.max(1, prev - 1))}
                    disabled={payPage === 1}
                    title="پێشوو (Previous)"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors shadow-xs"
                  >
                    {isRTL ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => setPayPage((prev) => Math.min(totalPayPages, prev + 1))}
                    disabled={payPage >= totalPayPages}
                    title="دواتر (Next)"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-colors shadow-xs"
                  >
                    {isRTL ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse" dir={isRTL ? 'rtl' : 'ltr'}>
                <thead className="bg-slate-50 dark:bg-slate-900/80 border-y border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-center w-14">#</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-start min-w-[200px]">{t('employee')}</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-start min-w-[130px]">{t('department')}</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[130px]">{t('baseSalary')}</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[140px]">پاداشت یان زیادبوون</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[130px]">{t('otherDeductions') || 'Deductions'}</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[140px]">نەهاتن (Absences)</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[140px]">مۆڵەتی کاتی (Hourly Leave)</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[140px]">
                      <div className="flex items-center gap-1.5 justify-end">
                        پاشەکەوتی دواکەوتن
                        <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                      </div>
                    </th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[120px]">{t('annualIncrease')}</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end min-w-[140px]">{t('netPay')}</th>
                    <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-end w-24 min-w-[96px]">{t('action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={`skeleton-${i}`}>
                        <td className="px-6 py-4 text-center w-14"><div className="h-4 bg-slate-200 rounded animate-pulse w-4 mx-auto" /></td>
                        <td className="px-6 py-4 min-w-[200px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-36" /><div className="h-3 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-24 mt-1" /></td>
                        <td className="px-6 py-4 min-w-[130px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-24" /></td>
                        <td className="px-6 py-4 min-w-[130px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-20" /></td>
                        <td className="px-6 py-4 min-w-[140px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                        <td className="px-6 py-4 min-w-[130px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                        <td className="px-6 py-4 min-w-[140px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                        <td className="px-6 py-4 min-w-[140px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                        <td className="px-6 py-4 min-w-[140px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                        <td className="px-6 py-4 min-w-[120px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-16" /></td>
                        <td className="px-6 py-4 min-w-[140px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-20" /></td>
                        <td className="px-6 py-4 w-24 min-w-[96px]"><div className="h-4 bg-slate-200 rounded animate-pulse w-10 ml-auto" /></td>
                      </tr>
                    ))
                  ) : filteredData.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-6 py-20 text-center">
                        <div className="flex flex-col items-center gap-4">
                          <div className="w-16 h-16 rounded-2xl bg-slate-50 dark:bg-slate-900 flex items-center justify-center ring-1 ring-slate-100">
                            <Inbox className="w-7 h-7 text-slate-300" strokeWidth={1.5} />
                          </div>
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">{t('noDataAvailable')}</p>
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
                    const manualDeductions = (change?.deductionTotal ?? 0) || Number(emp.otherDeductions || 0);
                    const incDelta = change?.incrementDelta ?? 0;
                    const bonusVal = ((change?.bonusTotal ?? 0) || Number(emp.otherAllowances || 0)) || (incDelta > 0 ? incDelta : 0);
                    const latePenalty = Number(emp.latePenalty || 0);
                    const totalLateMinutes = Number(emp.totalLateMinutes ?? (emp as any).lateMinutes ?? 0);
                    const deductionTotal = manualDeductions;
                    return (
                      <tr key={`table-row-${emp.id || emp.employee?.id || 'x'}-${index}`} className="group hover:bg-slate-50 dark:bg-slate-900/60 transition-colors">
                        <td className="px-6 py-4 text-sm font-medium text-slate-400 text-center w-14">{globalIndex}</td>
                        <td className={`px-6 py-4 text-start min-w-[200px]`}>
                          <div className="flex flex-col">
                            <span className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{emp.employee?.firstName} {emp.employee?.lastName}</span>
                            <span className="text-[11px] font-medium text-slate-400 mt-0.5 tabular-nums">{emp.employee?.employeeId} · {emp.employee?.jobTitle}</span>
                          </div>
                        </td>
                        <td className={`px-6 py-4 text-start min-w-[130px]`}>
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{emp.employee?.department?.name || '—'}</span>
                        </td>
                        <td className={`px-6 py-4 text-end min-w-[130px]`}>
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>IQD {Number(emp.baseSalary).toLocaleString()}</span>
                        </td>
                        <td className={`px-6 py-4 text-end min-w-[140px]`}>
                          <span className={`text-sm font-medium tabular-nums ${bonusVal > 0 ? 'text-emerald-700' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                            {bonusVal > 0 ? `+IQD ${bonusVal.toLocaleString()}` : '—'}
                          </span>
                        </td>
                        <td className={`px-6 py-4 text-end min-w-[130px]`}>
                          <span className={`text-sm font-medium tabular-nums ${deductionTotal > 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                            {deductionTotal > 0 ? `−IQD ${deductionTotal.toLocaleString()}` : '—'}
                          </span>
                        </td>
                        {/* Absent Penalty */}
                        <td className={`px-6 py-4 text-end min-w-[140px]`}>
                          {Number(emp.absentDays) > 0 ? (
                            <div className="flex flex-col gap-0.5 items-end">
                              <span className="text-[14px] font-bold text-red-600 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                                −IQD {Number(emp.absencePenalty).toLocaleString()}
                              </span>
                              <span className="flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded mt-0.5">
                                {emp.absentDays} ڕۆژ (Days)
                              </span>
                            </div>
                          ) : (
                            <span className="text-sm font-medium text-slate-300">—</span>
                          )}
                        </td>
                        {/* Hourly Leave */}
                        <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                          <span className={`text-sm font-bold ${emp.totalHourlyLeaveHours > 0 ? 'text-indigo-600' : 'text-slate-300'}`}>
                            {emp.totalHourlyLeaveHours > 0 ? `${emp.totalHourlyLeaveHours} کاتژمێر` : '—'}
                          </span>
                        </td>
                        {/* ── پاشەکەوتی دواکەوتن ── */}
                        <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                          {latePenalty > 0 ? (
                            <div className="flex flex-col gap-0.5 items-end">
                              <span className="text-[14px] font-bold text-red-600 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                                −IQD {latePenalty.toLocaleString()}
                              </span>
                              {totalLateMinutes > 0 && (
                                <span className="flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded mt-0.5">
                                  {totalLateMinutes} خولەک
                                  <Clock size={11} strokeWidth={2.5} />
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-sm font-medium text-slate-300">—</span>
                          )}
                        </td>
                        <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[120px]`}>
                          <span className={`text-sm font-medium tabular-nums ${incDelta > 0 ? 'text-emerald-700' : incDelta < 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                            {incDelta !== 0 ? `${incDelta > 0 ? '+' : '−'}IQD ${Math.abs(incDelta).toLocaleString()}` : '—'}
                          </span>
                        </td>
                        <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                          <span
                            className="inline-flex items-center justify-center text-[15px] font-bold text-emerald-700 tabular-nums bg-emerald-50/80 px-3 py-1.5 rounded-lg ring-1 ring-emerald-200"
                            style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                          >
                            IQD {Number(emp.netPay).toLocaleString()}
                          </span>
                        </td>
                        <td className="px-6 py-4 w-24 min-w-[96px]">
                          <div className="flex items-center gap-1 justify-end">
                            <PermissionGate permission="action:payroll:edit" fallback={null}>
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
                              onClick={() => {
                                setCashierTargetRow(emp);
                                setIsCashierReceiptOpen(true);
                              }}
                              title="وەسڵی کاشێر (Cashier POS Receipt)"
                              aria-label="Cashier receipt"
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition-all"
                            >
                              <Receipt size={17} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {filteredData.length > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-3.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {isRTL
                    ? `پیشاندانی ${(payPage - 1) * payPageSize + 1} تا ${Math.min(payPage * payPageSize, filteredData.length)} لە ${filteredData.length} کارمەند · لاپەڕە ${payPage} لە ${totalPayPages}`
                    : `Showing ${(payPage - 1) * payPageSize + 1} to ${Math.min(payPage * payPageSize, filteredData.length)} of ${filteredData.length} employees · Page ${payPage} of ${totalPayPages}`}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setPayPage((prev) => Math.max(1, prev - 1))}
                    disabled={payPage === 1}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
                  >
                    {isRTL ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    <span>{t('previous') || 'پێشوو'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {getPageNumbers(payPage, totalPayPages).map((page, idx) => (
                      typeof page === 'number' ? (
                        <button
                          key={`page-btn-${idx}`}
                          onClick={() => setPayPage(page)}
                          className={`min-w-[32px] h-8 px-2 text-xs font-bold rounded-lg transition-colors shadow-sm ${payPage === page
                              ? 'bg-blue-600 text-white shadow-blue-200'
                              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900'
                            }`}
                        >
                          {page}
                        </button>
                      ) : (
                        <span key={`page-ellipsis-${idx}`} className="px-2 text-xs text-slate-400 font-medium">...</span>
                      )
                    ))}
                  </div>

                  <button
                    onClick={() => setPayPage((prev) => Math.min(totalPayPages, prev + 1))}
                    disabled={payPage >= totalPayPages}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
                  >
                    <span>{t('next') || 'دواتر'}</span>
                    {isRTL ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>

    <PayslipSlideOver
            isOpen={isSlideOverOpen}
            onClose={() => setIsSlideOverOpen(false)}
            summary={summary}
            periodMonth={periodMonth}
            periodYear={periodYear}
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

          <CashierBatchReceiptModal
            isOpen={isCashierReceiptOpen}
            onClose={() => {
              setIsCashierReceiptOpen(false);
              setCashierTargetRow(null);
            }}
            data={filteredData}
            initialRow={cashierTargetRow}
            periodLabel={periodLongLabel}
            periodMonth={periodMonth}
            periodYear={periodYear}
            empChanges={empChanges}
          />

          <DepartmentPayrollPrintModal
            isOpen={isPrintDeptOpen}
            onClose={() => setIsPrintDeptOpen(false)}
            data={payrollData}
            departments={departments}
            initialDeptId={deptPrintFilter}
            periodLabel={periodLongLabel}
          />

          <RowAdjustmentModal
            isOpen={!!adjRow}
            onClose={() => setAdjRow(null)}
            row={adjRow}
            onSaved={loadPayroll}
          />

          <ForgiveDeductionsModal
            isOpen={isForgiveModalOpen}
            onClose={() => setIsForgiveModalOpen(false)}
            departments={departments}
            periodMonth={periodMonth}
            periodYear={periodYear}
            onRefresh={loadPayroll}
          />
    </div>
  );
}
