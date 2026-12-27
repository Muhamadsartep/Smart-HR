import React, { useState, useMemo, useEffect } from 'react';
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
  CheckCircle2,
  LogOut,
  Sun,
  Moon,
  Radio,
  Wifi,
  LocateFixed,
  Smartphone,
  ShieldAlert,
  UserCheck,
  UserX,
  ArrowDownToLine,
  Clock,
  Award,
  RefreshCw,
  Crosshair,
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

const busIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ position: 'relative', width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span
        className="animate-ping"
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
          boxShadow: '0 4px 14px rgba(13,110,79,0.4)',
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
          fontSize: 11,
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
  const lastFittedKeyRef = React.useRef<string | null>(null);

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
    if (recenterTarget) {
      map.setView(recenterTarget, Math.max(map.getZoom(), 15), { animate: true });
    } else if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterSignal]);

  return null;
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
  if (!Number.isFinite(m) || m < 1) return '< ١ خولەک';
  const total = Math.round(m);
  if (total < 60) return `${total} خولەک`;
  const h = Math.floor(total / 60);
  const rem = total % 60;
  if (rem === 0) return `${h} کاتژمێر`;
  return `${h} کاتژمێر و ${rem} خولەک`;
}

type DriverTab = 'MAP' | 'STUDENTS' | 'ACCOUNT';
type StudentFilter = 'ALL' | 'PENDING' | 'BOARDED' | 'ABSENT';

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
  const autoResumedTripIdRef = React.useRef<string | null>(null);

  const driverQuery = useQuery({
    queryKey: ['driver-me'],
    queryFn: () => schoolTransportApi.getDriverMe(),
    refetchInterval: 15_000,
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
      toast.success('گەشت بە شێوەی خۆکار دەستی پێکرد!');
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onTripLogged: () => {
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onLocationSent: () => {
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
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
          message: e?.message || 'ناتوانیت گەشتەکە کۆتایی پێبهێنیت؛ هێشتا خوێندکار لە ناو پاسدایە',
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
  const mapCenter: [number, number] = busPosition ?? (mapStops[0] ? [mapStops[0].latitude, mapStops[0].longitude] : KALAR_DEFAULT);

  if (driverQuery.isLoading) {
    return (
      <div className="flex-1 h-[100dvh] flex flex-col items-center justify-center p-6 gap-3 bg-[#f8fafc] dark:bg-slate-950">
        <div className="w-9 h-9 rounded-full border-[3px] border-slate-200 dark:border-slate-800 border-t-[#0d6e4f] animate-spin" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">بارکردنی زانیاری پاس...</p>
      </div>
    );
  }

  const driverInitials = (user?.name || 'ش')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div dir="rtl" className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#f8fafc] dark:bg-slate-950 text-[#0f172a] dark:text-slate-100">
      {/* ── Content Area ──────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: FULL-BLEED MAP + FLOATING PILL + BOTTOM SHEET              */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'MAP' && (
          <div className="flex flex-col h-full relative">
            {/* Full-Bleed Map */}
            <div className="relative flex-1 min-h-0 w-full">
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

                {busPosition && (
                  <Marker position={busPosition} icon={busIcon} zIndexOffset={1000}>
                    <Popup>
                      <strong>{vehicle?.plateNumber}</strong>
                      {gps.liveSpeedKmh != null && <div>خێرایی: {gps.liveSpeedKmh} کم/ک</div>}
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
                      <strong>{s.name}</strong>
                      {s.scheduledTime ? ` • ${s.scheduledTime}` : ''}
                    </Popup>
                  </Marker>
                ))}

                {trailPoints.length > 1 && (
                  <Polyline positions={trailPoints} pathOptions={{ color: '#0d6e4f', weight: 4, opacity: 0.85 }} />
                )}
              </MapContainer>

              {/* Floating Top Pill */}
              <div className="absolute top-3 inset-x-3 z-[500] flex items-center justify-between gap-2 pointer-events-none">
                <div className="pointer-events-auto inline-flex items-center gap-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-sm rounded-full px-3.5 py-2 border border-slate-200/70 dark:border-slate-800 min-w-0 max-w-[78%]">
                  <span className="relative inline-flex h-2.5 w-2.5 flex-shrink-0">
                    {gps.isTracking && (
                      <span className="absolute inline-flex h-full w-full rounded-full bg-[#0d6e4f] opacity-60 animate-ping" />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                        gps.isTracking ? 'bg-[#0d6e4f]' : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    />
                  </span>
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0f172a] dark:text-white tabular-nums whitespace-nowrap" dir="ltr">
                      {vehicle?.plateNumber || 'بێ پاس'}
                    </span>
                    <span className="h-3 w-px bg-slate-200 dark:bg-slate-700 flex-shrink-0" />
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                      {primaryRoute ? primaryRoute.name : 'هێڵ دیاری نەکراوە'}
                    </span>
                  </div>
                </div>

                <div className="pointer-events-auto flex items-center gap-1.5 flex-shrink-0">
                  {gps.offlineCount > 0 && (
                    <button
                      type="button"
                      onClick={() => gps.flushQueue()}
                      className="inline-flex items-center gap-1 h-9 px-2.5 rounded-full bg-amber-50/95 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 shadow-sm text-[11px] font-semibold tabular-nums cursor-pointer"
                      title="ناردنی خاڵە پاشەکەوتکراوەکان"
                    >
                      <Wifi className="w-3.5 h-3.5" />
                      {gps.offlineCount}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => driverQuery.refetch()}
                    aria-label="نوێکردنەوە"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-sm border border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300 active:scale-95 transition-transform cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${driverQuery.isFetching ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Floating GPS Error Pill */}
              {gps.gpsError && (
                <div className="absolute top-16 inset-x-3 z-[500] px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-medium shadow-sm flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                  <span>{gps.gpsError}</span>
                </div>
              )}

              {/* Floating Re-center Button */}
              <button
                type="button"
                onClick={() => setRecenterSignal((s) => s + 1)}
                aria-label="سەنتەرکردن لەسەر پاس"
                title="سەنتەرکردن لەسەر پاس"
                className="absolute bottom-8 start-3.5 z-[500] inline-flex items-center justify-center w-11 h-11 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-[#0f172a] dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 shadow-sm cursor-pointer active:scale-95 transition-transform"
              >
                <Crosshair className="w-5 h-5 text-[#0d6e4f] dark:text-emerald-400" />
              </button>
            </div>

            {/* Clean Bottom Sheet */}
            <div className="relative z-[400] -mt-5 bg-white dark:bg-slate-900 rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.08)] border-t border-slate-200/70 dark:border-slate-800 px-5 pt-2.5 pb-4 space-y-3">
              {/* Drag-handle pill */}
              <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mb-1" />

              {!vehicle ? (
                <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 rounded-lg px-3 py-2.5 text-center font-medium">
                  هیچ پاس و هێڵێک بۆ تۆ تەرخان نەکراوە. تکایە پەیوەندی بە بەڕێوەبەرەوە بکە.
                </div>
              ) : (
                <>
                  {/* Compact Route & Telemetry Row */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a] dark:text-white truncate">
                        <span className="truncate">{primaryRoute?.name || vehicle.model}</span>
                        {activeTrip?.startedVia === 'AUTO_GPS' && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            خۆکار
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        <span>{counts.total} خوێندکار</span>
                        <span>•</span>
                        <span>{mapStops.length} وێستگە</span>
                        {activeTrip && gps.liveAccuracyM != null && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                              <LocateFixed className="w-3 h-3" />±{gps.liveAccuracyM}m
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-full border ${
                          gps.wakeLockActive
                            ? 'bg-slate-100 dark:bg-slate-800 text-[#0d6e4f] dark:text-emerald-400 border-slate-200/80 dark:border-slate-700'
                            : 'bg-transparent text-slate-300 dark:text-slate-600 border-slate-200/60 dark:border-slate-800'
                        }`}
                        title={gps.wakeLockActive ? 'شاشە چالاکە' : 'Wake Lock ناچالاکە'}
                      >
                        <Smartphone className="w-4 h-4" />
                      </span>
                      {activeTrip && gps.lastSentAt && (
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
                          {gps.lastSentAt.split(' ')[1]}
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
                        className="w-full h-14 rounded-2xl text-base font-bold flex items-center justify-center gap-2 text-white bg-rose-600 active:bg-rose-700 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <Square className="w-4 h-4 fill-current" />
                        <span>کۆتاییهێنان بە گەشت</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => gps.setIsTracking((p) => !p)}
                        className={`w-full h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border cursor-pointer transition-colors ${
                          gps.isTracking
                            ? 'bg-slate-50 dark:bg-slate-800/70 text-[#0d6e4f] dark:text-emerald-400 border-slate-200/80 dark:border-slate-700'
                            : 'bg-amber-50/70 text-amber-700 border-amber-200/60 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800/50'
                        }`}
                      >
                        <Radio className={`w-3.5 h-3.5 ${gps.isTracking ? 'animate-pulse' : ''}`} />
                        <span>
                          {gps.isTracking
                            ? 'ناردنی GPS چالاکە — ڕاگرتن'
                            : 'ناردنی GPS وەستاوە — چالاککردن'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={startTripMut.isPending}
                        onClick={() => startTripMut.mutate()}
                        className="w-full h-14 rounded-2xl text-base font-bold flex items-center justify-center gap-2 text-white bg-[#0d6e4f] active:bg-[#0a583f] cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <Play className="w-5 h-5 fill-current" />
                        <span>دەستپێکردنی گەشت</span>
                      </button>

                      {primaryRoute?.autoStartEnabled && (
                        <button
                          type="button"
                          onClick={() => gps.setIsTracking((p) => !p)}
                          className={`w-full h-10 rounded-xl text-xs font-medium flex items-center justify-center gap-2 border cursor-pointer transition-colors ${
                            gps.isTracking
                              ? 'bg-slate-100 dark:bg-slate-800 text-[#0d6e4f] dark:text-emerald-400 border-slate-200 dark:border-slate-700'
                              : 'bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700'
                          }`}
                        >
                          <Radio className={`w-3.5 h-3.5 ${gps.isTracking ? 'animate-pulse' : ''}`} />
                          <span>
                            {gps.isTracking
                              ? 'چاودێری خۆکار چالاکە — ڕاگرتن'
                              : 'چاودێری خۆکار لە کاتی گەشتدا'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {activeTrip && gps.lastStatus && (
                    <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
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
                {primaryRoute?.name || vehicle?.plateNumber || ''}
              </span>
            </div>

            {/* Single Sleek Segmented Control (replaces 4 KPI boxes + chips) */}
            <div className="bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl grid grid-cols-4 gap-1">
              {[
                { id: 'ALL' as const, label: 'هەمووان', count: counts.total },
                { id: 'PENDING' as const, label: 'ماوە', count: counts.pending },
                { id: 'BOARDED' as const, label: 'سواربوو', count: counts.boarded },
                { id: 'ABSENT' as const, label: 'نەهات', count: counts.absent },
              ].map((seg) => {
                const active = studentFilter === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => setStudentFilter(seg.id)}
                    className={`h-9 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-all ${
                      active
                        ? 'bg-white dark:bg-slate-900 shadow-sm text-[#0d6e4f] dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{seg.label}</span>
                    <span className="tabular-nums opacity-75">({seg.count})</span>
                  </button>
                );
              })}
            </div>

            {/* Thin Subtle Inline Note if no active trip */}
            {!activeTrip && (
              <div className="flex items-center justify-between gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 rounded-lg px-3 py-2">
                <span>سەرەتا گەشت دەست پێبکە بۆ تۆمارکردنی خوێندکاران.</span>
                {vehicle && (
                  <button
                    type="button"
                    disabled={startTripMut.isPending}
                    onClick={() => startTripMut.mutate()}
                    className="h-7 px-3 rounded-md text-[11px] font-semibold text-white bg-[#0d6e4f] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    دەستپێکردن
                  </button>
                )}
              </div>
            )}

            {/* Grouped One-Handed Student Rows */}
            {stopGroups.length === 0 ? (
              <div className="py-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-center text-sm text-slate-400">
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
                        <span className="w-5 h-5 rounded-full bg-[#0f172a] dark:bg-slate-700 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                          {group.orderIndex === 999 ? '•' : group.orderIndex}
                        </span>
                        <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {group.name}
                        </h3>
                      </div>
                      {group.scheduledTime && (
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
                          {group.scheduledTime}
                        </span>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {visible.map((student) => {
                        const rawStatus = boardingMap[student.id]?.status;
                        const isBoarded = rawStatus === 'BOARDED';
                        const isDropped = rawStatus === 'DROPPED_OFF' || rawStatus === 'DROPPED';
                        const isAbsent = rawStatus === 'ABSENT';

                        return (
                          <div
                            key={student.id}
                            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <h4 className="text-[15px] font-semibold text-[#0f172a] dark:text-white truncate">
                                  {student.studentName}
                                </h4>
                                <p className="text-xs text-slate-400 dark:text-slate-500 truncate mt-0.5">
                                  {group.name}
                                  {student.guardianName ? ` · ${student.guardianName}` : ''}
                                </p>
                              </div>

                              {student.guardianPhone && (
                                <a
                                  href={`tel:${student.guardianPhone}`}
                                  aria-label={`پەیوەندی بە ${student.guardianPhone}`}
                                  title={student.guardianPhone}
                                  className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-[#0d6e4f] dark:text-emerald-400 border border-slate-200/70 dark:border-slate-700 flex-shrink-0 active:scale-95 transition-transform"
                                >
                                  <Phone className="w-4 h-4" />
                                </a>
                              )}
                            </div>

                            {/* Large Thumb-Friendly Action Buttons */}
                            <div className="grid grid-cols-3 gap-2">
                              <button
                                type="button"
                                disabled={!activeTrip || boardingMut.isPending}
                                onClick={() =>
                                  boardingMut.mutate({
                                    studentId: student.id,
                                    status: 'BOARDED',
                                    busStopId: student.stopId,
                                  })
                                }
                                className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 transition-colors ${
                                  isBoarded
                                    ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
                                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 active:bg-slate-100'
                                }`}
                              >
                                <UserCheck className="w-4 h-4" />
                                <span>سواربوو</span>
                              </button>

                              <button
                                type="button"
                                disabled={!activeTrip || boardingMut.isPending}
                                onClick={() =>
                                  boardingMut.mutate({
                                    studentId: student.id,
                                    status: 'DROPPED_OFF',
                                    busStopId: student.stopId,
                                  })
                                }
                                className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 transition-colors ${
                                  isDropped
                                    ? 'bg-[#0f172a] dark:bg-slate-100 text-white dark:text-slate-900 border-[#0f172a] dark:border-slate-100'
                                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 active:bg-slate-100'
                                }`}
                              >
                                <ArrowDownToLine className="w-4 h-4" />
                                <span>دابەزی</span>
                              </button>

                              <button
                                type="button"
                                disabled={!activeTrip || boardingMut.isPending}
                                onClick={() =>
                                  boardingMut.mutate({
                                    studentId: student.id,
                                    status: 'ABSENT',
                                    busStopId: student.stopId,
                                  })
                                }
                                className={`h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 transition-colors ${
                                  isAbsent
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700 active:bg-slate-100'
                                }`}
                              >
                                <UserX className="w-4 h-4" />
                                <span>نەهات</span>
                              </button>
                            </div>
                          </div>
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
        {/* TAB 3: PROFILE & TRIPS (CLEAN NATIVE LIST)                     */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'ACCOUNT' && (
          <div className="p-4 space-y-5 pb-6">
            {/* Driver Identity Header Card with Top-Left Theme Toggle */}
            <div className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 p-5 flex flex-col items-center text-center space-y-2.5">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={mode === 'dark' ? 'دۆخی ڕووناک' : 'دۆخی تاریک'}
                title={mode === 'dark' ? 'دۆخی ڕووناک' : 'دۆخی تاریک'}
                className="absolute top-3.5 left-3.5 inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-amber-400 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition cursor-pointer"
              >
                {mode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <div className="w-16 h-16 rounded-full bg-[#0f172a] dark:bg-slate-800 text-white text-lg font-bold flex items-center justify-center tracking-wide border-2 border-slate-100 dark:border-slate-700">
                {driverInitials}
              </div>
              <div>
                <h2 className="text-lg font-bold text-[#0f172a] dark:text-slate-100">{user?.name}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {vehicle ? `${vehicle.model} · ${vehicle.plateNumber}` : 'بێ پاس'}
                  {primaryRoute?.name ? ` — ${primaryRoute.name}` : ''}
                </p>
                {(primaryRoute?.driverPhone || (user as any)?.phone) && (
                  <p className="text-xs font-mono text-slate-400 dark:text-slate-500 mt-0.5 tabular-nums" dir="ltr">
                    {primaryRoute?.driverPhone || (user as any)?.phone}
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
                <div className="text-[11px] text-slate-400 mt-0.5">گەشتەکان</div>
              </div>
              <div className="px-2">
                <div className="text-lg font-bold text-[#0f172a] dark:text-slate-100 tabular-nums">
                  {rewards.rewardCount ?? 0}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">خەڵات</div>
              </div>
              <div className="px-2">
                <div className="text-base font-bold text-[#0d6e4f] dark:text-emerald-400 tabular-nums">
                  {Number(rewards.totalRewardAmount || 0).toLocaleString()}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">د.ع پاداشت</div>
              </div>
            </div>

            {/* Recent Trips Mini-Cards */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  دوایین گەشتەکان
                </h3>
                {recentTrips.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTrips((p) => !p)}
                    className="text-[11px] font-semibold text-[#0d6e4f] dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {showAllTrips ? 'پیشاندانی کەمتر' : `بینینی هەمووی (${recentTrips.length})`}
                  </button>
                )}
              </div>

              {recentTrips.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 p-6 text-center text-xs text-slate-400">
                  هێشتا هیچ گەشتێکی تەواوبوو نییە.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(showAllTrips ? recentTrips : recentTrips.slice(0, 5)).map((t) => {
                    const dist = Number(t.distanceKm ?? 0);
                    const showDist = Number.isFinite(dist) && dist >= 0.05;
                    const distText = Number.isInteger(dist) ? String(dist) : dist.toFixed(1).replace(/\.0$/, '');
                    return (
                      <div
                        key={t.id}
                        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 px-4 py-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#0f172a] dark:text-slate-100 truncate">
                            {t.route?.name || t.vehicle?.plateNumber || 'گەشت'}
                          </span>
                          <span dir="ltr" className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap flex-shrink-0">
                            {fmtBaghdad(t.startedAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-[#0d6e4f] dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/50 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#0d6e4f] dark:bg-emerald-400" />
                              {t.startedVia === 'AUTO_GPS' ? 'خۆکار' : 'تەواوبوو'}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              <Clock className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">{fmtDuration(t.durationMinutes)}</span>
                            </span>
                          </div>

                          {showDist && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-[#0f172a] dark:text-slate-100 tabular-nums whitespace-nowrap flex-shrink-0">
                              {distText} کم
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clean Mobile Destructive Logout Button */}
            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-900/50 font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition"
            >
              <LogOut className="w-4 h-4" />
              <span>چوونەدەرەوە</span>
            </button>
          </div>
        )}
      </div>

      {/* ── Modern Bottom Navigation Bar ──────────────────────────────────── */}
      <nav className="grid grid-cols-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200/80 dark:border-slate-800 px-2 pb-[env(safe-area-inset-bottom)]">
        {[
          { id: 'MAP' as const, label: 'نەخشە', icon: MapPin },
          { id: 'STUDENTS' as const, label: 'خوێندکاران', icon: Users, badge: counts.pending > 0 ? counts.pending : undefined },
          { id: 'ACCOUNT' as const, label: 'پڕۆفایل', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative h-14 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                active ? 'text-[#0d6e4f] dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {active && (
                <span className="absolute top-0 h-0.5 w-6 bg-[#0d6e4f] dark:bg-emerald-400 rounded-full" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.badge != null && (
                  <span className="absolute -top-1.5 -start-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#0d6e4f] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-semibold leading-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* ── End-Trip Confirmation Sheet ───────────────────────────────────── */}
      {confirmEndOpen && (
        <div
          className="fixed inset-0 z-[1000] bg-slate-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !endTripMut.isPending && setConfirmEndOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200/70 dark:border-slate-800 px-5 pt-3 pb-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#0f172a] dark:text-white">
                  دڵنیایت لە کۆتاییهێنانی گەشت؟
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {primaryRoute?.name || vehicle?.plateNumber || 'گەشتی ئێستا'}
                </p>
              </div>
              <button
                type="button"
                disabled={endTripMut.isPending}
                onClick={() => setConfirmEndOpen(false)}
                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="داخستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/70 dark:border-slate-700/70 grid grid-cols-4 divide-x divide-x-reverse divide-slate-200 dark:divide-slate-700 py-2.5 text-center">
              <div>
                <div className="text-base font-bold text-[#0d6e4f] dark:text-emerald-400 tabular-nums">{counts.boarded}</div>
                <div className="text-[10px] text-slate-500">سواربوو</div>
              </div>
              <div>
                <div className="text-base font-bold text-[#0f172a] dark:text-white tabular-nums">{counts.droppedOff}</div>
                <div className="text-[10px] text-slate-500">دابەزی</div>
              </div>
              <div>
                <div className="text-base font-bold text-rose-600 dark:text-rose-400 tabular-nums">{counts.absent}</div>
                <div className="text-[10px] text-slate-500">نەهات</div>
              </div>
              <div>
                <div className="text-base font-bold text-slate-600 dark:text-slate-300 tabular-nums">{counts.pending}</div>
                <div className="text-[10px] text-slate-500">ماوە</div>
              </div>
            </div>

            {counts.pending > 0 && (
              <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-800/50 rounded-lg px-3 py-2 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                <span>هێشتا {counts.pending} خوێندکار تۆمار نەکراون.</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={endTripMut.isPending}
                onClick={() => setConfirmEndOpen(false)}
                className="h-12 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={endTripMut.isPending}
                onClick={() => endTripMut.mutate()}
                className="h-12 rounded-xl text-sm font-bold text-white bg-rose-600 active:bg-rose-700 cursor-pointer disabled:opacity-50"
              >
                {endTripMut.isPending ? 'چاوەڕوانبە...' : 'بەڵێ، کۆتایی بهێنە'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ── Geofence Override Confirmation Modal ────────────────────────── */}
      {geofencePrompt && (
        <div
          className="fixed inset-0 z-[1050] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !boardingMut.isPending && setGeofencePrompt(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200/70 dark:border-slate-800 px-5 pt-3 pb-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0f172a] dark:text-white">
                  دەرەوەی بازنەی وێستگە
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  پاسەکە {geofencePrompt.distanceMeters} مەتر دوورە لە وێستگە. دڵنیایت دەتەوێت تۆماری بکەیت؟
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={boardingMut.isPending}
                onClick={() => setGeofencePrompt(null)}
                className="h-11 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={boardingMut.isPending}
                onClick={() =>
                  boardingMut.mutate({
                    studentId: geofencePrompt.studentId,
                    status: geofencePrompt.status,
                    busStopId: geofencePrompt.busStopId,
                    lat: geofencePrompt.lat,
                    lng: geofencePrompt.lng,
                    forceOverride: true,
                  })
                }
                className="h-11 rounded-xl text-sm font-bold text-white bg-[#0d6e4f] active:bg-[#0a583f] cursor-pointer disabled:opacity-50"
              >
                {boardingMut.isPending ? 'چاوەڕوانبە...' : 'بەڵێ، تۆماری بکە'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Students Still Onboard Warning Modal ──────────────────────────── */}
      {onboardBlockError && (
        <div
          className="fixed inset-0 z-[1050] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOnboardBlockError(null)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-rose-200 dark:border-rose-900/60 px-5 pt-3 pb-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto sm:hidden" />
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                  {onboardBlockError.message}
                </h3>
                {onboardBlockError.students.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                    {onboardBlockError.students.map((name, i) => (
                      <li key={i} className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 flex-shrink-0" />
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
                className="h-11 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 cursor-pointer"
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
                className="h-11 rounded-xl text-sm font-bold text-white bg-[#0d6e4f] active:bg-[#0a583f] cursor-pointer"
              >
                چوون بۆ خوێندکاران
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
