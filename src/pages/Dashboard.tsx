import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  Box,
  Grid,
  Typography,
  Card,
  CardContent,
  Button,
  Avatar,
  Chip,
  LinearProgress,
  IconButton,
  Paper,
  CircularProgress,
  Skeleton,
  FormControl,
  Select,
  MenuItem,
  InputLabel,
} from "@mui/material";
import {
  Users,
  CalendarClock,
  AlertTriangle,
  UserPlus,
  TrendingUp,
  TrendingDown,
  Plus,
  ArrowLeftRight,
  CheckCircle2,
  XCircle,
  BellRing,
} from "lucide-react";
import { motion, useMotionValue, useSpring } from "motion/react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../contexts/LanguageContext";
import { useThemeMode } from "../contexts/ThemeContext";
import { useAuth } from "../contexts/AuthContext";
import { dashboardApi, shiftSwapsApi } from "../services/api";
import { toast } from "sonner";
import { useNotifications } from "../contexts/NotificationContext";

const containerVariants: any = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
    },
  },
};

const itemVariants: any = {
  hidden: { opacity: 0, y: 20 },
  show: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 300, damping: 24 },
  },
};

// Magnetic Button Component
const MagneticButton = React.memo(({
  children,
  onClick,
  variant = "contained",
  startIcon,
  sx,
  fullWidth,
}: any) => {
  const ref = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const springConfig = { damping: 15, stiffness: 150, mass: 0.1 };
  const springX = useSpring(x, springConfig);
  const springY = useSpring(y, springConfig);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    x.set((e.clientX - centerX) * 0.2);
    y.set((e.clientY - centerY) * 0.2);
  };

  const handleMouseLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        x: springX,
        y: springY,
        display: fullWidth ? "block" : "inline-block",
        width: fullWidth ? "100%" : "auto",
      }}
      whileTap={{ scale: 0.95 }}
    >

      <Button
        variant={variant}
        startIcon={startIcon}
        onClick={onClick}
        fullWidth={fullWidth}
        sx={{
          ...sx,
          position: "relative",
          overflow: "hidden",
          "&::before":
            variant === "contained"
              ? {
                  content: '""',
                  position: "absolute",
                  top: 0,
                  left: "-100%",
                  width: "200%",
                  height: "100%",
                  background:
                    "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.2), rgba(255,255,255,0))",
                  transition: "all 0.5s ease",
                }
              : {},
          "&:hover::before":
            variant === "contained"
              ? {
                  left: "100%",
                }
              : {},
        }}
      >
        {children}
      </Button>
    </motion.div>
  );
});

// Animated Icon Component
const AnimatedIcon = React.memo(({ icon: Icon, color, delay = 0 }: any) => {
  return (
    <motion.div
      initial={{ scale: 0.85, opacity: 0.7 }}
      animate={{ scale: 1.15, opacity: 1 }}
      transition={{
        repeat: Infinity,
        repeatType: "reverse",
        duration: 1.5,
        delay,
        ease: "easeInOut",
      }}
      style={{ color, display: "flex" }}
    >
      <Icon size={24} />
    </motion.div>
  );
});

// ── Roster attendance status → styled Kurdish badge config ──────────────────
const ROSTER_STATUS_MAP: Record<string, { label: string; bg: string; color: string; border: string; pulse?: boolean }> = {
  SCHEDULED:   { label: 'چاوەڕێکراو',    bg: 'rgba(203,213,225,0.35)', color: '#475569',  border: 'rgba(148,163,184,0.5)' },
  EARLY:       { label: 'زوو هاتووە',     bg: 'rgba(220,252,231,0.7)', color: '#059669',  border: 'rgba(134,239,172,0.6)', pulse: true },
  ON_TIME:     { label: 'لە دەوامە',      bg: '#10b98120',             color: '#10b981',  border: '#10b98140',             pulse: true },
  PRESENT:     { label: 'لە دەوامە',      bg: '#10b98120',             color: '#10b981',  border: '#10b98140',             pulse: true },
  LATE:        { label: 'درەنگ',          bg: '#f59e0b20',             color: '#d97706',  border: '#f59e0b40' },
  ABSENT:      { label: 'نەهاتووە',       bg: 'rgba(254,226,226,0.7)', color: '#dc2626',  border: 'rgba(252,165,165,0.6)' },
  COMPLETED:   { label: 'تەواو بووە',     bg: 'rgba(220,252,231,0.7)', color: '#059669',  border: 'rgba(134,239,172,0.6)' },
  EARLY_LEAVE: { label: 'زوو ڕۆیشتووە',  bg: '#f59e0b18',             color: '#b45309',  border: '#f59e0b38' },
};

// Roster Row Component
const RosterRow = React.memo(({ row, mode, t }: any) => {
  return (
    <Box
      sx={{
        display: "flex",
        p: 2,
        alignItems: "center",
        borderBottom: "1px solid",
        borderColor: "divider",
        transition: "background-color 0.2s",
        fontFamily: '"Inter", sans-serif',
        "&:hover": {
          bgcolor:
            mode === "light" ? "rgba(0,0,0,0.02)" : "rgba(255,255,255,0.02)",
        },
        "&:last-child": { borderBottom: "none" },
      }}
    >
      <Box sx={{ flex: 2, display: "flex", alignItems: "center", gap: 2 }}>
        <Avatar src={row.employee?.avatar || ""} sx={{ width: 40, height: 40 }}>
          {!row.employee?.avatar && row.employee?.firstName?.charAt(0)}
        </Avatar>
        <Box>
          <Typography
            variant="body2"
            sx={{ fontWeight: 600, fontFamily: '"Inter", sans-serif' }}
          >
            {row.employee?.firstName} {row.employee?.lastName}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontFamily: '"Inter", sans-serif' }}
          >
            {row.employee?.jobTitle || t("staff")}
          </Typography>
        </Box>
      </Box>
      <Box sx={{ flex: 1 }}>
        <Typography variant="body2" sx={{ fontFamily: '"Inter", sans-serif' }}>
          {row.employee?.department?.name || t("general")}
        </Typography>
      </Box>
      <Box sx={{ flex: 1 }}>
        <Typography
          variant="body2"
          sx={{ fontFamily: '"Inter", sans-serif', fontWeight: 500 }}
          component="span"
        >
          <div dir="ltr" style={{ display: 'inline-block', direction: 'ltr', unicodeBidi: 'plaintext', textAlign: 'left' }} className="font-mono font-bold">
            {row.startTime} - {row.endTime}
          </div>
        </Typography>
      </Box>
      <Box sx={{ flex: 1 }}>
        {(() => {
          const cfg = ROSTER_STATUS_MAP[row.status];
          if (!cfg) {
            // Unknown status → neutral gray fallback
            return (
              <Chip
                label={row.status ?? '—'}
                size="small"
                sx={{
                  bgcolor: 'rgba(148,163,184,0.2)',
                  color: 'text.secondary',
                  fontWeight: 600,
                  fontSize: '0.72rem',
                  border: '1px solid rgba(148,163,184,0.4)',
                }}
              />
            );
          }
          return (
            <Chip
              label={cfg.label}
              size="small"
              sx={{
                bgcolor: cfg.bg,
                color: cfg.color,
                fontWeight: 700,
                fontSize: '0.72rem',
                fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                border: `1px solid ${cfg.border}`,
                animation: cfg.pulse ? 'heartbeat 1.5s infinite ease-in-out' : 'none',
              }}
            />
          );
        })()}
      </Box>
    </Box>
  );
});

export default function Dashboard() {
  const { t }    = useLanguage();
  const { mode } = useThemeMode();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addNotification } = useNotifications();

  const hasAttendance = true;
  const hasCompliance = true;
  const hasLeave      = true;

  // Real Data States
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState({
    activeStaffCount: 0,
    openShiftsCount: 0,
    expiringLicensesCount: 0,
    pendingLeavesCount: 0,
    roster: [],
    alerts: [],
  });

  // Pending shift swap requests targeting this user
  const [pendingSwaps, setPendingSwaps]   = useState<any[]>([]);
  const [swapActingId, setSwapActingId]   = useState('');

  // Roster filter state
  const [rosterDeptFilter, setRosterDeptFilter] = useState('All');
  const [rosterStatusFilter, setRosterStatusFilter] = useState('All');

  const loadSwaps = useCallback(async () => {
    try {
      const all = await shiftSwapsApi.getAll();
      setPendingSwaps(
        (all || []).filter(
          (s: any) =>
            String(s.targetEmployeeId) === String(user?.id) &&
            s.status === 'PENDING_COLLEAGUE'
        )
      );
    } catch { /* silent */ }
  }, [user?.id]);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setLoading(true);
        const stats = await dashboardApi.getStats();
        console.log("Dashboard Stats Data:", stats);

        setDashboardData({
          activeStaffCount: stats.totalActiveEmployees ?? "ERROR",
          openShiftsCount: stats.todayShiftsCount ?? "ERROR",
          expiringLicensesCount: stats.expiringLicensesCount ?? "ERROR",
          pendingLeavesCount: stats.pendingLeavesCount ?? "ERROR",
          roster: stats.roster || [],
          alerts: stats.alerts?.length > 0 ? stats.alerts : [],
        });
      } catch (error) {
        console.error("Failed to load dashboard data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
    loadSwaps();
  }, [loadSwaps]);

  const actSwap = async (id: string, status: string) => {
    setSwapActingId(id);
    try {
      await shiftSwapsApi.updateStatus(id, status);
      if (status === 'PENDING_DEPT_HEAD') {
        toast.success('داواکاری قبووڵکرا و بۆ سەرۆک بەش نێردراوە');
        addNotification({
          title: 'گۆڕینەوەی شفت قبووڵکرا',
          message: 'داواکاری گۆڕینەوەی شفت قبووڵکردیت و بۆ سەرپەرشتی بەش نێردراوە.',
          type: 'success',
          link: '/shift-swaps',
        });
      } else {
        toast.error('داواکاری ڕەتکرایەوە');
        addNotification({
          title: 'گۆڕینەوەی شفت ڕەتکرایەوە',
          message: 'داواکاری گۆڕینەوەی شفت ڕەتکردیتەوە.',
          type: 'error',
          link: '/shift-swaps',
        });
      }
      await loadSwaps();
    } catch {
      toast.error('کارپێکردن سەرکەوتوو نەبوو');
    } finally {
      setSwapActingId('');
    }
  };

  const stats = useMemo(() => [
    {
      title: t("activeStaff"),
      value: dashboardData.activeStaffCount.toString(),
      change: `+${t("activeLabel")}`,
      trend: "up",
      icon: Users,
      color: "#6366f1",
      progress: 75,
      featureKey: null,
    },
    {
      title: t("openShifts"),
      value: dashboardData.openShiftsCount.toString(),
      change: t("today"),
      trend: "neutral",
      icon: CalendarClock,
      color: "#f59e0b",
      progress: 25,
      featureKey: 'attendance',
    },
    {
      title: t("expiringLicenses"),
      value: dashboardData.expiringLicensesCount.toString(),
      change: t("action"),
      trend: "down",
      icon: AlertTriangle,
      color: "#ef4444",
      progress: 50,
      featureKey: 'compliance',
    },
    {
      title: t("pendingLeave"),
      value: dashboardData.pendingLeavesCount.toString(),
      change: t("review"),
      trend: "up",
      icon: UserPlus,
      color: "#10b981",
      progress: 65,
      featureKey: 'leave',
    },
  ], [dashboardData, t]);

  // Derive unique departments and statuses from the roster data
  const rosterDepts = useMemo(() => {
    const depts = new Set<string>();
    (dashboardData.roster as any[]).forEach((row: any) => {
      const dept = row.employee?.department?.name;
      if (dept) depts.add(dept);
    });
    return Array.from(depts);
  }, [dashboardData.roster]);

  const rosterStatuses = useMemo(() => {
    const statuses = new Set<string>();
    (dashboardData.roster as any[]).forEach((row: any) => {
      if (row.status) statuses.add(row.status);
    });
    return Array.from(statuses);
  }, [dashboardData.roster]);

  const filteredRoster = useMemo(() => {
    return (dashboardData.roster as any[]).filter((row: any) => {
      const deptMatch = rosterDeptFilter === 'All' || row.employee?.department?.name === rosterDeptFilter;
      const statusMatch = rosterStatusFilter === 'All' || row.status === rosterStatusFilter;
      return deptMatch && statusMatch;
    });
  }, [dashboardData.roster, rosterDeptFilter, rosterStatusFilter]);

  return (
    <Box
      sx={{
        p: { xs: 2, md: 4 },
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <Card
          sx={{
            position: "relative",
            overflow: "hidden",
            background:
              mode === "light"
                ? "linear-gradient(135deg, rgba(255, 255, 255, 0.8) 0%, rgba(255, 255, 255, 0.4) 100%)"
                : "linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.4) 100%)",
            backdropFilter: "blur(20px)",
            border: "1px solid",
            borderColor:
              mode === "light"
                ? "rgba(255, 255, 255, 0.5)"
                : "rgba(255, 255, 255, 0.1)",
            boxShadow:
              mode === "light"
                ? "0 8px 32px rgba(0, 0, 0, 0.05)"
                : "0 8px 32px rgba(0, 0, 0, 0.3)",
          }}
        >
          <Box
            sx={{
              position: "absolute",
              top: "-50%",
              right: "-10%",
              width: "60%",
              height: "200%",
              background:
                mode === "light"
                  ? "radial-gradient(ellipse at center, rgba(99, 102, 241, 0.25) 0%, transparent 70%)"
                  : "radial-gradient(ellipse at center, rgba(99, 102, 241, 0.3) 0%, transparent 70%)",
              filter: "blur(40px)",
              transform: "rotate(-15deg)",
              pointerEvents: "none",
            }}
          />
          <CardContent
            sx={{ p: { xs: 3, md: 5 }, position: "relative", zIndex: 1 }}
          >
            <Grid
              container
              alignItems="center"
              justifyContent="space-between"
              spacing={4}
            >
              <Grid size={{ xs: 12, md: 8 }}>
                <Typography
                  variant="h1"
                  sx={{
                    mb: 2,
                    fontSize: { xs: "2rem", md: "2.5rem" },
                    color: "text.primary",
                    fontWeight: 800,
                  }}
                >
                  {t("welcome")}
                </Typography>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ fontSize: "1.1rem", maxWidth: 600, lineHeight: 1.6 }}
                >
                  {hasCompliance || hasAttendance ? (
                    <>
                      {t("youHave")}{" "}
                      {hasCompliance && (
                        <Box component="span" sx={{ fontWeight: 600, color: "#f59e0b" }}>
                          {dashboardData.expiringLicensesCount}{" "}{t("complianceAlerts")}
                        </Box>
                      )}
                      {hasCompliance && hasAttendance && <>{" "}{t("and")}{" "}</>}
                      {hasAttendance && (
                        <Box component="span" sx={{ fontWeight: 600, color: "#6366f1" }}>
                          {dashboardData.openShiftsCount} {t("openShiftsMsg")}
                        </Box>
                      )}
                      {" "}{t("today")}.
                    </>
                  ) : (
                    t("welcome")
                  )}
                </Typography>
              </Grid>
              <Grid
                size={{ xs: 12, md: 4 }}
                sx={{ textAlign: { xs: "left", md: "right" } }}
              >
                <MagneticButton
                  variant="contained"
                  startIcon={<Plus size={18} />}
                  onClick={() => navigate('/roster')}
                  sx={{ px: 4, py: 1.5, width: { xs: "100%", md: "auto" } }}
                >
                  {t("addNewShift")}
                </MagneticButton>
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      </motion.div>

      {/* ── Shift-swap action-required cards ───────────────────────────── */}
      {pendingSwaps.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {pendingSwaps.map((swap) => {
              const isActing = swapActingId === swap.id;
              const name     = swap.requester
                ? `${swap.requester.firstName} ${swap.requester.lastName}`
                : '—';
              return (
                <Box
                  key={swap.id}
                  dir="rtl"
                  sx={{
                    display: 'flex',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    flexDirection: { xs: 'column', sm: 'row' },
                    justifyContent: 'space-between',
                    gap: 2,
                    px: { xs: 2.5, sm: 3 },
                    py: 2,
                    borderRadius: '16px',
                    bgcolor: mode === 'dark' ? '#1E1B14' : '#FFFBEB',
                    border: `1.5px solid`,
                    borderColor: mode === 'dark' ? 'rgba(245,158,11,0.35)' : '#FDE68A',
                    borderRight: '4px solid #F59E0B',
                    boxShadow: mode === 'dark'
                      ? '0 4px 24px rgba(245,158,11,0.12)'
                      : '0 4px 20px rgba(245,158,11,0.1)',
                  }}
                >
                  {/* Left: icon + message */}
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Box sx={{
                      width: 42, height: 42, borderRadius: '12px', flexShrink: 0,
                      background: 'linear-gradient(135deg, #F59E0B, #D97706)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 4px 14px rgba(245,158,11,0.4)',
                    }}>
                      <BellRing size={19} color="#fff" strokeWidth={2.2} />
                    </Box>
                    <Box>
                      <Typography sx={{
                        fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.06em',
                        color: '#D97706', mb: 0.3, textTransform: 'uppercase',
                        fontFamily: '"Inter", sans-serif',
                      }}>
                        ئەقڵاری کردنەوە پێویستە
                      </Typography>
                      <Typography sx={{
                        fontSize: '0.9rem', fontWeight: 700,
                        color: mode === 'dark' ? '#FDE68A' : '#92400E',
                        fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                      }}>
                        <Box component="span" sx={{ color: mode === 'dark' ? '#FBBF24' : '#B45309', fontWeight: 900 }}>
                          {name}
                        </Box>
                        {' '}داوای گۆڕینەوەی شفتی لێ کردوویت
                      </Typography>
                    </Box>
                  </Box>

                  {/* Right: action buttons */}
                  <Box sx={{
                    display: 'flex',
                    gap: 1,
                    flexShrink: 0,
                    flexWrap: 'wrap',
                    width: { xs: '100%', sm: 'auto' },
                  }}>
                    <Button
                      variant="contained"
                      disableElevation
                      disabled={isActing}
                      onClick={() => actSwap(swap.id, 'PENDING_DEPT_HEAD')}
                      startIcon={isActing ? <CircularProgress size={13} sx={{ color: '#fff' }} /> : <CheckCircle2 size={15} />}
                      sx={{
                        flex: { xs: 1, sm: 'none' },
                        borderRadius: '10px', textTransform: 'none',
                        fontWeight: 700, fontSize: '0.82rem',
                        px: 2, py: 1,
                        background: 'linear-gradient(135deg, #059669, #10B981)',
                        boxShadow: '0 4px 12px rgba(16,185,129,0.35)',
                        fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                        '&:hover': { boxShadow: '0 6px 18px rgba(16,185,129,0.45)', transform: 'translateY(-1px)' },
                        transition: 'all 0.2s ease',
                      }}
                    >
                      ✅ قبووڵکردن
                    </Button>
                    <Button
                      variant="outlined"
                      disabled={isActing}
                      onClick={() => actSwap(swap.id, 'REJECTED')}
                      startIcon={<XCircle size={15} />}
                      sx={{
                        flex: { xs: 1, sm: 'none' },
                        borderRadius: '10px', textTransform: 'none',
                        fontWeight: 700, fontSize: '0.82rem',
                        px: 2, py: 1,
                        color: '#DC2626',
                        borderColor: 'rgba(220,38,38,0.35)',
                        bgcolor: mode === 'dark' ? 'rgba(220,38,38,0.08)' : 'rgba(220,38,38,0.05)',
                        fontFamily: '"Vazirmatn", "Noto Sans Arabic", sans-serif',
                        '&:hover': {
                          bgcolor: 'rgba(220,38,38,0.12)',
                          borderColor: '#DC2626',
                          transform: 'translateY(-1px)',
                        },
                        transition: 'all 0.2s ease',
                      }}
                    >
                      ❌ ڕەتکردنەوە
                    </Button>
                  </Box>
                </Box>
              );
            })}
          </Box>
        </motion.div>
      )}

      <motion.div variants={containerVariants} initial="hidden" animate="show">
        <Grid container spacing={3}>
          {stats.map((stat, index) => (
            <Grid size={{ xs: 12, sm: 6, lg: 3 }} key={stat.title}>
              <motion.div variants={itemVariants} style={{ height: "100%" }}>
                <Paper
                  elevation={0}
                  sx={{
                    height: "100%",
                    border: "1px solid",
                    borderColor:
                      mode === "light"
                        ? "rgba(0,0,0,0.08)"
                        : "rgba(255,255,255,0.08)",
                    borderRadius: 4,
                    transition: "all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1)",
                    "&:hover": {
                      transform: "translateY(-6px)",
                      boxShadow:
                        mode === "light"
                          ? "0 20px 40px rgba(0,0,0,0.08)"
                          : "0 20px 40px rgba(0,0,0,0.4)",
                      borderColor: `${stat.color}40`,
                    },
                  }}
                >
                  <Box sx={{ p: 3 }}>
                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        mb: 3,
                      }}
                    >
                      <Box
                        sx={{
                          p: 1.5,
                          bgcolor:
                            mode === "light"
                              ? `${stat.color}15`
                              : `${stat.color}25`,
                          borderRadius: 3,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          border: `1px solid ${stat.color}30`,
                        }}
                      >
                        <AnimatedIcon
                          icon={stat.icon}
                          color={stat.color}
                          delay={index * 0.2}
                        />
                      </Box>
                      <Chip
                        label={stat.change}
                        size="small"
                        icon={
                          stat.trend === "up" ? (
                            <TrendingUp size={14} />
                          ) : stat.trend === "down" ? (
                            <TrendingDown size={14} />
                          ) : undefined
                        }
                        sx={{
                          fontWeight: 600,
                          bgcolor:
                            stat.trend === "up"
                              ? "#10b98120"
                              : stat.trend === "down"
                                ? "#ef444420"
                                : "rgba(148, 163, 184, 0.2)",
                          color:
                            stat.trend === "up"
                              ? "#10b981"
                              : stat.trend === "down"
                                ? "#ef4444"
                                : "text.secondary",
                          "& .MuiChip-icon": { color: "inherit" },
                          border: "none",
                          borderRadius: 2,
                        }}
                      />
                    </Box>
                    <Typography
                      variant="h2"
                      sx={{ mb: 1, color: "text.primary", fontSize: "2rem" }}
                    >
                      {loading ? <Skeleton width={60} /> : stat.value}
                    </Typography>
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ fontWeight: 500 }}
                    >
                      {stat.title}
                    </Typography>
                    <Box sx={{ mt: 3 }}>
                      <LinearProgress
                        variant="determinate"
                        value={stat.progress}
                        sx={{
                          height: 6,
                          borderRadius: 3,
                          bgcolor:
                            mode === "light"
                              ? "rgba(0,0,0,0.05)"
                              : "rgba(255,255,255,0.05)",
                          "& .MuiLinearProgress-bar": {
                            bgcolor: stat.color,
                            borderRadius: 3,
                            backgroundImage: `linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent)`,
                            backgroundSize: "200% 100%",
                            animation: "shimmer 2s infinite linear",
                          },
                        }}
                      />
                    </Box>
                  </Box>
                </Paper>
              </motion.div>
            </Grid>
          ))}
        </Grid>
      </motion.div>

      {(hasAttendance || hasCompliance) && (
      <Grid container spacing={4}>
        {hasAttendance && (
        <Grid size={{ xs: 12, xl: hasCompliance ? 8 : 12 }}>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
            style={{ height: "100%" }}
          >
            <Box sx={{ mb: 3, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2 }}>
              <Typography variant="h4">{t("currentRoster")}</Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                <FormControl size="small" sx={{ minWidth: 130 }}>
                  <InputLabel>{t("department")}</InputLabel>
                  <Select
                    value={rosterDeptFilter}
                    label={t("department")}
                    onChange={e => setRosterDeptFilter(e.target.value)}
                  >
                    <MenuItem value="All">{t("allDepartments")}</MenuItem>
                    {rosterDepts.map(d => (
                      <MenuItem key={d} value={d}>{d}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <FormControl size="small" sx={{ minWidth: 130 }}>
                  <InputLabel>{t("status")}</InputLabel>
                  <Select
                    value={rosterStatusFilter}
                    label={t("status")}
                    onChange={e => setRosterStatusFilter(e.target.value)}
                  >
                    <MenuItem value="All">{t("allStatuses")}</MenuItem>
                    {rosterStatuses.map(s => (
                      <MenuItem key={s} value={s}>{s}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <MagneticButton variant="outlined" sx={{ fontWeight: 500 }} onClick={() => navigate('/attendance')}>
                  {t("viewAll")}
                </MagneticButton>
              </Box>
            </Box>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="show"
            >
              <Box sx={{ overflowX: 'auto' }}>
              <Paper
                variant="outlined"
                sx={{
                  borderRadius: 3,
                  overflow: "hidden",
                  minWidth: 520,
                  borderColor:
                    mode === "light"
                      ? "rgba(0,0,0,0.1)"
                      : "rgba(255,255,255,0.1)",
                  fontFamily: '"Inter", sans-serif',
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    p: 2,
                    borderBottom: "1px solid",
                    borderColor: "divider",
                    bgcolor:
                      mode === "light"
                        ? "rgba(0,0,0,0.02)"
                        : "rgba(255,255,255,0.02)",
                  }}
                >
                  <Typography
                    variant="caption"
                    sx={{
                      flex: 2,
                      fontWeight: 600,
                      color: "text.secondary",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {t("employeeCol")}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      flex: 1,
                      fontWeight: 600,
                      color: "text.secondary",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {t("department").toUpperCase()}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      flex: 1,
                      fontWeight: 600,
                      color: "text.secondary",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {t("time").toUpperCase()}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      flex: 1,
                      fontWeight: 600,
                      color: "text.secondary",
                      letterSpacing: "0.05em",
                    }}
                  >
                    {t("statusCol").toUpperCase()}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", flexDirection: "column" }}>
                  {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <Box key={i} sx={{ display: "flex", p: 2, borderBottom: "1px solid", borderColor: "divider", gap: 2 }}>
                        <Box sx={{ flex: 2 }}><Skeleton variant="text" width="80%" /></Box>
                        <Box sx={{ flex: 1 }}><Skeleton variant="text" width="60%" /></Box>
                        <Box sx={{ flex: 1 }}><Skeleton variant="text" width="50%" /></Box>
                        <Box sx={{ flex: 1 }}><Skeleton variant="rounded" width={70} height={22} /></Box>
                      </Box>
                    ))
                  ) : filteredRoster.length > 0 ? (
                    filteredRoster.map((row: any) => (
                      <motion.div key={row.id} variants={itemVariants}>
                        <RosterRow row={row} mode={mode} t={t} />
                      </motion.div>
                    ))
                  ) : (
                    <Box sx={{ p: 4, textAlign: "center" }}>
                      <Typography color="text.secondary">
                        {dashboardData.roster.length > 0
                          ? t('noResultsFound') || 'No matching shifts for selected filters.'
                          : 'No active shifts found for today.'}
                      </Typography>
                    </Box>
                  )}
                </Box>
              </Paper>
              </Box>
            </motion.div>
          </motion.div>
        </Grid>
        )}

        {hasCompliance && (
        <Grid size={{ xs: 12, xl: hasAttendance ? 4 : 12 }}>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{ height: "100%" }}
          >
            <Box
              sx={{
                mb: 3,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                <Typography variant="h4">{t("complianceAlerts")}</Typography>
                <Chip
                  label={`${dashboardData.alerts.length} ${t("new")}`}
                  size="small"
                  sx={{
                    height: 24,
                    fontSize: "0.7rem",
                    fontWeight: 600,
                    bgcolor: "#ef444420",
                    color: "#ef4444",
                    border: "1px solid #ef444440",
                  }}
                />
              </Box>
            </Box>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="show"
              style={{ display: "flex", flexDirection: "column", gap: "12px" }}
            >
              {dashboardData.alerts.map((alert: any, index: number) => (
                <motion.div key={index} variants={itemVariants}>
                  <Card
                    sx={{
                      p: 2.5,
                      borderRadius: 4,
                      bgcolor:
                        alert.typeCode === "error"
                          ? mode === "light"
                            ? "rgba(239, 68, 68, 0.05)"
                            : "rgba(239, 68, 68, 0.1)"
                          : mode === "light"
                            ? "rgba(245, 158, 11, 0.05)"
                            : "rgba(245, 158, 11, 0.1)",
                      border: "1px solid",
                      borderColor:
                        alert.typeCode === "error"
                          ? "rgba(239, 68, 68, 0.2)"
                          : "rgba(245, 158, 11, 0.2)",
                      display: "flex",
                      gap: 2,
                      transition: "all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1)",
                      cursor: "pointer",
                      "&:hover": {
                        transform: "translateY(-2px)",
                        boxShadow:
                          mode === "light"
                            ? "0 12px 24px rgba(0,0,0,0.05)"
                            : "0 12px 24px rgba(0,0,0,0.2)",
                        bgcolor:
                          alert.typeCode === "error"
                            ? mode === "light"
                              ? "rgba(239, 68, 68, 0.1)"
                              : "rgba(239, 68, 68, 0.15)"
                            : mode === "light"
                              ? "rgba(245, 158, 11, 0.1)"
                              : "rgba(245, 158, 11, 0.15)",
                      },
                    }}
                  >
                    <Avatar src={alert.avatar} sx={{ width: 40, height: 40 }} />
                    <Box sx={{ flex: 1 }}>
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          mb: 0.5,
                        }}
                      >
                        <Box>
                          <Typography
                            variant="subtitle2"
                            sx={{ color: "text.primary", fontWeight: 600 }}
                          >
                            {alert.name}
                          </Typography>
                          {alert.jobTitle && (
                            <Typography variant="caption" color="text.secondary">
                              {alert.jobTitle}{alert.department ? ` · ${alert.department}` : ''}
                            </Typography>
                          )}
                        </Box>
                        <Chip
                          label={`${alert.daysLeft ?? '?'}d left`}
                          size="small"
                          sx={{
                            height: 22,
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            bgcolor: alert.typeCode === "error" ? "#ef444420" : "#f59e0b20",
                            color: alert.typeCode === "error" ? "#ef4444" : "#f59e0b",
                            border: `1px solid ${alert.typeCode === "error" ? "#ef444440" : "#f59e0b40"}`,
                            ml: 1,
                            flexShrink: 0,
                          }}
                        />
                      </Box>
                      <Typography
                        variant="body2"
                        sx={{
                          display: "block",
                          mb: 1.5,
                          mt: 0.5,
                          color: "text.secondary",
                        }}
                      >
                        {alert.message}
                      </Typography>
                      <MagneticButton
                        variant="text"
                        sx={{
                          p: 0,
                          minWidth: "auto",
                          fontSize: "0.8rem",
                          color:
                            alert.typeCode === "error" ? "#ef4444" : "#f59e0b",
                          "&:hover": {
                            bgcolor: "transparent",
                            textDecoration: "underline",
                          },
                        }}
                      >
                        {t("sendReminder")}
                      </MagneticButton>
                    </Box>
                  </Card>
                </motion.div>
              ))}
              <motion.div variants={itemVariants}>
                <MagneticButton
                  fullWidth
                  variant="outlined"
                  sx={{ mt: 1, color: "text.secondary", borderStyle: "dashed" }}
                >
                  {t("viewAll")}
                </MagneticButton>
              </motion.div>
            </motion.div>
          </motion.div>
        </Grid>
        )}
      </Grid>
      )}

      <style>{`
        @keyframes shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        @keyframes heartbeat {
          0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4); }
          50% { transform: scale(1.05); box-shadow: 0 0 0 4px rgba(16, 185, 129, 0); }
          100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }
      `}</style>
    </Box>
  );
}
