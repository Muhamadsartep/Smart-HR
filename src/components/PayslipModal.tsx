import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Printer } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

const KU_MONTHS = Array.from({ length: 12 }, (_, i) => `مانگی ${i + 1}`);
const EN_MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export const PayslipModal = ({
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

  const baseSalary = Number(row.baseSalary || 0);
  const bonuses = Number(row.otherAllowances || 0);
  const overtimePay = Number(row.overtimePay || 0);
  const nightShiftAllowance = Number(row.nightShiftAllowance || 0);
  const hazardAllowance = Number(row.hazardAllowance || 0);
  const allowances = overtimePay + nightShiftAllowance + hazardAllowance;

  const otherDeductions = Number(row.otherDeductions || 0);
  const latePenalty = Number(row.latePenalty || 0);
  const absencePenalty = Number(row.absencePenalty || 0);
  const totalLateMinutes = Number(row.totalLateMinutes || 0);
  // Always render the server-calculated net — never recompute (would drop
  // absence/tax or double-count annual increases already in baseSalary).
  const netPay = Number(row.netPay || 0);

  const earningsRows: Array<[string, number]> = [
    [language === 'ku' ? 'مووچەی بنەڕەتی' : 'Base Salary', baseSalary],
  ];
  if (bonuses > 0) {
    earningsRows.push([language === 'ku' ? 'پاداشتەکان' : 'Bonuses', bonuses]);
  }
  if (allowances > 0) {
    earningsRows.push([language === 'ku' ? 'ڕێژەکان' : 'Allowances', allowances]);
  }

  const handlePrint = () => {
    setTimeout(() => window.print(), 50);
  };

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
          {/* Print stylesheet */}
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #payslip-print-area, #payslip-print-area * { visibility: visible !important; }
              #payslip-print-area {
                position: absolute !important;
                left: 50% !important;
                top: 0 !important;
                transform: translateX(-50%) !important;
                width: 80mm !important;
                max-width: 80mm !important;
                margin: 0 auto !important;
                padding: 4mm !important;
                background: #ffffff !important;
                box-shadow: none !important;
                z-index: 99999 !important;
              }
              #payslip-print-area * {
                color: #000 !important;
                background: transparent !important;
                box-shadow: none !important;
                border-radius: 0 !important;
                border-color: #000 !important;
              }
              #payslip-print-area .border-t,
              #payslip-print-area .border-b,
              #payslip-print-area .border,
              #payslip-print-area .border-dashed {
                border-style: dashed !important;
                border-width: 1px !important;
              }
              #payslip-print-area .text-lg { font-size: 14px !important; }
              #payslip-print-area .text-base { font-size: 12px !important; }
              #payslip-print-area .text-sm { font-size: 11px !important; }
              #payslip-print-area .text-xs { font-size: 10px !important; }
              #payslip-print-area .text-\\[11px\\] { font-size: 10px !important; }
              #payslip-print-area .py-1\\.5 { padding-top: 2px !important; padding-bottom: 2px !important; }
              #payslip-print-area .py-1 { padding-top: 1px !important; padding-bottom: 1px !important; }
              #payslip-print-area .py-3 { padding-top: 6px !important; padding-bottom: 6px !important; }
              #payslip-print-area .mb-4 { margin-bottom: 8px !important; }
              #payslip-print-area .mb-2 { margin-bottom: 4px !important; }
              #payslip-print-area .mt-2 { margin-top: 4px !important; }
              #payslip-print-area .gap-3 { gap: 4px !important; }
              .no-print { display: none !important; }
              @page { size: 80mm auto; margin: 0; }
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
              className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto border border-slate-200 dark:border-slate-700"
            >
              {/* Header (hidden on print) */}
              <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 sticky top-0">
                <div className="flex flex-col">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('payslip')}</h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400" style={numStyle}>{period}</span>
                </div>
                <button
                  onClick={onClose}
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 hover:bg-slate-200/70 rounded-full transition"
                  aria-label="close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Printable area */}
              <div id="payslip-print-area" className="p-6">
                <h3 className="text-lg font-bold text-center text-slate-900 dark:text-slate-100 mb-1">
                  {t('payrollSlip')}
                </h3>
                <p className="text-xs text-center text-slate-500 dark:text-slate-400 mb-4" style={numStyle}>{period}</p>
                <div className="border-t border-slate-200 dark:border-slate-700 border-dashed mb-3" />

                {/* Employee meta */}
                <div className="space-y-2 mb-4">
                  {[
                    [t('employee'),    `${emp.firstName ?? ''} ${emp.lastName ?? ''}`.trim() || '-', false],
                    [t('employeeId'),  emp.employeeId ?? '-', true],
                    [t('jobTitle'),    emp.jobTitle ?? '-', false],
                    [t('department'),  emp.department?.name ?? '-', false],
                    [t('period'),      period, true],
                  ].map(([label, value, ltr]) => (
                    <div key={String(label)} className="flex justify-between items-baseline gap-3 py-1.5 border-b border-dashed border-slate-200 dark:border-slate-700">
                      <span className="text-sm font-semibold text-slate-600 dark:text-slate-400">{String(label)}</span>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100" style={ltr ? numStyle : undefined}>{String(value)}</span>
                    </div>
                  ))}
                </div>

                {/* Earnings */}
                <h4 className="text-sm font-bold text-emerald-700 mb-2">{t('earnings')}</h4>
                <div className="space-y-1.5 mb-4">
                  {earningsRows.map(([label, val]) => (
                    <div key={label} className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200 dark:border-slate-700">
                      <span className="text-sm text-slate-700 dark:text-slate-300">{label}</span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100" style={numStyle}>IQD {fmt(val)}</span>
                    </div>
                  ))}
                </div>

                {/* Deductions */}
                <h4 className="text-sm font-bold text-red-700 mb-2">{t('deductions')}</h4>
                <div className="space-y-1.5 mb-4">
                  {otherDeductions > 0 && (
                    <div className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200 dark:border-slate-700">
                      <span className="text-sm text-slate-700 dark:text-slate-300">{language === 'ku' ? 'لێبڕینە مانگانەکان' : 'Monthly Deductions'}</span>
                      <span className="text-sm font-semibold text-red-600" style={numStyle}>-IQD {fmt(otherDeductions)}</span>
                    </div>
                  )}
                  {absencePenalty > 0 && (
                    <div className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200 dark:border-slate-700">
                      <span className="text-sm text-slate-700 dark:text-slate-300">{language === 'ku' ? 'سزای نەهاتن' : 'Absence Penalty'}</span>
                      <span className="text-sm font-semibold text-red-600" style={numStyle}>-IQD {fmt(absencePenalty)}</span>
                    </div>
                  )}
                  {/* Late-arrival penalty — سزای دواکەوتن */}
                  <div className="flex justify-between items-baseline gap-3 py-1 border-b border-dashed border-slate-200 dark:border-slate-700">
                    <span className="text-sm text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      سزای دواکەوتن
                      {totalLateMinutes > 0 && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 tabular-nums">
                          {totalLateMinutes} خولەک
                        </span>
                      )}
                    </span>
                    <span className="text-sm font-semibold text-red-600" style={numStyle}>
                      {latePenalty > 0 ? `-IQD ${fmt(latePenalty)}` : '-'}
                    </span>
                  </div>
                </div>

                {/* Net pay */}
                <div className="flex justify-between items-center bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 mt-2">
                  <span className="text-base font-bold text-emerald-800">{t('netPay')}</span>
                  <span className="text-lg font-extrabold text-emerald-800" style={numStyle}>IQD {fmt(netPay)}</span>
                </div>
              </div>

              {/* Footer (hidden on print) */}
              <div className="no-print px-6 py-4 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 sticky bottom-0 flex items-center justify-end gap-2">
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:bg-slate-800 rounded-lg transition"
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
