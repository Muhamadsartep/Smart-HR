import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Fingerprint,
  LogIn,
  LogOut,
  Clock,
  RefreshCw,
  Umbrella,
  ArrowLeftRight,
  Cpu,
  AlertCircle,
  Loader2,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { attendanceApi } from '../../services/api';

interface AttendanceHistoryItem {
  id: string;
  date: string;
  checkIn?: string | null;
  checkOut?: string | null;
  status: string;
  hoursWorked?: number | string | null;
  lateMinutes?: number | null;
  earlyLeaveMinutes?: number | null;
  notes?: string | null;
  biometricDeviceSn?: string | null;
  biometricDeviceName?: string | null;
}

const AUTO_CHECKOUT_NOTE = 'Auto-checkout applied based on shift schedule';

function baghdadDayKey(dt: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date(dt));
}

function fmtClockTime(dt?: string | null): string {
  if (!dt) return '—';
  const d = new Date(dt);
  if (isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

function fmtLogDate(dt: string | Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baghdad',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dt));
}

function getStatusMeta(
  status: string,
  hoursWorked?: number | string | null,
  notes?: string | null,
): { label: string; tone: 'emerald' | 'amber' | 'rose' | 'blue' | 'slate' | 'violet' } {
  if (typeof notes === 'string' && notes.includes(AUTO_CHECKOUT_NOTE)) {
    return { label: 'بەسمەی کۆتایی نەکردووە', tone: 'amber' };
  }
  switch (status) {
    case 'DAY_OFF':
      return { label: 'پشووی هەفتانە', tone: 'blue' };
    case 'OVERTIME':
      return { label: 'کاری زیادە', tone: 'violet' };
    case 'COMPLETED':
      return { label: 'تەواوبووە', tone: 'emerald' };
    case 'EARLY_LEAVE':
      return { label: 'زوو ڕۆیشتووە', tone: 'amber' };
    case 'LATE_AND_EARLY_LEAVE':
      return { label: 'درەنگ هاتووە - زوو ڕۆیشتووە', tone: 'amber' };
    case 'LATE':
      return { label: 'درەنگ هاتووە', tone: 'amber' };
    case 'EARLY':
      return { label: 'زوو هاتووە', tone: 'emerald' };
    case 'PRESENT':
    case 'ON_TIME':
      return { label: 'لە دەوامە', tone: 'emerald' };
    case 'ABSENT':
      return { label: 'نەهاتووە', tone: 'rose' };
    default:
      if (hoursWorked && Number(hoursWorked) > 0) {
        return { label: 'لە دەوامە', tone: 'emerald' };
      }
      return { label: 'تۆمار نەکراوە', tone: 'slate' };
  }
}

function DotBadge({
  tone,
  label,
}: {
  tone: 'emerald' | 'amber' | 'rose' | 'blue' | 'slate' | 'violet';
  label: string;
}) {
  const map: Record<typeof tone, { wrap: string; dot: string }> = {
    emerald: {
      wrap: 'bg-emerald-50/80 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
      dot: 'bg-emerald-500',
    },
    amber: {
      wrap: 'bg-amber-50/80 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
      dot: 'bg-amber-500',
    },
    rose: {
      wrap: 'bg-rose-50/80 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60',
      dot: 'bg-rose-500',
    },
    blue: {
      wrap: 'bg-blue-50/80 text-blue-700 border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900/60',
      dot: 'bg-blue-500',
    },
    violet: {
      wrap: 'bg-violet-50/80 text-violet-700 border-violet-200/80 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900/60',
      dot: 'bg-violet-500',
    },
    slate: {
      wrap: 'bg-slate-50 text-slate-600 border-slate-200/80 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
      dot: 'bg-slate-400',
    },
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${map[tone].wrap}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${map[tone].dot}`} />
      {label}
    </span>
  );
}

export default function StaffAttendance() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);

  const historyQuery = useQuery<AttendanceHistoryItem[]>({
    queryKey: ['staff-biometric-history', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const data = await attendanceApi.getHistory(user.id);
      return Array.isArray(data) ? data : [];
    },
    enabled: Boolean(user?.id),
    refetchInterval: 30_000,
  });

  const todayKey = useMemo(() => baghdadDayKey(new Date()), []);
  const allRecords = historyQuery.data || [];

  const todayRecord = useMemo(
    () => allRecords.find((r) => baghdadDayKey(r.date) === todayKey) || null,
    [allRecords, todayKey],
  );

  const recentRecords = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - rangeDays);
    const cutoffKey = baghdadDayKey(cutoff);
    return allRecords.filter((r) => baghdadDayKey(r.date) >= cutoffKey);
  }, [allRecords, rangeDays]);

  const todayStatus = todayRecord
    ? getStatusMeta(todayRecord.status, todayRecord.hoursWorked, todayRecord.notes)
    : { label: 'هێشتا تۆمار نەکراوە', tone: 'slate' as const };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5 pb-24 sm:pb-10" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-white dark:bg-[#1a1d24] border border-slate-200/80 dark:border-slate-800 shadow-xs flex items-center justify-center flex-shrink-0">
            <Fingerprint className="w-5 h-5 text-slate-700 dark:text-slate-200" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
            ئامادەبوون و پەنجەمۆر
          </h1>
        </div>

        <button
          type="button"
          onClick={() => historyQuery.refetch()}
          disabled={historyQuery.isFetching}
          aria-label="نوێکردنەوە"
          title="نوێکردنەوە"
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1a1d24] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${historyQuery.isFetching ? 'animate-spin' : ''}`} />
          نوێکردنەوە
        </button>
      </div>

      {/* Notice Banner (100% Biometric) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
        <AlertCircle className="w-4 h-4 text-slate-400 flex-shrink-0" />
        <span>تۆمارکردنی ئامادەبوون تەنها لە ڕێگەی ئامێرەکانی پەنجەمۆر و ڕوخسارەوە دەبێت.</span>
      </div>

      {/* Today's Read-Only Biometric Status Card */}
      <div className="bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              ئامادەبوونی ئەمڕۆ
            </span>
            <span className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
              {todayKey}
            </span>
          </div>
          <DotBadge tone={todayStatus.tone} label={todayStatus.label} />
        </div>

        {historyQuery.isLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
            خەریکی هێنانی داتایە...
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <LogIn className="w-3.5 h-3.5 text-emerald-500" />
                کاتی هاتن
              </div>
              <div
                className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1.5 text-right"
                dir="ltr"
              >
                {fmtClockTime(todayRecord?.checkIn)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <LogOut className="w-3.5 h-3.5 text-rose-500" />
                کاتی دەرچوون
              </div>
              <div
                className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1.5 text-right"
                dir="ltr"
              >
                {fmtClockTime(todayRecord?.checkOut)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                دواکەوتن
              </div>
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-1.5">
                {todayRecord?.lateMinutes && todayRecord.lateMinutes > 0
                  ? `${todayRecord.lateMinutes} خولەک`
                  : '0 خولەک'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Cpu className="w-3.5 h-3.5 text-blue-500" />
                ئامێر
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate mt-1.5">
                {todayRecord?.biometricDeviceName || todayRecord?.biometricDeviceSn || '—'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Quick Actions: Leave Request & Shift Swap */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('/leave')}
          className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#1a1d24] p-4 flex items-center gap-3 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-xs transition-all cursor-pointer text-right"
        >
          <span className="h-9 w-9 rounded-xl bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 flex items-center justify-center flex-shrink-0">
            <Umbrella className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              داواکاری مۆڵەت
            </div>
            <div className="text-[11px] text-slate-400 truncate">ناردنی مۆڵەتی نوێ</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/shift-swaps')}
          className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#1a1d24] p-4 flex items-center gap-3 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-xs transition-all cursor-pointer text-right"
        >
          <span className="h-9 w-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <ArrowLeftRight className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              گۆڕینەوەی شفت
            </div>
            <div className="text-[11px] text-slate-400 truncate">داواکاری گۆڕینی شفت</div>
          </div>
        </button>
      </div>

      {/* Recent Biometric Attendance History (7 / 30 Days) */}
      <div className="bg-white dark:bg-[#1a1d24] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            مێژووی ئامادەبوون
          </h2>

          <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl inline-flex items-center">
            <button
              type="button"
              onClick={() => setRangeDays(7)}
              className={`px-3 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                rangeDays === 7
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              ٧ ڕۆژ
            </button>
            <button
              type="button"
              onClick={() => setRangeDays(30)}
              className={`px-3 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                rangeDays === 30
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              ٣٠ ڕۆژ
            </button>
          </div>
        </div>

        {historyQuery.isLoading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            خەریکی هێنانی مێژووە...
          </div>
        ) : recentRecords.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Fingerprint className="w-9 h-9 mx-auto mb-2.5 text-slate-300 dark:text-slate-600" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              هیچ تۆمارێکی پەنجەمۆر لەم ماوەیەدا نییە
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="text-xs font-medium text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 whitespace-nowrap">
                  <th className="py-3 px-4 font-medium">بەروار</th>
                  <th className="py-3 px-4 font-medium">هاتن</th>
                  <th className="py-3 px-4 font-medium">دەرچوون</th>
                  <th className="py-3 px-4 font-medium">کاتژمێر</th>
                  <th className="py-3 px-4 font-medium">ئامێر</th>
                  <th className="py-3 px-4 font-medium">بارودۆخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {recentRecords.map((rec) => {
                  const st = getStatusMeta(rec.status, rec.hoursWorked, rec.notes);
                  const hrs = rec.hoursWorked != null ? Number(rec.hoursWorked) : null;
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap tabular-nums" dir="ltr">
                        <div className="text-right">{fmtLogDate(rec.date)}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap tabular-nums" dir="ltr">
                        <div className="text-right">{fmtClockTime(rec.checkIn)}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap tabular-nums" dir="ltr">
                        <div className="text-right">{fmtClockTime(rec.checkOut)}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {hrs != null && !isNaN(hrs) ? `${hrs.toFixed(1)} ک` : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {rec.biometricDeviceName || rec.biometricDeviceSn || '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <DotBadge tone={st.tone} label={st.label} />
                          {rec.lateMinutes && rec.lateMinutes > 0 ? (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400 tabular-nums whitespace-nowrap">
                              {rec.lateMinutes} خ
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
