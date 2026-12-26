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
  History,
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
          inset: 2,
          borderRadius: '50%',
          background: 'rgba(5,150,105,0.4)',
        }}
      />
      <div
        style={{
          position: 'relative',
          background: '#059669',
          color: '#fff',
          borderRadius: '50%',
          width: 38,
          height: 38,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '3px solid #fff',
          boxShadow: '0 4px 14px rgba(5,150,105,0.5)',
        }}
      >
        <Bus size={18} />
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
          background: '#4f46e5',
          color: '#fff',
          borderRadius: '50%',
          width: 26,
          height: 26,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 800,
          fontSize: 12,
          border: '2px solid #fff',
          boxShadow: '0 2px 8px rgba(79,70,229,0.4)',
        }}
      >
        {num}
      </div>,
    ),
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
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

type DriverTab = 'MAP' | 'STUDENTS' | 'ACCOUNT';
type StudentFilter = 'ALL' | 'PENDING' | 'BOARDED' | 'ABSENT';

export default function DriverPortal() {
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const { mode, toggleMode } = useThemeMode();

  const [tab, setTab] = useState<DriverTab>('MAP');
  const [studentFilter, setStudentFilter] = useState<StudentFilter>('ALL');
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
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
      toast.success('گەشت کۆتایی هات');
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onError: (e: any) => toast.error(e?.message || 'کۆتاییهێنان سەرکەوتوو نەبوو'),
  });

  const boardingMut = useMutation({
    mutationFn: (payload: { studentId: string; status: 'BOARDED' | 'DROPPED_OFF' | 'ABSENT'; busStopId?: string | null }) => {
      if (!activeTrip?.id) throw new Error('سەرەتا گەشت دەست پێبکە');
      return schoolTransportApi.logBoarding(activeTrip.id, {
        studentId: payload.studentId,
        status: payload.status,
        busStopId: payload.busStopId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['driver-me'] });
    },
    onError: (e: any) => toast.error(e?.message || 'تۆمارکردن سەرکەوتوو نەبوو'),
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
      <div className="flex-1 flex flex-col items-center justify-center p-6 gap-3">
        <div className="w-10 h-10 rounded-full border-4 border-indigo-200 border-t-indigo-600 animate-spin" />
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">بارکردنی زانیاری پاس...</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-hidden">
      {/* ── Content Area ──────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 1: LIVE TRIP & MAP                                            */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'MAP' && (
          <div className="flex flex-col h-full">
            {/* Compact Top Telemetry Bar */}
            <div className="px-3.5 py-2.5 bg-white dark:bg-[#161920] border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-[10px] bg-indigo-600 text-white flex items-center justify-center flex-shrink-0">
                  <Bus className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-sm font-extrabold truncate" dir="ltr">
                      {vehicle?.plateNumber || 'بێ پاس'}
                    </span>
                    {activeTrip?.startedVia === 'AUTO_GPS' && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                        خۆکار - GPS
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {primaryRoute ? primaryRoute.name : 'هێڵ دیاری نەکراوە'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {/* Accuracy Badge */}
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[11px] font-bold tabular-nums border ${
                    gps.liveAccuracyM == null
                      ? 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:border-slate-700'
                      : gps.liveAccuracyM <= 30
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : gps.liveAccuracyM <= 100
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  <LocateFixed className="w-3 h-3" />
                  {gps.liveAccuracyM != null ? `±${gps.liveAccuracyM} م` : 'GPS'}
                </span>

                {/* Wake Lock Badge */}
                <span
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-[8px] border ${
                    gps.wakeLockActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-50 text-slate-400 border-slate-200 dark:bg-slate-800 dark:border-slate-700'
                  }`}
                  title={gps.wakeLockActive ? 'شاشە چالاکە (Wake Lock)' : 'Wake Lock ناچالاکە'}
                >
                  <Smartphone className="w-4 h-4" />
                </span>

                {/* Offline Queue Badge */}
                {gps.offlineCount > 0 && (
                  <button
                    type="button"
                    onClick={() => gps.flushQueue()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200"
                  >
                    <Wifi className="w-3 h-3" />
                    {gps.offlineCount}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => driverQuery.refetch()}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] border border-[#E2E8F0] dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  aria-label="نوێکردنەوە"
                >
                  <RefreshCw className={`w-4 h-4 ${driverQuery.isFetching ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Full-Bleed Map (~60-65% viewport) */}
            <div className="relative flex-1 min-h-[340px] w-full">
              <MapContainer center={mapCenter} zoom={14} style={{ height: '100%', width: '100%', zIndex: 1 }}>
                <TileLayer
                  attribution="&copy; OpenStreetMap"
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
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
                  <Polyline positions={trailPoints} pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.85 }} />
                )}
              </MapContainer>

              {/* Floating GPS error pill if needed */}
              {gps.gpsError && (
                <div className="absolute top-3 inset-x-3 z-[500] px-3 py-2 rounded-[10px] bg-rose-600 text-white text-xs font-bold shadow-lg flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                  <span>{gps.gpsError}</span>
                </div>
              )}

              {/* Re-center on Bus floating button */}
              <button
                type="button"
                onClick={() => setRecenterSignal((s) => s + 1)}
                aria-label="سەنتەرکردن لەسەر پاس"
                title="سەنتەرکردن لەسەر پاس"
                className="absolute bottom-3 start-3 z-[500] inline-flex items-center gap-1.5 h-10 px-3 rounded-[10px] bg-white dark:bg-[#161920] text-[#0F172A] dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 shadow-md text-xs font-bold cursor-pointer active:scale-95 transition-transform"
              >
                <Crosshair className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>سەنتەرکردن لەسەر پاس</span>
              </button>
            </div>

            {/* Bottom Action Dock (Thumb-friendly 48px+ targets) */}
            <div className="px-4 py-3.5 bg-white dark:bg-[#161920] border-t border-[#E2E8F0] dark:border-slate-800 space-y-2.5">
              {!vehicle ? (
                <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold text-center">
                  هیچ پاس و هێڵێک بۆ تۆ تەرخان نەکراوە. تکایە پەیوەندی بە بەڕێوەبەرەوە بکە.
                </div>
              ) : (
                <>
                  {/* Status line */}
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A] dark:text-slate-100">
                      <span className="relative inline-flex h-2.5 w-2.5">
                        {gps.isTracking && (
                          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75 animate-ping" />
                        )}
                        <span
                          className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                            gps.isTracking ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                      </span>
                      {gps.isTracking
                        ? 'لە ئەرکدایە — شاشەکە بە کراوەیی بهێڵەوە'
                        : activeTrip
                        ? 'گەشت چالاکە — ناردنی GPS وەستاوە'
                        : 'لە گەراجە'}
                    </span>
                    {gps.lastSentAt && (
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums" dir="ltr">
                        {gps.lastSentAt.split(' ')[1]}
                      </span>
                    )}
                  </div>

                  {/* Primary Thumb Button */}
                  {activeTrip ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => gps.setIsTracking((p) => !p)}
                        className={`h-14 rounded-[12px] text-sm font-extrabold flex items-center justify-center gap-2 text-white cursor-pointer transition-colors ${
                          gps.isTracking ? 'bg-amber-600 active:bg-amber-700' : 'bg-emerald-600 active:bg-emerald-700'
                        }`}
                      >
                        <Radio className="w-5 h-5" />
                        <span>{gps.isTracking ? 'ڕاگرتنی GPS' : 'چالاککردنی GPS'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={endTripMut.isPending}
                        onClick={() => setConfirmEndOpen(true)}
                        className="h-14 rounded-[12px] text-sm font-extrabold flex items-center justify-center gap-2 text-white bg-rose-600 active:bg-rose-700 cursor-pointer disabled:opacity-50"
                      >
                        <Square className="w-4 h-4" />
                        <span>کۆتاییهێنان بە گەشت</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={startTripMut.isPending}
                        onClick={() => startTripMut.mutate()}
                        className="w-full h-14 rounded-[12px] text-base font-extrabold flex items-center justify-center gap-2 text-white bg-emerald-600 active:bg-emerald-700 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-5 h-5" />
                        <span>دەستپێکردنی گەشت</span>
                      </button>

                      {primaryRoute?.autoStartEnabled && (
                        <button
                          type="button"
                          onClick={() => gps.setIsTracking((p) => !p)}
                          className={`w-full h-11 rounded-[10px] text-xs font-bold flex items-center justify-center gap-2 border cursor-pointer ${
                            gps.isTracking
                              ? 'bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-900/30 dark:text-sky-300'
                              : 'bg-[#F8FAFC] text-slate-700 border-[#CBD5E1] dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <Radio className={`w-4 h-4 ${gps.isTracking ? 'animate-pulse text-sky-600' : ''}`} />
                          <span>
                            {gps.isTracking
                              ? 'چاودێری خۆکار چالاکە — ڕاگرتن'
                              : 'چاودێری خۆکار لە کاتی دەوامدا'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {gps.lastStatus && (
                    <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                      {gps.lastStatus}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 2: STUDENT ATTENDANCE (GROUPED BY STOP)                       */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'STUDENTS' && (
          <div className="p-4 space-y-4">
            {/* Live Summary Strip */}
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'سواربوو', val: counts.boarded, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700/50' },
                { label: 'دابەزی', val: counts.droppedOff, cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-700/50' },
                { label: 'نەهات', val: counts.absent, cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-700/50' },
                { label: 'ماوە', val: counts.pending, cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' },
              ].map((c) => (
                <div key={c.label} className={`rounded-[12px] border py-2.5 text-center ${c.cls}`}>
                  <div className="text-xl font-black tabular-nums leading-tight">{c.val}</div>
                  <div className="text-[11px] font-bold mt-0.5">{c.label}</div>
                </div>
              ))}
            </div>

            {/* Quick Filter Chips */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {[
                { id: 'ALL' as const, label: 'هەمووان' },
                { id: 'PENDING' as const, label: 'ماوەکان' },
                { id: 'BOARDED' as const, label: 'سواربوو' },
                { id: 'ABSENT' as const, label: 'نەهات' },
              ].map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setStudentFilter(chip.id)}
                  className={`h-10 px-4 rounded-full text-xs font-bold whitespace-nowrap border cursor-pointer transition-colors ${
                    studentFilter === chip.id
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-[#161920] text-slate-600 dark:text-slate-300 border-[#CBD5E1] dark:border-slate-700'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {/* Prompt if no active trip */}
            {!activeTrip && (
              <div className="p-4 rounded-[12px] bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 text-center space-y-2.5">
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  هیچ گەشتێکی چالاک نییە بۆ تۆمارکردنی خوێندکاران
                </p>
                {vehicle && (
                  <button
                    type="button"
                    disabled={startTripMut.isPending}
                    onClick={() => startTripMut.mutate()}
                    className="h-12 px-6 rounded-[12px] text-sm font-extrabold text-white bg-emerald-600 active:bg-emerald-700 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>دەستپێکردنی گەشت</span>
                  </button>
                )}
              </div>
            )}

            {/* Grouped by BusStop */}
            {stopGroups.length === 0 ? (
              <div className="p-8 rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800 text-center text-sm text-slate-500">
                هیچ خوێندکارێک بۆ ئەم هێڵە تۆمار نەکراوە.
              </div>
            ) : (
              stopGroups.map((group) => {
                const visible = group.students.filter(filterStudent);
                if (visible.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center">
                          {group.orderIndex === 999 ? '•' : group.orderIndex}
                        </span>
                        <h3 className="text-sm font-extrabold text-[#0F172A] dark:text-slate-100">
                          {group.name}
                        </h3>
                      </div>
                      {group.scheduledTime && (
                        <span className="text-xs font-mono text-slate-500" dir="ltr">
                          {group.scheduledTime}
                        </span>
                      )}
                    </div>

                    {visible.map((student) => {
                      const rawStatus = boardingMap[student.id]?.status;
                      const isBoarded = rawStatus === 'BOARDED';
                      const isDropped = rawStatus === 'DROPPED_OFF' || rawStatus === 'DROPPED';
                      const isAbsent = rawStatus === 'ABSENT';

                      return (
                        <div
                          key={student.id}
                          className="p-3.5 rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="text-base font-extrabold text-[#0F172A] dark:text-slate-100 truncate">
                                {student.studentName}
                              </h4>
                              {student.guardianName && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {student.guardianName}
                                </p>
                              )}
                            </div>

                            {student.guardianPhone && (
                              <a
                                href={`tel:${student.guardianPhone}`}
                                className="inline-flex items-center justify-center gap-1.5 h-12 px-3.5 rounded-[10px] bg-slate-100 dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 border border-[#CBD5E1] dark:border-slate-700 text-xs font-bold flex-shrink-0"
                              >
                                <Phone className="w-4 h-4 text-emerald-600" />
                                <span dir="ltr">{student.guardianPhone}</span>
                              </a>
                            )}
                          </div>

                          {/* 3 Large 48px+ 1-Tap Status Buttons */}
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
                              className={`h-12 rounded-[10px] text-xs font-extrabold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-45 transition-colors ${
                                isBoarded
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800/60'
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
                              className={`h-12 rounded-[10px] text-xs font-extrabold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-45 transition-colors ${
                                isDropped
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800/60'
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
                              className={`h-12 rounded-[10px] text-xs font-extrabold flex items-center justify-center gap-1 border cursor-pointer disabled:opacity-45 transition-colors ${
                                isAbsent
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800/60'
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
                );
              })
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* TAB 3: HISTORY & ACCOUNT (ZERO HR ITEMS)                          */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        {tab === 'ACCOUNT' && (
          <div className="p-4 space-y-4">
            {/* Driver Identity & Bus Card */}
            <div className="p-4 rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-[12px] bg-indigo-600 text-white flex items-center justify-center">
                    <Bus className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold">{user?.name}</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">شۆفێری پاسی مەکتەب</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  شۆفێر
                </span>
              </div>

              <div className="p-3 rounded-[10px] bg-[#F8FAFC] dark:bg-slate-900/60 border border-[#E2E8F0] dark:border-slate-800 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">پاس:</span>
                  <span className="font-bold font-mono" dir="ltr">
                    {vehicle ? `${vehicle.plateNumber} — ${vehicle.model}` : 'تەرخان نەکراوە'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">هێڵ:</span>
                  <span className="font-bold">{primaryRoute?.name || 'تەرخان نەکراوە'}</span>
                </div>
              </div>
            </div>

            {/* Reward Stats */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-1">
                  <Award className="w-4 h-4 text-amber-500" />
                  <span>کۆی پاداشتەکان</span>
                </div>
                <div className="text-lg font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {Number(rewards.totalRewardAmount || 0).toLocaleString()} د.ع
                </div>
              </div>
              <div className="p-4 rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-1">
                  <CheckCircle2 className="w-4 h-4 text-indigo-500" />
                  <span>گەشتە تەواوبووەکان</span>
                </div>
                <div className="text-lg font-black tabular-nums">{recentTrips.length}</div>
              </div>
            </div>

            {/* Recent Trips */}
            <div className="rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 bg-[#F8FAFC] dark:bg-slate-900/60 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold">دواین گەشتەکان</h3>
              </div>
              {recentTrips.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">هێشتا هیچ گەشتێکی تەواوبوو نییە.</div>
              ) : (
                <div className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
                  {recentTrips.map((t) => (
                    <div key={t.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold">{t.route?.name || t.vehicle?.plateNumber || 'گەشت'}</span>
                          {t.startedVia === 'AUTO_GPS' && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                              خۆکار
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 flex items-center gap-2">
                          <Clock className="w-3 h-3" />
                          <span dir="ltr" className="font-mono">{fmtBaghdad(t.startedAt)}</span>
                          <span>• {t.durationMinutes} خولەک</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-bold">
                          <span className="text-emerald-700 dark:text-emerald-400">سوار: {t.boardingCounts?.boarded ?? 0}</span>
                          <span className="text-blue-700 dark:text-blue-400">دابەزی: {t.boardingCounts?.droppedOff ?? 0}</span>
                          <span className="text-rose-700 dark:text-rose-400">نەهات: {t.boardingCounts?.absent ?? 0}</span>
                        </div>
                      </div>
                      <span className="font-black text-sm tabular-nums whitespace-nowrap">
                        {Number(t.distanceKm ?? 0)} کم
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Theme & Logout Controls */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={toggleMode}
                className="h-12 rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {mode === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-indigo-600" />}
                <span>{mode === 'dark' ? 'ڕووناک' : 'تاریک'}</span>
              </button>

              <button
                type="button"
                onClick={() => logout()}
                className="h-12 rounded-[12px] bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>چوونەدەرەوە</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Fixed Bottom Navigation (Exactly 3 Tabs) ──────────────────────── */}
      <nav className="grid grid-cols-3 bg-white dark:bg-[#161920] border-t border-[#E2E8F0] dark:border-slate-800 px-2 pb-[env(safe-area-inset-bottom)]">
        {[
          { id: 'MAP' as const, label: 'گەشت و نەخشە', icon: MapPin },
          { id: 'STUDENTS' as const, label: 'خوێندکاران', icon: Users, badge: counts.pending > 0 ? counts.pending : undefined },
          { id: 'ACCOUNT' as const, label: 'گەشتەکان و هەژمار', icon: History },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative h-16 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {item.badge != null && (
                  <span className="absolute -top-1.5 -start-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-bold leading-tight">{item.label}</span>
              {active && <span className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-indigo-600" />}
            </button>
          );
        })}
      </nav>

      {/* ── End-Trip Confirmation Sheet ───────────────────────────────────── */}
      {confirmEndOpen && (
        <div
          className="fixed inset-0 z-[1000] bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !endTripMut.isPending && setConfirmEndOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-[16px] sm:rounded-[12px] bg-white dark:bg-[#161920] border border-[#E2E8F0] dark:border-slate-800 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#0F172A] dark:text-slate-100">
                  دڵنیایت لە کۆتاییهێنانی گەشت؟
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {primaryRoute?.name || vehicle?.plateNumber || 'گەشتی ئێستا'}
                </p>
              </div>
              <button
                type="button"
                disabled={endTripMut.isPending}
                onClick={() => setConfirmEndOpen(false)}
                className="w-8 h-8 rounded-[8px] inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="داخستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
              <div className="p-2 rounded-[8px] bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                <div className="text-base font-black tabular-nums">{counts.boarded}</div>
                <div>سواربوو</div>
              </div>
              <div className="p-2 rounded-[8px] bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                <div className="text-base font-black tabular-nums">{counts.droppedOff}</div>
                <div>دابەزی</div>
              </div>
              <div className="p-2 rounded-[8px] bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300">
                <div className="text-base font-black tabular-nums">{counts.absent}</div>
                <div>نەهات</div>
              </div>
              <div className="p-2 rounded-[8px] bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <div className="text-base font-black tabular-nums">{counts.pending}</div>
                <div>ماوە</div>
              </div>
            </div>

            {counts.pending > 0 && (
              <div className="p-2.5 rounded-[8px] bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 flex-shrink-0" />
                <span>هێشتا {counts.pending} خوێندکار تۆمار نەکراون.</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={endTripMut.isPending}
                onClick={() => setConfirmEndOpen(false)}
                className="h-12 rounded-[10px] text-sm font-bold text-slate-700 dark:text-slate-200 bg-[#F1F5F9] dark:bg-slate-800 hover:bg-slate-200 cursor-pointer"
              >
                پاشگەزبوونەوە
              </button>
              <button
                type="button"
                disabled={endTripMut.isPending}
                onClick={() => endTripMut.mutate()}
                className="h-12 rounded-[10px] text-sm font-extrabold text-white bg-rose-600 active:bg-rose-700 cursor-pointer disabled:opacity-50"
              >
                {endTripMut.isPending ? 'چاوەڕوانبە...' : 'بەڵێ، کۆتایی بهێنە'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
