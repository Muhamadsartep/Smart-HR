import React, { useState, useEffect, useMemo } from 'react';
import { payrollApi } from '../services/api';
import { ChevronDown, ChevronUp, Users, Calendar, ChevronLeft, ChevronRight, AlertTriangle, Clock, FileText } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { PayslipModal } from './PayslipModal';

const formatIQD = (val: number | string) => `IQD ${Number(val || 0).toLocaleString()}`;

export function PayrollHistoryTab({ periodMonth, periodYear }: { periodMonth: number; periodYear: number }) {
  const { t, isRTL } = useLanguage();
  const [historyRuns, setHistoryRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedData, setExpandedData] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [slipRow, setSlipRow] = useState<any | null>(null);

  // Filter and Pagination state
  const [selectedDepartment, setSelectedDepartment] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 10;

  useEffect(() => {
    loadHistory();
  }, [periodMonth, periodYear]);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await payrollApi.getHistory({ month: periodMonth, year: periodYear });
      setHistoryRuns(res.records || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const toggleExpand = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    setSelectedDepartment('ALL');
    setCurrentPage(1);
    if (expandedData?.id !== id) {
      setLoadingDetail(true);
      try {
        const detail = await payrollApi.getHistoryById(id);
        setExpandedData(detail);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingDetail(false);
      }
    }
  };

  const isHistoryTestUser = (item: any) => {
    const fn = String(item.firstName || '').toLowerCase();
    const ln = String(item.lastName || '').toLowerCase();
    const code = String(item.employeeId || '').toUpperCase();
    const title = String(item.jobTitle || '').toLowerCase();
    return (
      (fn === 'jest' && ln === 'fixture') ||
      `${fn} ${ln}`.trim() === 'jest fixture' ||
      code.includes('__JEST') ||
      code.includes('FIXTURE') ||
      title.includes('automated test') ||
      title.includes('test account')
    );
  };

  const validItems = useMemo(() => {
    if (!expandedData?.items || !Array.isArray(expandedData.items)) return [];
    return expandedData.items.filter((item: any) => !isHistoryTestUser(item));
  }, [expandedData?.items]);

  const uniqueDepartments = useMemo(() => {
    const depts = new Set<string>();
    validItems.forEach((item: any) => {
      const dept = item.departmentName || item.department;
      if (dept && typeof dept === 'string' && dept.trim()) {
        depts.add(dept.trim());
      }
    });
    return Array.from(depts).sort((a, b) => a.localeCompare(b));
  }, [validItems]);

  const filteredItems = useMemo(() => {
    if (selectedDepartment === 'ALL') return validItems;
    return validItems.filter((item: any) => {
      const dept = item.departmentName || item.department;
      return dept === selectedDepartment;
    });
  }, [validItems, selectedDepartment]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / itemsPerPage));

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredItems.slice(start, start + itemsPerPage);
  }, [filteredItems, currentPage, itemsPerPage]);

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

  if (loading) {
    return <div className="p-8 text-center text-slate-500 dark:text-slate-400 animate-pulse">Loading History...</div>;
  }

  if (historyRuns.length === 0) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700/60 p-12 text-center shadow-sm mt-6">
        <div className="w-16 h-16 bg-slate-50 dark:bg-slate-900 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-4">
          <Calendar className="w-8 h-8" />
        </div>
        <h3 className="text-lg font-bold text-slate-800 dark:text-slate-200 mb-1">هیچ مێژوویەک نییە</h3>
        <p className="text-slate-500 dark:text-slate-400">
          بۆ ئەم مانگە هیچ لیستێکی مووچە تۆمار نەکراوە یان پەسەند نەکراوە.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 mt-6">
      {historyRuns.map((run) => {
        const isExpanded = expandedId === run.id;
        return (
          <div key={run.id} className="bg-white dark:bg-gray-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden transition-all duration-300">
            <div 
              className="p-5 flex flex-wrap items-center justify-between cursor-pointer hover:bg-slate-50 dark:bg-slate-900/50"
              onClick={() => toggleExpand(run.id)}
            >
              <div className="flex items-center gap-6">
                <div className="bg-blue-50 p-3 rounded-lg text-blue-600">
                  <Calendar className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-800 dark:text-slate-200">
                    مانگی {run.periodMonth} ساڵی {run.periodYear}
                  </h4>
                  <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-1">
                    <span className="flex items-center gap-1"><Users className="w-3.5 h-3.5"/> {run.employeeCount} کارمەند</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">بەروار: {new Date(run.createdAt).toLocaleDateString()}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-8">
                <div className="text-right">
                  <p className="text-xs text-slate-500 dark:text-slate-400 uppercase font-semibold">کۆی گشتی مووچە</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{formatIQD(run.totalNet)}</p>
                </div>
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200 transition-colors">
                  {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                </div>
              </div>
            </div>

            {isExpanded && (
              <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/30 p-5">
                {loadingDetail ? (
                  <div className="text-center py-8 text-slate-400 animate-pulse">Loading slip details...</div>
                ) : expandedData?.items ? (
                  <div>
                    {/* Department filter */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                      <div className="flex items-center gap-2">
                        <label htmlFor="dept-filter" className="text-xs font-bold text-slate-600 dark:text-slate-400">
                          {t('department') || 'بەش'}:
                        </label>
                        <select
                          id="dept-filter"
                          value={selectedDepartment}
                          onChange={(e) => {
                            setSelectedDepartment(e.target.value);
                            setCurrentPage(1);
                          }}
                          className="bg-white dark:bg-gray-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 text-xs rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-medium shadow-sm cursor-pointer"
                        >
                          <option value="ALL">{t('allDepartments') || 'هەموو بەشەکان'}</option>
                          {uniqueDepartments.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {isRTL
                            ? `لاپەڕە ${currentPage} لە ${totalPages} · (${filteredItems.length} کارمەند)`
                            : `Page ${currentPage} of ${totalPages} · (${filteredItems.length} staff)`}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            title="پێشوو (Previous)"
                            className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            {isRTL ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            disabled={currentPage === totalPages}
                            title="دواتر (Next)"
                            className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            {isRTL ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Table */}
                    {filteredItems.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 bg-white dark:bg-gray-800 rounded-xl border border-slate-200 dark:border-slate-700">
                        {t('noRecords' as any) || 'هیچ تۆمارێک نەدۆزرایەوە بۆ ئەم بەشە.'}
                      </div>
                    ) : (
                      <>
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm bg-white dark:bg-gray-800">
                          <table className="w-full border-collapse" dir={isRTL ? 'rtl' : 'ltr'}>
                            <thead className="bg-slate-50 dark:bg-slate-900/80 border-y border-slate-200 dark:border-slate-700">
                              <tr>
                                <th className="px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-center w-14">#</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-right' : 'text-left'} min-w-[200px]`}>{t('employee')}</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-right' : 'text-left'} min-w-[130px]`}>{t('department')}</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[130px]`}>{t('baseSalary')}</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>پاداشت یان زیادبوون</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[130px]`}>{t('otherDeductions') || 'Deductions'}</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>نەهاتن (Absences)</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                                  <div className="flex items-center gap-1.5 justify-end">
                                    پاشەکەوتی دواکەوتن
                                    <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
                                  </div>
                                </th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[120px]`}>{t('annualIncrease')}</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>{t('netPay')}</th>
                                <th className={`px-6 py-4 text-[12px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider ${isRTL ? 'text-left' : 'text-right'} w-24 min-w-[96px]`}>{t('action')}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {paginatedItems.map((item: any, index: number) => {
                                const globalIndex = (currentPage - 1) * itemsPerPage + index + 1;
                                const bonusVal = Number(item.otherAllowances || 0);
                                const deductionTotal = Number(item.otherDeductions || 0) + Number(item.taxDeduction || 0) + Number(item.insuranceDeduction || 0);
                                const latePenalty = Number(item.latePenalty || 0);
                                const totalLateMinutes = Number(item.totalLateMinutes || 0);
                                const absentDays = Number(item.absentDays || 0);
                                const absencePenalty = Number(item.absencePenalty || 0);
                                return (
                                  <tr key={item.id} className="group hover:bg-slate-50 dark:bg-slate-900/60 transition-colors">
                                    <td className="px-6 py-4 text-sm font-medium text-slate-400 text-center w-14">{globalIndex}</td>
                                    <td className={`px-6 py-4 ${isRTL ? 'text-right' : 'text-left'} min-w-[200px]`}>
                                      <div className="flex flex-col">
                                        <span className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{item.firstName} {item.lastName}</span>
                                        <span className="text-[11px] font-medium text-slate-400 mt-0.5 tabular-nums">{item.employeeId} · {item.jobTitle}</span>
                                      </div>
                                    </td>
                                    <td className={`px-6 py-4 ${isRTL ? 'text-right' : 'text-left'} min-w-[130px]`}>
                                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{item.departmentName || '—'}</span>
                                    </td>
                                    <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[130px]`}>
                                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>IQD {Number(item.baseSalary).toLocaleString()}</span>
                                    </td>
                                    <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                                      <span className={`text-sm font-medium tabular-nums ${bonusVal > 0 ? 'text-emerald-700' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                                        {bonusVal > 0 ? `+IQD ${bonusVal.toLocaleString()}` : '—'}
                                      </span>
                                    </td>
                                    <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[130px]`}>
                                      <span className={`text-sm font-medium tabular-nums ${deductionTotal > 0 ? 'text-rose-600' : 'text-slate-300'}`} style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                                        {deductionTotal > 0 ? `−IQD ${deductionTotal.toLocaleString()}` : '—'}
                                      </span>
                                    </td>
                                    {/* Absent Penalty */}
                                    <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                                      {absentDays > 0 ? (
                                        <div className="flex flex-col gap-0.5 items-end">
                                          <span className="text-[14px] font-bold text-red-600 tabular-nums" style={{ direction: 'ltr', unicodeBidi: 'isolate' }}>
                                            −IQD {absencePenalty.toLocaleString()}
                                          </span>
                                          <span className="flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded mt-0.5">
                                            {absentDays} ڕۆژ (Days)
                                          </span>
                                        </div>
                                      ) : (
                                        <span className="text-sm font-medium text-slate-300">—</span>
                                      )}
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
                                      <span className="text-sm font-medium text-slate-300">—</span>
                                    </td>
                                    <td className={`px-6 py-4 ${isRTL ? 'text-left' : 'text-right'} min-w-[140px]`}>
                                      <span
                                        className="inline-flex items-center justify-center text-[15px] font-bold text-emerald-700 tabular-nums bg-emerald-50/80 px-3 py-1.5 rounded-lg ring-1 ring-emerald-200"
                                        style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
                                      >
                                        IQD {Number(item.netPay).toLocaleString()}
                                      </span>
                                    </td>
                                    <td className="px-6 py-4 w-24 min-w-[96px]">
                                      <div className="flex items-center gap-1 justify-end">
                                        <button
                                          onClick={() => setSlipRow({
                                            ...item,
                                            employee: {
                                              firstName: item.firstName,
                                              lastName: item.lastName,
                                              employeeId: item.employeeId,
                                              jobTitle: item.jobTitle,
                                              department: { name: item.departmentName },
                                            },
                                          })}
                                          title={t('payslip')}
                                          aria-label={t('payslip')}
                                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-all"
                                        >
                                          <FileText size={17} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        {/* Pagination controls */}
                        <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 px-1">
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                            {isRTL
                              ? `پیشاندانی ${(currentPage - 1) * itemsPerPage + 1} تا ${Math.min(currentPage * itemsPerPage, filteredItems.length)} لە ${filteredItems.length} کارمەند · لاپەڕە ${currentPage} لە ${totalPages}`
                              : `Showing ${(currentPage - 1) * itemsPerPage + 1} to ${Math.min(currentPage * itemsPerPage, filteredItems.length)} of ${filteredItems.length} employees · Page ${currentPage} of ${totalPages}`}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                              disabled={currentPage === 1}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
                            >
                              {isRTL ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                              <span>{t('previous') || 'پێشوو'}</span>
                            </button>

                            <div className="flex items-center gap-1">
                              {getPageNumbers(currentPage, totalPages).map((page, idx) => (
                                typeof page === 'number' ? (
                                  <button
                                    key={idx}
                                    onClick={() => setCurrentPage(page)}
                                    className={`min-w-[32px] h-8 px-2 text-xs font-bold rounded-lg transition-colors shadow-sm ${
                                      currentPage === page
                                        ? 'bg-indigo-600 text-white shadow-indigo-200'
                                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900'
                                    }`}
                                  >
                                    {page}
                                  </button>
                                ) : (
                                  <span key={idx} className="px-2 text-xs text-slate-400 font-medium">...</span>
                                )
                              ))}
                            </div>

                            <button
                              onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                              disabled={currentPage === totalPages}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
                            >
                              <span>{t('next') || 'دواتر'}</span>
                              {isRTL ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400">Failed to load details.</div>
                )}
              </div>
            )}
          </div>
        );
      })}

      <PayslipModal
        isOpen={!!slipRow}
        onClose={() => setSlipRow(null)}
        row={slipRow}
      />
    </div>
  );
}
