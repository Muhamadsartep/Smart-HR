import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Drawer,
  CircularProgress,
  Tooltip,
  Checkbox,
  FormControlLabel,
} from '@mui/material';
import {
  Bus,
  MapPin,
  History,
  Award,
  Users,
  Plus,
  Play,
  Square,
  Navigation,
  Trash2,
  Eye,
  RefreshCw,
  CheckCircle2,
  Clock,
  Route as RouteIcon,
  RotateCcw,
  Compass,
  Phone,
  Edit2,
  X,
  Car,
  UserPlus,
  ArrowUpRight,
  Bell,
  AlertTriangle,
  WifiOff,
  CheckCheck,
  LocateFixed,
  Radio,
  Wifi,
  ShieldAlert,
  Smartphone,
  Pause,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { schoolTransportApi } from '../services/api';
import { vehiclesApi } from '../services/vehiclesApi';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import { getPositionWithFallback } from '../utils/getPosition';
import { useDriverLiveTracking } from '../hooks/useDriverLiveTracking';
import { toast } from '../lib/toast';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const busMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#d97706',
        color: '#fff',
        borderRadius: '50%',
        padding: 6,
        border: '2px solid #fff',
        boxShadow: '0 2px 8px rgba(0,0,0,0.35)',
      }}
    >
      <Bus size={18} />
    </div>,
  ),
  className: '',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const stopMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#4f46e5',
        color: '#fff',
        borderRadius: '50%',
        padding: 4,
        border: '2px solid #fff',
        boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
      }}
    >
      <MapPin size={14} />
    </div>,
  ),
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function LiveMapBounds({ points, fitKey }: { points: Array<[number, number]>; fitKey: string }) {
  const map = useMap();
  const lastFittedKeyRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (points.length === 0) return;
    if (lastFittedKeyRef.current === fitKey) return;
    lastFittedKeyRef.current = fitKey;
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
    }
  }, [fitKey, points, map]);
  return null;
}

const playbackStartIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#16a34a', color: '#fff', borderRadius: '50%', width: 18, height: 18, border: '3px solid #fff', boxShadow: '0 2px 6px rgba(22,163,74,0.45)' }} />,
  ),
  className: '',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const playbackEndIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#dc2626', color: '#fff', borderRadius: '50%', width: 18, height: 18, border: '3px solid #fff', boxShadow: '0 2px 6px rgba(220,38,38,0.45)' }} />,
  ),
  className: '',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const playbackBusIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#2563eb', color: '#fff', borderRadius: '50%', padding: 6, border: '3px solid #fff', boxShadow: '0 4px 14px rgba(37,99,235,0.5)' }}>
      <Bus size={16} />
    </div>,
  ),
  className: '',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

const playbackStopIconCache = new Map<number, L.DivIcon>();
function getPlaybackStopIcon(num: number): L.DivIcon {
  const cached = playbackStopIconCache.get(num);
  if (cached) return cached;
  const icon = L.divIcon({
    html: renderToStaticMarkup(
      <div style={{ background: '#4f46e5', color: '#fff', borderRadius: '50%', width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 11, border: '2px solid #fff', boxShadow: '0 2px 6px rgba(79,70,229,0.4)' }}>
        {num}
      </div>,
    ),
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
  playbackStopIconCache.set(num, icon);
  return icon;
}

function fmtBaghdadTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function TripPlaybackSection({ details }: { details: any }) {
  const logs: any[] = details?.locationLogs ?? [];
  const stops: any[] = details?.route?.stops ?? [];
  const [playbackIdx, setPlaybackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 5 | 10>(1);

  // Reset & pause when switching trip ID
  useEffect(() => {
    setPlaybackIdx(0);
    setIsPlaying(false);
    setSpeed(1);
  }, [details?.id]);

  // Playback timer; auto-pause at the last point
  useEffect(() => {
    if (!isPlaying || logs.length <= 1) return;
    if (playbackIdx >= logs.length - 1) {
      setIsPlaying(false);
      return;
    }
    const intervalMs = Math.max(80, Math.round(900 / speed));
    const timer = window.setInterval(() => {
      setPlaybackIdx((prev) => {
        if (prev + 1 >= logs.length - 1) {
          setIsPlaying(false);
          return logs.length - 1;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speed, logs.length, playbackIdx]);

  if (logs.length === 0) return null;

  const safeIdx = Math.min(playbackIdx, logs.length - 1);
  const currentPt = logs[safeIdx];
  const fullPath: Array<[number, number]> = logs.map((l) => [l.latitude, l.longitude]);
  const traversedPath: Array<[number, number]> = logs.slice(0, safeIdx + 1).map((l) => [l.latitude, l.longitude]);
  const fitPoints: Array<[number, number]> = [
    ...fullPath,
    ...stops.map((s) => [s.latitude, s.longitude] as [number, number]),
  ];

  const handleTogglePlay = () => {
    if (safeIdx >= logs.length - 1) {
      setPlaybackIdx(0);
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  return (
    <div className="rounded-[10px] border border-[#E2E8F0] overflow-hidden bg-white">
      <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[#0F172A] inline-flex items-center gap-1.5">
          <Play className="w-3.5 h-3.5 text-indigo-600" />
          <span>لێدانەوەی گەشت لەسەر نەخشە</span>
        </span>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono tabular-nums" dir="ltr">
            {fmtBaghdadTimeOnly(currentPt?.recordedAt)}
          </span>
          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 tabular-nums">
            {currentPt?.speed != null ? `${currentPt.speed} کم/ک` : '— کم/ک'}
          </span>
          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 tabular-nums" dir="ltr">
            {currentPt?.accuracy != null ? `±${Math.round(currentPt.accuracy)}m` : '±—m'}
          </span>
          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 tabular-nums">
            خاڵی {safeIdx + 1} لە {logs.length}
          </span>
        </div>
      </div>

      <div className="h-[360px] w-full">
        <MapContainer
          center={fullPath[0]}
          zoom={14}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution="&copy; OpenStreetMap"
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LiveMapBounds fitKey={`playback-${details.id}`} points={fitPoints} />

          {/* Full path dashed slate-blue */}
          {fullPath.length > 1 && (
            <Polyline positions={fullPath} pathOptions={{ color: '#64748b', weight: 3, opacity: 0.65, dashArray: '6 8' }} />
          )}

          {/* Traversed path bold solid blue */}
          {traversedPath.length > 1 && (
            <Polyline positions={traversedPath} pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.95 }} />
          )}

          {/* Numbered route stops */}
          {stops.map((s, idx) => (
            <Marker key={s.id} position={[s.latitude, s.longitude]} icon={getPlaybackStopIcon(s.orderIndex || idx + 1)}>
              <Popup>
                <strong>{s.name}</strong>
                {s.scheduledTime ? ` • ${s.scheduledTime}` : ''}
              </Popup>
            </Marker>
          ))}

          {/* Start / End markers */}
          <Marker position={fullPath[0]} icon={playbackStartIcon}>
            <Popup>خاڵی دەستپێک • {fmtBaghdadTimeOnly(logs[0].recordedAt)}</Popup>
          </Marker>
          {fullPath.length > 1 && (
            <Marker position={fullPath[fullPath.length - 1]} icon={playbackEndIcon}>
              <Popup>خاڵی کۆتایی • {fmtBaghdadTimeOnly(logs[logs.length - 1].recordedAt)}</Popup>
            </Marker>
          )}

          {/* Moving Bus Marker */}
          {currentPt && (
            <Marker position={[currentPt.latitude, currentPt.longitude]} icon={playbackBusIcon}>
              <Popup>
                <div><strong>{fmtBaghdadTimeOnly(currentPt.recordedAt)}</strong></div>
                <div>{currentPt.speed != null ? `${currentPt.speed} کم/ک` : '—'}</div>
              </Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* Controls Bar */}
      <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2">
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={Math.max(0, logs.length - 1)}
            value={safeIdx}
            onChange={(e) => {
              setIsPlaying(false);
              setPlaybackIdx(Number(e.target.value));
            }}
            className="flex-1 accent-indigo-600 cursor-pointer"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeIdx <= 0}
              onClick={() => { setIsPlaying(false); setPlaybackIdx((p) => Math.max(0, p - 1)); }}
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-[#CBD5E1] bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              title="هەنگاوی پێشوو"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? 'وەستان' : 'لێدان'}</span>
            </button>

            <button
              type="button"
              disabled={safeIdx >= logs.length - 1}
              onClick={() => { setIsPlaying(false); setPlaybackIdx((p) => Math.min(logs.length - 1, p + 1)); }}
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-[#CBD5E1] bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              title="هەنگاوی دواتر"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {([1, 2, 5, 10] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`h-7 px-2 rounded-[6px] text-[11px] font-bold border cursor-pointer tabular-nums ${
                  speed === sp
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-[#CBD5E1] hover:bg-slate-100'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const KALAR_DEFAULT: [number, number] = [34.6289, 45.3219];

const KURDISH_SHIFT_DAYS = [
  { id: 6, label: 'شەممە' },
  { id: 0, label: 'یەکشەممە' },
  { id: 1, label: 'دووشەممە' },
  { id: 2, label: 'سێشەممە' },
  { id: 3, label: 'چوارشەممە' },
  { id: 4, label: 'پێنجشەممە' },
  { id: 5, label: 'هەینی' },
];

const selectedStopMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#dc2626',
        color: '#fff',
        borderRadius: '50%',
        padding: 5,
        border: '2px solid #fff',
        boxShadow: '0 2px 10px rgba(220,38,38,0.45)',
      }}
    >
      <MapPin size={16} />
    </div>,
  ),
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const alertMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#ea580c',
        color: '#fff',
        borderRadius: '50%',
        padding: 6,
        border: '2px solid #fff',
        boxShadow: '0 2px 10px rgba(234,88,12,0.45)',
      }}
    >
      <AlertTriangle size={16} />
    </div>,
  ),
  className: '',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
});

function StopPickerClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function StopPickerCenterSync({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, Math.max(map.getZoom(), 14));
  }, [center[0], center[1], map]);
  return null;
}

function fmtBaghdad(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatDistanceKm(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  const rounded = Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
  return `${rounded} کم`;
}

// Reusable Tailwind tokens matching FleetManagement & StaffDirectory without triggering index.css 20px !important override
const PANEL_CLS =
  'bg-white dark:bg-[#1a1d24] rounded-[12px] border border-[#E2E8F0] dark:border-slate-700/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

const INPUT_CLS =
  'w-full h-10 px-3 text-sm rounded-[8px] border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-colors';

const TH_CLS =
  'px-4 py-3 text-xs font-bold text-[#0F172A] dark:text-slate-200 bg-[#F8FAFC] dark:bg-slate-900/80 border-b border-[#E2E8F0] dark:border-slate-700 whitespace-nowrap text-right';

const TD_CLS =
  'px-4 py-3 text-sm text-[#1E293B] dark:text-slate-200 border-b border-[#F1F5F9] dark:border-slate-800/80';

function LiveDot({ color = 'bg-emerald-500', ping = true }: { color?: string; ping?: boolean }) {
  return (
    <span className="relative inline-flex h-2 w-2 flex-shrink-0">
      {ping && (
        <span
          className={`absolute inline-flex h-full w-full rounded-full ${color} opacity-75 animate-ping`}
        />
      )}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${color}`} />
    </span>
  );
}

const DIALOG_PAPER_SX = {
  borderRadius: '12px',
  border: '1px solid #E2E8F0',
  boxShadow: '0 20px 50px rgba(15,23,42,0.12)',
};

export default function SchoolTransport() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.HR_MANAGER ||
    user?.isTenantAdmin ||
    user?.isPlatformAdmin;

  const [tab, setTab] = useState<0 | 1 | 2 | 3>(0);

  // Live map modal state (ONLY opened for buses with an ACTIVE trip)
  const [liveMapBusId, setLiveMapBusId] = useState<string | null>(null);

  // Start trip modal
  const [startTripBus, setStartTripBus] = useState<any | null>(null);
  const [startTripRouteId, setStartTripRouteId] = useState('');
  const [startTripNotes, setStartTripNotes] = useState('');

  // Route create/edit modal
  const [routeModalOpen, setRouteModalOpen] = useState(false);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeForm, setRouteForm] = useState({
    name: '',
    code: '',
    vehicleId: '',
    driverEmployeeId: '',
    driverName: '',
    driverPhone: '',
    autoStartEnabled: false,
    shiftStart: '07:00',
    shiftEnd: '09:00',
    shiftDays: [0, 1, 2, 3, 4, 6] as number[],
    startMinDistanceMeters: 40,
    startMinSpeedKmh: 8,
  });

  // Driver Browser Live Mode target (shared hook: watchPosition + Wake Lock + offline queue)
  const [driverModeTarget, setDriverModeTarget] = useState<{
    bus: any;
    routeId?: string;
    mode: 'TRIP' | 'AUTO_WATCH';
    tripId?: string;
  } | null>(null);

  const liveTrackingTarget = useMemo(
    () =>
      driverModeTarget
        ? {
            vehicleId: driverModeTarget.bus?.id,
            routeId: driverModeTarget.routeId,
            mode: driverModeTarget.mode,
            tripId: driverModeTarget.tripId,
          }
        : null,
    [driverModeTarget],
  );

  const {
    isTracking: isDriverTracking,
    setIsTracking: setIsDriverTracking,
    wakeLockActive,
    wakeLockSupported,
    liveAccuracyM,
    liveSpeedKmh,
    lastSentAt,
    lastStatus: lastDriverStatus,
    gpsError: driverGpsError,
    offlineCount,
    flushQueue: flushOfflineGpsQueue,
  } = useDriverLiveTracking({
    target: liveTrackingTarget,
    onAutoStarted: (tripId) => {
      toast.success('گەشت بە شێوەی خۆکار دەستی پێکرد!');
      setDriverModeTarget((prev) => (prev ? { ...prev, mode: 'TRIP', tripId } : prev));
      invalidateAll();
    },
    onTripLogged: (tripId) => {
      setDriverModeTarget((prev) => (prev ? { ...prev, mode: 'TRIP', tripId } : prev));
    },
  });

  // Stops modal (Interactive Map Picker)
  const [stopRouteId, setStopRouteId] = useState<string | null>(null);
  const [stopForm, setStopForm] = useState({
    name: '',
    latitude: KALAR_DEFAULT[0],
    longitude: KALAR_DEFAULT[1],
    radiusMeters: 150,
    orderIndex: '1',
    scheduledTime: '07:30',
  });
  const [locatingStopGps, setLocatingStopGps] = useState(false);

  // Alerts filters & map preview modal
  const [alertFilter, setAlertFilter] = useState({
    type: '',
    routeId: '',
    vehicleId: '',
    unreadOnly: false,
    from: '',
    to: '',
  });
  const [selectedAlert, setSelectedAlert] = useState<any | null>(null);

  // Student slide-over drawer
  const [studentDrawerOpen, setStudentDrawerOpen] = useState(false);
  const [studentDrawerRouteId, setStudentDrawerRouteId] = useState<string>('');
  const [studentDrawerTitle, setStudentDrawerTitle] = useState<string>('بەڕێوەبردنی خوێندکاران');
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [studentForm, setStudentForm] = useState({
    studentName: '',
    guardianName: '',
    guardianPhone: '',
    routeId: '',
    stopId: '',
  });

  // History filters & detail dialog
  const [histFilter, setHistFilter] = useState({
    routeId: '',
    vehicleId: '',
    driverEmployeeId: '',
    from: '',
    to: '',
  });
  const [selectedHistoryTrip, setSelectedHistoryTrip] = useState<any | null>(null);
  const [showRawGpsTable, setShowRawGpsTable] = useState(false);

  // Reward form
  const [rewardForm, setRewardForm] = useState({
    driverEmployeeId: '',
    driverName: '',
    tripId: '',
    amount: '',
    reason: '',
    syncToPayrollBonus: true,
  });

  const hasActiveHistoryFilters = Boolean(
    histFilter.routeId ||
      histFilter.vehicleId ||
      histFilter.driverEmployeeId ||
      histFilter.from ||
      histFilter.to,
  );

  // ── Queries ────────────────────────────────────────────────────────────────
  const busesQuery = useQuery({
    queryKey: ['st-buses'],
    queryFn: () => schoolTransportApi.getBuses(),
    refetchInterval: liveMapBusId ? 10_000 : 20_000,
  });

  const fleetVehiclesQuery = useQuery({
    queryKey: ['fleet-vehicles-picker'],
    queryFn: () => vehiclesApi.getAll(),
    enabled: routeModalOpen,
  });

  const routesQuery = useQuery({
    queryKey: ['st-routes'],
    queryFn: () => schoolTransportApi.getRoutes(),
  });

  const driversQuery = useQuery({
    queryKey: ['st-drivers'],
    queryFn: () => schoolTransportApi.getDrivers(),
  });

  const studentsQuery = useQuery({
    queryKey: ['st-students', studentDrawerRouteId],
    queryFn: () => schoolTransportApi.getStudents(studentDrawerRouteId || undefined),
    enabled: studentDrawerOpen,
  });

  const historyQuery = useQuery({
    queryKey: ['st-history', histFilter],
    queryFn: () => schoolTransportApi.getHistory(histFilter),
    enabled: tab === 1 || tab === 2,
  });

  const rewardsQuery = useQuery({
    queryKey: ['st-rewards'],
    queryFn: () => schoolTransportApi.getRewards(),
    enabled: tab === 2,
  });

  const alertsQuery = useQuery({
    queryKey: ['st-alerts', alertFilter],
    queryFn: () => schoolTransportApi.getAlerts(alertFilter),
    refetchInterval: 20_000,
  });

  const tripDetailsQuery = useQuery({
    queryKey: ['st-trip-details', selectedHistoryTrip?.id],
    queryFn: () => schoolTransportApi.getTripDetails(selectedHistoryTrip!.id),
    enabled: Boolean(selectedHistoryTrip?.id),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['st-buses'] });
    queryClient.invalidateQueries({ queryKey: ['st-routes'] });
    queryClient.invalidateQueries({ queryKey: ['st-students'] });
    queryClient.invalidateQueries({ queryKey: ['st-history'] });
    queryClient.invalidateQueries({ queryKey: ['st-rewards'] });
    queryClient.invalidateQueries({ queryKey: ['st-alerts'] });
  };

  // ── Mutations ──────────────────────────────────────────────────────────────
  const startTripMut = useMutation({
    mutationFn: async () => {
      if (!startTripBus) return;
      let startLat: number | undefined;
      let startLng: number | undefined;
      try {
        const pos = await getPositionWithFallback();
        startLat = pos.latitude;
        startLng = pos.longitude;
      } catch {
        // Optional when GPS unavailable on desktop
      }
      return schoolTransportApi.startTrip({
        vehicleId: startTripBus.id,
        routeId: startTripRouteId || null,
        startLat,
        startLng,
        notes: startTripNotes || undefined,
      });
    },
    onSuccess: (createdTrip: any) => {
      toast.success('گەشت دەستی پێکرد');
      const busRef = startTripBus;
      const routeRef = startTripRouteId;
      setStartTripBus(null);
      setStartTripRouteId('');
      setStartTripNotes('');
      invalidateAll();
      if (busRef && createdTrip?.id) {
        setDriverModeTarget({
          bus: busRef,
          routeId: routeRef || createdTrip.routeId || undefined,
          mode: 'TRIP',
          tripId: createdTrip.id,
        });
        setIsDriverTracking(true);
      }
    },
    onError: (e: any) => toast.error(e?.message || 'دەستپێکردنی گەشت سەرکەوتوو نەبوو'),
  });

  const endTripMut = useMutation({
    mutationFn: async (tripId: string) => {
      let endLat: number | undefined;
      let endLng: number | undefined;
      try {
        const pos = await getPositionWithFallback();
        endLat = pos.latitude;
        endLng = pos.longitude;
      } catch {
        /* desktop optional */
      }
      return schoolTransportApi.endTrip(tripId, { endLat, endLng });
    },
    onSuccess: () => {
      toast.success('گەشت کۆتایی هات و مەودا هەژمارکرا');
      setLiveMapBusId(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'کۆتاییهێنانی گەشت سەرکەوتوو نەبوو'),
  });

  const pingLocationMut = useMutation({
    mutationFn: async (tripId: string) => {
      const pos = await getPositionWithFallback();
      return schoolTransportApi.logLocation(tripId, {
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
      });
    },
    onSuccess: () => {
      toast.success('شوێنی GPS تۆمارکرا');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'ناردنی شوێن سەرکەوتوو نەبوو'),
  });

  const saveRouteMut = useMutation({
    mutationFn: () => {
      const payload = {
        name: routeForm.name.trim(),
        code: routeForm.code.trim(),
        vehicleId: routeForm.vehicleId || null,
        driverEmployeeId: routeForm.driverEmployeeId || null,
        driverName: routeForm.driverName.trim() || null,
        driverPhone: routeForm.driverPhone.trim() || null,
        autoStartEnabled: routeForm.autoStartEnabled,
        shiftStart: routeForm.autoStartEnabled ? routeForm.shiftStart || null : null,
        shiftEnd: routeForm.autoStartEnabled ? routeForm.shiftEnd || null : null,
        shiftDays: routeForm.shiftDays,
        startMinDistanceMeters: Number(routeForm.startMinDistanceMeters) || 40,
        startMinSpeedKmh: Number(routeForm.startMinSpeedKmh) || 8,
      };
      return editingRouteId
        ? schoolTransportApi.updateRoute(editingRouteId, payload)
        : schoolTransportApi.createRoute(payload);
    },
    onSuccess: () => {
      toast.success(editingRouteId ? 'هێڵ نوێکرایەوە' : 'هێڵ زیادکرا');
      closeRouteModal();
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'پاشەکەوتکردنی هێڵ سەرکەوتوو نەبوو'),
  });

  const deleteRouteMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.deleteRoute(id),
    onSuccess: () => {
      toast.success('هێڵ سڕایەوە');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'سڕینەوە سەرکەوتوو نەبوو'),
  });

  const addStopMut = useMutation({
    mutationFn: () => {
      if (!stopRouteId) throw new Error('Route missing');
      return schoolTransportApi.addStop(stopRouteId, {
        name: stopForm.name.trim(),
        latitude: stopForm.latitude,
        longitude: stopForm.longitude,
        radiusMeters: stopForm.radiusMeters,
        orderIndex: Number(stopForm.orderIndex) || 1,
        scheduledTime: stopForm.scheduledTime || undefined,
      });
    },
    onSuccess: () => {
      toast.success('وێستگە زیادکرا');
      setStopForm((prev) => ({
        name: '',
        latitude: prev.latitude,
        longitude: prev.longitude,
        radiusMeters: 150,
        orderIndex: String((currentStopRoute?.stops?.length ?? 0) + 2),
        scheduledTime: '07:30',
      }));
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'زیادکردنی وێستگە سەرکەوتوو نەبوو'),
  });

  const markAlertReadMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.markAlertRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['st-alerts'] });
    },
    onError: (e: any) => toast.error(e?.message || 'نەتوانرا نوێ بکرێتەوە'),
  });

  const markAllAlertsReadMut = useMutation({
    mutationFn: () => schoolTransportApi.markAllAlertsRead(),
    onSuccess: () => {
      toast.success('هەموو ئاگادارییەکان وەک خوێندراوە دیاری کران');
      queryClient.invalidateQueries({ queryKey: ['st-alerts'] });
    },
    onError: (e: any) => toast.error(e?.message || 'نەتوانرا نوێ بکرێتەوە'),
  });

  const deleteStopMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.deleteStop(id),
    onSuccess: () => {
      toast.success('وێستگە سڕایەوە');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'سڕینەوە سەرکەوتوو نەبوو'),
  });

  const saveStudentMut = useMutation({
    mutationFn: () => {
      const payload = {
        routeId: studentForm.routeId,
        stopId: studentForm.stopId || null,
        studentName: studentForm.studentName.trim(),
        guardianName: studentForm.guardianName.trim() || undefined,
        guardianPhone: studentForm.guardianPhone.trim() || undefined,
      };
      return editingStudentId
        ? schoolTransportApi.updateStudent(editingStudentId, payload)
        : schoolTransportApi.createStudent(payload);
    },
    onSuccess: () => {
      toast.success(editingStudentId ? 'زانیاری خوێندکار نوێکرایەوە' : 'خوێندکار زیادکرا');
      setEditingStudentId(null);
      setStudentForm((prev) => ({
        studentName: '',
        guardianName: '',
        guardianPhone: '',
        routeId: studentDrawerRouteId || prev.routeId,
        stopId: '',
      }));
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'پاشەکەوتکردنی خوێندکار سەرکەوتوو نەبوو'),
  });

  const deleteStudentMut = useMutation({
    mutationFn: (id: string) => schoolTransportApi.deleteStudent(id),
    onSuccess: () => {
      toast.success('خوێندکار سڕایەوە');
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'سڕینەوە سەرکەوتوو نەبوو'),
  });

  const awardRewardMut = useMutation({
    mutationFn: () =>
      schoolTransportApi.awardReward({
        driverEmployeeId: rewardForm.driverEmployeeId || null,
        driverName: rewardForm.driverName || undefined,
        tripId: rewardForm.tripId || null,
        amount: Number(rewardForm.amount),
        reason: rewardForm.reason.trim(),
        syncToPayrollBonus: rewardForm.syncToPayrollBonus,
      }),
    onSuccess: () => {
      toast.success('خەڵاتی شۆفێر تۆمارکرا');
      setRewardForm({
        driverEmployeeId: '',
        driverName: '',
        tripId: '',
        amount: '',
        reason: '',
        syncToPayrollBonus: true,
      });
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'تۆمارکردنی خەڵات سەرکەوتوو نەبوو'),
  });

  // ── Derived Data ───────────────────────────────────────────────────────────
  const buses = busesQuery.data ?? [];
  const routes = routesQuery.data ?? [];
  const drivers = driversQuery.data ?? [];
  const students = studentsQuery.data ?? [];
  const fleetVehicles = fleetVehiclesQuery.data?.length ? fleetVehiclesQuery.data : buses;
  const historyTrips = historyQuery.data?.trips ?? [];
  const historySummary = historyQuery.data?.summary ?? {
    totalTrips: 0,
    activeTrips: 0,
    completedTrips: 0,
    totalDistanceKm: 0,
    totalDurationMinutes: 0,
  };
  const rewardsList = rewardsQuery.data?.rewards ?? [];
  const driverSummaries = rewardsQuery.data?.driverSummaries ?? [];
  const alertsList = alertsQuery.data?.alerts ?? [];
  const unreadAlertsCount = alertsQuery.data?.unreadCount ?? 0;

  const liveBus = useMemo(
    () => buses.find((b: any) => b.id === liveMapBusId && b.activeTrip?.status === 'ACTIVE') ?? null,
    [buses, liveMapBusId],
  );

  const currentStopRoute = useMemo(
    () => (stopRouteId ? routes.find((r: any) => r.id === stopRouteId) ?? null : null),
    [routes, stopRouteId],
  );

  const selectedStudentFormRoute = useMemo(
    () => routes.find((r: any) => r.id === studentForm.routeId) ?? null,
    [routes, studentForm.routeId],
  );

  const liveMapPoints = useMemo(() => {
    if (!liveBus) return [] as Array<[number, number]>;
    const pts: Array<[number, number]> = [];
    if (liveBus.currentLatitude != null && liveBus.currentLongitude != null) {
      pts.push([liveBus.currentLatitude, liveBus.currentLongitude]);
    }
    for (const log of liveBus.activeTrip?.locationLogs ?? []) {
      pts.push([log.latitude, log.longitude]);
    }
    for (const s of liveBus.activeTrip?.route?.stops ?? []) {
      pts.push([s.latitude, s.longitude]);
    }
    return pts;
  }, [liveBus]);

  const activeBusCount = useMemo(
    () => buses.filter((b: any) => b.activeTrip?.status === 'ACTIVE').length,
    [buses],
  );

  const totalStudentsCount = useMemo(
    () => routes.reduce((acc: number, r: any) => acc + (r.passengers?.length ?? 0), 0),
    [routes],
  );

  // ── Helpers ────────────────────────────────────────────────────────────────

  const openCreateRouteModal = () => {
    setEditingRouteId(null);
    setRouteForm({
      name: '',
      code: '',
      vehicleId: '',
      driverEmployeeId: '',
      driverName: '',
      driverPhone: '',
      autoStartEnabled: false,
      shiftStart: '07:00',
      shiftEnd: '09:00',
      shiftDays: [0, 1, 2, 3, 4, 6],
      startMinDistanceMeters: 40,
      startMinSpeedKmh: 8,
    });
    setRouteModalOpen(true);
  };

  const openEditRouteModal = (route: any) => {
    setEditingRouteId(route.id);
    setRouteForm({
      name: route.name || '',
      code: route.code || '',
      vehicleId: route.vehicleId || '',
      driverEmployeeId: route.driverEmployeeId || '',
      driverName: route.driverName || '',
      driverPhone: route.driverPhone || '',
      autoStartEnabled: Boolean(route.autoStartEnabled),
      shiftStart: route.shiftStart || '07:00',
      shiftEnd: route.shiftEnd || '09:00',
      shiftDays: Array.isArray(route.shiftDays) && route.shiftDays.length > 0 ? route.shiftDays : [0, 1, 2, 3, 4, 6],
      startMinDistanceMeters: Number(route.startMinDistanceMeters) || 40,
      startMinSpeedKmh: Number(route.startMinSpeedKmh) || 8,
    });
    setRouteModalOpen(true);
  };

  const closeRouteModal = () => {
    setRouteModalOpen(false);
    setEditingRouteId(null);
  };

  const openStudentsDrawer = (opts?: { routeId?: string; title?: string }) => {
    const rId = opts?.routeId ?? '';
    setStudentDrawerRouteId(rId);
    setStudentDrawerTitle(opts?.title ?? 'بەڕێوەبردنی خوێندکاران');
    setEditingStudentId(null);
    setStudentForm({
      studentName: '',
      guardianName: '',
      guardianPhone: '',
      routeId: rId || routes[0]?.id || '',
      stopId: '',
    });
    setStudentDrawerOpen(true);
  };

  const startEditStudent = (s: any) => {
    setEditingStudentId(s.id);
    setStudentForm({
      studentName: s.studentName || '',
      guardianName: s.guardianName || '',
      guardianPhone: s.guardianPhone || '',
      routeId: s.routeId || '',
      stopId: s.stopId || '',
    });
  };

  const openStopsModal = (route: any) => {
    const existingStops: any[] = route?.stops ?? [];
    const lastStop = existingStops.length > 0 ? existingStops[existingStops.length - 1] : null;
    setStopForm({
      name: '',
      latitude: lastStop ? Number(lastStop.latitude) : KALAR_DEFAULT[0],
      longitude: lastStop ? Number(lastStop.longitude) : KALAR_DEFAULT[1],
      radiusMeters: 150,
      orderIndex: String(existingStops.length + 1),
      scheduledTime: '07:30',
    });
    setStopRouteId(route.id);
  };

  const handleUseCurrentGpsForStop = async () => {
    try {
      setLocatingStopGps(true);
      const pos = await getPositionWithFallback();
      setStopForm((prev) => ({ ...prev, latitude: pos.latitude, longitude: pos.longitude }));
      toast.success('شوێنی ئێستا دیاریکرا');
    } catch {
      toast.error('نەتوانرا شوێنی GPS وەربگیرێت');
    } finally {
      setLocatingStopGps(false);
    }
  };

  const resetAlertFilters = () =>
    setAlertFilter({ type: '', routeId: '', vehicleId: '', unreadOnly: false, from: '', to: '' });

  const hasActiveAlertFilters = Boolean(
    alertFilter.type ||
      alertFilter.routeId ||
      alertFilter.vehicleId ||
      alertFilter.unreadOnly ||
      alertFilter.from ||
      alertFilter.to,
  );

  const resetHistoryFilters = () =>
    setHistFilter({ routeId: '', vehicleId: '', driverEmployeeId: '', from: '', to: '' });

  return (
    <div
      className="w-full font-sans px-4 sm:px-6 lg:px-8 py-6 text-[#0F172A] dark:text-slate-100 max-w-[1440px] mx-auto"
      dir="rtl"
    >
      {/* ── Page Header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[12px] bg-indigo-600 text-white flex items-center justify-center flex-shrink-0 shadow-[0_4px_12px_rgba(79,70,229,0.25)]">
            <Bus className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-slate-100 tracking-tight">
                پاسی مەکتەب
              </h1>
              {activeBusCount > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/50">
                  <LiveDot />
                  {activeBusCount} لە گەشتدایە
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              چاودێری گەشتە زیندووەکان، هێڵەکان، خوێندکاران و خەڵاتی شۆفێرەکان
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[10px] text-xs font-bold text-[#334155] dark:text-slate-200 bg-white dark:bg-[#1a1d24] border border-[#E2E8F0] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Car className="w-3.5 h-3.5 text-slate-500" />
            <span>ئۆتۆمبێلەکان</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={invalidateAll}
            title="نوێکردنەوە"
            className="inline-flex items-center justify-center w-9 h-9 rounded-[10px] text-[#334155] dark:text-slate-200 bg-white dark:bg-[#1a1d24] border border-[#E2E8F0] dark:border-slate-700 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${busesQuery.isFetching ? 'animate-spin' : ''}`} />
          </button>

          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openStudentsDrawer()}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[10px] text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200/80 dark:border-indigo-700/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>خوێندکاری نوێ</span>
              </button>

              <button
                type="button"
                onClick={openCreateRouteModal}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[10px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>زیادکردنی هێڵ</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── Clean Segmented View Switcher ────────────────────────────────── */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-[10px] bg-[#F1F5F9] dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-700/70 w-fit max-w-full overflow-x-auto">
          {[
            { id: 0 as const, label: 'پاسەکان و خوێندکاران', icon: Bus, count: buses.length, alertBadge: false },
            { id: 1 as const, label: 'مێژووی ورد', icon: History, alertBadge: false },
            { id: 2 as const, label: 'خەڵات و تۆمارەکان', icon: Award, alertBadge: false },
            { id: 3 as const, label: 'ئاگادارییەکان', icon: Bell, count: unreadAlertsCount, alertBadge: true },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 h-9 px-4 rounded-[8px] text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#1a1d24] text-[#0F172A] dark:text-white shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    active
                      ? item.alertBadge
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-indigo-600 dark:text-indigo-400'
                      : ''
                  }`}
                />
                <span>{item.label}</span>
                {item.count != null && item.count > 0 && (
                  <span
                    className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold ${
                      item.alertBadge
                        ? 'bg-rose-600 text-white'
                        : active
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                        : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Compact inline stats strip on Tab 0 */}
        {tab === 0 && (
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <RouteIcon className="w-3.5 h-3.5 text-slate-400" />
              <strong className="text-[#0F172A] dark:text-slate-200 tabular-nums">{routes.length}</strong> هێڵ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <strong className="text-[#0F172A] dark:text-slate-200 tabular-nums">{totalStudentsCount}</strong> خوێندکار
            </span>
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 0: BUS CARDS GRID + ROUTES SETUP                                */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 0 && (
        <div className="space-y-6">
          {/* Buses Card Grid */}
          {busesQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-14 flex items-center justify-center`}>
              <CircularProgress size={26} />
            </div>
          ) : buses.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 px-6 text-center`}>
              <div className="w-12 h-12 rounded-[12px] bg-[#F1F5F9] dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center mb-3">
                <Bus className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-slate-100 mb-1">
                هیچ پاسێک لە بەشی ئۆتۆمبێلەکان نییە
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-sm mx-auto">
                سەرەتا ئۆتۆمبێلەکان لە بەشی ئۆتۆمبێلەکان تۆمار بکە تاکو لێرە وەک پاسی مەکتەب هێڵیان بۆ دیاری بکەیت.
              </p>
              <button
                type="button"
                onClick={() => navigate('/fleet')}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer"
              >
                <Car className="w-3.5 h-3.5" />
                <span>چوون بۆ ئۆتۆمبێلەکان</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {buses.map((bus: any) => {
                const activeTrip = bus.activeTrip;
                const isOutOnTrip = activeTrip?.status === 'ACTIVE';
                const primaryRoute = activeTrip?.route ?? bus.routes?.[0] ?? null;
                const linkedRoutes: any[] = bus.routes ?? [];
                const studentCount = linkedRoutes.reduce(
                  (sum: number, r: any) => sum + (r._count?.passengers ?? 0),
                  0,
                );
                const driverLabel =
                  primaryRoute?.driverName ||
                  (bus.activeAssignment?.employee
                    ? `${bus.activeAssignment.employee.firstName} ${bus.activeAssignment.employee.lastName}`
                    : null);

                return (
                  <div
                    key={bus.id}
                    className={`${PANEL_CLS} flex flex-col justify-between overflow-hidden transition-colors ${
                      isOutOnTrip
                        ? 'border-emerald-300 dark:border-emerald-700/60'
                        : 'hover:border-[#CBD5E1] dark:hover:border-slate-600'
                    }`}
                  >
                    {/* Card Top Status Accent */}
                    <div
                      className={`h-1 w-full ${
                        isOutOnTrip ? 'bg-emerald-500' : 'bg-[#E2E8F0] dark:bg-slate-700/70'
                      }`}
                    />

                    <div className="p-4 flex-1 flex flex-col gap-3.5">
                      {/* Row 1: Plate + Model + Status Badge */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              dir="ltr"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#F1F5F9] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 font-mono text-xs font-extrabold text-[#0F172A] dark:text-slate-100"
                            >
                              {bus.plateNumber}
                            </span>
                            <span className="text-sm font-bold text-[#0F172A] dark:text-slate-100 truncate">
                              {bus.model}
                            </span>
                          </div>
                          {bus.year && (
                            <p className="text-[11px] text-slate-400 mt-1">ساڵی {bus.year}</p>
                          )}
                        </div>

                        {isOutOnTrip ? (
                          <div className="flex flex-col items-end gap-1">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/50 whitespace-nowrap">
                              <LiveDot />
                              لە گەشتدایە
                            </span>
                            {activeTrip.startedVia === 'AUTO_GPS' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300 border border-sky-200 dark:border-sky-700/50 whitespace-nowrap">
                                <Radio className="w-2.5 h-2.5" />
                                خۆکار - GPS
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F8FAFC] text-[#475569] dark:bg-slate-800 dark:text-slate-400 border border-[#E2E8F0] dark:border-slate-700 whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            لە گەراجە
                          </span>
                        )}
                      </div>

                      {/* Row 2: Route / Driver / Student count */}
                      <div className="rounded-[8px] bg-[#F8FAFC] dark:bg-slate-900/60 border border-[#E2E8F0]/80 dark:border-slate-800 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                            <RouteIcon className="w-3.5 h-3.5" />
                            هێڵ:
                          </span>
                          <span className="font-bold text-[#0F172A] dark:text-slate-200 truncate">
                            {primaryRoute ? `${primaryRoute.name} (${primaryRoute.code})` : 'تەرخان نەکراوە'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                            <Bus className="w-3.5 h-3.5" />
                            شۆفێر:
                          </span>
                          <span className="font-semibold text-[#334155] dark:text-slate-300 truncate">
                            {driverLabel || '—'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E2E8F0]/70 dark:border-slate-800">
                          <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" />
                            خوێندکاران:
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 tabular-nums">
                            {studentCount} خوێندکار
                          </span>
                        </div>
                      </div>

                      {isOutOnTrip && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400 px-1">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              دەستپێک:
                            </span>
                            <span className="font-mono tabular-nums" dir="ltr">
                              {fmtBaghdad(activeTrip.startedAt)}
                            </span>
                          </div>
                          {activeTrip.boardingCounts && (
                            <div className="flex items-center gap-1.5 flex-wrap px-1 text-[10px] font-bold">
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 tabular-nums">
                                سوار: {activeTrip.boardingCounts.boarded}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/70 tabular-nums">
                                دابەزی: {activeTrip.boardingCounts.droppedOff}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200/70 tabular-nums">
                                نەهات: {activeTrip.boardingCounts.absent}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/70 tabular-nums">
                                ماوە: {activeTrip.boardingCounts.pending}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Row 3: Actions Footer */}
                    <div className="px-4 py-3 bg-[#F8FAFC] dark:bg-slate-900/50 border-t border-[#E2E8F0] dark:border-slate-800 flex items-center gap-2 flex-wrap">
                      {isOutOnTrip ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setLiveMapBusId(bus.id)}
                            className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-2 h-9 px-3 rounded-[8px] text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-[0_0_0_3px_rgba(16,185,129,0.18)] transition-all cursor-pointer"
                          >
                            <LiveDot color="bg-white" />
                            <MapPin className="w-3.5 h-3.5" />
                            <span>نەخشەی زیندوو</span>
                          </button>

                          <Tooltip title="ناردنی شوێنی ئێستای GPS">
                            <button
                              type="button"
                              onClick={() => pingLocationMut.mutate(activeTrip.id)}
                              disabled={pingLocationMut.isPending}
                              className="inline-flex items-center justify-center w-9 h-9 rounded-[8px] text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 hover:bg-indigo-50 cursor-pointer disabled:opacity-50"
                            >
                              <Navigation className="w-4 h-4" />
                            </button>
                          </Tooltip>

                          <button
                            type="button"
                            onClick={() => endTripMut.mutate(activeTrip.id)}
                            disabled={endTripMut.isPending}
                            className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-[8px] text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-700/50 hover:bg-rose-100 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Square className="w-3 h-3" />
                            <span>کۆتاییهێنان</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setStartTripBus(bus);
                            setStartTripRouteId(primaryRoute?.id ?? '');
                          }}
                          className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>دەستپێکردنی گەشت</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setDriverModeTarget({
                            bus,
                            routeId: primaryRoute?.id ?? undefined,
                            mode: isOutOnTrip ? 'TRIP' : 'AUTO_WATCH',
                            tripId: isOutOnTrip ? activeTrip.id : undefined,
                          });
                        }}
                        className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-700/50 hover:bg-emerald-100 transition-colors cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>دۆخی شۆفێر</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openStudentsDrawer({
                            routeId: primaryRoute?.id ?? '',
                            title: primaryRoute
                              ? `خوێندکارانی ${primaryRoute.name} (${bus.plateNumber})`
                              : `خوێندکارانی ${bus.plateNumber}`,
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-[8px] text-xs font-bold text-[#334155] dark:text-slate-200 bg-white dark:bg-slate-800 border border-[#CBD5E1] dark:border-slate-700 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 transition-colors cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>خوێندکاران</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Routes & Stops Management Panel */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/70 flex items-center justify-between gap-2 bg-[#F8FAFC] dark:bg-slate-900/60">
              <div className="flex items-center gap-2">
                <RouteIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  هێڵ و وێستگەکان
                </h2>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={openCreateRouteModal}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-[8px] text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200/80 dark:border-indigo-700/50 hover:bg-indigo-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>زیادکردنی هێڵ</span>
                </button>
              )}
            </div>

            {routes.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                هێشتا هیچ هێڵێک دروست نەکراوە. هێڵێک زیاد بکە و پاسی گونجاوی بۆ هەڵبژێرە.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[680px]">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>هێڵ</th>
                      <th className={TH_CLS}>پاسی تەرخانکراو</th>
                      <th className={TH_CLS}>شۆفێر</th>
                      <th className={TH_CLS}>وێستگە</th>
                      <th className={TH_CLS}>خوێندکار</th>
                      <th className={TH_CLS}>کردارەکان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {routes.map((route: any) => (
                      <tr
                        key={route.id}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className={TD_CLS}>
                          <div className="font-bold text-[#0F172A] dark:text-slate-100">{route.name}</div>
                          <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                            {route.code}
                          </div>
                        </td>
                        <td className={TD_CLS}>
                          {route.vehicle ? (
                            <span
                              dir="ltr"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[#F1F5F9] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 text-xs font-bold font-mono text-[#0F172A] dark:text-slate-200"
                            >
                              {route.vehicle.plateNumber} — {route.vehicle.model}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">تەرخان نەکراوە</span>
                          )}
                        </td>
                        <td className={TD_CLS}>
                          <div className="text-sm font-semibold">{route.driverName || '—'}</div>
                          {route.driverPhone && (
                            <div className="text-[11px] text-slate-500 inline-flex items-center gap-1" dir="ltr">
                              <Phone className="w-3 h-3" />
                              {route.driverPhone}
                            </div>
                          )}
                        </td>
                        <td className={TD_CLS}>
                          <span className="tabular-nums font-semibold">
                            {route.stops?.length ?? 0} وێستگە
                          </span>
                        </td>
                        <td className={TD_CLS}>
                          <span className="tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                            {route.passengers?.length ?? 0} خوێندکار
                          </span>
                        </td>
                        <td className={TD_CLS}>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                openStudentsDrawer({
                                  routeId: route.id,
                                  title: `خوێندکارانی ${route.name}`,
                                })
                              }
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>خوێندکاران</span>
                            </button>
                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openStopsModal(route)}
                                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-[#334155] dark:text-slate-200 bg-[#F1F5F9] dark:bg-slate-800 hover:bg-slate-200/80 cursor-pointer"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>وێستگە</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditRouteModal(route)}
                                  title="دەستکاری هێڵ"
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteRouteMut.mutate(route.id)}
                                  title="سڕینەوە"
                                  className="inline-flex items-center justify-center w-7 h-7 rounded-[6px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: EXACT TRIP & MOVEMENT HISTORY                                */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 1 && (
        <div className="space-y-4">
          {/* 3 Clean KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                label: 'کۆی گەشتەکان',
                value: historySummary.totalTrips ?? 0,
                icon: History,
                iconCls: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400',
              },
              {
                label: 'گەشتە چالاکەکان',
                value: historySummary.activeTrips ?? 0,
                icon: Compass,
                iconCls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
              },
              {
                label: 'کۆی مەودا',
                value: formatDistanceKm(historySummary.totalDistanceKm),
                icon: RouteIcon,
                iconCls: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400',
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  className={`${PANEL_CLS} px-5 py-4 flex items-center justify-between gap-3`}
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {kpi.label}
                    </p>
                    <p className="text-2xl font-extrabold text-[#0F172A] dark:text-white tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                  <div className={`w-10 h-10 rounded-[10px] flex items-center justify-center ${kpi.iconCls}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Compact Filter Bar */}
          <div className={`${PANEL_CLS} p-3.5`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">هێڵ</label>
                <select
                  value={histFilter.routeId}
                  onChange={(e) => setHistFilter({ ...histFilter, routeId: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەموو هێڵەکان</option>
                  {routes.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">پاس</label>
                <select
                  value={histFilter.vehicleId}
                  onChange={(e) => setHistFilter({ ...histFilter, vehicleId: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەموو پاسەکان</option>
                  {buses.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.plateNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">شۆفێر</label>
                <select
                  value={histFilter.driverEmployeeId}
                  onChange={(e) => setHistFilter({ ...histFilter, driverEmployeeId: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەموو شۆفێرەکان</option>
                  {drivers.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.firstName} {d.lastName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">لە بەرواری</label>
                <input
                  type="date"
                  value={histFilter.from}
                  onChange={(e) => setHistFilter({ ...histFilter, from: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">بۆ بەرواری</label>
                  <input
                    type="date"
                    value={histFilter.to}
                    onChange={(e) => setHistFilter({ ...histFilter, to: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                {hasActiveHistoryFilters && (
                  <Tooltip title="پاککردنەوەی فلتەرەکان">
                    <button
                      type="button"
                      onClick={resetHistoryFilters}
                      className="inline-flex items-center justify-center w-10 h-10 rounded-[8px] border border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 flex-shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </Tooltip>
                )}
              </div>
            </div>
          </div>

          {/* High-Contrast Readable History Table */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            {historyQuery.isLoading ? (
              <div className="py-14 flex items-center justify-center">
                <CircularProgress size={26} />
              </div>
            ) : historyTrips.length === 0 ? (
              <div className="py-14 px-4 text-center">
                <div className="w-12 h-12 rounded-[12px] bg-[#F1F5F9] dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center mb-3">
                  <History className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-slate-100 mb-1">
                  هیچ گەشتێک نەدۆزرایەوە
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  {hasActiveHistoryFilters
                    ? 'بەپێی فلتەرە هەڵبژێردراوەکان هیچ تۆمارێک بوونی نییە.'
                    : 'هێشتا هیچ گەشتێک تۆمار نەکراوە.'}
                </p>
                {hasActiveHistoryFilters && (
                  <button
                    type="button"
                    onClick={resetHistoryFilters}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[8px] text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>پاککردنەوەی فلتەرەکان</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[780px]">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>پاس</th>
                      <th className={TH_CLS}>هێڵ</th>
                      <th className={TH_CLS}>شۆفێر</th>
                      <th className={TH_CLS}>دەستپێک</th>
                      <th className={TH_CLS}>کۆتایی</th>
                      <th className={TH_CLS}>ماوە</th>
                      <th className={TH_CLS}>مەودا</th>
                      <th className={TH_CLS}>وردەکاری</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyTrips.map((t: any, idx: number) => (
                      <tr
                        key={t.id}
                        className={`${
                          idx % 2 === 1 ? 'bg-[#F8FAFC]/55 dark:bg-slate-900/30' : ''
                        } hover:bg-indigo-50/40 dark:hover:bg-slate-800/40 transition-colors`}
                      >
                        <td className={`${TD_CLS} font-mono font-bold whitespace-nowrap`}>
                          <div className="flex flex-col items-start gap-1">
                            <span dir="ltr">{t.vehicle?.plateNumber || '—'}</span>
                            {t.startedVia === 'AUTO_GPS' && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold font-sans bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300 border border-sky-200 dark:border-sky-700/50">
                                <Radio className="w-2.5 h-2.5" />
                                خۆکار - GPS
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={TD_CLS}>{t.route?.name || '—'}</td>
                        <td className={TD_CLS}>
                          {t.driver ? `${t.driver.firstName} ${t.driver.lastName}` : '—'}
                        </td>
                        <td className={`${TD_CLS} text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap`}>
                          <span dir="ltr">{fmtBaghdad(t.startedAt)}</span>
                        </td>
                        <td className={`${TD_CLS} tabular-nums whitespace-nowrap`}>
                          {t.status === 'ACTIVE' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/50">
                              <LiveDot />
                              چالاکە
                            </span>
                          ) : (
                            <span className="text-slate-600 dark:text-slate-400" dir="ltr">
                              {fmtBaghdad(t.endedAt)}
                            </span>
                          )}
                        </td>
                        <td className={`${TD_CLS} tabular-nums whitespace-nowrap`}>
                          {t.durationMinutes != null ? `${t.durationMinutes} خولەک` : '—'}
                        </td>
                        <td className={`${TD_CLS} font-bold tabular-nums whitespace-nowrap`}>
                          <div>{formatDistanceKm(t.distanceKm)}</div>
                          {t.boardingCounts && (t.boardingCounts.boarded > 0 || t.boardingCounts.droppedOff > 0 || t.boardingCounts.absent > 0) && (
                            <div className="text-[10px] font-semibold text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span className="text-emerald-700">سوار:{t.boardingCounts.boarded}</span>
                              <span className="text-blue-700">دابەزی:{t.boardingCounts.droppedOff}</span>
                              <span className="text-rose-700">نەهات:{t.boardingCounts.absent}</span>
                            </div>
                          )}
                        </td>
                        <td className={TD_CLS}>
                          <button
                            type="button"
                            onClick={() => setSelectedHistoryTrip(t)}
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>بینین</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: DRIVER REWARDS & RECORDS                                     */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 2 && (
        <div className="space-y-5">
          {canManage && (
            <div className={`${PANEL_CLS} overflow-hidden`}>
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/70 bg-[#F8FAFC] dark:bg-slate-900/60 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-600" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  بەخشینی خەڵات و پاداشت بە شۆفێر
                </h2>
              </div>
              <div className="p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">شۆفێر</label>
                    <select
                      value={rewardForm.driverEmployeeId}
                      onChange={(e) => {
                        const d = drivers.find((x: any) => x.id === e.target.value);
                        setRewardForm({
                          ...rewardForm,
                          driverEmployeeId: e.target.value,
                          driverName: d ? `${d.firstName} ${d.lastName}` : '',
                        });
                      }}
                      className={INPUT_CLS}
                    >
                      <option value="">هەڵبژاردنی شۆفێر...</option>
                      {drivers.map((d: any) => (
                        <option key={d.id} value={d.id}>
                          {d.firstName} {d.lastName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      بڕی خەڵات (د.ع)
                    </label>
                    <input
                      type="number"
                      value={rewardForm.amount}
                      onChange={(e) => setRewardForm({ ...rewardForm, amount: e.target.value })}
                      placeholder="نموونە: 50000"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      گەشتی پەیوەندیدار (ئارەزوومەندانە)
                    </label>
                    <select
                      value={rewardForm.tripId}
                      onChange={(e) => setRewardForm({ ...rewardForm, tripId: e.target.value })}
                      className={INPUT_CLS}
                    >
                      <option value="">بێ گەشتی دیاریکراو</option>
                      {historyTrips.slice(0, 20).map((t: any) => (
                        <option key={t.id} value={t.id}>
                          {t.vehicle?.plateNumber} — {fmtBaghdad(t.startedAt)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      هۆکاری خەڵات
                    </label>
                    <input
                      type="text"
                      value={rewardForm.reason}
                      onChange={(e) => setRewardForm({ ...rewardForm, reason: e.target.value })}
                      placeholder="پابەندبوون و ڕێکی کات"
                      className={INPUT_CLS}
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={rewardForm.syncToPayrollBonus}
                        onChange={(e) =>
                          setRewardForm({ ...rewardForm, syncToPayrollBonus: e.target.checked })
                        }
                      />
                    }
                    label={
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        زۆربوونی ئۆتۆماتیکی بۆ پاداشتی مووچەی مانگانە
                      </span>
                    }
                  />
                  <button
                    type="button"
                    disabled={
                      awardRewardMut.isPending ||
                      !rewardForm.reason.trim() ||
                      !rewardForm.amount ||
                      Number(rewardForm.amount) <= 0
                    }
                    onClick={() => awardRewardMut.mutate()}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>تۆمارکردنی خەڵات</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Driver Summaries */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/70 bg-[#F8FAFC] dark:bg-slate-900/60">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                کورتەی کارایی شۆفێرەکان
              </h2>
            </div>
            {driverSummaries.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                هێشتا هیچ ئامارێکی شۆفێر تۆمار نەکراوە.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>شۆفێر</th>
                      <th className={TH_CLS}>ژمارەی گەشت</th>
                      <th className={TH_CLS}>کۆی مەودا</th>
                      <th className={TH_CLS}>کۆی خەڵاتەکان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {driverSummaries.map((s: any) => (
                      <tr key={s.driverEmployeeId} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40">
                        <td className={`${TD_CLS} font-bold`}>{s.driverName}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{s.tripCount}</td>
                        <td className={`${TD_CLS} tabular-nums`}>{formatDistanceKm(s.totalDistanceKm)}</td>
                        <td className={`${TD_CLS} font-bold text-emerald-700 dark:text-emerald-400 tabular-nums`}>
                          {Number(s.totalRewardAmount || 0).toLocaleString()} د.ع ({s.rewardCount})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Rewards Ledger */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-700/70 bg-[#F8FAFC] dark:bg-slate-900/60">
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                لیستی خەڵاتە تۆمارکراوەکان
              </h2>
            </div>
            {rewardsList.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                هێشتا هیچ خەڵاتێک تۆمار نەکراوە.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>بەروار</th>
                      <th className={TH_CLS}>شۆفێر</th>
                      <th className={TH_CLS}>بڕ</th>
                      <th className={TH_CLS}>هۆکار</th>
                      <th className={TH_CLS}>گەشت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rewardsList.map((r: any) => (
                      <tr key={r.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40">
                        <td className={`${TD_CLS} text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap`}>
                          <span dir="ltr">{fmtBaghdad(r.awardedAt)}</span>
                        </td>
                        <td className={`${TD_CLS} font-bold`}>{r.driverName}</td>
                        <td className={`${TD_CLS} font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap`}>
                          {Number(r.amount).toLocaleString()} د.ع
                        </td>
                        <td className={TD_CLS}>{r.reason}</td>
                        <td className={`${TD_CLS} font-mono text-slate-600 dark:text-slate-400`}>
                          <span dir="ltr">{r.trip?.vehicle?.plateNumber || '—'}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 3: TRANSPORT ALERTS & HISTORY                                   */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 3 && (
        <div className="space-y-4">
          {/* Alerts Header / Filters */}
          <div className={`${PANEL_CLS} p-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5 pb-3 border-b border-[#E2E8F0] dark:border-slate-700/70">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-rose-600" />
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-slate-100">
                  ئاگادارییەکان و مێژووی پێشێلکارییەکان
                </h2>
                {unreadAlertsCount > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 border border-rose-200 dark:border-rose-700/50">
                    {unreadAlertsCount} نەخوێندراوە
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {hasActiveAlertFilters && (
                  <button
                    type="button"
                    onClick={resetAlertFilters}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-[8px] text-xs font-bold text-slate-600 dark:text-slate-300 bg-[#F1F5F9] dark:bg-slate-800 hover:bg-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>پاککردنەوە</span>
                  </button>
                )}
                {unreadAlertsCount > 0 && (
                  <button
                    type="button"
                    disabled={markAllAlertsReadMut.isPending}
                    onClick={() => markAllAlertsReadMut.mutate()}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>خوێندنەوەی هەمووی</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">جۆر</label>
                <select
                  value={alertFilter.type}
                  onChange={(e) => setAlertFilter({ ...alertFilter, type: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەموو جۆرەکان</option>
                  <option value="OFF_ROUTE">دەرچوون لە هێڵ</option>
                  <option value="SIGNAL_LOST">پچڕانی GPS / ئینتەرنێت</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">هێڵ</label>
                <select
                  value={alertFilter.routeId}
                  onChange={(e) => setAlertFilter({ ...alertFilter, routeId: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەموو هێڵەکان</option>
                  {routes.map((r: any) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">پاس</label>
                <select
                  value={alertFilter.vehicleId}
                  onChange={(e) => setAlertFilter({ ...alertFilter, vehicleId: e.target.value })}
                  className={INPUT_CLS}
                >
                  <option value="">هەموو پاسەکان</option>
                  {buses.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.plateNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">لە بەرواری</label>
                <input
                  type="date"
                  value={alertFilter.from}
                  onChange={(e) => setAlertFilter({ ...alertFilter, from: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">بۆ بەرواری</label>
                <input
                  type="date"
                  value={alertFilter.to}
                  onChange={(e) => setAlertFilter({ ...alertFilter, to: e.target.value })}
                  className={INPUT_CLS}
                />
              </div>
              <div className="flex items-center h-10">
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={alertFilter.unreadOnly}
                      onChange={(e) => setAlertFilter({ ...alertFilter, unreadOnly: e.target.checked })}
                    />
                  }
                  label={<span className="text-xs font-bold text-[#334155] dark:text-slate-300">تەنها نەخوێندراوەکان</span>}
                />
              </div>
            </div>
          </div>

          {/* Alerts Table */}
          <div className={`${PANEL_CLS} overflow-hidden`}>
            {alertsQuery.isLoading ? (
              <div className="py-14 flex justify-center">
                <CircularProgress size={26} />
              </div>
            ) : alertsList.length === 0 ? (
              <div className="py-14 px-4 text-center">
                <div className="w-12 h-12 rounded-[12px] bg-[#F1F5F9] dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center mb-3">
                  <Bell className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-slate-100 mb-1">
                  هیچ ئاگادارییەک نییە
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {hasActiveAlertFilters
                    ? 'بەپێی فلتەرە هەڵبژێردراوەکان هیچ ئاگادارییەک نەدۆزرایەوە.'
                    : 'هەموو پاسەکان بە ئاسایی لەسەر هێڵی دیاریکراون.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[860px]">
                  <thead>
                    <tr>
                      <th className={TH_CLS}>جۆر</th>
                      <th className={TH_CLS}>پەیام</th>
                      <th className={TH_CLS}>پاس و هێڵ</th>
                      <th className={TH_CLS}>شۆفێر</th>
                      <th className={TH_CLS}>کات</th>
                      <th className={TH_CLS}>دۆخ</th>
                      <th className={TH_CLS}>کردارەکان</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alertsList.map((a: any) => {
                      const isOffRoute = a.type === 'OFF_ROUTE';
                      const isResolved = Boolean(a.resolvedAt);
                      return (
                        <tr
                          key={a.id}
                          className={`${
                            !a.isRead ? 'bg-rose-50/35 dark:bg-rose-950/15' : ''
                          } hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors`}
                        >
                          <td className={`${TD_CLS} whitespace-nowrap`}>
                            {isOffRoute ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border border-amber-200 dark:border-amber-700/50">
                                <AlertTriangle className="w-3.5 h-3.5" />
                                دەرچوون لە هێڵ
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 border border-rose-200 dark:border-rose-700/50">
                                <WifiOff className="w-3.5 h-3.5" />
                                پچڕانی GPS / ئینتەرنێت
                              </span>
                            )}
                          </td>
                          <td className={TD_CLS}>
                            <span className={`${!a.isRead ? 'font-bold' : 'font-medium'} text-[#0F172A] dark:text-slate-100`}>
                              {a.message}
                            </span>
                          </td>
                          <td className={TD_CLS}>
                            <div className="font-mono text-xs font-bold" dir="ltr">
                              {a.vehicle?.plateNumber || '—'}
                            </div>
                            <div className="text-[11px] text-slate-500">{a.route?.name || '—'}</div>
                          </td>
                          <td className={TD_CLS}>{a.driverName || '—'}</td>
                          <td className={`${TD_CLS} text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap`}>
                            <span dir="ltr">{fmtBaghdad(a.createdAt)}</span>
                          </td>
                          <td className={`${TD_CLS} whitespace-nowrap`}>
                            {isResolved ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/50">
                                <CheckCircle2 className="w-3 h-3" />
                                چارەسەرکرا
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 border border-rose-200 dark:border-rose-700/50">
                                <LiveDot color="bg-rose-500" />
                                چالاک
                              </span>
                            )}
                          </td>
                          <td className={TD_CLS}>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {a.latitude != null && a.longitude != null && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedAlert(a)}
                                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 cursor-pointer"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                  <span>نەخشە</span>
                                </button>
                              )}
                              {!a.isRead && (
                                <button
                                  type="button"
                                  onClick={() => markAlertReadMut.mutate(a.id)}
                                  disabled={markAlertReadMut.isPending}
                                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-[6px] text-xs font-bold text-[#334155] dark:text-slate-200 bg-[#F1F5F9] dark:bg-slate-800 hover:bg-slate-200 cursor-pointer disabled:opacity-50"
                                >
                                  <CheckCheck className="w-3.5 h-3.5" />
                                  <span>وەک خوێندراوە</span>
                                </button>
                              )}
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
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* SLIDE-OVER STUDENT MANAGEMENT DRAWER                                */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      <Drawer
        anchor="left"
        open={studentDrawerOpen}
        onClose={() => setStudentDrawerOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: '100%', sm: 460 },
            borderRadius: 0,
            borderRight: '1px solid #E2E8F0',
            boxShadow: '-12px 0 40px rgba(15,23,42,0.12)',
          },
        }}
      >
        <div className="h-full flex flex-col bg-white dark:bg-[#1a1d24] text-[#0F172A] dark:text-slate-100" dir="rtl">
          {/* Drawer Header */}
          <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-700/70 bg-[#F8FAFC] dark:bg-slate-900/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-[8px] bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 flex items-center justify-center flex-shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">{studentDrawerTitle}</h3>
                <p className="text-[11px] text-slate-500">
                  {students.length} خوێندکار تۆمارکراوە
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStudentDrawerOpen(false)}
              className="w-8 h-8 rounded-[8px] inline-flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Add / Edit Student Form */}
            {canManage && (
              <div className="p-4 rounded-[10px] border border-[#E2E8F0] dark:border-slate-700/70 bg-[#F8FAFC] dark:bg-slate-900/50 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0F172A] dark:text-slate-100">
                    {editingStudentId ? 'دەستکاریکردنی خوێندکار' : 'زیادکردنی خوێندکاری نوێ'}
                  </h4>
                  {editingStudentId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStudentId(null);
                        setStudentForm({
                          studentName: '',
                          guardianName: '',
                          guardianPhone: '',
                          routeId: studentDrawerRouteId || routes[0]?.id || '',
                          stopId: '',
                        });
                      }}
                      className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      پاشگەزبوونەوە
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                    ناوی خوێندکار *
                  </label>
                  <input
                    type="text"
                    value={studentForm.studentName}
                    onChange={(e) => setStudentForm({ ...studentForm, studentName: e.target.value })}
                    placeholder="نموونە: ئەحمەد عومەر"
                    className={INPUT_CLS}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      ناوی دایک/باوک
                    </label>
                    <input
                      type="text"
                      value={studentForm.guardianName}
                      onChange={(e) => setStudentForm({ ...studentForm, guardianName: e.target.value })}
                      placeholder="ناوی سەرپەرشتیار"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      ژمارە مۆبایل
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      value={studentForm.guardianPhone}
                      onChange={(e) => setStudentForm({ ...studentForm, guardianPhone: e.target.value })}
                      placeholder="0750xxxxxxx"
                      className={`${INPUT_CLS} text-right`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      هێڵ/پاس *
                    </label>
                    <select
                      value={studentForm.routeId}
                      onChange={(e) =>
                        setStudentForm({ ...studentForm, routeId: e.target.value, stopId: '' })
                      }
                      className={INPUT_CLS}
                    >
                      <option value="">هەڵبژاردنی هێڵ...</option>
                      {routes.map((r: any) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                          {r.vehicle ? ` (${r.vehicle.plateNumber})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      وێستگە/گەڕەک
                    </label>
                    <select
                      value={studentForm.stopId}
                      onChange={(e) => setStudentForm({ ...studentForm, stopId: e.target.value })}
                      className={INPUT_CLS}
                    >
                      <option value="">بێ وێستگەی دیاریکراو</option>
                      {(selectedStudentFormRoute?.stops ?? []).map((s: any) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.scheduledTime ? ` (${s.scheduledTime})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {routes.length === 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                    سەرەتا هێڵێک زیاد بکە بۆ ئەوەی بتوانیت خوێندکار تۆمار بکەیت.
                  </p>
                )}

                <button
                  type="button"
                  disabled={
                    !studentForm.studentName.trim() ||
                    !studentForm.routeId ||
                    saveStudentMut.isPending
                  }
                  onClick={() => saveStudentMut.mutate()}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {editingStudentId ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{editingStudentId ? 'نوێکردنەوە' : 'زیادکردنی خوێندکار'}</span>
                </button>
              </div>
            )}

            {/* Route Filter */}
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[#0F172A] dark:text-slate-100">لیستی خوێندکاران</h4>
              <select
                value={studentDrawerRouteId}
                onChange={(e) => setStudentDrawerRouteId(e.target.value)}
                className="h-8 px-2.5 text-xs rounded-[8px] border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <option value="">هەموو هێڵەکان</option>
                {routes.map((r: any) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Student Rows */}
            {studentsQuery.isLoading ? (
              <div className="py-8 flex justify-center">
                <CircularProgress size={22} />
              </div>
            ) : students.length === 0 ? (
              <div className="py-8 text-center rounded-[10px] border border-dashed border-[#CBD5E1] dark:border-slate-700 text-xs text-slate-500">
                هیچ خوێندکارێک لەم هێڵەدا تۆمار نەکراوە.
              </div>
            ) : (
              <div className="space-y-2">
                {students.map((s: any) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-[10px] border border-[#E2E8F0] dark:border-slate-700/70 bg-white dark:bg-slate-900/40 flex items-start justify-between gap-2 hover:border-[#CBD5E1] transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-bold text-[#0F172A] dark:text-slate-100 truncate">
                        {s.studentName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        {s.guardianName && <span>{s.guardianName}</span>}
                        {s.guardianPhone && (
                          <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                            <Phone className="w-3 h-3" />
                            {s.guardianPhone}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        {s.route?.name && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] text-[10px] font-bold bg-[#F1F5F9] dark:bg-slate-800 text-[#334155] dark:text-slate-300">
                            {s.route.name}
                          </span>
                        )}
                        {s.stop?.name && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300">
                            <MapPin className="w-2.5 h-2.5" />
                            {s.stop.name}
                          </span>
                        )}
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditStudent(s)}
                          title="دەستکاری"
                          className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteStudentMut.mutate(s.id)}
                          title="سڕینەوە"
                          className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Drawer>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* MODALS (explicitly overriding ThemeContext's 28px dialog radius)    */}
      {/* ════════════════════════════════════════════════════════════════════ */}

      {/* Live Map Modal (ONLY accessible for ACTIVE trips) */}
      <Dialog
        open={Boolean(liveBus)}
        onClose={() => setLiveMapBusId(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', py: 2, px: 3 }}>
          <div className="flex items-center gap-2">
            <LiveDot />
            <span className="text-base font-bold">
              نەخشەی زیندوو — <span dir="ltr">{liveBus?.plateNumber}</span>
            </span>
          </div>
          {liveBus?.activeTrip?.route && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
              {liveBus.activeTrip.route.name}
            </span>
          )}
        </DialogTitle>
        <DialogContent dividers sx={{ p: 2.5 }}>
          {liveBus && (
            <div>
              <div className="h-[420px] rounded-[10px] overflow-hidden border border-[#E2E8F0] mb-3">
                <MapContainer
                  center={
                    liveBus.currentLatitude != null && liveBus.currentLongitude != null
                      ? [liveBus.currentLatitude, liveBus.currentLongitude]
                      : [34.6289, 45.3219]
                  }
                  zoom={14}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap"
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <LiveMapBounds
                    fitKey={`live-${liveMapBusId || 'none'}`}
                    points={liveMapPoints}
                  />

                  {liveBus.currentLatitude != null && liveBus.currentLongitude != null && (
                    <Marker
                      position={[liveBus.currentLatitude, liveBus.currentLongitude]}
                      icon={busMapIcon}
                    >
                      <Popup>
                        <strong>{liveBus.plateNumber}</strong>
                        <br />
                        دوا شوێن: {fmtBaghdad(liveBus.lastLocationUpdate)}
                      </Popup>
                    </Marker>
                  )}

                  {(liveBus.activeTrip?.route?.stops ?? []).map((s: any) => (
                    <Marker key={s.id} position={[s.latitude, s.longitude]} icon={stopMapIcon}>
                      <Popup>
                        وێستگە: <strong>{s.name}</strong>
                        {s.scheduledTime ? ` (${s.scheduledTime})` : ''}
                      </Popup>
                    </Marker>
                  ))}

                  {(liveBus.activeTrip?.locationLogs?.length ?? 0) > 1 && (
                    <Polyline
                      positions={liveBus.activeTrip.locationLogs.map((l: any) => [
                        l.latitude,
                        l.longitude,
                      ])}
                      pathOptions={{ color: '#2563eb', weight: 4, opacity: 0.8 }}
                    />
                  )}
                </MapContainer>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  دەستپێک: <span dir="ltr" className="font-mono">{fmtBaghdad(liveBus.activeTrip?.startedAt)}</span>
                </span>
                <span className="tabular-nums">
                  خاڵەکانی GPS: {liveBus.activeTrip?.locationLogs?.length ?? 0}
                </span>
              </div>
            </div>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          {liveBus?.activeTrip && (
            <button
              type="button"
              onClick={() => pingLocationMut.mutate(liveBus.activeTrip.id)}
              disabled={pingLocationMut.isPending}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[8px] text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>نوێکردنەوەی GPS</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setLiveMapBusId(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-700 bg-[#F1F5F9] hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>

      {/* Driver Browser Live Tracking Modal (watchPosition + Wake Lock + Offline Queue) */}
      <Dialog
        open={Boolean(driverModeTarget)}
        onClose={() => {
          setIsDriverTracking(false);
          setDriverModeTarget(null);
        }}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="inline-flex items-center gap-2">
            <Radio className={`w-4 h-4 ${isDriverTracking ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
            <span>
              دۆخی شۆفێر — <span dir="ltr">{driverModeTarget?.bus?.plateNumber}</span>
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              setIsDriverTracking(false);
              setDriverModeTarget(null);
            }}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-3.5" dir="rtl">
            {/* Big Live Status Banner */}
            <div
              className={`p-3.5 rounded-[10px] border text-center ${
                isDriverTracking
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-[#F8FAFC] border-[#E2E8F0] text-slate-700'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-bold text-sm">
                <LiveDot color={isDriverTracking ? 'bg-emerald-500' : 'bg-slate-400'} ping={isDriverTracking} />
                <span>
                  {isDriverTracking
                    ? 'لە ئەرکدایە — شاشەکە بە کراوەیی بهێڵەوە'
                    : driverModeTarget?.mode === 'TRIP'
                    ? 'ئامادەیە بۆ ناردنی شوێنی گەشت'
                    : 'چاودێری خۆکار لە کاتی دەوامدا'}
                </span>
              </div>
              {lastDriverStatus && (
                <p className="text-xs mt-1 font-medium opacity-85">{lastDriverStatus}</p>
              )}
            </div>

            {/* Telemetry Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-white">
                <div className="text-slate-500 mb-0.5 flex items-center gap-1">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Wake Lock</span>
                </div>
                <div className={`font-bold ${wakeLockActive ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {wakeLockActive ? 'شاشە بە کراوەییە' : wakeLockSupported ? 'ناچالاکە' : 'بێ پشتگیری'}
                </div>
              </div>

              <div className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-white">
                <div className="text-slate-500 mb-0.5 flex items-center gap-1">
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>دەقەتی GPS</span>
                </div>
                <div
                  className={`font-bold tabular-nums ${
                    liveAccuracyM == null
                      ? 'text-slate-500'
                      : liveAccuracyM <= 30
                      ? 'text-emerald-700'
                      : liveAccuracyM <= 100
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}
                >
                  {liveAccuracyM != null ? `±${liveAccuracyM} م` : '—'}
                </div>
              </div>

              <div className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-white">
                <div className="text-slate-500 mb-0.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>دوا ناردن</span>
                </div>
                <div className="font-bold font-mono tabular-nums text-[11px]" dir="ltr">
                  {lastSentAt || '—'}
                </div>
              </div>

              <div className="p-2.5 rounded-[8px] border border-[#E2E8F0] bg-white">
                <div className="text-slate-500 mb-0.5 flex items-center gap-1">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>خاڵی ئۆفلاین</span>
                </div>
                <div className={`font-bold tabular-nums ${offlineCount > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
                  {offlineCount} خاڵ
                  {liveSpeedKmh != null ? ` • ${liveSpeedKmh} کم/ک` : ''}
                </div>
              </div>
            </div>

            {driverGpsError && (
              <div className="p-2.5 rounded-[8px] bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {driverGpsError}
              </div>
            )}

            {/* Short Kurdish Reminder */}
            <div className="p-2.5 rounded-[8px] bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                تکایە لە کاتی گەشتدا شاشەی مۆبایلەکە بە کراوەیی بهێڵەوە، پەیوەندی HTTPS بپارێزە و ئەگەر دەکرێت مۆبایلەکە لە شەحندا بێت.
              </span>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setIsDriverTracking((prev) => !prev)}
                className={`w-full inline-flex items-center justify-center gap-2 h-10 rounded-[8px] text-xs font-bold text-white cursor-pointer transition-colors ${
                  isDriverTracking
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isDriverTracking ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>
                  {isDriverTracking
                    ? 'ڕاگرتنی ناردنی GPS'
                    : driverModeTarget?.mode === 'TRIP'
                    ? 'دەستپێکردنی ناردنی زیندوو'
                    : 'چاودێری خۆکار لە کاتی دەوامدا'}
                </span>
              </button>

              {offlineCount > 0 && (
                <button
                  type="button"
                  onClick={() => flushOfflineGpsQueue()}
                  className="w-full h-9 rounded-[8px] text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                >
                  ناردنەوەی {offlineCount} خاڵی ئۆفلاین
                </button>
              )}

              {driverModeTarget?.mode === 'TRIP' && driverModeTarget.tripId && (
                <button
                  type="button"
                  disabled={endTripMut.isPending}
                  onClick={() => {
                    const tid = driverModeTarget.tripId!;
                    setIsDriverTracking(false);
                    endTripMut.mutate(tid);
                    setDriverModeTarget(null);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 rounded-[8px] text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>کۆتاییهێنانی گەشت</span>
                </button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Start Trip Modal */}
      <Dialog
        open={Boolean(startTripBus)}
        onClose={() => setStartTripBus(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          دەستپێکردنی گەشت — <span dir="ltr">{startTripBus?.plateNumber}</span>
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-3" dir="rtl">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">هێڵی گەشت</label>
              <select
                value={startTripRouteId}
                onChange={(e) => setStartTripRouteId(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">بێ هێڵی دیاریکراو</option>
                {routes.map((r: any) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">تێبینی (ئارەزوومەندانە)</label>
              <textarea
                rows={2}
                value={startTripNotes}
                onChange={(e) => setStartTripNotes(e.target.value)}
                className="w-full p-3 text-sm rounded-[8px] border border-[#CBD5E1] bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            onClick={() => setStartTripBus(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            onClick={() => startTripMut.mutate()}
            disabled={startTripMut.isPending}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            دەستپێکردن
          </button>
        </DialogActions>
      </Dialog>

      {/* Create / Edit Route Modal (picks directly from /fleet Vehicles) */}
      <Dialog
        open={routeModalOpen}
        onClose={closeRouteModal}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          {editingRouteId ? 'دەستکاریکردنی هێڵ' : 'زیادکردنی هێڵی نوێ'}
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-3" dir="rtl">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">ناوی هێڵ *</label>
                <input
                  type="text"
                  value={routeForm.name}
                  onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
                  placeholder="نموونە: هێڵی کەلار - باکوور"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">کۆدی هێڵ *</label>
                <input
                  type="text"
                  dir="ltr"
                  value={routeForm.code}
                  onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })}
                  placeholder="R-01"
                  className={`${INPUT_CLS} text-right font-mono`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                هەڵبژاردنی پاس / ئۆتۆمبێل (لە بەشی ئۆتۆمبێلەکان)
              </label>
              <select
                value={routeForm.vehicleId}
                onChange={(e) => setRouteForm({ ...routeForm, vehicleId: e.target.value })}
                className={INPUT_CLS}
              >
                <option value="">هیچ ئۆتۆمبێلێک</option>
                {fleetVehicles.map((v: any) => (
                  <option key={v.id} value={v.id}>
                    {v.plateNumber} — {v.model}
                    {v.year ? ` (${v.year})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">شۆفێر</label>
                <select
                  value={routeForm.driverEmployeeId}
                  onChange={(e) => {
                    const d = drivers.find((x: any) => x.id === e.target.value);
                    setRouteForm({
                      ...routeForm,
                      driverEmployeeId: e.target.value,
                      driverName: d ? `${d.firstName} ${d.lastName}` : '',
                      driverPhone: d?.phone || '',
                    });
                  }}
                  className={INPUT_CLS}
                >
                  <option value="">دیارینەکراو</option>
                  {drivers.map((d: any) => (
                    <option key={d.id} value={d.id}>
                      {d.firstName} {d.lastName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">ژمارەی تەلەفۆنی شۆفێر</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={routeForm.driverPhone}
                  onChange={(e) => setRouteForm({ ...routeForm, driverPhone: e.target.value })}
                  placeholder="0750xxxxxxx"
                  className={`${INPUT_CLS} text-right`}
                />
              </div>
            </div>

            {/* Auto-Start GPS Schedule */}
            <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    checked={routeForm.autoStartEnabled}
                    onChange={(e) => setRouteForm({ ...routeForm, autoStartEnabled: e.target.checked })}
                  />
                }
                label={
                  <span className="text-xs font-bold text-[#0F172A]">
                    دەستپێکردنی خۆکار لە کاتی دەوامدا (Auto-Start GPS)
                  </span>
                }
              />

              {routeForm.autoStartEnabled && (
                <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">کاتی دەستپێک (بەغدا)</label>
                      <input
                        type="time"
                        value={routeForm.shiftStart}
                        onChange={(e) => setRouteForm({ ...routeForm, shiftStart: e.target.value })}
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">کاتی کۆتایی (بەغدا)</label>
                      <input
                        type="time"
                        value={routeForm.shiftEnd}
                        onChange={(e) => setRouteForm({ ...routeForm, shiftEnd: e.target.value })}
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">ڕۆژەکانی دەوام</label>
                    <div className="flex flex-wrap gap-1.5">
                      {KURDISH_SHIFT_DAYS.map((day) => {
                        const selected = routeForm.shiftDays.includes(day.id);
                        return (
                          <button
                            key={day.id}
                            type="button"
                            onClick={() =>
                              setRouteForm((prev) => ({
                                ...prev,
                                shiftDays: selected
                                  ? prev.shiftDays.filter((d) => d !== day.id)
                                  : [...prev.shiftDays, day.id],
                              }))
                            }
                            className={`h-7 px-2.5 rounded-[6px] text-[11px] font-bold border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-slate-600 border-[#CBD5E1] hover:bg-slate-100'
                            }`}
                          >
                            {day.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">کەمترین مەودا (مەتر)</label>
                      <input
                        type="number"
                        min={10}
                        max={1000}
                        value={routeForm.startMinDistanceMeters}
                        onChange={(e) =>
                          setRouteForm({ ...routeForm, startMinDistanceMeters: Number(e.target.value) || 40 })
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">کەمترین خێرایی (کم/ک)</label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={routeForm.startMinSpeedKmh}
                        onChange={(e) =>
                          setRouteForm({ ...routeForm, startMinSpeedKmh: Number(e.target.value) || 8 })
                        }
                        className={INPUT_CLS}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            onClick={closeRouteModal}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            onClick={() => saveRouteMut.mutate()}
            disabled={!routeForm.name.trim() || !routeForm.code.trim() || saveRouteMut.isPending}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {editingRouteId ? 'نوێکردنەوە' : 'پاشەکەوتکردن'}
          </button>
        </DialogActions>
      </Dialog>

      {/* Stops Modal with Interactive Map Location Picker */}
      <Dialog
        open={Boolean(currentStopRoute)}
        onClose={() => setStopRouteId(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>وێستگەکانی {currentStopRoute?.name}</span>
          <span className="text-xs font-semibold text-slate-500">
            {currentStopRoute?.stops?.length ?? 0} وێستگە
          </span>
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-4" dir="rtl">
            {/* Existing Stops List */}
            <div className="space-y-2 max-h-[160px] overflow-y-auto">
              {(currentStopRoute?.stops ?? []).map((s: any) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC]"
                >
                  <div className="text-xs text-[#0F172A] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-bold">#{s.orderIndex} — {s.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold text-[10px] tabular-nums">
                      بازنە: {s.radiusMeters ?? 150} م
                    </span>
                    {s.scheduledTime && (
                      <span className="text-slate-500 font-mono" dir="ltr">{s.scheduledTime}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteStopMut.mutate(s.id)}
                    className="w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-rose-600 hover:bg-rose-50 cursor-pointer flex-shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {(currentStopRoute?.stops?.length ?? 0) === 0 && (
                <p className="text-xs text-slate-500">هیچ وێستگەیەک نییە. لەسەر نەخشەکە کلیک بکە بۆ دیاریکردنی شوێنی یەکەم وێستگە.</p>
              )}
            </div>

            {/* Interactive Map Picker Form */}
            <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#0F172A]">زیادکردنی وێستگە (کلیک لەسەر نەخشە بکە)</h4>
                <button
                  type="button"
                  onClick={handleUseCurrentGpsForStop}
                  disabled={locatingStopGps}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 cursor-pointer disabled:opacity-50"
                >
                  <LocateFixed className={`w-3.5 h-3.5 ${locatingStopGps ? 'animate-spin' : ''}`} />
                  <span>شوێنی ئێستام</span>
                </button>
              </div>

              <div className="h-[290px] rounded-[10px] overflow-hidden border border-[#E2E8F0] relative">
                {currentStopRoute && (
                  <MapContainer
                    center={[stopForm.latitude, stopForm.longitude]}
                    zoom={14}
                    style={{ height: '100%', width: '100%', cursor: 'crosshair' }}
                  >
                    <TileLayer
                      attribution="&copy; OpenStreetMap"
                      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    <StopPickerCenterSync center={[stopForm.latitude, stopForm.longitude]} />
                    <StopPickerClickHandler
                      onPick={(lat, lng) => setStopForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))}
                    />

                    {/* Existing stops */}
                    {(currentStopRoute?.stops ?? []).map((s: any) => (
                      <React.Fragment key={s.id}>
                        <Marker position={[s.latitude, s.longitude]} icon={stopMapIcon}>
                          <Popup>
                            <strong>{s.name}</strong> ({s.radiusMeters ?? 150} م)
                          </Popup>
                        </Marker>
                        <Circle
                          center={[s.latitude, s.longitude]}
                          radius={s.radiusMeters ?? 150}
                          pathOptions={{ color: '#64748b', fillColor: '#64748b', fillOpacity: 0.08, weight: 1, dashArray: '4 4' }}
                        />
                      </React.Fragment>
                    ))}

                    {/* New stop pin + translucent geofence circle */}
                    <Marker position={[stopForm.latitude, stopForm.longitude]} icon={selectedStopMapIcon}>
                      <Popup>شوێنی وێستگەی نوێ</Popup>
                    </Marker>
                    <Circle
                      center={[stopForm.latitude, stopForm.longitude]}
                      radius={stopForm.radiusMeters}
                      pathOptions={{ color: '#4f46e5', fillColor: '#4f46e5', fillOpacity: 0.16, weight: 2 }}
                    />
                  </MapContainer>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>بۆ گۆڕینی شوێنی وێستگە لە هەر خاڵێکی نەخشەکە کلیک بکە.</span>
                <span className="font-mono px-2 py-0.5 rounded bg-[#F1F5F9] text-slate-700" dir="ltr">
                  {stopForm.latitude.toFixed(5)}, {stopForm.longitude.toFixed(5)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ناوی وێستگە / گەڕەک *</label>
                  <input
                    type="text"
                    placeholder="نموونە: گەڕەکی ڕۆژهەڵات"
                    value={stopForm.name}
                    onChange={(e) => setStopForm({ ...stopForm, name: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">ڕیزبەندی</label>
                  <input
                    type="number"
                    value={stopForm.orderIndex}
                    onChange={(e) => setStopForm({ ...stopForm, orderIndex: e.target.value })}
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">کاتی دیاریکراو</label>
                  <input
                    type="text"
                    placeholder="07:30"
                    dir="ltr"
                    value={stopForm.scheduledTime}
                    onChange={(e) => setStopForm({ ...stopForm, scheduledTime: e.target.value })}
                    className={`${INPUT_CLS} font-mono text-right`}
                  />
                </div>
              </div>

              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center justify-between sm:justify-start gap-2 min-w-[180px]">
                  <span className="text-xs font-bold text-[#0F172A]">سنووری ڕێگەپێدراو:</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700 tabular-nums">
                    {stopForm.radiusMeters} مەتر
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={1000}
                  step={10}
                  value={stopForm.radiusMeters}
                  onChange={(e) => setStopForm({ ...stopForm, radiusMeters: Number(e.target.value) })}
                  className="flex-1 accent-indigo-600 cursor-pointer"
                />
                <input
                  type="number"
                  min={30}
                  max={5000}
                  value={stopForm.radiusMeters}
                  onChange={(e) =>
                    setStopForm({
                      ...stopForm,
                      radiusMeters: Math.max(30, Math.min(5000, Number(e.target.value) || 150)),
                    })
                  }
                  className="w-24 h-8 px-2 text-xs font-bold text-center rounded-[6px] border border-[#CBD5E1] bg-white tabular-nums"
                />
              </div>

              <button
                type="button"
                disabled={!stopForm.name.trim() || addStopMut.isPending}
                onClick={() => addStopMut.mutate()}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>زیادکردنی وێستگە</span>
              </button>
            </div>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <button
            type="button"
            onClick={() => setStopRouteId(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-700 bg-[#F1F5F9] hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>

      {/* Alert Location Map Preview Modal */}
      <Dialog
        open={Boolean(selectedAlert)}
        onClose={() => setSelectedAlert(null)}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="inline-flex items-center gap-2">
            {selectedAlert?.type === 'OFF_ROUTE' ? (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            ) : (
              <WifiOff className="w-4 h-4 text-rose-600" />
            )}
            <span>
              شوێنی ئاگاداری — <span dir="ltr">{selectedAlert?.vehicle?.plateNumber || ''}</span>
            </span>
          </span>
          <span className="text-xs font-mono text-slate-500" dir="ltr">
            {fmtBaghdad(selectedAlert?.createdAt)}
          </span>
        </DialogTitle>
        <DialogContent dividers>
          {selectedAlert && selectedAlert.latitude != null && selectedAlert.longitude != null && (
            <div className="space-y-3" dir="rtl">
              <p className="text-xs font-bold text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] px-3 py-2">
                {selectedAlert.message}
              </p>
              <div className="h-[380px] rounded-[10px] overflow-hidden border border-[#E2E8F0]">
                <MapContainer
                  center={[selectedAlert.latitude, selectedAlert.longitude]}
                  zoom={14}
                  style={{ height: '100%', width: '100%' }}
                >
                  <TileLayer
                    attribution="&copy; OpenStreetMap"
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <LiveMapBounds
                    fitKey={`alert-${selectedAlert.id || 'none'}`}
                    points={[
                      [selectedAlert.latitude, selectedAlert.longitude],
                      ...((selectedAlert.route?.stops ?? []).map((s: any) => [s.latitude, s.longitude] as [number, number])),
                    ]}
                  />
                  <Marker position={[selectedAlert.latitude, selectedAlert.longitude]} icon={alertMapIcon}>
                    <Popup>
                      <strong>{selectedAlert.vehicle?.plateNumber}</strong>
                      <br />
                      {selectedAlert.message}
                    </Popup>
                  </Marker>
                  {(selectedAlert.route?.stops ?? []).map((s: any) => (
                    <React.Fragment key={s.id}>
                      <Marker position={[s.latitude, s.longitude]} icon={stopMapIcon}>
                        <Popup>{s.name}</Popup>
                      </Marker>
                      <Circle
                        center={[s.latitude, s.longitude]}
                        radius={s.radiusMeters ?? 150}
                        pathOptions={{ color: '#4f46e5', fillColor: '#4f46e5', fillOpacity: 0.12, weight: 1.5 }}
                      />
                    </React.Fragment>
                  ))}
                </MapContainer>
              </div>
            </div>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <button
            type="button"
            onClick={() => setSelectedAlert(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-700 bg-[#F1F5F9] hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>

      {/* History Trip Detail Dialog (with Step-by-Step Playback & Student Attendance) */}
      <Dialog
        open={Boolean(selectedHistoryTrip)}
        onClose={() => {
          setSelectedHistoryTrip(null);
          setShowRawGpsTable(false);
        }}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            وردەکاری گەشت — <span dir="ltr">{selectedHistoryTrip?.vehicle?.plateNumber}</span>
          </span>
          {selectedHistoryTrip?.startedVia === 'AUTO_GPS' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
              <Radio className="w-3 h-3" />
              خۆکار - GPS
            </span>
          )}
        </DialogTitle>
        <DialogContent dividers>
          {selectedHistoryTrip && (() => {
            const details = tripDetailsQuery.data ?? selectedHistoryTrip;
            const detailLogs: any[] = details.locationLogs ?? [];
            const bc = details.boardingCounts ?? { boarded: 0, droppedOff: 0, absent: 0, pending: 0, totalStudents: 0 };
            const studentRows: any[] = tripDetailsQuery.data?.students ?? [];
            return (
              <div className="space-y-4" dir="rtl">
                {/* Metadata */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
                  <div>
                    <span className="text-slate-500">هێڵ: </span>
                    <strong className="text-[#0F172A]">{details.route?.name || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">شۆفێر: </span>
                    <strong className="text-[#0F172A]">
                      {details.driver ? `${details.driver.firstName} ${details.driver.lastName}` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">دەستپێک: </span>
                    <span className="font-mono font-semibold" dir="ltr">{fmtBaghdad(details.startedAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">کۆتایی: </span>
                    <span className="font-mono font-semibold" dir="ltr">{fmtBaghdad(details.endedAt)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">مەودای بڕدراو: </span>
                    <strong className="text-[#0F172A] tabular-nums">{formatDistanceKm(details.distanceKm)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">ماوە: </span>
                    <strong className="text-[#0F172A] tabular-nums">{details.durationMinutes ?? 0} خولەک</strong>
                  </div>
                </div>

                {/* Loading indicator while fetching full trip details */}
                {tripDetailsQuery.isLoading && (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <CircularProgress size={18} />
                    <span>بارکردنی وردەکارییەکانی گەشت...</span>
                  </div>
                )}

                {/* Interactive Step-by-Step Playback Map */}
                {!tripDetailsQuery.isLoading && detailLogs.length > 0 && (
                  <TripPlaybackSection key={details.id} details={details} />
                )}

                {/* Student Attendance Section */}
                {!tripDetailsQuery.isLoading && (studentRows.length > 0 || (details.boardingLogs?.length ?? 0) > 0) && (
                  <div className="rounded-[10px] border border-[#E2E8F0] overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-indigo-600" />
                        <span>ئامادەبوونی خوێندکاران</span>
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap text-[11px] font-bold">
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                          سواربوو: {bc.boarded}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                          دابەزی: {bc.droppedOff}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                          نەهات: {bc.absent}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 tabular-nums">
                          ماوە: {bc.pending}
                        </span>
                      </div>
                    </div>

                    <div className="max-h-[200px] overflow-y-auto divide-y divide-[#F1F5F9]">
                      {(studentRows.length > 0 ? studentRows : details.boardingLogs ?? []).map((s: any) => {
                        const st = s.status || s.eventType;
                        return (
                          <div key={s.id} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <span className="font-bold text-[#0F172A]">{s.studentName}</span>
                              {(s.stop?.name || s.busStop?.name) && (
                                <span className="text-slate-500 ms-2">({s.stop?.name || s.busStop?.name})</span>
                              )}
                            </div>
                            {st === 'BOARDED' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                سواربوو
                              </span>
                            ) : st === 'DROPPED_OFF' || st === 'DROPPED' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                دابەزی
                              </span>
                            ) : st === 'ABSENT' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                نەهات
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                ماوە
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Collapsible Raw GPS Coordinates Audit Table */}
                <div className="rounded-[10px] border border-[#E2E8F0] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowRawGpsTable((p) => !p)}
                    className="w-full px-3.5 py-2.5 bg-[#F8FAFC] flex items-center justify-between text-xs font-bold text-[#0F172A] cursor-pointer hover:bg-slate-100"
                  >
                    <span>تۆماری وردی جووڵەی GPS ({detailLogs.length} خاڵ)</span>
                    {showRawGpsTable ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
                  </button>
                  {showRawGpsTable && (
                    detailLogs.length === 0 ? (
                      <p className="p-3 text-xs text-slate-500">هیچ خاڵێکی GPS تۆمار نەکراوە.</p>
                    ) : (
                      <div className="max-h-[260px] overflow-auto border-t border-[#E2E8F0]">
                        <table className="w-full text-right border-collapse">
                          <thead className="sticky top-0 z-10">
                            <tr>
                              <th className={TH_CLS}>کات</th>
                              <th className={TH_CLS}>Latitude</th>
                              <th className={TH_CLS}>Longitude</th>
                              <th className={TH_CLS}>خێرایی</th>
                              <th className={TH_CLS}>دەقەت</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailLogs.map((l: any) => (
                              <tr key={l.id} className="hover:bg-[#F8FAFC]">
                                <td className={`${TD_CLS} font-mono tabular-nums`} dir="ltr">
                                  {fmtBaghdad(l.recordedAt)}
                                </td>
                                <td className={`${TD_CLS} font-mono tabular-nums`} dir="ltr">
                                  {Number(l.latitude).toFixed(5)}
                                </td>
                                <td className={`${TD_CLS} font-mono tabular-nums`} dir="ltr">
                                  {Number(l.longitude).toFixed(5)}
                                </td>
                                <td className={`${TD_CLS} tabular-nums`}>
                                  {l.speed != null ? `${l.speed} کم/ک` : '—'}
                                </td>
                                <td className={`${TD_CLS} font-mono tabular-nums`} dir="ltr">
                                  {l.accuracy != null ? `±${Math.round(l.accuracy)}m` : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <button
            type="button"
            onClick={() => {
              setSelectedHistoryTrip(null);
              setShowRawGpsTable(false);
            }}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-700 bg-[#F1F5F9] hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
