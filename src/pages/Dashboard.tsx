import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { Avatar } from "@mui/material";
import {
  Users,
  CalendarClock,
  AlertTriangle,
  UserPlus,
  TrendingUp,
  TrendingDown,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../contexts/LanguageContext";
import { useThemeMode } from "../contexts/ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { dashboardApi, shiftSwapsApi } from "../services/api";
import { toast } from "sonner";
import { useNotifications } from "../contexts/NotificationContext";
import { isPresentOnTimeStatus } from "../utils/attendanceStatus";

// ─── Types ───────────────────────────────────────────────────────────────────
interface DashboardData {
  activeStaffCount: number | string;
  openShiftsCount: number | string;
  expiringLicensesCount: number | string;
  pendingLeavesCount: number | string;
  roster: any[];
  alerts: any[];
}

interface TrendsData {
  weekly:      Array<{ week: string; present: number; absent: number; late: number }>;
  departments: Array<{ dept: string; total: number; present: number; leave: number }>;
  deptRates:   Array<{ name: string; rate: number }>;
}

// ─── Realistic attendance trend data (8 weeks) ───────────────────────────────
const TREND_DATA = [
  { week: "Wk 1", present: 38, absent: 12, late: 6 },
  { week: "Wk 2", present: 41, absent: 9,  late: 4 },
  { week: "Wk 3", present: 44, absent: 6,  late: 5 },
  { week: "Wk 4", present: 40, absent: 10, late: 7 },
  { week: "Wk 5", present: 46, absent: 4,  late: 3 },
  { week: "Wk 6", present: 43, absent: 7,  late: 4 },
  { week: "Wk 7", present: 45, absent: 5,  late: 5 },
  { week: "Wk 8", present: 47, absent: 3,  late: 2 },
];

// Department headcount bar chart
const DEPT_DATA = [
  { dept: "Ops",  total: 18, present: 16, leave: 2 },
  { dept: "Eng",  total: 14, present: 13, leave: 1 },
  { dept: "HR",   total: 8,  present: 7,  leave: 1 },
  { dept: "Sales",total: 12, present: 10, leave: 2 },
  { dept: "Admin",total: 6,  present: 5,  leave: 1 },
];

// Department attendance progress bars
const DEPT_RATES = [
  { name: "Engineering",  rate: 93, color: "#6366f1" },
  { name: "Operations",   rate: 89, color: "#f59e0b" },
  { name: "Sales",        rate: 83, color: "#10b981" },
  { name: "HR",           rate: 88, color: "#3b82f6" },
  { name: "Admin",        rate: 83, color: "#8b5cf6" },
];

// Sparkline seeds per KPI (7 data points)
const SPARK: Record<string, number[]> = {
  staff:      [38, 40, 41, 39, 43, 45, 47],
  shifts:     [12, 10, 14, 11, 9, 13, 12],
  compliance: [5, 4, 6, 5, 4, 3, 4],
  leave:      [8, 6, 9, 7, 5, 8, 6],
};

// ─── Status badge config (Kurdish labels) ────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; cls: string }> = {
  PRESENT:     { label: "ئامادەبوو",       cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
  ON_TIME:     { label: "ئامادەبوو",       cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
  EARLY:       { label: "زوو هاتووە",      cls: "bg-blue-50 text-blue-700 border border-blue-200" },
  LATE:        { label: "درەنگ",           cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  ABSENT:      { label: "نەهاتوو",         cls: "bg-red-50 text-red-700 border border-red-200" },
  COMPLETED:   { label: "تەواو بووە",      cls: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
  EARLY_LEAVE: { label: "زوو ڕۆیشتووە",   cls: "bg-orange-50 text-orange-700 border border-orange-200" },
  LATE_AND_EARLY_LEAVE: { label: "درەنگ هاتووە - زوو ڕۆیشتووە", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  OVERTIME:    { label: "کاری زیادە",      cls: "bg-violet-50 text-violet-700 border border-violet-200" },
  SCHEDULED:   { label: "چاوەڕێکراو",     cls: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700" },
};

// ─── Sub-components ──────────────────────────────────────────────────────────

/** KPI card with recharts sparkline */
const KpiCard = React.memo(({
  title, value, change, trend, color, sparkKey, loading, onClick,
}: {
  title: string; value: string; change: string;
  trend: "up" | "down" | "neutral"; color: string;
  sparkKey: string; loading: boolean; onClick?: () => void;
}) => {
  const spark = SPARK[sparkKey]?.map((v, i) => ({ i, v })) ?? [];
  return (
    <div
      onClick={onClick}
      className={`bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 flex flex-col gap-3 shadow-sm hover:shadow-md transition-shadow duration-200 ${onClick ? "cursor-pointer" : ""}`}
    >
      <div className="flex items-start justify-between">
        <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{title}</p>
        {trend === "up" ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
            <TrendingUp size={11} /> {change}
          </span>
        ) : trend === "down" ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-500 bg-red-50 px-2 py-0.5 rounded-full">
            <TrendingDown size={11} /> {change}
          </span>
        ) : (
          <span className="text-xs font-semibold text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">{change}</span>
        )}
      </div>
      {loading ? (
        <div className="h-8 bg-gray-100 dark:bg-gray-800 rounded animate-pulse w-16" />
      ) : (
        <p className="text-3xl font-bold text-gray-900 dark:text-gray-100 tracking-tight tabular-nums">{value}</p>
      )}
      {/* Mini sparkline */}
      <div className="h-10 -mx-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={spark} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`sg-${sparkKey}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={color} stopOpacity={0.18} />
                <stop offset="95%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone" dataKey="v"
              stroke={color} fill={`url(#sg-${sparkKey})`}
              strokeWidth={1.5} dot={false} isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});

/** Custom tooltip for the attendance line chart */
const AttendanceTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-md px-3 py-2 text-sm">
      <p className="font-semibold text-gray-700 dark:text-gray-300 mb-1">{label}</p>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
          <span className="text-gray-500 dark:text-gray-400 capitalize">{p.name}:</span>
          <span className="font-semibold text-gray-800 dark:text-gray-200">{p.value}</span>
        </div>
      ))}
    </div>
  );
};

/** Horizontal progress bar row */
const ProgressRow = ({ name, rate, color }: { name: string; rate: number; color: string }) => (
  <div className="flex items-center gap-3">
    <p className="text-sm text-gray-600 dark:text-gray-400 w-28 shrink-0 truncate">{name}</p>
    <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
      <div
        className="h-full rounded-full transition-all duration-700"
        style={{ width: `${rate}%`, background: color }}
      />
    </div>
    <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 w-10 text-right">{rate}%</p>
  </div>
);

// ─── Status badge helper ──────────────────────────────────────────────────────
const StatusBadge = ({ status, notes }: { status: string; notes?: string | null }) => {
  if (typeof notes === 'string' && notes.includes('Auto-checkout applied based on shift schedule')) {
    return (
      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
        بەسمەی کۆتایی نەکردووە
      </span>
    );
  }
  const cfg = STATUS_CONFIG[status] ?? { label: status, cls: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700" };
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
};

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function Dashboard() {
  const navigate   = useNavigate();
  const { t }      = useLanguage();
  const { mode }   = useThemeMode();
  const { user }   = useAuth();
  const { addNotification } = useNotifications();

  const [loading, setLoading]         = useState(true);
  const [dashboardData, setDashboard] = useState<DashboardData>({
    activeStaffCount: 0,
    openShiftsCount: 0,
    expiringLicensesCount: 0,
    pendingLeavesCount: 0,
    roster: [],
    alerts: [],
  });
  const [trends, setTrends] = useState<TrendsData>({ weekly: [], departments: [], deptRates: [] });
  const [pendingSwaps, setPendingSwaps] = useState<any[]>([]);
  const [swapActingId, setSwapActingId] = useState("");

  // Roster table state
  const [activeTab,  setActiveTab]  = useState<"All" | "PRESENT" | "LATE" | "ABSENT">("All");
  const [search,     setSearch]     = useState("");
  const [page,       setPage]       = useState(1);
  const PAGE_SIZE = 8;

  const loadSwaps = useCallback(async () => {
    try {
      const all = await shiftSwapsApi.getAll();
      setPendingSwaps(
        (all || []).filter(
          (s: any) =>
            String(s.targetEmployeeId) === String(user?.id) &&
            s.status === "PENDING_COLLEAGUE"
        )
      );
    } catch { /* silent */ }
  }, [user?.id]);

  useEffect(() => {
    const fetch = async () => {
      try {
        setLoading(true);
        const [stats, trendsRes] = await Promise.all([
          dashboardApi.getStats(),
          dashboardApi.getTrends().catch(() => null),
        ]);
        if (trendsRes) setTrends(trendsRes);
        setDashboard({
          activeStaffCount:      stats.totalActiveEmployees ?? 0,
          openShiftsCount:       stats.todayShiftsCount ?? 0,
          expiringLicensesCount: stats.expiringLicensesCount ?? 0,
          pendingLeavesCount:    stats.pendingLeavesCount ?? 0,
          roster:  stats.roster  || [],
          alerts:  stats.alerts  || [],
        });
      } catch {
        // silent
      } finally {
        setLoading(false);
      }
    };
    fetch();
    loadSwaps();
  }, [loadSwaps]);

  const actSwap = async (id: string, status: string) => {
    setSwapActingId(id);
    try {
      await shiftSwapsApi.updateStatus(id, status);
      if (status === "PENDING_DEPT_HEAD") {
        toast.success("داواکاری گۆڕینەوەی شفت قبووڵکرا و بۆ سەرپەرشتی بەش نێردرا");
        addNotification({ title: "گۆڕینەوەی شفت قبووڵکرا", message: "داواکاری گۆڕینەوەی شفت قبووڵکردیت و بۆ سەرپەرشتی بەش نێردرا.", type: "success", link: "/shift-swaps" });
      } else {
        toast.error("داواکاری گۆڕینەوەی شفت ڕەتکرایەوە");
        addNotification({ title: "گۆڕینەوەی شفت ڕەتکرایەوە", message: "داواکاری گۆڕینەوەی شفت ڕەتکردیتەوە.", type: "error", link: "/shift-swaps" });
      }
      await loadSwaps();
    } catch {
      toast.error("کارپێکردن سەرکەوتوو نەبوو");
    } finally {
      setSwapActingId("");
    }
  };

  // ── KPI definitions ─────────────────────────────────────────────────────────
  const kpis = useMemo(() => [
    {
      title:    t("activeStaff"),
      value:    String(dashboardData.activeStaffCount),
      change:   "+12%",
      trend:    "up"      as const,
      color:    "#6366f1",
      sparkKey: "staff",
      onClick:  () => navigate("/employees"),
    },
    {
      title:    t("openShifts"),
      value:    String(dashboardData.openShiftsCount),
      change:   t("today"),
      trend:    "neutral" as const,
      color:    "#f59e0b",
      sparkKey: "shifts",
      onClick:  () => navigate("/attendance"),
    },
    {
      title:    t("expiringLicenses"),
      value:    String(dashboardData.expiringLicensesCount),
      change:   "Action needed",
      trend:    "down"    as const,
      color:    "#ef4444",
      sparkKey: "compliance",
    },
    {
      title:    t("pendingLeave"),
      value:    String(dashboardData.pendingLeavesCount),
      change:   t("review"),
      trend:    "up"      as const,
      color:    "#10b981",
      sparkKey: "leave",
      onClick:  () => navigate("/leaves"),
    },
  ], [dashboardData, t, navigate]);

  // ── Roster table filtering ───────────────────────────────────────────────────
  const filteredRoster = useMemo(() => {
    return (dashboardData.roster as any[]).filter((row: any) => {
      const tabMatch =
        activeTab === "All" ||
        row.status === activeTab ||
        (activeTab === "PRESENT" && isPresentOnTimeStatus(row.status));
      const name = `${row.employee?.firstName ?? ""} ${row.employee?.lastName ?? ""}`.toLowerCase();
      const dept = (row.employee?.department?.name ?? "").toLowerCase();
      const q    = search.toLowerCase();
      const searchMatch = !q || name.includes(q) || dept.includes(q);
      return tabMatch && searchMatch;
    });
  }, [dashboardData.roster, activeTab, search]);

  const pagedRoster = useMemo(
    () => filteredRoster.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredRoster, page]
  );
  const totalPages = Math.max(1, Math.ceil(filteredRoster.length / PAGE_SIZE));

  const tabCounts = useMemo(() => ({
    All:     dashboardData.roster.length,
    // LATE has its own tab, so it is excluded here to keep the buckets disjoint.
    PRESENT: (dashboardData.roster as any[]).filter((r: any) => isPresentOnTimeStatus(r.status)).length,
    LATE:    (dashboardData.roster as any[]).filter((r: any) => r.status === "LATE").length,
    ABSENT:  (dashboardData.roster as any[]).filter((r: any) => r.status === "ABSENT").length,
  }), [dashboardData.roster]);

  const isDark = mode === "dark";
  const gridLine = isDark ? "#2d3748" : "#f3f4f6";
  const axisColor = isDark ? "#6b7280" : "#9ca3af";

  return (
    <div className="p-4 md:p-6 flex flex-col gap-5 min-h-full">

      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 dark:text-white tracking-tight">
            {t("dashboard")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setLoading(true); Promise.all([
              dashboardApi.getStats(),
              dashboardApi.getTrends().catch(() => null),
            ]).then(([s, tr]) => {
              setDashboard({ activeStaffCount: s.totalActiveEmployees ?? 0, openShiftsCount: s.todayShiftsCount ?? 0, expiringLicensesCount: s.expiringLicensesCount ?? 0, pendingLeavesCount: s.pendingLeavesCount ?? 0, roster: s.roster || [], alerts: s.alerts || [] });
              if (tr) setTrends(tr);
            }).finally(() => setLoading(false)); }}
            className="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-1.5 rounded-lg hover:bg-gray-50 dark:bg-gray-900 transition-colors shadow-sm"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className="flex items-center gap-2 text-sm font-semibold text-white bg-indigo-600 px-4 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm"
          >
            <Download size={14} /> دروستکردنی ڕاپۆرت
          </button>
        </div>
      </div>

      {/* ── KPI Cards ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map(kpi => (
          <KpiCard key={kpi.title} {...kpi} loading={loading} />
        ))}
      </div>

      {/* ── Pending swap alert ─────────────────────────────────────────────── */}
      {pendingSwaps.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-amber-500 flex-shrink-0" />
          <p className="text-sm text-amber-800 font-medium flex-1">
            <span className="font-bold">{pendingSwaps.length}</span> داواکاری گۆڕینەوەی شفت چاوەڕوانی وەڵامت دەکاتەوە.
          </p>
          <button
            onClick={() => navigate("/shift-swaps")}
            className="text-xs font-semibold text-amber-700 border border-amber-300 px-3 py-1 rounded-lg hover:bg-amber-100 transition-colors"
          >
            بینین
          </button>
        </div>
      )}

      {/* ── Main asymmetric grid: left=charts, right=table ────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 xl:items-stretch">

        {/* LEFT — charts column */}
        <div className="xl:col-span-2 flex flex-col gap-4">

          {/* Attendance Line Chart */}
          <div className="bg-white dark:bg-[#1a1d24] rounded-xl border border-gray-200 dark:border-white/[0.07] p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-gray-800 dark:text-white">ڕەوتی ئامادەبوون</h2>
                <p className="text-xs text-gray-400 mt-0.5">ئامادەبوو و نەهاتوو — ٨ هەفتەی ڕابردوو</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-indigo-500 rounded inline-block" /> ئامادەبوو</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-red-400 rounded inline-block" /> نەهاتوو</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 bg-amber-400 rounded inline-block" /> درەنگ</span>
              </div>
            </div>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends.weekly} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridLine} />
                  <XAxis dataKey="week" tick={{ fontSize: 11, fill: axisColor }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: axisColor }} tickLine={false} axisLine={false} />
                  <Tooltip content={<AttendanceTooltip />} />
                  <Line type="monotone" dataKey="present" name="present" stroke="#6366f1" strokeWidth={2} dot={{ r: 3, fill: "#6366f1" }} activeDot={{ r: 5 }} />
                  <Line type="monotone" dataKey="absent"  name="absent"  stroke="#f87171" strokeWidth={2} dot={{ r: 3, fill: "#f87171" }} activeDot={{ r: 5 }} />
                  <Line type="monotone" dataKey="late"    name="late"    stroke="#fbbf24" strokeWidth={2} dot={{ r: 3, fill: "#fbbf24" }} activeDot={{ r: 5 }} strokeDasharray="4 2" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Bottom row: bar chart + progress bars side by side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* Bar chart — Department Headcount */}
            <div className="bg-white dark:bg-[#1a1d24] rounded-xl border border-gray-200 dark:border-white/[0.07] p-5 shadow-sm">
              <h2 className="text-sm font-bold text-gray-800 dark:text-white mb-0.5">ژمارەی کارمەندانی بەشەکان</h2>
              <p className="text-xs text-gray-400 mb-4">کۆی گشتی، ئامادەبوو و مۆڵەتگیر</p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trends.departments} margin={{ top: 0, right: 0, bottom: 0, left: -28 }} barSize={10}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridLine} vertical={false} />
                    <XAxis dataKey="dept" tick={{ fontSize: 11, fill: axisColor }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: axisColor }} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #E5E7EB", boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}
                      cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)" }}
                    />
                    <Bar dataKey="total"   name="Total"   fill={isDark ? "#374151" : "#e5e7eb"} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="present" name="Present" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="leave"   name="On Leave" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Progress bars — Department Attendance Rate */}
            <div className="bg-white dark:bg-[#1a1d24] rounded-xl border border-gray-200 dark:border-white/[0.07] p-5 shadow-sm">
              <h2 className="text-sm font-bold text-gray-800 dark:text-white mb-0.5">ئامادەبوون بەپێی بەش</h2>
              <p className="text-xs text-gray-400 mb-4">ڕێژەی ئامادەبوونی ماوەی ئێستا</p>
              <div className="flex flex-col gap-3.5">
                {trends.deptRates.length === 0 ? (
                  <p className="text-sm text-gray-400">No attendance data yet</p>
                ) : (
                  trends.deptRates.map((d, i) => (
                    <ProgressRow key={d.name} name={d.name} rate={d.rate} color={RATE_COLORS[i % RATE_COLORS.length]} />
                  ))
                )}
              </div>
            </div>

          </div>
        </div>

        {/* RIGHT — Full-height roster table */}
        <div className="xl:col-span-1 bg-white dark:bg-[#1a1d24] rounded-xl border border-gray-200 dark:border-white/[0.07] shadow-sm flex flex-col">

          {/* Table header */}
          <div className="px-4 pt-4 pb-3 border-b border-gray-100 dark:border-white/[0.06]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-gray-800 dark:text-white">{t('todaysRoster')}</h2>
              <span className="text-xs font-medium text-gray-400">{filteredRoster.length} کارمەند</span>
            </div>
            {/* Search */}
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="گەڕان بۆ ناو یان بەش..."
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 dark:border-white/[0.07] rounded-lg bg-gray-50 dark:bg-white/[0.04] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition"
              />
            </div>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-gray-100 dark:border-white/[0.06] px-2">
            {(["All", "PRESENT", "LATE", "ABSENT"] as const).map(tab => {
              const TAB_LABELS: Record<string, string> = { All: "هەموو", PRESENT: "ئامادەبوو", LATE: "درەنگ", ABSENT: "نەهاتوو" };
              return (
              <button
                key={tab}
                onClick={() => { setActiveTab(tab); setPage(1); }}
                className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  activeTab === tab
                    ? "border-indigo-500 text-indigo-600 dark:text-indigo-400"
                    : "border-transparent text-gray-400 hover:text-gray-600 dark:text-gray-400 dark:hover:text-gray-300"
                }`}
              >
                {TAB_LABELS[tab]}
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  activeTab === tab ? "bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-400" : "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:bg-white/[0.06]"
                }`}>
                  {tabCounts[tab]}
                </span>
              </button>
            );})}

          </div>

          {/* Table body */}
          <div className="flex-1 overflow-y-auto divide-y divide-gray-50 dark:divide-white/[0.04]">
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 animate-pulse flex-shrink-0" />
                  <div className="flex-1">
                    <div className="h-3 bg-gray-100 dark:bg-gray-800 rounded w-24 animate-pulse mb-1" />
                    <div className="h-2.5 bg-gray-100 dark:bg-gray-800 rounded w-16 animate-pulse" />
                  </div>
                  <div className="h-5 bg-gray-100 dark:bg-gray-800 rounded-full w-16 animate-pulse" />
                </div>
              ))
            ) : pagedRoster.length === 0 ? (
              <div className="py-16 text-center">
                <p className="text-sm text-gray-400">{t('noRecordsFound')}</p>
              </div>
            ) : pagedRoster.map((row: any, idx: number) => (
              <div
                key={row.id ?? idx}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 dark:bg-gray-900 dark:hover:bg-white/[0.02] transition-colors"
              >
                <Avatar
                  src={row.employee?.avatar}
                  sx={{ width: 32, height: 32, fontSize: "0.75rem" }}
                >
                  {row.employee?.firstName?.[0]}
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-800 dark:text-white truncate leading-tight">
                    {row.employee?.firstName} {row.employee?.lastName}
                  </p>
                  <p className="text-xs text-gray-400 truncate">
                    {row.employee?.department?.name || row.employee?.jobTitle || "—"}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-0.5">
                  <StatusBadge status={row.status} notes={row.notes} />
                  {row.checkIn && (
                    <span className="text-[10px] text-gray-400 tabular-nums">
                      {new Date(row.checkIn).toLocaleTimeString("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-gray-100 dark:border-white/[0.06] flex items-center justify-between">
            <span className="text-xs text-gray-400">
              {Math.min((page - 1) * PAGE_SIZE + 1, filteredRoster.length)}–{Math.min(page * PAGE_SIZE, filteredRoster.length)} of {filteredRoster.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs font-semibold text-gray-600 dark:text-gray-400 px-1">{page}/{totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* ── Shift swap requests (if any) ──────────────────────────────────── */}
      {pendingSwaps.length > 0 && (
        <div className="bg-white dark:bg-[#1a1d24] rounded-xl border border-gray-200 dark:border-white/[0.07] shadow-sm p-5">
          <h2 className="text-sm font-bold text-gray-800 dark:text-white mb-3">داواکاریەکانی گۆڕینەوەی شفتی چاوەڕوانکراو</h2>
          <div className="divide-y divide-gray-100 dark:divide-white/[0.05]">
            {pendingSwaps.map((swap: any) => (
              <div key={swap.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Avatar src={swap.requestingEmployee?.avatar} sx={{ width: 36, height: 36, fontSize: "0.8rem" }}>
                  {swap.requestingEmployee?.firstName?.[0]}
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-800 dark:text-white">
                    {swap.requestingEmployee?.firstName} {swap.requestingEmployee?.lastName}
                  </p>
                  <p className="text-xs text-gray-400">داواکاری گۆڕینەوەی شفت · {new Date(swap.createdAt).toLocaleDateString()}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => actSwap(swap.id, "PENDING_DEPT_HEAD")}
                    disabled={swapActingId === swap.id}
                    className="text-xs font-semibold text-white bg-indigo-600 px-3 py-1 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                  >
                    قبووڵکردن
                  </button>
                  <button
                    onClick={() => actSwap(swap.id, "REJECTED")}
                    disabled={swapActingId === swap.id}
                    className="text-xs font-semibold text-red-600 border border-red-200 px-3 py-1 rounded-lg hover:bg-red-50 disabled:opacity-50 transition-colors"
                  >
                    ڕەتکردنەوە
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}

const RATE_COLORS = ["#6366f1", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6"];
