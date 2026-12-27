import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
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
  Search,
  SlidersHorizontal,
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
import {
  SprintlyPageShell,
  SprintlyUnderlineTabs,
  SprintlyFilterBar,
  SprintlyTable,
  SprintlyThead,
  SprintlyRow,
  SprintlyTd,
  SprintlyDotBadge,
  SPRINTLY_CONTROL_CLS,
  SPRINTLY_PRIMARY_BTN_CLS,
  SPRINTLY_SECONDARY_BTN_CLS,
} from '../components/ui/SprintlyTable';
import { toast } from '../lib/toast';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const busMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ position: 'relative', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span
        className="animate-ping motion-reduce:hidden"
        style={{
          position: 'absolute',
          inset: 2,
          borderRadius: '50%',
          background: 'rgba(13,110,79,0.32)',
        }}
      />
      <div
        style={{
          position: 'relative',
          background: '#0d6e4f',
          color: '#fff',
          borderRadius: '50%',
          width: 34,
          height: 34,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '3px solid #fff',
          boxShadow: '0 4px 12px rgba(15,23,42,0.35)',
        }}
      >
        <Bus size={18} />
      </div>
    </div>,
  ),
  className: '',
  iconSize: [44, 44],
  iconAnchor: [22, 22],
});

const stopMapIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#0f172a',
        color: '#fff',
        borderRadius: '50%',
        padding: 4,
        border: '2px solid #fff',
        boxShadow: '0 2px 6px rgba(15,23,42,0.3)',
      }}
    >
      <MapPin size={14} />
    </div>,
  ),
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function LiveMapBounds({
  points,
  fitKey,
  maxZoom = 17,
}: {
  points: Array<[number, number]>;
  fitKey: string;
  maxZoom?: number;
}) {
  const map = useMap();
  const lastFittedKeyRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (points.length === 0) return;
    if (lastFittedKeyRef.current === fitKey) return;
    lastFittedKeyRef.current = fitKey;
    if (points.length === 1) {
      map.setView(points[0], Math.min(16, maxZoom));
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom });
    }
  }, [fitKey, points, map, maxZoom]);
  return null;
}

const playbackStartIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#0d6e4f', color: '#fff', borderRadius: '50%', width: 18, height: 18, border: '3px solid #fff', boxShadow: '0 2px 6px rgba(15,23,42,0.35)' }} />,
  ),
  className: '',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const playbackEndIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div style={{ background: '#dc2626', color: '#fff', borderRadius: '50%', width: 18, height: 18, border: '3px solid #fff', boxShadow: '0 2px 6px rgba(15,23,42,0.35)' }} />,
  ),
  className: '',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function computeBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

const ICON_CACHE_LIMIT = 50;
const playbackBusIconCache = new Map<number, L.DivIcon>();
function getDirectionalPlaybackBusIcon(headingDeg: number): L.DivIcon {
  const q = ((Math.round(headingDeg / 5) * 5) % 360 + 360) % 360;
  const cached = playbackBusIconCache.get(q);
  if (cached) return cached;
  if (playbackBusIconCache.size >= ICON_CACHE_LIMIT) {
    const oldest = playbackBusIconCache.keys().next().value;
    if (oldest !== undefined) playbackBusIconCache.delete(oldest);
  }
  const busSvgMarkup = renderToStaticMarkup(<Bus size={16} />);
  const icon = L.divIcon({
    html: `<div style="position:relative;width:54px;height:54px;display:flex;align-items:center;justify-content:center;">
      <span class="animate-ping motion-reduce:hidden" style="position:absolute;inset:6px;border-radius:50%;background:rgba(13,110,79,0.3);"></span>
      <div style="position:absolute;inset:0;transform:rotate(${q}deg);display:flex;justify-content:center;align-items:flex-start;pointer-events:none;">
        <svg width="16" height="12" viewBox="0 0 16 12" style="margin-top:-2px;filter:drop-shadow(0 1px 2px rgba(15,23,42,0.45));">
          <path d="M8 0 L15 11 L8 8 L1 11 Z" fill="#0d6e4f" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round" />
        </svg>
      </div>
      <div style="position:relative;background:#0d6e4f;color:#fff;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.35);">
        ${busSvgMarkup}
      </div>
    </div>`,
    className: '',
    iconSize: [54, 54],
    iconAnchor: [27, 27],
  });
  playbackBusIconCache.set(q, icon);
  return icon;
}

const playbackStopIconCache = new Map<number, L.DivIcon>();
function getPlaybackStopIcon(num: number): L.DivIcon {
  const cached = playbackStopIconCache.get(num);
  if (cached) return cached;
  if (playbackStopIconCache.size >= ICON_CACHE_LIMIT) {
    const oldest = playbackStopIconCache.keys().next().value;
    if (oldest !== undefined) playbackStopIconCache.delete(oldest);
  }
  const icon = L.divIcon({
    html: renderToStaticMarkup(
      <div style={{ background: '#0f172a', color: '#fff', borderRadius: '50%', width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12, border: '2px solid #fff', boxShadow: '0 2px 6px rgba(15,23,42,0.35)' }}>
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

function PlaybackFollowBus({
  center,
  enabled,
  instantTrigger,
}: {
  center: [number, number] | null;
  enabled: boolean;
  instantTrigger: number;
}) {
  const map = useMap();
  const lastPanAtRef = React.useRef(0);
  const lastTriggerRef = React.useRef(instantTrigger);
  const lat = center?.[0] ?? null;
  const lng = center?.[1] ?? null;

  useEffect(() => {
    if (!enabled || lat == null || lng == null) return;
    const now = performance.now();
    const isManualJump = lastTriggerRef.current !== instantTrigger;
    lastTriggerRef.current = instantTrigger;
    if (!isManualJump && now - lastPanAtRef.current < 220) return;
    lastPanAtRef.current = now;
    map.panTo([lat, lng], { animate: true, duration: 0.25 });
  }, [map, enabled, lat, lng, instantTrigger]);
  return null;
}

function TripPlaybackSection({
  details,
  playbackIdx,
  onPlaybackIdxChange,
}: {
  details: any;
  playbackIdx: number;
  onPlaybackIdxChange: React.Dispatch<React.SetStateAction<number>>;
}) {
  const logs: any[] = details?.locationLogs ?? [];
  const stops: any[] = details?.route?.stops ?? [];
  const [isPlaying, setIsPlaying] = useState(false);
  const [followBus, setFollowBus] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 5 | 10>(1);
  // Continuous float progress (0 .. logs.length - 1) for 60fps linear interpolation
  const [progress, setProgress] = useState(0);
  const [manualJumpSignal, setManualJumpSignal] = useState(0);
  const progressRef = React.useRef(0);
  const totalPointsRef = React.useRef(logs.length);
  const lastSyncedIdxRef = React.useRef(0);
  const lastHeadingRef = React.useRef(0);
  totalPointsRef.current = logs.length;

  // Reset & pause ONLY when switching trip ID (never on refetch/re-render)
  useEffect(() => {
    progressRef.current = 0;
    lastSyncedIdxRef.current = 0;
    lastHeadingRef.current = 0;
    setProgress(0);
    onPlaybackIdxChange(0);
    setIsPlaying(false);
    setSpeed(1);
    setFollowBus(true);
  }, [details?.id, onPlaybackIdxChange]);

  // Keep continuous progress synced when user clicks a GPS table row externally
  useEffect(() => {
    if (playbackIdx !== lastSyncedIdxRef.current) {
      const clamped = Math.max(0, Math.min(playbackIdx, Math.max(0, totalPointsRef.current - 1)));
      lastSyncedIdxRef.current = clamped;
      progressRef.current = clamped;
      setProgress(clamped);
      setIsPlaying(false);
      setManualJumpSignal((s) => s + 1);
    }
  }, [playbackIdx]);

  // 60fps requestAnimationFrame loop driving linear interpolation between consecutive points
  useEffect(() => {
    if (!isPlaying || logs.length < 2) return;
    let rafId = 0;
    let prevTime = performance.now();
    // Base duration per GPS segment at 1x speed = 1000ms (smooth 60fps interpolation)
    const tick = (now: number) => {
      const dtMs = Math.min(100, Math.max(0, now - prevTime));
      prevTime = now;
      const lastIdx = Math.max(0, totalPointsRef.current - 1);
      const next = Math.min(lastIdx, progressRef.current + (dtMs / 1000) * speed);
      progressRef.current = next;
      setProgress(next);

      const floorIdx = Math.floor(next);
      if (floorIdx !== lastSyncedIdxRef.current) {
        lastSyncedIdxRef.current = floorIdx;
        onPlaybackIdxChange(floorIdx);
      }

      if (next >= lastIdx) {
        setIsPlaying(false);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, speed, logs.length, onPlaybackIdxChange]);

  if (logs.length === 0) return null;

  const canPlay = logs.length >= 2;
  const maxIdx = Math.max(0, logs.length - 1);
  const clampedProgress = Math.max(0, Math.min(progress, maxIdx));
  const segIdx = Math.min(Math.floor(clampedProgress), Math.max(0, maxIdx - 1));
  const segFrac = canPlay ? Math.max(0, Math.min(1, clampedProgress - segIdx)) : 0;
  const safeIdx = Math.min(Math.floor(clampedProgress), maxIdx);
  const currentPt = logs[safeIdx];
  const fromPt = logs[segIdx];
  const toPt = canPlay ? logs[Math.min(segIdx + 1, maxIdx)] : fromPt;

  const interpLat = fromPt.latitude + (toPt.latitude - fromPt.latitude) * segFrac;
  const interpLng = fromPt.longitude + (toPt.longitude - fromPt.longitude) * segFrac;
  const interpolatedPos: [number, number] = [interpLat, interpLng];

  // Update heading only when consecutive points differ meaningfully
  const segChanged =
    Math.abs(toPt.latitude - fromPt.latitude) > 1e-6 ||
    Math.abs(toPt.longitude - fromPt.longitude) > 1e-6;
  if (segChanged) {
    lastHeadingRef.current = computeBearingDeg(
      fromPt.latitude,
      fromPt.longitude,
      toPt.latitude,
      toPt.longitude,
    );
  }
  const headingDeg = lastHeadingRef.current;

  const fullPath: Array<[number, number]> = logs.map((l) => [l.latitude, l.longitude]);
  const traversedPath: Array<[number, number]> = canPlay
    ? [
        ...fullPath.slice(0, Math.floor(clampedProgress) + 1),
        ...(segFrac > 0.001 ? [interpolatedPos] : []),
      ]
    : [fullPath[0]];
  const fitPoints: Array<[number, number]> =
    fullPath.length >= 2
      ? fullPath
      : [...fullPath, ...stops.map((s) => [s.latitude, s.longitude] as [number, number])];

  const jumpToIndex = (targetIdx: number) => {
    const clamped = Math.max(0, Math.min(targetIdx, maxIdx));
    setIsPlaying(false);
    progressRef.current = clamped;
    lastSyncedIdxRef.current = clamped;
    setProgress(clamped);
    onPlaybackIdxChange(clamped);
    setManualJumpSignal((s) => s + 1);
  };

  const handleTogglePlay = () => {
    if (!canPlay) return;
    if (progressRef.current >= maxIdx - 0.001) {
      progressRef.current = 0;
      lastSyncedIdxRef.current = 0;
      setProgress(0);
      onPlaybackIdxChange(0);
      setManualJumpSignal((s) => s + 1);
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  };

  return (
    <div className="rounded-[10px] border border-[#E2E8F0] overflow-hidden bg-white">
      <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-bold text-[#0F172A] inline-flex items-center gap-1.5">
          <Play className="w-3.5 h-3.5 text-[#0d6e4f]" aria-hidden="true" />
          <span>لێدانەوەی گەشت لەسەر نەخشە</span>
        </span>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono tabular-nums">
            <bdi dir="ltr">{fmtBaghdadTimeOnly(currentPt?.recordedAt)}</bdi>
          </span>
          <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#0d6e4f] tabular-nums">
            {currentPt?.speed != null ? `${currentPt.speed} کم/ک` : '— کم/ک'}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 tabular-nums">
            <bdi dir="ltr">{currentPt?.accuracy != null ? `±${Math.round(currentPt.accuracy)}m` : '±—m'}</bdi>
          </span>
          <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#0d6e4f] tabular-nums">
            خاڵی {safeIdx + 1} لە {logs.length}
          </span>
        </div>
      </div>

      <div className="h-[360px] w-full">
        <MapContainer
          center={fullPath[0]}
          zoom={16}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution="&copy; OpenStreetMap"
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LiveMapBounds fitKey={`playback-${details.id}`} points={fitPoints} maxZoom={17} />
          <PlaybackFollowBus
            center={interpolatedPos}
            enabled={isPlaying && followBus}
            instantTrigger={manualJumpSignal}
          />

          {/* Full path dashed slate-blue */}
          {fullPath.length > 1 && (
            <Polyline positions={fullPath} pathOptions={{ color: '#64748b', weight: 3, opacity: 0.65, dashArray: '6 8' }} />
          )}

          {/* Smoothly extending traversed path bold solid emerald */}
          {traversedPath.length > 1 && (
            <Polyline positions={traversedPath} pathOptions={{ color: '#0d6e4f', weight: 4.5, opacity: 0.95 }} />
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

          {/* High-Visibility Directional Moving Bus Marker (ALWAYS on top) */}
          <Marker
            position={interpolatedPos}
            icon={getDirectionalPlaybackBusIcon(headingDeg)}
            zIndexOffset={1000}
          >
            <Popup>
              <div><strong>{fmtBaghdadTimeOnly(currentPt.recordedAt)}</strong></div>
              <div>{currentPt.speed != null ? `${currentPt.speed} کم/ک` : '—'}</div>
            </Popup>
          </Marker>
        </MapContainer>
      </div>

      {/* Controls Bar */}
      <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2">
        {!canPlay && (
          <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-[6px] px-2.5 py-1.5">
            بۆ لێدانەوە لانیکەم 2 خاڵی GPS پێویستە.
          </p>
        )}
        <div className="flex items-center gap-2">
          <input
            type="range"
            aria-label="پێشکەوتنی لێدانەوەی گەشت"
            min={0}
            max={maxIdx}
            step={0.01}
            value={clampedProgress}
            disabled={!canPlay}
            onChange={(e) => {
              const v = Number(e.target.value);
              setIsPlaying(false);
              progressRef.current = v;
              setProgress(v);
              const fIdx = Math.floor(v);
              if (fIdx !== lastSyncedIdxRef.current) {
                lastSyncedIdxRef.current = fIdx;
                onPlaybackIdxChange(fIdx);
              }
            }}
            className="flex-1 accent-[#0d6e4f] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canPlay || safeIdx <= 0}
              onClick={() => jumpToIndex(safeIdx - 1)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-[#CBD5E1] bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              aria-label="هەنگاوی پێشوو"
              title="هەنگاوی پێشوو"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={!canPlay}
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-[#0d6e4f] hover:bg-[#0a583f] text-white text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{isPlaying ? 'وەستان' : 'لێدان'}</span>
            </button>

            <button
              type="button"
              disabled={!canPlay || safeIdx >= maxIdx}
              onClick={() => jumpToIndex(safeIdx + 1)}
              className="inline-flex items-center justify-center w-8 h-8 rounded-[6px] border border-[#CBD5E1] bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              aria-label="هەنگاوی دواتر"
              title="هەنگاوی دواتر"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setFollowBus((f) => !f)}
              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-[6px] text-xs font-bold border cursor-pointer transition-colors ${
                followBus
                  ? 'bg-emerald-50 text-[#0d6e4f] border-emerald-200 hover:bg-emerald-100'
                  : 'bg-white text-slate-600 border-[#CBD5E1] hover:bg-slate-100'
              }`}
              title="شوێنکەوتنی پاس لەسەر نەخشە لە کاتی لێدانەوەدا"
            >
              <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
              <span>شوێنکەوتنی پاس</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            {([1, 2, 5, 10] as const).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`h-8 px-2.5 rounded-[6px] text-xs font-bold border cursor-pointer tabular-nums ${
                  speed === sp
                    ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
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
        boxShadow: '0 2px 8px rgba(15,23,42,0.35)',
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
        boxShadow: '0 2px 8px rgba(15,23,42,0.35)',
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

function fmtDuration(minutes: number | null | undefined): string {
  if (minutes == null) return '—';
  const m = Number(minutes);
  if (!Number.isFinite(m) || m < 1) return '< 1 خولەک';
  const total = Math.round(m);
  if (total < 60) return `${total} خولەک`;
  const h = Math.floor(total / 60);
  const rem = total % 60;
  if (rem === 0) return `${h} کاتژمێر`;
  return `${h} کاتژمێر و ${rem} خولەک`;
}

const EMERALD_CHECKBOX_SX = {
  color: '#64748b',
  '&.Mui-checked': { color: '#0d6e4f' },
};

// Reusable Sprintly Tailwind tokens (flat white panels without triggering index.css 20px !important override)
const PANEL_CLS =
  'bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800';

const INPUT_CLS =
  'w-full h-9 px-3 text-xs sm:text-sm rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0d6e4f] focus-visible:border-[#0d6e4f] dark:focus-visible:border-emerald-500 transition-colors';

const TH_CLS =
  'px-4 py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-900/80 border-b border-slate-200/70 dark:border-slate-800 whitespace-nowrap text-start';

const TD_CLS =
  'px-4 py-3 text-sm text-slate-700 dark:text-slate-200 border-b border-slate-100 dark:border-slate-800/80';

function LiveDot({ color = 'bg-emerald-500', ping = true }: { color?: string; ping?: boolean }) {
  return (
    <span className="relative inline-flex h-2 w-2 flex-shrink-0" aria-hidden="true">
      {ping && (
        <span
          className={`absolute inline-flex h-full w-full rounded-full ${color} opacity-75 animate-ping motion-reduce:hidden`}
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

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

function SimplePagination({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (nextPage: number) => void;
}) {
  if (total <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);
  const pageNumbers = buildPageNumbers(safePage, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        پیشاندانی {from}–{to} لە کۆی {total}
      </span>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onChange(Math.max(1, safePage - 1))}
          className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
          <span>پێشوو</span>
        </button>

        {pageNumbers.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`el-${idx}`} className="px-1.5 text-xs text-slate-400 select-none">
              ...
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onChange(item)}
              className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                safePage === item
                  ? 'bg-[#0d6e4f] text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              {item}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onChange(Math.min(totalPages, safePage + 1))}
          className="h-8 px-2.5 rounded-lg border border-slate-200/80 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
        >
          <span>دواتر</span>
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

const ROWS_PER_PAGE = 15;
const TAB_SLUGS: Record<0 | 1 | 2 | 3, string> = {
  0: 'routes',
  1: 'history',
  2: 'rewards',
  3: 'alerts',
};

function parseTabParam(raw: string | null): 0 | 1 | 2 | 3 {
  if (raw === '1' || raw === 'history') return 1;
  if (raw === '2' || raw === 'rewards') return 2;
  if (raw === '3' || raw === 'alerts') return 3;
  return 0;
}

export default function SchoolTransport() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const canManage =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.HR_MANAGER ||
    user?.isTenantAdmin ||
    user?.isPlatformAdmin;

  const tab = parseTabParam(searchParams.get('tab'));
  const setTab = (next: 0 | 1 | 2 | 3) => {
    setSearchParams(
      (prev) => {
        const updated = new URLSearchParams(prev);
        updated.set('tab', TAB_SLUGS[next]);
        return updated;
      },
      { replace: true },
    );
  };

  // Tab 0 unified table filters & pagination
  const [showRouteFilters, setShowRouteFilters] = useState(false);
  const [routeSearch, setRouteSearch] = useState('');
  const [routeStatusFilter, setRouteStatusFilter] = useState<'ALL' | 'LIVE' | 'GARAGE'>('ALL');
  const [unifiedPage, setUnifiedPage] = useState(1);

  // Tab 1 history & Tab 3 alerts pagination
  const [historyPage, setHistoryPage] = useState(1);
  const [alertsPage, setAlertsPage] = useState(1);

  // Destructive delete confirmations
  const [confirmDeleteRoute, setConfirmDeleteRoute] = useState<{ id: string; name: string } | null>(null);
  const [confirmDeleteStop, setConfirmDeleteStop] = useState<{ id: string; name: string } | null>(null);

  // Live map modal state (ONLY opened for buses with an ACTIVE trip)
  const [liveMapBusId, setLiveMapBusId] = useState<string | null>(null);

  // Admin emergency force-end trip confirmation
  const [forceEndTarget, setForceEndTarget] = useState<{ tripId: string; plateNumber: string } | null>(null);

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
  const [playbackIdx, setPlaybackIdx] = useState(0);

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
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['st-buses'] });
    queryClient.invalidateQueries({ queryKey: ['st-routes'] });
    queryClient.invalidateQueries({ queryKey: ['st-history'] });
    queryClient.invalidateQueries({ queryKey: ['st-rewards'] });
    queryClient.invalidateQueries({ queryKey: ['st-alerts'] });
  };

  // ── Mutations ──────────────────────────────────────────────────────────────
  // Admin emergency force-end only (does NOT send admin's desk GPS coordinates)
  const endTripMut = useMutation({
    mutationFn: (tripId: string) => schoolTransportApi.endTrip(tripId, {}),
    onSuccess: () => {
      toast.success('گەشت بە زۆرەملێ داخرا و مەودا هەژمارکرا');
      setForceEndTarget(null);
      setLiveMapBusId(null);
      invalidateAll();
    },
    onError: (e: any) => toast.error(e?.message || 'داخستنی گەشت سەرکەوتوو نەبوو'),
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
      setConfirmDeleteRoute(null);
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
      setConfirmDeleteStop(null);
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

  const resetAlertFilters = () => {
    setAlertFilter({ type: '', routeId: '', vehicleId: '', unreadOnly: false, from: '', to: '' });
    setAlertsPage(1);
  };

  const hasActiveAlertFilters = Boolean(
    alertFilter.type ||
      alertFilter.routeId ||
      alertFilter.vehicleId ||
      alertFilter.unreadOnly ||
      alertFilter.from ||
      alertFilter.to,
  );

  const resetHistoryFilters = () => {
    setHistFilter({ routeId: '', vehicleId: '', driverEmployeeId: '', from: '', to: '' });
    setHistoryPage(1);
  };

  const resetRouteFilters = () => {
    setRouteSearch('');
    setRouteStatusFilter('ALL');
    setUnifiedPage(1);
  };

  const routeActiveFilterCount =
    (routeSearch.trim() ? 1 : 0) + (routeStatusFilter !== 'ALL' ? 1 : 0);

  const liveBuses = useMemo(
    () => buses.filter((b: any) => b.activeTrip?.status === 'ACTIVE'),
    [buses],
  );

  const unifiedRows = useMemo(() => {
    const busById = new Map<string, any>(buses.map((b: any) => [b.id, b]));
    const activeTripByRouteId = new Map<string, { bus: any; trip: any }>();
    for (const b of buses) {
      if (b.activeTrip?.status === 'ACTIVE' && b.activeTrip?.route?.id) {
        activeTripByRouteId.set(b.activeTrip.route.id, { bus: b, trip: b.activeTrip });
      }
    }

    const usedVehicleIds = new Set<string>();
    const items: Array<{
      key: string;
      route: any | null;
      vehicle: any | null;
      bus: any | null;
      activeTrip: any | null;
      isLive: boolean;
      driverName: string | null;
      driverPhone: string | null;
      stopsCount: number;
      studentsCount: number;
    }> = [];

    for (const route of routes) {
      const linkedBus = route.vehicleId ? busById.get(route.vehicleId) ?? null : null;
      if (linkedBus) usedVehicleIds.add(linkedBus.id);
      const routeTripMatch = activeTripByRouteId.get(route.id);
      const activeTrip =
        linkedBus?.activeTrip?.status === 'ACTIVE'
          ? linkedBus.activeTrip
          : routeTripMatch?.trip ?? null;
      const effectiveBus = linkedBus ?? routeTripMatch?.bus ?? null;
      if (effectiveBus) usedVehicleIds.add(effectiveBus.id);

      const driverName =
        route.driverName ||
        (effectiveBus?.activeAssignment?.employee
          ? `${effectiveBus.activeAssignment.employee.firstName} ${effectiveBus.activeAssignment.employee.lastName}`
          : null);

      items.push({
        key: `route-${route.id}`,
        route,
        vehicle: route.vehicle ?? effectiveBus ?? null,
        bus: effectiveBus,
        activeTrip,
        isLive: Boolean(activeTrip),
        driverName,
        driverPhone: route.driverPhone || null,
        stopsCount: route.stops?.length ?? 0,
        studentsCount: route.passengers?.length ?? route._count?.passengers ?? 0,
      });
    }

    for (const b of buses) {
      if (usedVehicleIds.has(b.id)) continue;
      const activeTrip = b.activeTrip?.status === 'ACTIVE' ? b.activeTrip : null;
      const driverName = b.activeAssignment?.employee
        ? `${b.activeAssignment.employee.firstName} ${b.activeAssignment.employee.lastName}`
        : null;
      items.push({
        key: `bus-${b.id}`,
        route: null,
        vehicle: b,
        bus: b,
        activeTrip,
        isLive: Boolean(activeTrip),
        driverName,
        driverPhone: null,
        stopsCount: 0,
        studentsCount: 0,
      });
    }

    // Active/live buses always float to the top
    items.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      if (Boolean(a.route) !== Boolean(b.route)) return a.route ? -1 : 1;
      const nameA = a.route?.name || a.vehicle?.plateNumber || '';
      const nameB = b.route?.name || b.vehicle?.plateNumber || '';
      return nameA.localeCompare(nameB);
    });

    return items;
  }, [buses, routes]);

  const filteredUnifiedRows = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    return unifiedRows.filter((row) => {
      if (routeStatusFilter === 'LIVE' && !row.isLive) return false;
      if (routeStatusFilter === 'GARAGE' && row.isLive) return false;
      if (!q) return true;
      const haystack = [
        row.route?.name,
        row.route?.code,
        row.driverName,
        row.driverPhone,
        row.vehicle?.plateNumber,
        row.vehicle?.model,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [unifiedRows, routeSearch, routeStatusFilter]);

  const safeUnifiedPage = Math.min(
    unifiedPage,
    Math.max(1, Math.ceil(filteredUnifiedRows.length / ROWS_PER_PAGE)),
  );
  const paginatedUnifiedRows = useMemo(
    () =>
      filteredUnifiedRows.slice(
        (safeUnifiedPage - 1) * ROWS_PER_PAGE,
        safeUnifiedPage * ROWS_PER_PAGE,
      ),
    [filteredUnifiedRows, safeUnifiedPage],
  );

  const safeHistoryPage = Math.min(
    historyPage,
    Math.max(1, Math.ceil(historyTrips.length / ROWS_PER_PAGE)),
  );
  const paginatedHistoryTrips = useMemo(
    () =>
      historyTrips.slice(
        (safeHistoryPage - 1) * ROWS_PER_PAGE,
        safeHistoryPage * ROWS_PER_PAGE,
      ),
    [historyTrips, safeHistoryPage],
  );

  const safeAlertsPage = Math.min(
    alertsPage,
    Math.max(1, Math.ceil(alertsList.length / ROWS_PER_PAGE)),
  );
  const paginatedAlerts = useMemo(
    () =>
      alertsList.slice(
        (safeAlertsPage - 1) * ROWS_PER_PAGE,
        safeAlertsPage * ROWS_PER_PAGE,
      ),
    [alertsList, safeAlertsPage],
  );

  return (
    <SprintlyPageShell
      parentLabel="خوێندکاران"
      onParentClick={() => navigate('/students')}
      title="پاسی مەکتەب"
      subtitle={
        activeBusCount > 0 ? (
          <SprintlyDotBadge variant="emerald" label={`${activeBusCount} لە گەشتدایە`} />
        ) : undefined
      }
      actions={
        <>
          <button
            type="button"
            onClick={() => navigate('/fleet')}
            className={SPRINTLY_SECONDARY_BTN_CLS}
          >
            <Car className="w-3.5 h-3.5 text-slate-500" />
            <span>ئۆتۆمبێلەکان</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
          </button>

          <button
            type="button"
            onClick={invalidateAll}
            aria-label="نوێکردنەوە"
            title="نوێکردنەوە"
            className={`${SPRINTLY_SECONDARY_BTN_CLS} !px-2.5`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busesQuery.isFetching ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
          </button>

          {canManage && (
            <button
              type="button"
              onClick={openCreateRouteModal}
              className={SPRINTLY_PRIMARY_BTN_CLS}
            >
              <Plus className="w-4 h-4" />
              <span>زیادکردنی هێڵ</span>
            </button>
          )}
        </>
      }
    >
      {/* ── Underline Tabs & Inline Stats / Filter Toggle ────────────────── */}
      <div className="border-b border-slate-200/70 dark:border-slate-800 flex flex-wrap items-end justify-between gap-2">
        <SprintlyUnderlineTabs<'0' | '1' | '2' | '3'>
          activeTab={String(tab) as '0' | '1' | '2' | '3'}
          onChange={(k) => setTab(Number(k) as 0 | 1 | 2 | 3)}
          tabs={[
            {
              key: '0',
              label: 'پاسەکان و هێڵەکان',
              count: unifiedRows.length,
              icon: <Bus className="w-3.5 h-3.5" />,
            },
            {
              key: '1',
              label: 'مێژووی ورد',
              icon: <History className="w-3.5 h-3.5" />,
            },
            {
              key: '2',
              label: 'خەڵات و تۆمارەکان',
              icon: <Award className="w-3.5 h-3.5" />,
            },
            {
              key: '3',
              label: 'ئاگادارییەکان',
              count: unreadAlertsCount > 0 ? unreadAlertsCount : undefined,
              icon: <Bell className={`w-3.5 h-3.5 ${unreadAlertsCount > 0 ? 'text-rose-500' : ''}`} />,
            },
          ]}
        />

        {tab === 0 && (
          <div className="flex items-center gap-3 pb-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <RouteIcon className="w-3.5 h-3.5 text-slate-400" />
              <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{routes.length}</strong> هێڵ
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-slate-400" />
              <strong className="text-slate-800 dark:text-slate-200 tabular-nums">{totalStudentsCount}</strong> خوێندکار
            </span>
            <button
              type="button"
              onClick={() => setShowRouteFilters((v) => !v)}
              className={`${SPRINTLY_SECONDARY_BTN_CLS} !h-8 !px-2.5 ${
                showRouteFilters || routeActiveFilterCount > 0
                  ? '!border-[#0d6e4f]/50 !text-[#0d6e4f] dark:!text-emerald-400'
                  : ''
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فلتەر</span>
              {routeActiveFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#0d6e4f] text-white text-xs font-semibold tabular-nums leading-none">
                  {routeActiveFilterCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 0: UNIFIED BUSES & ROUTES TABLE                                 */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 0 && (
        <div className="space-y-4">
          {/* Compact Conditional Live-Trips Strip (renders ONLY when >= 1 bus is live) */}
          {liveBuses.length > 0 && (
            <div className="bg-emerald-50/75 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 rounded-lg px-4 py-2.5 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0d6e4f] dark:text-emerald-300 whitespace-nowrap">
                <LiveDot />
                <span>گەشتە زیندووەکان ({liveBuses.length}):</span>
              </span>

              <div className="flex flex-wrap items-center gap-2 flex-1">
                {liveBuses.map((bus: any) => {
                  const activeTrip = bus.activeTrip;
                  const liveRoute = activeTrip?.route ?? bus.routes?.[0] ?? null;
                  return (
                    <div
                      key={bus.id}
                      className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 rounded-lg px-2.5 py-1 text-xs"
                    >
                      <span dir="ltr" className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {bus.plateNumber}
                      </span>
                      {liveRoute && (
                        <span className="text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                          · {liveRoute.name}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setLiveMapBusId(bus.id)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-white bg-[#0d6e4f] hover:bg-[#0a583f] transition-colors cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>نەخشەی زیندوو</span>
                      </button>
                      {canManage && activeTrip && (
                        <button
                          type="button"
                          onClick={() =>
                            setForceEndTarget({ tripId: activeTrip.id, plateNumber: bus.plateNumber })
                          }
                          disabled={endTripMut.isPending}
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 hover:bg-rose-100 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Square className="w-3 h-3" aria-hidden="true" />
                          <span>کۆتاییهێنان</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Collapsible Filter Bar */}
          {showRouteFilters && (
            <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 p-3">
              <SprintlyFilterBar>
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3 pointer-events-none" aria-hidden="true" />
                  <input
                    type="text"
                    aria-label="گەڕان بە هێڵ، شۆفێر، یان ژمارەی پاس"
                    value={routeSearch}
                    onChange={(e) => {
                      setRouteSearch(e.target.value);
                      setUnifiedPage(1);
                    }}
                    placeholder="گەڕان بە هێڵ، شۆفێر، یان ژمارەی پاس..."
                    className={`${SPRINTLY_CONTROL_CLS} w-full pe-9`}
                  />
                </div>

                {[
                  { key: 'ALL' as const, label: 'هەمووی' },
                  { key: 'LIVE' as const, label: 'لە گەشتدایە' },
                  { key: 'GARAGE' as const, label: 'لە گەراجە' },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setRouteStatusFilter(opt.key);
                      setUnifiedPage(1);
                    }}
                    className={`h-9 px-3.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      routeStatusFilter === opt.key
                        ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}

                {routeActiveFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetRouteFilters}
                    className={SPRINTLY_SECONDARY_BTN_CLS}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>پاککردنەوە</span>
                  </button>
                )}
              </SprintlyFilterBar>
            </div>
          )}

          {/* Unified Buses & Routes Floating Table */}
          {busesQuery.isLoading && routesQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-14 flex items-center justify-center`}>
              <CircularProgress size={26} sx={{ color: '#0d6e4f' }} />
            </div>
          ) : (busesQuery.isError || routesQuery.isError) && unifiedRows.length === 0 ? (
            <div role="alert" className={`${PANEL_CLS} py-14 px-6 text-center space-y-3`}>
              <AlertTriangle className="w-7 h-7 text-rose-600 mx-auto" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                نەتوانرا زانیارییەکانی پاس و هێڵەکان بهێنرێت
              </h3>
              <button
                type="button"
                onClick={invalidateAll}
                className={SPRINTLY_PRIMARY_BTN_CLS}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>دووبارە هەوڵبدەرەوە</span>
              </button>
            </div>
          ) : paginatedUnifiedRows.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 px-6 text-center`}>
              <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center mb-3">
                <Bus className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1">
                {routeActiveFilterCount > 0
                  ? 'هیچ پاس یان هێڵێک بەپێی ئەم فلتەرە نەدۆزرایەوە'
                  : 'هێشتا هیچ پاس یان هێڵێک تۆمار نەکراوە'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-sm mx-auto">
                {routeActiveFilterCount > 0
                  ? 'فلتەرەکان پاکبکەرەوە بۆ بینینی هەموو تۆمارەکان.'
                  : 'هێڵێک زیاد بکە و پاسی گونجاوی لە بەشی ئۆتۆمبێلەکان بۆ هەڵبژێرە.'}
              </p>
              {routeActiveFilterCount > 0 ? (
                <button
                  type="button"
                  onClick={resetRouteFilters}
                  className={SPRINTLY_SECONDARY_BTN_CLS}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>پاککردنەوە</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/fleet')}
                  className={SPRINTLY_PRIMARY_BTN_CLS}
                >
                  <Car className="w-3.5 h-3.5" />
                  <span>چوون بۆ ئۆتۆمبێلەکان</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <SprintlyTable minWidthClass="min-w-[920px]">
                <SprintlyThead>
                  <th className="w-12">#</th>
                  <th>هێڵ</th>
                  <th>پاسی تەرخانکراو</th>
                  <th>دۆخ</th>
                  <th>شۆفێر</th>
                  <th>وێستگە</th>
                  <th>خوێندکار</th>
                  <th>کردارەکان</th>
                </SprintlyThead>
                <tbody>
                  {paginatedUnifiedRows.map((row, idx) => {
                    const rowNumber = (safeUnifiedPage - 1) * ROWS_PER_PAGE + idx + 1;
                    const { route, vehicle, bus, activeTrip, isLive } = row;
                    return (
                      <SprintlyRow
                        key={row.key}
                        tone={isLive ? 'emerald' : 'default'}
                      >
                        <SprintlyTd first className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {rowNumber}
                        </SprintlyTd>
                        <SprintlyTd>
                          {route ? (
                            <div className="text-start">
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {route.name}
                              </div>
                              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                <bdi dir="ltr">{route.code}</bdi>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">بێ هێڵ</span>
                          )}
                        </SprintlyTd>
                        <SprintlyTd>
                          {vehicle ? (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 text-xs font-medium font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap"
                            >
                              <bdi dir="ltr">{vehicle.model} · {vehicle.plateNumber}</bdi>
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500">تەرخان نەکراوە</span>
                          )}
                        </SprintlyTd>
                        <SprintlyTd className="whitespace-nowrap">
                          {isLive ? (
                            <div className="flex flex-col items-start gap-1">
                              <SprintlyDotBadge variant="emerald" label="لە گەشتدایە" />
                              {activeTrip?.startedVia === 'AUTO_GPS' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-cyan-50 text-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300 border border-cyan-200/70 dark:border-cyan-800/60">
                                  <Radio className="w-3 h-3" aria-hidden="true" />
                                  خۆکار (GPS)
                                </span>
                              )}
                            </div>
                          ) : (
                            <SprintlyDotBadge variant="slate" label="لە گەراجە" />
                          )}
                        </SprintlyTd>
                        <SprintlyTd>
                          <div className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                            {row.driverName || '—'}
                          </div>
                          {row.driverPhone && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3" aria-hidden="true" />
                              <bdi dir="ltr">{row.driverPhone}</bdi>
                            </div>
                          )}
                        </SprintlyTd>
                        <SprintlyTd className="tabular-nums text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.stopsCount}
                        </SprintlyTd>
                        <SprintlyTd className="tabular-nums text-xs sm:text-sm font-medium text-[#0d6e4f] dark:text-emerald-400 whitespace-nowrap">
                          {row.studentsCount}
                        </SprintlyTd>
                        <SprintlyTd last>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isLive && bus && (
                              <button
                                type="button"
                                onClick={() => setLiveMapBusId(bus.id)}
                                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-white bg-[#0d6e4f] hover:bg-[#0a583f] transition-colors cursor-pointer"
                              >
                                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>نەخشە</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                navigate(route ? `/students?routeId=${route.id}` : '/students')
                              }
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-[#0d6e4f] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/80 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>خوێندکاران</span>
                            </button>
                            {canManage && route && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openStopsModal(route)}
                                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>وێستگە</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditRouteModal(route)}
                                  aria-label={`دەستکاری هێڵی ${route.name}`}
                                  title="دەستکاری هێڵ"
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-600 hover:text-slate-900 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Edit2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRoute({ id: route.id, name: route.name })}
                                  aria-label={`سڕینەوەی هێڵی ${route.name}`}
                                  title="سڕینەوە"
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </>
                            )}
                          </div>
                        </SprintlyTd>
                      </SprintlyRow>
                    );
                  })}
                </tbody>
              </SprintlyTable>
              <SimplePagination
                page={safeUnifiedPage}
                total={filteredUnifiedRows.length}
                pageSize={ROWS_PER_PAGE}
                onChange={setUnifiedPage}
              />
            </>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: EXACT TRIP & MOVEMENT HISTORY                                */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 1 && (
        <div className="space-y-4">
          {/* Compact Inline Summary Strip */}
          <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200/70 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <div className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 dark:text-slate-400">کۆی گەشتەکان:</span>
              <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                {historySummary.totalTrips ?? 0}
              </span>
            </div>
            <span className="hidden sm:inline h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span className="text-slate-500 dark:text-slate-400">گەشتە چالاکەکان:</span>
              <span className="font-bold text-[#0d6e4f] dark:text-emerald-400 tabular-nums">
                {historySummary.activeTrips ?? 0}
              </span>
            </div>
            <span className="hidden sm:inline h-3.5 w-px bg-slate-200 dark:bg-slate-700" />
            <div className="flex items-center gap-1.5">
              <RouteIcon className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-500 dark:text-slate-400">کۆی مەودا:</span>
              <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                {formatDistanceKm(historySummary.totalDistanceKm)}
              </span>
            </div>
          </div>

          {/* Compact Filter Bar */}
          <SprintlyFilterBar>
            <select
              value={histFilter.routeId}
              onChange={(e) => {
                setHistFilter({ ...histFilter, routeId: e.target.value });
                setHistoryPage(1);
              }}
              className={`${SPRINTLY_CONTROL_CLS} min-w-[140px]`}
            >
              <option value="">هەموو هێڵەکان</option>
              {routes.map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <select
              value={histFilter.vehicleId}
              onChange={(e) => {
                setHistFilter({ ...histFilter, vehicleId: e.target.value });
                setHistoryPage(1);
              }}
              className={`${SPRINTLY_CONTROL_CLS} min-w-[130px]`}
            >
              <option value="">هەموو پاسەکان</option>
              {buses.map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.plateNumber}
                </option>
              ))}
            </select>
            <select
              value={histFilter.driverEmployeeId}
              onChange={(e) => {
                setHistFilter({ ...histFilter, driverEmployeeId: e.target.value });
                setHistoryPage(1);
              }}
              className={`${SPRINTLY_CONTROL_CLS} min-w-[140px]`}
            >
              <option value="">هەموو شۆفێرەکان</option>
              {drivers.map((d: any) => (
                <option key={d.id} value={d.id}>
                  {d.firstName} {d.lastName}
                </option>
              ))}
            </select>
            <div className="inline-flex items-center gap-1.5">
              <label htmlFor="st-hist-from" className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                لە
              </label>
              <input
                id="st-hist-from"
                type="date"
                value={histFilter.from}
                onChange={(e) => {
                  setHistFilter({ ...histFilter, from: e.target.value });
                  setHistoryPage(1);
                }}
                className={SPRINTLY_CONTROL_CLS}
              />
            </div>
            <div className="inline-flex items-center gap-1.5">
              <label htmlFor="st-hist-to" className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                بۆ
              </label>
              <input
                id="st-hist-to"
                type="date"
                value={histFilter.to}
                onChange={(e) => {
                  setHistFilter({ ...histFilter, to: e.target.value });
                  setHistoryPage(1);
                }}
                className={SPRINTLY_CONTROL_CLS}
              />
            </div>
            {hasActiveHistoryFilters && (
              <button
                type="button"
                onClick={resetHistoryFilters}
                className={SPRINTLY_SECONDARY_BTN_CLS}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>پاککردنەوە</span>
              </button>
            )}
          </SprintlyFilterBar>

          {/* Floating History Table */}
          {historyQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-14 flex items-center justify-center`}>
              <CircularProgress size={26} sx={{ color: '#0d6e4f' }} />
            </div>
          ) : historyQuery.isError ? (
            <div role="alert" className={`${PANEL_CLS} py-14 px-4 text-center space-y-3`}>
              <AlertTriangle className="w-7 h-7 text-rose-600 mx-auto" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                نەتوانرا مێژووی گەشتەکان بهێنرێت
              </h3>
              <button
                type="button"
                onClick={() => historyQuery.refetch()}
                className={SPRINTLY_PRIMARY_BTN_CLS}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>دووبارە هەوڵبدەرەوە</span>
              </button>
            </div>
          ) : historyTrips.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 px-4 text-center`}>
              <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center mb-3">
                <History className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1">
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
                  className={SPRINTLY_SECONDARY_BTN_CLS}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>پاککردنەوەی فلتەرەکان</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <SprintlyTable minWidthClass="min-w-[820px]">
                <SprintlyThead>
                  <th>پاس</th>
                  <th>هێڵ</th>
                  <th>شۆفێر</th>
                  <th>دەستپێک</th>
                  <th>کۆتایی / دۆخ</th>
                  <th>ماوە</th>
                  <th>مەودا</th>
                  <th>وردەکاری</th>
                </SprintlyThead>
                <tbody>
                  {paginatedHistoryTrips.map((t: any) => (
                    <SprintlyRow
                      key={t.id}
                      tone={t.status === 'ACTIVE' ? 'emerald' : 'default'}
                    >
                      <SprintlyTd first className="font-mono font-semibold whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-slate-900 dark:text-white">
                            <bdi dir="ltr">{t.vehicle?.plateNumber || '—'}</bdi>
                          </span>
                          {t.startedVia === 'AUTO_GPS' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium font-sans bg-cyan-50 text-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-300 border border-cyan-200/70 dark:border-cyan-800/60">
                              <Radio className="w-3 h-3" aria-hidden="true" />
                              خۆکار (GPS)
                            </span>
                          )}
                        </div>
                      </SprintlyTd>
                      <SprintlyTd className="text-slate-700 dark:text-slate-200">
                        {t.route?.name || '—'}
                      </SprintlyTd>
                      <SprintlyTd className="text-slate-700 dark:text-slate-200">
                        {t.driver ? `${t.driver.firstName} ${t.driver.lastName}` : '—'}
                      </SprintlyTd>
                      <SprintlyTd className="text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap text-xs font-mono">
                        <bdi dir="ltr">{fmtBaghdad(t.startedAt)}</bdi>
                      </SprintlyTd>
                      <SprintlyTd className="tabular-nums whitespace-nowrap">
                        {t.status === 'ACTIVE' ? (
                          <SprintlyDotBadge variant="emerald" label="لە گەشتدایە" />
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            <SprintlyDotBadge variant="emerald" label="تەواوبوو" />
                            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              <bdi dir="ltr">{fmtBaghdad(t.endedAt)}</bdi>
                            </span>
                          </div>
                        )}
                      </SprintlyTd>
                      <SprintlyTd className="tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300 text-xs sm:text-sm">
                        {fmtDuration(t.durationMinutes)}
                      </SprintlyTd>
                      <SprintlyTd className="font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        <div>{formatDistanceKm(t.distanceKm)}</div>
                        {t.boardingCounts && (
                          <div className="text-xs font-medium text-slate-500 flex items-center gap-2 mt-0.5">
                            <span className="text-[#0d6e4f] dark:text-emerald-400">
                              سوار {t.boardingCounts.boarded ?? 0}
                            </span>
                            <span className="text-[#2563eb] dark:text-blue-400">
                              دابەزی {t.boardingCounts.droppedOff ?? 0}
                            </span>
                            <span className="text-rose-700 dark:text-rose-400">
                              نەهات {t.boardingCounts.absent ?? 0}
                            </span>
                          </div>
                        )}
                      </SprintlyTd>
                      <SprintlyTd last>
                        <button
                          type="button"
                          onClick={() => setSelectedHistoryTrip(t)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-[#0d6e4f] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/80 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>بینین</span>
                        </button>
                      </SprintlyTd>
                    </SprintlyRow>
                  ))}
                </tbody>
              </SprintlyTable>
              <SimplePagination
                page={safeHistoryPage}
                total={historyTrips.length}
                pageSize={ROWS_PER_PAGE}
                onChange={setHistoryPage}
              />
            </>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: DRIVER REWARDS & RECORDS                                     */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {tab === 2 && (
        <div className="space-y-5">
          {canManage && (
            <div className={`${PANEL_CLS} overflow-hidden`}>
              <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center gap-2">
                <Award className="w-4 h-4 text-[#0d6e4f] dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  بەخشینی خەڵات و پاداشت بە شۆفێر
                </h2>
              </div>
              <div className="p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="st-reward-driver" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      شۆفێر *
                    </label>
                    <select
                      id="st-reward-driver"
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
                    <label htmlFor="st-reward-amount" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      بڕی خەڵات (د.ع) *
                    </label>
                    <input
                      id="st-reward-amount"
                      type="number"
                      value={rewardForm.amount}
                      onChange={(e) => setRewardForm({ ...rewardForm, amount: e.target.value })}
                      placeholder="نموونە: 50000"
                      className={`${INPUT_CLS} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="st-reward-trip" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      گەشتی پەیوەندیدار (ئارەزوومەندانە)
                    </label>
                    <select
                      id="st-reward-trip"
                      value={rewardForm.tripId}
                      onChange={(e) => setRewardForm({ ...rewardForm, tripId: e.target.value })}
                      className={INPUT_CLS}
                    >
                      <option value="">بێ گەشتی دیاریکراو</option>
                      {historyTrips.slice(0, 20).map((t: any) => (
                        <option key={t.id} value={t.id}>
                          {t.vehicle?.plateNumber} ({fmtBaghdad(t.startedAt)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="st-reward-reason" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      هۆکاری خەڵات *
                    </label>
                    <input
                      id="st-reward-reason"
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
                        sx={EMERALD_CHECKBOX_SX}
                        checked={rewardForm.syncToPayrollBonus}
                        onChange={(e) =>
                          setRewardForm({ ...rewardForm, syncToPayrollBonus: e.target.checked })
                        }
                      />
                    }
                    label={
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        زۆربوونی ئۆتۆماتیکی بۆ پاداشتی مووچەی مانگانە
                      </span>
                    }
                  />
                  <button
                    type="button"
                    disabled={
                      awardRewardMut.isPending ||
                      !rewardForm.driverEmployeeId ||
                      !rewardForm.reason.trim() ||
                      !rewardForm.amount ||
                      Number(rewardForm.amount) <= 0
                    }
                    onClick={() => awardRewardMut.mutate()}
                    className={SPRINTLY_PRIMARY_BTN_CLS}
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>تۆمارکردنی خەڵات</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Driver Summaries */}
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              کورتەی کارایی شۆفێرەکان
            </h2>
            {rewardsQuery.isError ? (
              <div role="alert" className={`${PANEL_CLS} py-10 px-4 text-center space-y-3`}>
                <AlertTriangle className="w-6 h-6 text-rose-600 mx-auto" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  نەتوانرا ئامار و خەڵاتەکانی شۆفێران بهێنرێت
                </p>
                <button
                  type="button"
                  onClick={() => rewardsQuery.refetch()}
                  className={SPRINTLY_SECONDARY_BTN_CLS}
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>دووبارە هەوڵبدەرەوە</span>
                </button>
              </div>
            ) : driverSummaries.length === 0 ? (
              <div className={`${PANEL_CLS} py-10 text-center text-xs text-slate-500`}>
                هێشتا هیچ ئامارێکی شۆفێر تۆمار نەکراوە.
              </div>
            ) : (
              <SprintlyTable minWidthClass="min-w-[600px]">
                <SprintlyThead>
                  <th>شۆفێر</th>
                  <th>ژمارەی گەشت</th>
                  <th>کۆی مەودا</th>
                  <th>کۆی خەڵاتەکان</th>
                </SprintlyThead>
                <tbody>
                  {driverSummaries.map((s: any) => (
                    <SprintlyRow key={s.driverEmployeeId || s.driverName}>
                      <SprintlyTd first className="font-semibold text-slate-900 dark:text-white">
                        {s.driverName}
                      </SprintlyTd>
                      <SprintlyTd className="tabular-nums text-slate-700 dark:text-slate-300">
                        {s.completedTrips ?? s.tripCount ?? 0}
                      </SprintlyTd>
                      <SprintlyTd className="tabular-nums text-slate-700 dark:text-slate-300">
                        {formatDistanceKm(s.totalDistanceKm)}
                      </SprintlyTd>
                      <SprintlyTd
                        last
                        className="font-semibold text-[#0d6e4f] dark:text-emerald-400 tabular-nums"
                      >
                        <bdi dir="ltr">{Number(s.totalRewardAmount || 0).toLocaleString()}</bdi> د.ع ({s.rewardCount ?? 0})
                      </SprintlyTd>
                    </SprintlyRow>
                  ))}
                </tbody>
              </SprintlyTable>
            )}
          </div>

          {/* Rewards Ledger */}
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              لیستی خەڵاتە تۆمارکراوەکان
            </h2>
            {rewardsList.length === 0 ? (
              <div className={`${PANEL_CLS} py-10 text-center text-xs text-slate-500`}>
                هێشتا هیچ خەڵاتێک تۆمار نەکراوە.
              </div>
            ) : (
              <SprintlyTable minWidthClass="min-w-[680px]">
                <SprintlyThead>
                  <th>بەروار</th>
                  <th>شۆفێر</th>
                  <th>بڕ</th>
                  <th>هۆکار</th>
                  <th>گەشت</th>
                </SprintlyThead>
                <tbody>
                  {rewardsList.map((r: any) => (
                    <SprintlyRow key={r.id}>
                      <SprintlyTd first className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        <bdi dir="ltr">{fmtBaghdad(r.awardedAt)}</bdi>
                      </SprintlyTd>
                      <SprintlyTd className="font-semibold text-slate-900 dark:text-white">
                        {r.driverName}
                      </SprintlyTd>
                      <SprintlyTd className="font-semibold text-[#0d6e4f] dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        <bdi dir="ltr">{Number(r.amount).toLocaleString()}</bdi> د.ع
                      </SprintlyTd>
                      <SprintlyTd className="text-slate-700 dark:text-slate-300">{r.reason}</SprintlyTd>
                      <SprintlyTd last className="font-mono text-xs text-slate-600 dark:text-slate-400">
                        <bdi dir="ltr">{r.trip?.vehicle?.plateNumber || '—'}</bdi>
                      </SprintlyTd>
                    </SprintlyRow>
                  ))}
                </tbody>
              </SprintlyTable>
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SprintlyFilterBar>
              <select
                value={alertFilter.type}
                onChange={(e) => setAlertFilter({ ...alertFilter, type: e.target.value })}
                className={SPRINTLY_CONTROL_CLS}
              >
                <option value="">هەموو جۆرەکان</option>
                <option value="OFF_ROUTE">دەرچوون لە هێڵ</option>
                <option value="SIGNAL_LOST">پچڕانی GPS / ئینتەرنێت</option>
              </select>
              <select
                value={alertFilter.routeId}
                onChange={(e) => setAlertFilter({ ...alertFilter, routeId: e.target.value })}
                className={SPRINTLY_CONTROL_CLS}
              >
                <option value="">هەموو هێڵەکان</option>
                {routes.map((r: any) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                value={alertFilter.vehicleId}
                onChange={(e) => setAlertFilter({ ...alertFilter, vehicleId: e.target.value })}
                className={SPRINTLY_CONTROL_CLS}
              >
                <option value="">هەموو پاسەکان</option>
                {buses.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.plateNumber}
                  </option>
                ))}
              </select>
              <div className="inline-flex items-center gap-1.5">
                <label htmlFor="st-alert-from" className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  لە
                </label>
                <input
                  id="st-alert-from"
                  type="date"
                  value={alertFilter.from}
                  onChange={(e) => {
                    setAlertFilter({ ...alertFilter, from: e.target.value });
                    setAlertsPage(1);
                  }}
                  className={SPRINTLY_CONTROL_CLS}
                />
              </div>
              <div className="inline-flex items-center gap-1.5">
                <label htmlFor="st-alert-to" className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  بۆ
                </label>
                <input
                  id="st-alert-to"
                  type="date"
                  value={alertFilter.to}
                  onChange={(e) => {
                    setAlertFilter({ ...alertFilter, to: e.target.value });
                    setAlertsPage(1);
                  }}
                  className={SPRINTLY_CONTROL_CLS}
                />
              </div>
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={alertFilter.unreadOnly}
                  onChange={(e) => setAlertFilter({ ...alertFilter, unreadOnly: e.target.checked })}
                  className="accent-[#0d6e4f]"
                />
                <span>تەنها نەخوێندراوەکان</span>
              </label>
            </SprintlyFilterBar>

            <div className="flex items-center gap-2 flex-wrap">
              {hasActiveAlertFilters && (
                <button
                  type="button"
                  onClick={resetAlertFilters}
                  className={SPRINTLY_SECONDARY_BTN_CLS}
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
                  className={SPRINTLY_PRIMARY_BTN_CLS}
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>خوێندنەوەی هەمووی ({unreadAlertsCount})</span>
                </button>
              )}
            </div>
          </div>

          {/* Alerts Floating Table */}
          {alertsQuery.isLoading ? (
            <div className={`${PANEL_CLS} py-14 flex justify-center`}>
              <CircularProgress size={26} sx={{ color: '#0d6e4f' }} />
            </div>
          ) : alertsQuery.isError ? (
            <div role="alert" className={`${PANEL_CLS} py-14 px-4 text-center space-y-3`}>
              <AlertTriangle className="w-7 h-7 text-rose-600 mx-auto" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                نەتوانرا ئاگادارییەکان بهێنرێت
              </h3>
              <button
                type="button"
                onClick={() => alertsQuery.refetch()}
                className={SPRINTLY_PRIMARY_BTN_CLS}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>دووبارە هەوڵبدەرەوە</span>
              </button>
            </div>
          ) : alertsList.length === 0 ? (
            <div className={`${PANEL_CLS} py-14 px-4 text-center`}>
              <div className="w-12 h-12 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 inline-flex items-center justify-center mb-3">
                <Bell className="w-6 h-6" aria-hidden="true" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1">
                هیچ ئاگادارییەک نییە
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {hasActiveAlertFilters
                  ? 'بەپێی فلتەرە هەڵبژێردراوەکان هیچ ئاگادارییەک نەدۆزرایەوە.'
                  : 'هەموو پاسەکان بە ئاسایی لەسەر هێڵی دیاریکراون.'}
              </p>
            </div>
          ) : (
            <>
              <SprintlyTable minWidthClass="min-w-[860px]">
                <SprintlyThead>
                  <th>جۆر</th>
                  <th>پەیام</th>
                  <th>پاس و هێڵ</th>
                  <th>شۆفێر</th>
                  <th>کات</th>
                  <th>دۆخ</th>
                  <th>کردارەکان</th>
                </SprintlyThead>
                <tbody>
                  {paginatedAlerts.map((a: any) => {
                    const isOffRoute = a.type === 'OFF_ROUTE';
                    const isResolved = Boolean(a.resolvedAt);
                    return (
                      <SprintlyRow key={a.id} tone={!a.isRead ? 'rose' : 'default'}>
                        <SprintlyTd first className="whitespace-nowrap">
                          {isResolved ? (
                            <SprintlyDotBadge
                              variant="slate"
                              label={isOffRoute ? 'دەرچوون لە هێڵ' : 'پچڕانی GPS / ئینتەرنێت'}
                            />
                          ) : isOffRoute ? (
                            <SprintlyDotBadge variant="amber" label="دەرچوون لە هێڵ" />
                          ) : (
                            <SprintlyDotBadge variant="rose" label="پچڕانی GPS / ئینتەرنێت" />
                          )}
                        </SprintlyTd>
                        <SprintlyTd>
                          <span
                            className={`${!a.isRead ? 'font-semibold' : 'font-normal'} text-slate-800 dark:text-slate-100`}
                          >
                            {a.message}
                          </span>
                        </SprintlyTd>
                        <SprintlyTd>
                          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                            <bdi dir="ltr">{a.vehicle?.plateNumber || '—'}</bdi>
                          </div>
                          <div className="text-xs text-slate-500">{a.route?.name || '—'}</div>
                        </SprintlyTd>
                        <SprintlyTd className="text-slate-700 dark:text-slate-300">
                          {a.driverName || '—'}
                        </SprintlyTd>
                        <SprintlyTd className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          <bdi dir="ltr">{fmtBaghdad(a.createdAt)}</bdi>
                        </SprintlyTd>
                        <SprintlyTd className="whitespace-nowrap">
                          {isResolved ? (
                            <SprintlyDotBadge variant="emerald" label="چارەسەرکرا" />
                          ) : (
                            <SprintlyDotBadge variant="rose" label="چالاک" />
                          )}
                        </SprintlyTd>
                        <SprintlyTd last>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {a.latitude != null && a.longitude != null && (
                              <button
                                type="button"
                                onClick={() => setSelectedAlert(a)}
                                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-[#0d6e4f] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 hover:bg-emerald-100/80 cursor-pointer"
                              >
                                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>نەخشە</span>
                              </button>
                            )}
                            {!a.isRead && (
                              <button
                                type="button"
                                onClick={() => markAlertReadMut.mutate(a.id)}
                                disabled={markAlertReadMut.isPending}
                                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                              >
                                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>وەک خوێندراوە</span>
                              </button>
                            )}
                          </div>
                        </SprintlyTd>
                      </SprintlyRow>
                    );
                  })}
                </tbody>
              </SprintlyTable>
              <SimplePagination
                page={safeAlertsPage}
                total={alertsList.length}
                pageSize={ROWS_PER_PAGE}
                onChange={setAlertsPage}
              />
            </>
          )}
        </div>
      )}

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
              نەخشەی زیندوو: <bdi dir="ltr">{liveBus?.plateNumber}</bdi>
            </span>
          </div>
          {liveBus?.activeTrip?.route && (
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-[#0d6e4f] border border-emerald-200">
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
                      zIndexOffset={1000}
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
                      pathOptions={{ color: '#0d6e4f', weight: 4, opacity: 0.85 }}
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
          <button
            type="button"
            onClick={() => setLiveMapBusId(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-700 bg-[#F1F5F9] hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>

      {/* Admin Emergency Force-End Trip Confirmation Modal */}
      <Dialog
        open={Boolean(forceEndTarget)}
        onClose={() => setForceEndTarget(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          داخستنی زۆرەملێی گەشت: <bdi dir="ltr">{forceEndTarget?.plateNumber}</bdi>
        </DialogTitle>
        <DialogContent dividers>
          <div className="space-y-2.5 text-sm text-slate-700" dir="rtl">
            <p className="font-semibold text-[#0F172A]">
              دڵنیایت دەتەوێت ئەم گەشتە بە زۆرەملێ دابخەیت؟
            </p>
            <p className="text-xs text-slate-500">
              تەنها کاتێک بەکاری بهێنە کە مۆبایلی شۆفێر کوژاوەتەوە یان گەشتەکە بە چالاکی گیرخواردووە. مەوداکە لە دواین خاڵی باوەڕپێکراوی GPS هەژمار دەکرێت.
            </p>
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            onClick={() => setForceEndTarget(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            onClick={() => forceEndTarget && endTripMut.mutate(forceEndTarget.tripId)}
            disabled={endTripMut.isPending}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            داخستنی زۆرەملێ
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
                  className={`${INPUT_CLS} text-start font-mono`}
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
                    {v.plateNumber} ({v.model}{v.year ? ` ${v.year}` : ''})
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
                  className={`${INPUT_CLS} text-start`}
                />
              </div>
            </div>

            {/* Auto-Start GPS Schedule */}
            <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
              <FormControlLabel
                control={
                  <Checkbox
                    size="small"
                    sx={EMERALD_CHECKBOX_SX}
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
                            className={`h-8 px-2.5 rounded-[6px] text-xs font-bold border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#0d6e4f] text-white border-[#0d6e4f]'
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
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-[#0d6e4f] hover:bg-[#0a583f] disabled:opacity-50 cursor-pointer"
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
                    <span className="font-bold">#{s.orderIndex} {s.name}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#0d6e4f] font-bold text-xs tabular-nums">
                      بازنە: {s.radiusMeters ?? 150} م
                    </span>
                    {s.scheduledTime && (
                      <span className="text-slate-500 font-mono">
                        <bdi dir="ltr">{s.scheduledTime}</bdi>
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`سڕینەوەی وێستگەی ${s.name}`}
                    onClick={() => setConfirmDeleteStop({ id: s.id, name: s.name })}
                    className="w-8 h-8 rounded-[6px] inline-flex items-center justify-center text-rose-600 hover:bg-rose-50 cursor-pointer flex-shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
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
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[8px] text-xs font-bold text-[#0d6e4f] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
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
                      pathOptions={{ color: '#0d6e4f', fillColor: '#0d6e4f', fillOpacity: 0.16, weight: 2 }}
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
                    className={`${INPUT_CLS} font-mono text-start`}
                  />
                </div>
              </div>

              <div className="p-3 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center justify-between sm:justify-start gap-2 min-w-[180px]">
                  <span className="text-xs font-bold text-[#0F172A]">سنووری ڕێگەپێدراو:</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-[#0d6e4f] tabular-nums">
                    {stopForm.radiusMeters} مەتر
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="سنووری ڕێگەپێدراو بە مەتر"
                  min={50}
                  max={1000}
                  step={10}
                  value={stopForm.radiusMeters}
                  onChange={(e) => setStopForm({ ...stopForm, radiusMeters: Number(e.target.value) })}
                  className="flex-1 accent-[#0d6e4f] cursor-pointer"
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
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-[#0d6e4f] hover:bg-[#0a583f] disabled:opacity-50 cursor-pointer"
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
              شوێنی ئاگاداری: <bdi dir="ltr">{selectedAlert?.vehicle?.plateNumber || ''}</bdi>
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
                        pathOptions={{ color: '#0d6e4f', fillColor: '#0d6e4f', fillOpacity: 0.12, weight: 1.5 }}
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
          setPlaybackIdx(0);
        }}
        maxWidth="md"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            وردەکاری گەشت: <bdi dir="ltr">{selectedHistoryTrip?.vehicle?.plateNumber}</bdi>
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
                    <strong className="text-[#0F172A] tabular-nums">{fmtDuration(details.durationMinutes)}</strong>
                  </div>
                </div>

                {/* Loading / Error indicator while fetching full trip details */}
                {tripDetailsQuery.isLoading && (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <CircularProgress size={18} sx={{ color: '#0d6e4f' }} />
                    <span>بارکردنی وردەکارییەکانی گەشت...</span>
                  </div>
                )}

                {tripDetailsQuery.isError && (
                  <div role="alert" className="py-4 px-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
                    <span>نەتوانرا وردەکارییەکانی گەشت بهێنرێت.</span>
                    <button
                      type="button"
                      onClick={() => tripDetailsQuery.refetch()}
                      className="font-bold underline cursor-pointer"
                    >
                      دووبارە
                    </button>
                  </div>
                )}

                {/* Interactive Step-by-Step Playback Map */}
                {!tripDetailsQuery.isLoading && detailLogs.length > 0 && (
                  <TripPlaybackSection
                    key={details.id}
                    details={details}
                    playbackIdx={playbackIdx}
                    onPlaybackIdxChange={setPlaybackIdx}
                  />
                )}

                {/* Student Attendance Section */}
                {!tripDetailsQuery.isLoading && (studentRows.length > 0 || (details.boardingLogs?.length ?? 0) > 0) && (
                  <div className="rounded-[10px] border border-[#E2E8F0] overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#0d6e4f]" aria-hidden="true" />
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
                        <table className="w-full text-start border-collapse">
                          <thead className="sticky top-0 z-10">
                            <tr>
                              <th className={TH_CLS}>#</th>
                              <th className={TH_CLS}>کات</th>
                              <th className={TH_CLS}>Latitude</th>
                              <th className={TH_CLS}>Longitude</th>
                              <th className={TH_CLS}>خێرایی</th>
                              <th className={TH_CLS}>دەقەت</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detailLogs.map((l: any, idx: number) => {
                              const isActiveRow = idx === Math.min(playbackIdx, detailLogs.length - 1);
                              return (
                                <tr
                                  key={l.id}
                                  className={`transition-colors ${
                                    isActiveRow
                                      ? 'bg-emerald-50 dark:bg-emerald-900/30 font-bold ring-1 ring-inset ring-[#0d6e4f]/40'
                                      : 'hover:bg-[#F8FAFC]'
                                  }`}
                                >
                                  <td className={`${TD_CLS} tabular-nums text-xs`}>
                                    <button
                                      type="button"
                                      aria-current={isActiveRow ? 'true' : undefined}
                                      aria-label={`چوون بۆ خاڵی GPS ${idx + 1}`}
                                      onClick={() => setPlaybackIdx(idx)}
                                      className={`inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded text-xs font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0d6e4f] ${
                                        isActiveRow ? 'bg-[#0d6e4f] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                      }`}
                                    >
                                      {idx + 1}
                                    </button>
                                  </td>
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
                              );
                            })}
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
              setPlaybackIdx(0);
            }}
            className="h-9 px-4 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
          >
            داخستن
          </button>
        </DialogActions>
      </Dialog>
      {/* Delete Route Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmDeleteRoute)}
        onClose={() => !deleteRouteMut.isPending && setConfirmDeleteRoute(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          سڕینەوەی هێڵ
        </DialogTitle>
        <DialogContent dividers>
          <p className="text-sm text-slate-700" dir="rtl">
            دڵنیایت دەتەوێت هێڵی <strong>{confirmDeleteRoute?.name}</strong> بسڕیتەوە؟
          </p>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            disabled={deleteRouteMut.isPending}
            onClick={() => setConfirmDeleteRoute(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={deleteRouteMut.isPending}
            onClick={() => confirmDeleteRoute && deleteRouteMut.mutate(confirmDeleteRoute.id)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            {deleteRouteMut.isPending ? 'سڕینەوە...' : 'بەڵێ، بیسڕەوە'}
          </button>
        </DialogActions>
      </Dialog>

      {/* Delete Stop Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmDeleteStop)}
        onClose={() => !deleteStopMut.isPending && setConfirmDeleteStop(null)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: DIALOG_PAPER_SX }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: '1rem' }}>
          سڕینەوەی وێستگە
        </DialogTitle>
        <DialogContent dividers>
          <p className="text-sm text-slate-700" dir="rtl">
            دڵنیایت دەتەوێت وێستگەی <strong>{confirmDeleteStop?.name}</strong> بسڕیتەوە؟
          </p>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, gap: 1 }}>
          <button
            type="button"
            disabled={deleteStopMut.isPending}
            onClick={() => setConfirmDeleteStop(null)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            پاشگەزبوونەوە
          </button>
          <button
            type="button"
            disabled={deleteStopMut.isPending}
            onClick={() => confirmDeleteStop && deleteStopMut.mutate(confirmDeleteStop.id)}
            className="h-9 px-4 rounded-[8px] text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
          >
            {deleteStopMut.isPending ? 'سڕینەوە...' : 'بەڵێ، بیسڕەوە'}
          </button>
        </DialogActions>
      </Dialog>
    </SprintlyPageShell>
  );
}
