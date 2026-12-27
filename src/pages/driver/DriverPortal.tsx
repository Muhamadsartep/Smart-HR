import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import {
  Bus,
  MapPin,
  Users,
  User,
  Play,
  Square,
  Phone,
  LogOut,
  Sun,
  Moon,
  Radio,
  Wifi,
  WifiOff,
  LocateFixed,
  Smartphone,
  ShieldAlert,
  UserCheck,
  UserX,
  ArrowDownToLine,
  Clock,
  RefreshCw,
  Crosshair,
  Plus,
  Minus,
  AlertCircle,
  X,
} from 'lucide-react';
import { schoolTransportApi } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeMode } from '../../contexts/ThemeContext';
import { useDriverLiveTracking } from '../../hooks/useDriverLiveTracking';
import { getPositionWithFallback } from '../../utils/getPosition';
import { toast } from '../../lib/toast';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const KALAR_DEFAULT: [number, number] = [34.6289, 45.3219];
const STOP_ICON_CACHE_LIMIT = 50;
const LOGOUT_CONFIRM_MS = 4000;

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]';

const busIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {/* unslop-anything-ignore decorative-pulse: live GPS bus beacon with motion-reduce:hidden */}
      <span
        className="animate-ping motion-reduce:hidden"
        style={{
          position: 'absolute',
          inset: 4,
          borderRadius: '50%',
          background: 'rgba(13,110,79,0.28)',
        }}
      />
      <div
        style={{
          position: 'relative',
          background: '#0d6e4f',
          color: '#fff',
          borderRadius: '50%',
          width: 36,
          height: 36,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '3px solid #fff',
          boxShadow: '0 4px 12px rgba(15,23,42,0.35)',
        }}
      >
        <Bus size={17} />
      </div>
    </div>,
  ),
  className: '',
  iconSize: [48, 48],
  iconAnchor: [24, 24],
});

const stopIconCache = new Map<number, L.DivIcon>();
function numberedStopIcon(num: number): L.DivIcon {
  const cached = stopIconCache.get(num);
  if (cached) return cached;
  if (stopIconCache.size >= STOP_ICON_CACHE_LIMIT) {
    const oldest = stopIconCache.keys().next().value;
    if (oldest !== undefined) stopIconCache.delete(oldest);
  }
  const icon = L.divIcon({
    html: renderToStaticMarkup(
      <div
        style={{
          background: '#0f172a',
          color: '#fff',
          borderRadius: '50%',
          width: 24,
          height: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 700,
          fontSize: 12,
          border: '2px solid #fff',
          boxShadow: '0 2px 8px rgba(15,23,42,0.3)',
        }}
      >
        {num}
      </div>,
    ),
    className: '',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
  stopIconCache.set(num, icon);
  return icon;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function FitMapPointsOnce({
  points,
  fitKey,
  recenterSignal,
  recenterTarget,
}: {
  points: Array<[number, number]>;
  fitKey: string;
  recenterSignal: number;
  recenterTarget: [number, number] | null;
}) {
  const map = useMap();
  const lastFittedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (points.length === 0) return;
    if (lastFittedKeyRef.current === fitKey) return;
    lastFittedKeyRef.current = fitKey;
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36] });
    }
  }, [fitKey, points, map]);

  useEffect(() => {
    if (recenterSignal === 0) return;
    const animate = !prefersReducedMotion();
    if (recenterTarget) {
      map.setView(recenterTarget, Math.max(map.getZoom(), 15), { animate });
    } else if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], animate });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  return null;
}

function MapControls({ onRecenter }: { onRecenter: () => void }) {
  const map = useMap();
  const btnCls = `w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 transition-transform ${FOCUS_RING}`;

  return (
    <div className="absolute bottom-8 start-3 z-[500] flex flex-col gap-2 pointer-events-auto">
      <button
        type="button"
        onClick={onRecenter}
        aria-label="سەنتەرکردن لەسەر پاس"
        className={btnCls}
      >
        <Crosshair className="w-5 h-5 text-[#0d6e4f] dark:text-emerald-400" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => map.zoomIn()}
        aria-label="گەورەکردنی نەخشە"
        className={btnCls}
      >
        <Plus className="w-5 h-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => map.zoomOut()}
        aria-label="بچووککردنەوەی نەخشە"
        className={btnCls}
      >
        <Minus className="w-5 h-5" aria-hidden="true" />
      </button>
    </div>
  );
}

function BottomSheetDialog({
  open,
  onClose,
  labelledBy,
  borderClassName = 'border-slate-200/70 dark:border-slate-800',
  zIndexClassName = 'z-[1000]',
  disableDismiss = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  borderClassName?: string;
  zIndexClassName?: string;
  disableDismiss?: boolean;
  children: React.ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableDismiss) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose, disableDismiss]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClassName} flex items-end sm:items-center justify-center p-0 sm:p-4`}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="داخستن"
        disabled={disableDismiss}
        onClick={() => {
          if (!disableDismiss) onClose();
        }}
        className="fixed inset-0 bg-slate-950/55 cursor-default border-0 p-0"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`relative z-10 w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border ${borderClassName} px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 shadow-2xl ${FOCUS_RING}`}
      >
        <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}

function fmtBaghdad(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Baghdad',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function fmtDuration(minutes: number | null | undefined): string {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m < 1) return '< 1 خولەک';
  const total = Math.round(m);
  if (total < 60) return `${total} خولەک`;
  const h = Math.floor(total / 60);
  const rem = total % 60;
  if (rem === 0) return `${h} کاتژمێر`;
  return `${h} کاتژمێر و ${rem} خولەک`;
}

type DriverTab = 'MAP' | 'STUDENTS' | 'ACCOUNT';
type StudentFilter = 'ALL' | 'PENDING' | 'BOARDED' | 'DROPPED_OFF' | 'ABSENT';

export default function DriverPortal() {
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const { mode, toggleTheme } = useThemeMode();

  const [tab, setTab] = useState<DriverTab>('MAP');
  const [studentFilter, setStudentFilter] = useState<StudentFilter>('ALL');
  const [showAllTrips, setShowAllTrips] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [onboardBlockError, setOnboardBlockError] = useState<{ message: string; students: string[] } | null>(null);
  const [geofencePrompt, setGeofencePrompt] = useState<{
    studentId: string;
    status: 'BOARDED' | 'DROPPED_OFF' | 'ABSENT';
    busStopId?: string | null;
    lat?: number;
    lng?: number;
    distanceMeters: number;
  } | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const autoResumedTripIdRef = useRef<string | null>(null);
  const logoutTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const clearLogoutTimer = useCallback(() => {
    if (logoutTimerRef.current !== null) {
      window.clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearLogoutTimer();
  }, [clearLogoutTimer]);

  const handleLogoutClick = useCallback(() => {
    if (logoutConfirm) {
      clearLogoutTimer();
      setLogoutConfirm(false);
      logout();
      return;
    }
    setLogoutConfirm(true);
    clearLogoutTimer();
    logoutTimerRef.current = window.setTimeout(() => {
      setLogoutConfirm(false);
      logoutTimerRef.current = null;
    }, LOGOUT_CONFIRM_MS);
  }, [logoutConfirm, logout, clearLogoutTimer]);

  const driverQuery = useQuery({
    queryKey: ['driver-me'],
    queryFn: () => schoolTransportApi.getDriverMe(),
    refetchInterval: isOnline ? 15_000 : false,
    refetchIntervalInBackground: false,
  });

  const data = driverQuery.data;
  const primaryRoute = data?.primaryRoute ?? null;
  const vehicle = data?.vehicle ?? null;
  const activeTrip = data?.activeTrip ?? null;
  const recentTrips: any[] = data?.recentTrips ?? [];
  const rewards = data?.rewards ?? { totalRewardAmount: 0, rewardCount: 0, items: [] };

  const trackingTarget = useMemo(() => {
    if (!vehicle) return null;
    if (activeTrip?.id) {
      return {
        vehicleId: vehicle.id,
        routeId: primaryRoute?.id ?? activeTrip.routeId ?? undefined,
        mode: 'TRIP' as const,
        tripId: activeTrip.id,
      };
    }
    return {
      vehicleId: vehicle.id,
      routeId: primaryRoute?.id ?? undefined,
      mode: 'AUTO_WATCH' as const,
    };
  }, [vehicle?.id, primaryRoute?.id, activeTrip?.id, activeTrip?.routeId]);

  const gps = useDriverLiveTracking({
    target: trackingTarget,
    onAutoStarted: () => {
      toast.success('گەشت بە شێوەی خۆکار دەستی پێکرد');
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onTripLogged: () => {
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onLocationSent: (point) => {
      // Update only local coordinates & timestamp in query cache to avoid refetching full roster on every GPS ping.
      queryClient.setQueryData(['driver-me'], (prev: any) => {
        if (!prev) return prev;
        const nextVehicle = prev.vehicle
          ? {
              ...prev.vehicle,
              currentLatitude: point.latitude,
              currentLongitude: point.longitude,
              lastLocationUpdate: point.timestamp,
            }
          : prev.vehicle;
        const nextActiveTrip = prev.activeTrip
          ? {
              ...prev.activeTrip,
              locationLogs: [
                ...(Array.isArray(prev.activeTrip.locationLogs) ? prev.activeTrip.locationLogs : []),
                { latitude: point.latitude, longitude: point.longitude, recordedAt: point.timestamp },
              ],
            }
          : prev.activeTrip;
        return { ...prev, vehicle: nextVehicle, activeTrip: nextActiveTrip };
      });
    },
  });

  // Auto-resume live GPS once on initial load/reload if an ACTIVE trip already exists
  // (driver can still manually pause via ڕاگرتنی GPS).
  useEffect(() => {
    if (activeTrip?.status === 'ACTIVE' && activeTrip.id && autoResumedTripIdRef.current !== activeTrip.id) {
      autoResumedTripIdRef.current = activeTrip.id;
      gps.setIsTracking(true);
    }
  }, [activeTrip?.id, activeTrip?.status, gps.setIsTracking]);

  const startTripMut = useMutation({
    mutationFn: async () => {
      if (!vehicle) throw new Error('هیچ پاسێکت پێ نەدراوە');
      let startLat: number | undefined;
      let startLng: number | undefined;
      try {
        const pos = await getPositionWithFallback();
        if (pos.accuracy == null || pos.accuracy <= 100) {
          startLat = pos.latitude;
          startLng = pos.longitude;
        }
      } catch {
        /* optional on desktop/indoor */
      }
      return schoolTransportApi.startTrip({
        vehicleId: vehicle.id,
        routeId: primaryRoute?.id ?? null,
        startLat,
        startLng,
      });
    },
    onSuccess: () => {
      toast.success('گەشت دەستی پێکرد');
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
      gps.setIsTracking(true);
    },
    onError: (e: any) => toast.error(e?.message || 'دەستپێکردنی گەشت سەرکەوتوو نەبوو'),
  });

  const endTripMut = useMutation({
    mutationFn: async () => {
      if (!activeTrip?.id) return;
      let endLat: number | undefined;
      let endLng: number | undefined;
      try {
        const pos = await getPositionWithFallback();
        if (pos.accuracy == null || pos.accuracy <= 100) {
          endLat = pos.latitude;
          endLng = pos.longitude;
        }
      } catch {
        /* optional */
      }
      return schoolTransportApi.endTrip(activeTrip.id, { endLat, endLng });
    },
    onSuccess: () => {
      gps.setIsTracking(false);
      setConfirmEndOpen(false);
      setOnboardBlockError(null);
      toast.success('گەشت کۆتایی هات');
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onError: (e: any) => {
      if (e?.code === 'STUDENTS_STILL_ONBOARD') {
        const list = Array.isArray(e?.data?.students) ? e.data.students : [];
        setOnboardBlockError({
          message: e?.message || 'ناتوانیت گەشتەکە کۆتایی پێبهێنیت. هێشتا خوێندکار لە ناو پاسدایە.',
          students: list,
        });
        setConfirmEndOpen(false);
        return;
      }
      toast.error(e?.message || 'کۆتاییهێنان سەرکەوتوو نەبوو');
    },
  });

  const boardingMut = useMutation({
    mutationFn: (payload: {
      studentId: string;
      status: 'BOARDED' | 'DROPPED_OFF' | 'ABSENT';
      busStopId?: string | null;
      lat?: number;
      lng?: number;
      forceOverride?: boolean;
    }) => {
      if (!activeTrip?.id) throw new Error('سەرەتا گەشت دەست پێبکە');
      const lat = payload.lat ?? gps.lastCoords?.latitude;
      const lng = payload.lng ?? gps.lastCoords?.longitude;
      return schoolTransportApi.logBoarding(activeTrip.id, {
        studentId: payload.studentId,
        status: payload.status,
        busStopId: payload.busStopId,
        lat,
        lng,
        forceOverride: payload.forceOverride,
      });
    },
    onSuccess: () => {
      setGeofencePrompt(null);
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onError: (e: any, vars) => {
      if (e?.code === 'OUTSIDE_GEOFENCE') {
        setGeofencePrompt({
          studentId: vars.studentId,
          status: vars.status,
          busStopId: vars.busStopId,
          lat: vars.lat ?? gps.lastCoords?.latitude,
          lng: vars.lng ?? gps.lastCoords?.longitude,
          distanceMeters: Number(e?.data?.distanceMeters ?? 0),
        });
        return;
      }
      toast.error(e?.message || 'تۆمارکردن سەرکەوتوو نەبوو');
    },
  });

  // Group students by ordered BusStops
  const boardingMap: Record<string, { status: string; busStopId: string | null }> =
    activeTrip?.boardingStatuses ?? {};

  const stopGroups = useMemo(() => {
    const stops: any[] = primaryRoute?.stops ?? [];
    const allStudents: any[] = primaryRoute?.passengers ?? [];
    const grouped: Array<{ id: string; name: string; orderIndex: number; scheduledTime?: string; students: any[] }> = [];

    for (const s of stops) {
      grouped.push({
        id: s.id,
        name: s.name,
        orderIndex: s.orderIndex,
        scheduledTime: s.scheduledTime,
        students: allStudents.filter((p) => p.stopId === s.id),
      });
    }
    const unassigned = allStudents.filter((p) => !p.stopId || !stops.some((s) => s.id === p.stopId));
    if (unassigned.length > 0) {
      grouped.push({
        id: '__unassigned__',
        name: 'بێ وێستگەی دیاریکراو',
        orderIndex: 999,
        students: unassigned,
      });
    }
    return grouped;
  }, [primaryRoute]);

  const counts = useMemo(() => {
    const all: any[] = primaryRoute?.passengers ?? [];
    let boarded = 0;
    let droppedOff = 0;
    let absent = 0;
    for (const p of all) {
      const st = boardingMap[p.id]?.status;
      if (st === 'BOARDED') boarded++;
      else if (st === 'DROPPED_OFF' || st === 'DROPPED') droppedOff++;
      else if (st === 'ABSENT') absent++;
    }
    const pending = Math.max(0, all.length - boarded - droppedOff - absent);
    return { boarded, droppedOff, absent, pending, total: all.length };
  }, [primaryRoute, boardingMap]);

  const filterStudent = (p: any) => {
    const st = boardingMap[p.id]?.status;
    if (studentFilter === 'ALL') return true;
    if (studentFilter === 'PENDING') return !st;
    if (studentFilter === 'BOARDED') return st === 'BOARDED';
    if (studentFilter === 'DROPPED_OFF') return st === 'DROPPED_OFF' || st === 'DROPPED';
    if (studentFilter === 'ABSENT') return st === 'ABSENT';
    return true;
  };

  // Map points
  const busPosition: [number, number] | null = gps.lastCoords
    ? [gps.lastCoords.latitude, gps.lastCoords.longitude]
    : vehicle?.currentLatitude != null && vehicle?.currentLongitude != null
    ? [vehicle.currentLatitude, vehicle.currentLongitude]
    : null;

  const mapStops: any[] = primaryRoute?.stops ?? [];
  const trailPoints: Array<[number, number]> = (activeTrip?.locationLogs ?? []).map((l: any) => [
    l.latitude,
    l.longitude,
  ]);
  const allMapPoints: Array<[number, number]> = [
    ...(busPosition ? [busPosition] : []),
    ...mapStops.map((s) => [s.latitude, s.longitude] as [number, number]),
    ...trailPoints,
  ];
  const mapCenter: [number, number] =
    busPosition ?? (mapStops[0] ? [mapStops[0].latitude, mapStops[0].longitude] : KALAR_DEFAULT);

  if (driverQuery.isLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex-1 h-[100dvh] flex flex-col items-center justify-center p-6 gap-3 bg-[#f8fafc] dark:bg-slate-950"
      >
        <div className="w-9 h-9 rounded-full border-[3px] border-slate-200 dark:border-slate-800 border-t-[#0d6e4f] animate-spin motion-reduce:animate-none" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">بارکردنی زانیاری پاس...</p>
      </div>
    );
  }

  // Dedicated error state when initial load fails — never show "no bus assigned" or zeros
  if (driverQuery.isError && !data) {
    return (
      <div
        dir="rtl"
        role="alert"
        className="flex-1 h-[100dvh] flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#f8fafc] dark:bg-slate-950"
      >
        <AlertCircle className="w-9 h-9 text-rose-600 dark:text-rose-400" aria-hidden="true" />
        <h1 className="text-base font-bold text-[#0f172a] dark:text-white">
          {!isOnline
            ? 'پەیوەندی ئینتەرنێت نییە'
            : 'نەتوانرا زانیارییەکانی پاسەکە بهێنرێت'}
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xs leading-relaxed">
          تکایە هێڵی ئینتەرنێتەکەت بپشکنە و دووبارە هەوڵبدەرەوە.
        </p>
        <button
          type="button"
          onClick={() => driverQuery.refetch()}
          className={`min-h-[44px] px-5 rounded-xl bg-[#0d6e4f] hover:bg-[#0a583f] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${FOCUS_RING}`}
        >
          <RefreshCw
            className={`w-4 h-4 ${driverQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          <span>دووبارە هەوڵبدەرەوە</span>
        </button>
      </div>
    );
  }

  const nameParts = (user?.name || 'ش').trim().split(/\s+/).filter(Boolean);
  const driverInitials =
    nameParts.length >= 2 ? `${nameParts[0][0]} ${nameParts[1][0]}` : nameParts[0]?.[0] || 'ش';

  const errorMessage = !isOnline
    ? 'پەیوەندی ئینتەرنێت پچڕاوە. دواین زانیارییەکان پیشان دەدرێن.'
    : 'نوێکردنەوەی زانیارییەکان سەرکەوتوو نەبوو.';

  return (
    <div dir="rtl" className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#f8fafc] dark:bg-slate-950 text-[#0f172a] dark:text-slate-100">
      {/* Subtle Offline / Refresh-Error Banner when cached data is visible */}
      {(!isOnline || driverQuery.isError) && (
        <div
          role={driverQuery.isError ? 'alert' : 'status'}
          aria-live="polite"
          className={`px-4 py-2 text-xs font-medium flex items-center justify-between gap-2 border-b ${
            driverQuery.isError
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200/70 dark:border-rose-900/60'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-900/60'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{errorMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => driverQuery.refetch()}
            className={`text-xs font-bold underline flex-shrink-0 min-h-[32px] px-1 cursor-pointer ${FOCUS_RING}`}
          >
            دووبارە
          </button>
        </div>
      )}

      {/* ── Content Area ──────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: FULL-BLEED MAP + FLOATING PILL + BOTTOM SHEET              */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'MAP' && (
          <div className="flex flex-col h-full relative">
            {/* Full-Bleed Map */}
            <div dir="ltr" className="relative flex-1 min-h-0 w-full">
              <MapContainer center={mapCenter} zoom={14} zoomControl={false} style={{ height: '100%', width: '100%', zIndex: 1 }}>
                <TileLayer
                  attribution="&copy; Google"
                  url="https://mt{s}.google.com/vt/lyrs=y&hl=ar&x={x}&y={y}&z={z}"
                  subdomains={['0', '1', '2', '3']}
                  maxZoom={20}
                />
                <FitMapPointsOnce
                  points={allMapPoints}
                  fitKey={`${primaryRoute?.id || 'none'}:${activeTrip?.id || 'idle'}`}
                  recenterSignal={recenterSignal}
                  recenterTarget={busPosition}
                />
                <MapControls onRecenter={() => setRecenterSignal((s) => s + 1)} />

                {busPosition && (
                  <Marker position={busPosition} icon={busIcon} zIndexOffset={1000}>
                    <Popup>
                      <div dir="rtl" className="text-xs leading-relaxed">
                        <strong>
                          <bdi dir="ltr">{vehicle?.plateNumber}</bdi>
                        </strong>
                        {gps.liveSpeedKmh != null && (
                          <div>
                            خێرایی: <bdi dir="ltr">{gps.liveSpeedKmh}</bdi> کم/ک
                          </div>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                )}

                {mapStops.map((s, idx) => (
                  <Marker
                    key={s.id}
                    position={[s.latitude, s.longitude]}
                    icon={numberedStopIcon(s.orderIndex || idx + 1)}
                  >
                    <Popup>
                      <div dir="rtl" className="text-xs leading-relaxed">
                        <strong>{s.name}</strong>
                        {s.scheduledTime && (
                          <span>
                            {' '}
                            <bdi dir="ltr">{s.scheduledTime}</bdi>
                          </span>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                ))}

                {trailPoints.length > 1 && (
                  <Polyline positions={trailPoints} pathOptions={{ color: '#0d6e4f', weight: 4, opacity: 0.85 }} />
                )}
              </MapContainer>

              {/* Floating Top Pill */}
              <div
                dir="rtl"
                className="absolute top-3 inset-x-3 z-[500] flex items-center justify-between gap-2 pointer-events-none"
              >
                <div className="pointer-events-auto inline-flex items-center gap-2 bg-white dark:bg-slate-900 shadow-sm rounded-full px-3.5 py-2 border border-slate-200 dark:border-slate-700 min-w-0 max-w-[78%]">
                  <span className="relative inline-flex h-2.5 w-2.5 flex-shrink-0" aria-hidden="true">
                    {gps.isTracking && (
                      // unslop-anything-ignore decorative-pulse: live GPS indicator only shown while tracking
                      <span className="absolute inline-flex h-full w-full rounded-full bg-[#0d6e4f] opacity-60 animate-ping motion-reduce:hidden" />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                        gps.isTracking ? 'bg-[#0d6e4f]' : 'bg-slate-400 dark:bg-slate-500'
                      }`}
                    />
                  </span>
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0f172a] dark:text-white tabular-nums whitespace-nowrap">
                      <bdi dir="ltr">{vehicle?.plateNumber || 'بێ پاس'}</bdi>
                    </span>
                    <span className="h-3 w-px bg-slate-200 dark:bg-slate-700 flex-shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold whitespace-nowrap text-slate-700 dark:text-slate-200">
                      {gps.isTracking ? 'GPS چالاک' : 'GPS وەستاو'}
                    </span>
                  </div>
                </div>

                <div className="pointer-events-auto flex items-center gap-1.5 flex-shrink-0">
                  {gps.offlineCount > 0 && (
                    <button
                      type="button"
                      onClick={() => gps.flushQueue()}
                      aria-label={`ناردنی ${gps.offlineCount} خاڵی پاشەکەوتکراو`}
                      className={`inline-flex items-center gap-1 h-11 px-3 rounded-full bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 shadow-sm text-xs font-semibold tabular-nums cursor-pointer ${FOCUS_RING}`}
                    >
                      <Wifi className="w-4 h-4" aria-hidden="true" />
                      <span>{gps.offlineCount}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={driverQuery.isFetching}
                    aria-busy={driverQuery.isFetching}
                    onClick={() => driverQuery.refetch()}
                    aria-label="نوێکردنەوە"
                    className={`inline-flex items-center justify-center w-11 h-11 rounded-full bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 active:scale-95 transition-transform cursor-pointer disabled:opacity-60 ${FOCUS_RING}`}
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${driverQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {/* Floating GPS Error Pill */}
              {gps.gpsError && (
                <div
                  dir="rtl"
                  role="alert"
                  className="absolute top-16 inset-x-3 z-[500] px-3.5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-medium shadow-sm flex items-center gap-2"
                >
                  <ShieldAlert className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  <span>{gps.gpsError}</span>
                </div>
              )}
            </div>

            {/* Clean Bottom Sheet */}
            <div className="relative z-[400] -mt-5 max-h-[55dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.08)] border-t border-slate-200/70 dark:border-slate-800 px-5 pt-2.5 pb-4 space-y-3">
              <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-1" aria-hidden="true" />

              {!vehicle ? (
                <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 rounded-xl px-3.5 py-3 text-center font-medium">
                  هیچ پاس و هێڵێک بۆ تۆ تەرخان نەکراوە. تکایە پەیوەندی بە بەڕێوەبەرەوە بکە.
                </div>
              ) : (
                <>
                  {/* Compact Route & Telemetry Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a] dark:text-white truncate">
                        <span className="truncate">{primaryRoute?.name || vehicle.model}</span>
                        {activeTrip?.startedVia === 'AUTO_GPS' && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex-shrink-0">
                            خۆکار
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        <span>{counts.total} خوێندکار</span>
                        <span>{mapStops.length} وێستگە</span>
                        {activeTrip && gps.liveAccuracyM != null && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
                            <bdi dir="ltr">±{gps.liveAccuracyM}m</bdi>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium whitespace-nowrap ${
                          gps.wakeLockActive
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-[#0d6e4f] dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-slate-700'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{gps.wakeLockActive ? 'شاشە چالاکە' : 'شاشە ئاسایی'}</span>
                      </span>
                      {activeTrip && gps.lastSentAt && (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          <bdi dir="ltr">{gps.lastSentAt.split(' ')[1]}</bdi>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Single Primary Thumb Action */}
                  {activeTrip ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={endTripMut.isPending}
                        onClick={() => setConfirmEndOpen(true)}
                        className={`w-full h-14 rounded-2xl text-base font-bold flex items-center justify-center gap-2 text-white bg-rose-600 active:bg-rose-700 cursor-pointer disabled:opacity-50 transition-colors ${FOCUS_RING}`}
                      >
                        <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                        <span>کۆتاییهێنان بە گەشت</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => gps.setIsTracking((p) => !p)}
                        className={`w-full min-h-[44px] rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border cursor-pointer transition-colors ${FOCUS_RING} ${
                          gps.isTracking
                            ? 'bg-slate-50 dark:bg-slate-800/70 text-[#0d6e4f] dark:text-emerald-400 border-slate-200/80 dark:border-slate-700'
                            : 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50'
                        }`}
                      >
                        <Radio
                          className={`w-4 h-4 ${gps.isTracking ? 'animate-pulse motion-reduce:animate-none' : ''}`}
                          aria-hidden="true"
                        />
                        <span>
                          {gps.isTracking ? 'ناردنی GPS چالاکە (ڕاگرتن)' : 'ناردنی GPS وەستاوە (چالاککردن)'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={startTripMut.isPending}
                        onClick={() => startTripMut.mutate()}
                        className={`w-full h-14 rounded-2xl text-base font-bold flex items-center justify-center gap-2 text-white bg-[#0d6e4f] active:bg-[#0a583f] cursor-pointer disabled:opacity-50 transition-colors ${FOCUS_RING}`}
                      >
                        <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                        <span>دەستپێکردنی گەشت</span>
                      </button>

                      {primaryRoute?.autoStartEnabled && (
                        <button
                          type="button"
                          onClick={() => gps.setIsTracking((p) => !p)}
                          className={`w-full min-h-[44px] rounded-xl text-xs font-medium flex items-center justify-center gap-2 border cursor-pointer transition-colors ${FOCUS_RING} ${
                            gps.isTracking
                              ? 'bg-slate-100 dark:bg-slate-800 text-[#0d6e4f] dark:text-emerald-400 border-slate-200 dark:border-slate-700'
                              : 'bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
                          }`}
                        >
                          <Radio
                            className={`w-4 h-4 ${gps.isTracking ? 'animate-pulse motion-reduce:animate-none' : ''}`}
                            aria-hidden="true"
                          />
                          <span>
                            {gps.isTracking
                              ? 'چاودێری خۆکار چالاکە (ڕاگرتن)'
                              : 'چاودێری خۆکار لە کاتی گەشتدا'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {activeTrip && gps.lastStatus && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="text-xs text-center text-slate-500 dark:text-slate-400"
                    >
                      {gps.lastStatus}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: STUDENT ATTENDANCE (ONE-HANDED SPEED)                      */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'STUDENTS' && (
          <div className="p-4 space-y-4 pb-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-lg font-bold text-[#0f172a] dark:text-white">خوێندکاران</h1>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {primaryRoute?.name || (vehicle?.plateNumber ? <bdi dir="ltr">{vehicle.plateNumber}</bdi> : '')}
              </span>
            </div>

            {/* Horizontally Scrollable 5-Tab Segmented Filter Strip */}
            <div
              role="tablist"
              aria-label="فلتەری خوێندکاران"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            >
              {[
                { id: 'ALL' as const, label: 'هەمووان', count: counts.total },
                { id: 'PENDING' as const, label: 'ماوە', count: counts.pending },
                { id: 'BOARDED' as const, label: 'سواربوو', count: counts.boarded },
                { id: 'DROPPED_OFF' as const, label: 'دابەزی', count: counts.droppedOff },
                { id: 'ABSENT' as const, label: 'نەهات', count: counts.absent },
              ].map((seg) => {
                const active = studentFilter === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStudentFilter(seg.id)}
                    className={`shrink-0 h-10 px-3.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-colors border ${FOCUS_RING} ${
                      active
                        ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{seg.label}</span>
                    <span className="tabular-nums opacity-85">({seg.count})</span>
                  </button>
                );
              })}
            </div>

            {/* Thin Subtle Inline Note if no active trip */}
            {!activeTrip && (
              <div className="flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 rounded-xl px-3.5 py-2.5">
                <span>سەرەتا گەشت دەست پێبکە بۆ تۆمارکردنی خوێندکاران.</span>
                {vehicle && (
                  <button
                    type="button"
                    disabled={startTripMut.isPending}
                    onClick={() => startTripMut.mutate()}
                    className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold text-white bg-[#0d6e4f] whitespace-nowrap cursor-pointer disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    دەستپێکردن
                  </button>
                )}
              </div>
            )}

            {/* Grouped One-Handed Student Rows */}
            {stopGroups.length === 0 ? (
              <div className="py-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
                هیچ خوێندکارێک بۆ ئەم هێڵە تۆمار نەکراوە.
              </div>
            ) : (
              stopGroups.map((group) => {
                const visible = group.students.filter(filterStudent);
                if (visible.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-[#0f172a] dark:bg-slate-700 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                          {group.orderIndex === 999 ? '-' : group.orderIndex}
                        </span>
                        <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {group.name}
                        </h3>
                      </div>
                      {group.scheduledTime && (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          <bdi dir="ltr">{group.scheduledTime}</bdi>
                        </span>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {visible.map((student) => {
                        const rawStatus = boardingMap[student.id]?.status;
                        const isBoarded = rawStatus === 'BOARDED';
                        const isDropped = rawStatus === 'DROPPED_OFF' || rawStatus === 'DROPPED';
                        const isAbsent = rawStatus === 'ABSENT';
                        const isRowPending =
                          boardingMut.isPending && boardingMut.variables?.studentId === student.id;

                        return (
                          <article
                            key={student.id}
                            aria-label={student.studentName}
                            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <h4 className="text-[15px] font-semibold text-[#0f172a] dark:text-white truncate">
                                  {student.studentName}
                                </h4>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {group.name}
                                  {student.guardianName ? ` (${student.guardianName})` : ''}
                                </p>
                              </div>

                              {student.guardianPhone && (
                                <a
                                  href={`tel:${student.guardianPhone}`}
                                  aria-label={`پەیوەندی بە ${student.guardianName || student.studentName} ${student.guardianPhone}`}
                                  className={`inline-flex items-center justify-center w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 text-[#0d6e4f] dark:text-emerald-400 border border-slate-200/80 dark:border-slate-700 flex-shrink-0 active:scale-95 transition-transform ${FOCUS_RING}`}
                                >
                                  <Phone className="w-4 h-4" aria-hidden="true" />
                                </a>
                              )}
                            </div>

                            {/* Large Thumb-Friendly Action Buttons */}
                            <div
                              role="group"
                              aria-label={`دۆخی ${student.studentName}`}
                              className="grid grid-cols-3 gap-2"
                            >
                              <button
                                type="button"
                                aria-pressed={isBoarded}
                                aria-label={`سواربوو: ${student.studentName}`}
                                disabled={!activeTrip || isRowPending}
                                onClick={() =>
                                  boardingMut.mutate({
                                    studentId: student.id,
                                    status: 'BOARDED',
                                    busStopId: student.stopId,
                                  })
                                }
                                className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 transition-colors ${FOCUS_RING} ${
                                  isBoarded
                                    ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
                                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 active:bg-slate-100'
                                }`}
                              >
                                <UserCheck className="w-4 h-4" aria-hidden="true" />
                                <span>سواربوو</span>
                              </button>

                              <button
                                type="button"
                                aria-pressed={isDropped}
                                aria-label={`دابەزی: ${student.studentName}`}
                                disabled={!activeTrip || isRowPending}
                                onClick={() =>
                                  boardingMut.mutate({
                                    studentId: student.id,
                                    status: 'DROPPED_OFF',
                                    busStopId: student.stopId,
                                  })
                                }
                                className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 transition-colors ${FOCUS_RING} ${
                                  isDropped
                                    ? 'bg-[#2563eb] text-white border-[#2563eb]'
                                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 active:bg-slate-100'
                                }`}
                              >
                                <ArrowDownToLine className="w-4 h-4" aria-hidden="true" />
                                <span>دابەزی</span>
                              </button>

                              <button
                                type="button"
                                aria-pressed={isAbsent}
                                aria-label={`نەهات: ${student.studentName}`}
                                disabled={!activeTrip || isRowPending}
                                onClick={() =>
                                  boardingMut.mutate({
                                    studentId: student.id,
                                    status: 'ABSENT',
                                    busStopId: student.stopId,
                                  })
                                }
                                className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 transition-colors ${FOCUS_RING} ${
                                  isAbsent
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 active:bg-slate-100'
                                }`}
                              >
                                <UserX className="w-4 h-4" aria-hidden="true" />
                                <span>نەهات</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: PROFILE & TRIPS (CLEAN NATIVE LIST)                         */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'ACCOUNT' && (
          <div className="p-4 space-y-5 pb-6">
            {/* Driver Identity Header Card with Theme Toggle */}
            <div className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 p-5 flex flex-col items-center text-center space-y-2.5">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={mode === 'dark' ? 'دۆخی ڕووناک' : 'دۆخی تاریک'}
                className={`absolute top-3 end-3 inline-flex items-center justify-center w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-amber-400 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-colors cursor-pointer ${FOCUS_RING}`}
              >
                {mode === 'dark' ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
              </button>

              <div className="w-16 h-16 rounded-full bg-[#0f172a] dark:bg-slate-800 text-white text-lg font-bold flex items-center justify-center border-2 border-slate-100 dark:border-slate-700">
                {driverInitials}
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#0f172a] dark:text-slate-100">{user?.name}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {vehicle ? (
                    <>
                      <bdi>{vehicle.model}</bdi>{' '}
                      <bdi dir="ltr" className="font-mono">
                        {vehicle.plateNumber}
                      </bdi>
                    </>
                  ) : (
                    'بێ پاس'
                  )}
                </p>
                {primaryRoute?.name && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{primaryRoute.name}</p>
                )}
                {(primaryRoute?.driverPhone || (user as any)?.phone) && (
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    <bdi dir="ltr">{primaryRoute?.driverPhone || (user as any)?.phone}</bdi>
                  </p>
                )}
              </div>
            </div>

            {/* Single-Row 3-Column Inline Stat Strip */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 grid grid-cols-3 divide-x divide-x-reverse divide-slate-200 dark:divide-slate-800 py-3.5 text-center">
              <div className="px-2">
                <div className="text-lg font-bold text-[#0f172a] dark:text-slate-100 tabular-nums">
                  {recentTrips.length}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">گەشتەکان</div>
              </div>
              <div className="px-2">
                <div className="text-lg font-bold text-[#0f172a] dark:text-slate-100 tabular-nums">
                  {rewards.rewardCount ?? 0}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">خەڵات</div>
              </div>
              <div className="px-2">
                <div className="text-base font-bold text-[#0d6e4f] dark:text-emerald-400 tabular-nums">
                  <bdi dir="ltr">{Number(rewards.totalRewardAmount || 0).toLocaleString()}</bdi>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">د.ع پاداشت</div>
              </div>
            </div>

            {/* Recent Trips Mini-Cards */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  دوایین گەشتەکان
                </h3>
                {recentTrips.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTrips((p) => !p)}
                    className={`min-h-[40px] px-2 text-xs font-semibold text-[#0d6e4f] dark:text-emerald-400 hover:underline cursor-pointer ${FOCUS_RING}`}
                  >
                    {showAllTrips ? 'پیشاندانی کەمتر' : `بینینی هەمووی (${recentTrips.length})`}
                  </button>
                )}
              </div>

              {recentTrips.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  هێشتا هیچ گەشتێکی تەواوبوو نییە.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(showAllTrips ? recentTrips : recentTrips.slice(0, 5)).map((t) => {
                    const dist = Number(t.distanceKm ?? 0);
                    const showDist = Number.isFinite(dist) && dist >= 0.05;
                    const distText = Number.isInteger(dist)
                      ? String(dist)
                      : dist.toFixed(1).replace(/\.0$/, '');
                    return (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 px-4 py-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#0f172a] dark:text-slate-100 truncate">
                            {t.route?.name ||
                              (t.vehicle?.plateNumber ? (
                                <bdi dir="ltr" className="font-mono">
                                  {t.vehicle.plateNumber}
                                </bdi>
                              ) : (
                                'گەشت'
                              ))}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap flex-shrink-0">
                            <bdi dir="ltr">{fmtBaghdad(t.startedAt)}</bdi>
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-[#0d6e4f] dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/50 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0d6e4f] dark:bg-emerald-400" aria-hidden="true" />
                              {t.startedVia === 'AUTO_GPS' ? 'خۆکار' : 'تەواوبوو'}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 truncate">
                              <Clock className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                              <span className="truncate">{fmtDuration(t.durationMinutes)}</span>
                            </span>
                          </div>

                          {showDist && (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-[#0f172a] dark:text-slate-100 tabular-nums whitespace-nowrap flex-shrink-0">
                              <bdi dir="ltr">{distText}</bdi> کم
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2-Step Inline Logout Confirmation Button */}
            <button
              type="button"
              onClick={handleLogoutClick}
              aria-live="polite"
              className={`w-full min-h-[48px] py-3.5 rounded-2xl border font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 ${
                logoutConfirm
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-900/50'
              }`}
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>{logoutConfirm ? 'دڵنیایت؟ دووبارە دابگرە' : 'چوونەدەرەوە'}</span>
            </button>
          </div>
        )}
      </div>

      {/* ── Modern Bottom Navigation Bar ──────────────────────────────────── */}
      <nav
        role="tablist"
        aria-label="گەشتکردن"
        className="grid grid-cols-3 bg-white dark:bg-slate-900 border-t border-slate-200/80 dark:border-slate-800 px-2 pb-[env(safe-area-inset-bottom)]"
      >
        {[
          { id: 'MAP' as const, label: 'نەخشە', icon: MapPin },
          {
            id: 'STUDENTS' as const,
            label: 'خوێندکاران',
            icon: Users,
            badge: counts.pending > 0 ? counts.pending : undefined,
          },
          { id: 'ACCOUNT' as const, label: 'پڕۆفایل', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-current={active ? 'page' : undefined}
              onClick={() => setTab(item.id)}
              className={`relative h-15 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${FOCUS_RING} ${
                active ? 'text-[#0d6e4f] dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {active && (
                <span className="absolute top-0 h-0.5 w-6 bg-[#0d6e4f] dark:bg-emerald-400 rounded-full" aria-hidden="true" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" aria-hidden="true" />
                {item.badge != null && (
                  <span
                    aria-label={`${item.badge} ماوە`}
                    className="absolute -top-2 -start-3 min-w-[20px] h-5 px-1 rounded-full bg-[#0d6e4f] text-white text-xs font-bold flex items-center justify-center tabular-nums"
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold leading-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* ── End-Trip Confirmation Sheet ───────────────────────────────────── */}
      <BottomSheetDialog
        open={confirmEndOpen}
        onClose={() => setConfirmEndOpen(false)}
        labelledBy="confirm-end-trip-title"
        disableDismiss={endTripMut.isPending}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 id="confirm-end-trip-title" className="text-base font-bold text-[#0f172a] dark:text-white">
              دڵنیایت لە کۆتاییهێنانی گەشت؟
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {primaryRoute?.name || (vehicle?.plateNumber ? <bdi dir="ltr">{vehicle.plateNumber}</bdi> : 'گەشتی ئێستا')}
            </p>
          </div>
          <button
            type="button"
            disabled={endTripMut.isPending}
            onClick={() => setConfirmEndOpen(false)}
            className={`w-10 h-10 rounded-full inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex-shrink-0 ${FOCUS_RING}`}
            aria-label="داخستن"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/70 dark:border-slate-700/70 grid grid-cols-4 divide-x divide-x-reverse divide-slate-200 dark:divide-slate-700 py-2.5 text-center">
          <div>
            <div className="text-base font-bold text-[#0d6e4f] dark:text-emerald-400 tabular-nums">{counts.boarded}</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">سواربوو</div>
          </div>
          <div>
            <div className="text-base font-bold text-[#2563eb] dark:text-blue-400 tabular-nums">{counts.droppedOff}</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">دابەزی</div>
          </div>
          <div>
            <div className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{counts.absent}</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">نەهات</div>
          </div>
          <div>
            <div className="text-base font-bold text-slate-700 dark:text-slate-200 tabular-nums">{counts.pending}</div>
            <div className="text-xs text-slate-600 dark:text-slate-400">ماوە</div>
          </div>
        </div>

        {counts.pending > 0 && (
          <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 rounded-lg px-3 py-2 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>هێشتا {counts.pending} خوێندکار تۆمار نەکراون.</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={endTripMut.isPending}
            onClick={() => setConfirmEndOpen(false)}
            className={`h-12 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer ${FOCUS_RING}`}
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={endTripMut.isPending}
            onClick={() => endTripMut.mutate()}
            className={`h-12 rounded-xl text-sm font-bold text-white bg-rose-600 active:bg-rose-700 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600`}
          >
            {endTripMut.isPending ? 'چاوەڕوانبە...' : 'بەڵێ، کۆتایی بهێنە'}
          </button>
        </div>
      </BottomSheetDialog>

      {/* ── Geofence Override Confirmation Modal ────────────────────────── */}
      <BottomSheetDialog
        open={Boolean(geofencePrompt)}
        onClose={() => setGeofencePrompt(null)}
        labelledBy="geofence-prompt-title"
        zIndexClassName="z-[1050]"
        disableDismiss={boardingMut.isPending}
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 id="geofence-prompt-title" className="text-sm font-bold text-[#0f172a] dark:text-white">
              دەرەوەی بازنەی وێستگە
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              پاسەکە <bdi dir="ltr">{geofencePrompt?.distanceMeters ?? 0}</bdi> مەتر دوورە لە وێستگە. دڵنیایت دەتەوێت تۆماری بکەیت؟
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={boardingMut.isPending}
            onClick={() => setGeofencePrompt(null)}
            className={`h-11 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 cursor-pointer ${FOCUS_RING}`}
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={boardingMut.isPending}
            onClick={() => {
              if (!geofencePrompt) return;
              boardingMut.mutate({
                studentId: geofencePrompt.studentId,
                status: geofencePrompt.status,
                busStopId: geofencePrompt.busStopId,
                lat: geofencePrompt.lat,
                lng: geofencePrompt.lng,
                forceOverride: true,
              });
            }}
            className={`h-11 rounded-xl text-sm font-bold text-white bg-[#0d6e4f] active:bg-[#0a583f] cursor-pointer disabled:opacity-50 ${FOCUS_RING}`}
          >
            {boardingMut.isPending ? 'چاوەڕوانبە...' : 'بەڵێ، تۆماری بکە'}
          </button>
        </div>
      </BottomSheetDialog>

      {/* ── Students Still Onboard Warning Modal ──────────────────────────── */}
      <BottomSheetDialog
        open={Boolean(onboardBlockError)}
        onClose={() => setOnboardBlockError(null)}
        labelledBy="onboard-block-title"
        borderClassName="border-rose-200 dark:border-rose-900/60"
        zIndexClassName="z-[1050]"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <h3 id="onboard-block-title" className="text-sm font-bold text-rose-700 dark:text-rose-300">
              {onboardBlockError?.message}
            </h3>
            {onboardBlockError && onboardBlockError.students.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                {onboardBlockError.students.map((name, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 flex-shrink-0" aria-hidden="true" />
                    <span>{name}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setOnboardBlockError(null)}
            className={`h-11 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 cursor-pointer ${FOCUS_RING}`}
          >
            داخستن
          </button>
          <button
            type="button"
            onClick={() => {
              setOnboardBlockError(null);
              setStudentFilter('BOARDED');
              setTab('STUDENTS');
            }}
            className={`h-11 rounded-xl text-sm font-bold text-white bg-[#0d6e4f] active:bg-[#0a583f] cursor-pointer ${FOCUS_RING}`}
          >
            چوون بۆ خوێندکاران
          </button>
        </div>
      </BottomSheetDialog>
    </div>
  );
}
