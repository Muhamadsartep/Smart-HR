import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import {
  Bus,
  MapPin,
  Bell,
  BellRing,
  LogOut,
  Phone,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const PARENT_TOKEN_KEY = 'parent_auth_token';
const KALAR_DEFAULT: [number, number] = [34.6289, 45.3219];

interface ParentTodayEvent {
  status: 'BOARDED' | 'ALIGHTED';
  lat: number;
  lng: number;
  at: string;
}

interface ParentChild {
  id: string;
  fullName: string;
  studentCode: string | null;
  className: string;
  route: {
    id: string;
    name: string;
    busModel: string | null;
    busPlate: string | null;
    driverName: string | null;
  } | null;
  stop: {
    name: string;
    lat: number;
    lng: number;
  } | null;
  todayStatus: 'WAITING' | 'BOARDED' | 'ALIGHTED' | 'ABSENT';
  lastEventAt: string | null;
  todayEvents: ParentTodayEvent[];
  lastEventLocation: ParentTodayEvent | null;
  activeTrip: {
    isLive: boolean;
    lat: number | null;
    lng: number | null;
    heading: number | null;
    updatedAt: string | null;
  } | null;
}

const busMarkerCache = new Map<number, L.DivIcon>();
function getParentBusIcon(heading: number | null): L.DivIcon {
  const q = heading != null && Number.isFinite(heading) ? ((Math.round(heading / 10) * 10) % 360 + 360) % 360 : -1;
  const cached = busMarkerCache.get(q);
  if (cached) return cached;
  const busSvg = renderToStaticMarkup(<Bus size={17} />);
  const arrowHtml =
    q >= 0
      ? `<div style="position:absolute;inset:0;transform:rotate(${q}deg);display:flex;justify-content:center;align-items:flex-start;pointer-events:none;">
          <svg width="14" height="10" viewBox="0 0 16 12" style="margin-top:-2px;">
            <path d="M8 0 L15 11 L8 8 L1 11 Z" fill="#0d6e4f" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round" />
          </svg>
        </div>`
      : '';
  const icon = L.divIcon({
    html: `<div style="position:relative;width:50px;height:50px;display:flex;align-items:center;justify-content:center;">
      <span class="animate-ping" style="position:absolute;inset:5px;border-radius:50%;background:rgba(13,110,79,0.28);"></span>
      ${arrowHtml}
      <div style="position:relative;background:#0d6e4f;color:#fff;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 4px 14px rgba(13,110,79,0.45);">
        ${busSvg}
      </div>
    </div>`,
    className: '',
    iconSize: [50, 50],
    iconAnchor: [25, 25],
  });
  busMarkerCache.set(q, icon);
  return icon;
}

const homeStopIcon = L.divIcon({
  html: renderToStaticMarkup(
    <div
      style={{
        background: '#0f172a',
        color: '#fff',
        borderRadius: '50%',
        width: 28,
        height: 28,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '2px solid #fff',
        boxShadow: '0 2px 10px rgba(15,23,42,0.35)',
      }}
    >
      <MapPin size={15} />
    </div>,
  ),
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const eventPinIconCache = new Map<string, L.DivIcon>();
function getEventPinIcon(status: 'BOARDED' | 'ALIGHTED', label: string): L.DivIcon {
  const cacheKey = `${status}:${label}`;
  const cached = eventPinIconCache.get(cacheKey);
  if (cached) return cached;
  const color = status === 'BOARDED' ? '#0d6e4f' : '#2563eb';
  const shadow = status === 'BOARDED' ? 'rgba(13,110,79,0.42)' : 'rgba(37,99,235,0.42)';
  const safeLabel = escapeHtml(label);
  const icon = L.divIcon({
    html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:flex-start;justify-content:center;">
      <div style="position:absolute;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:6px;white-space:nowrap;direction:rtl;background:#ffffff;color:${color};font-size:11px;font-weight:700;padding:3px 10px;border-radius:9999px;box-shadow:0 3px 10px rgba(15,23,42,0.22);border:1px solid rgba(15,23,42,0.08);line-height:1.3;pointer-events:auto;">${safeLabel}</div>
      <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 8px ${shadow});">
        <path d="M15 1C7.268 1 1 7.268 1 15C1 24.5 15 37 15 37C15 37 29 24.5 29 15C29 7.268 22.732 1 15 1Z" fill="${color}" stroke="#ffffff" stroke-width="2"/>
        <circle cx="15" cy="15" r="5.5" fill="#ffffff"/>
      </svg>
    </div>`,
    className: '',
    iconSize: [30, 38],
    iconAnchor: [15, 37],
    popupAnchor: [0, -34],
  });
  eventPinIconCache.set(cacheKey, icon);
  return icon;
}

function FitChildBounds({
  points,
  fitKey,
  idleCenter,
  focusTarget,
  focusNonce,
}: {
  points: Array<[number, number]>;
  fitKey: string;
  idleCenter: [number, number] | null;
  focusTarget: [number, number] | null;
  focusNonce: number;
}) {
  const map = useMap();
  const lastKeyRef = useRef<string | null>(null);
  const lastFocusNonceRef = useRef<number>(0);

  useEffect(() => {
    if (lastKeyRef.current === fitKey) return;
    lastKeyRef.current = fitKey;
    if (idleCenter) {
      map.setView(idleCenter, 16);
      return;
    }
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
    } else {
      map.fitBounds(L.latLngBounds(points), { padding: [56, 56], maxZoom: 16 });
    }
  }, [fitKey, points, idleCenter, map]);

  useEffect(() => {
    if (focusNonce === 0 || focusNonce === lastFocusNonceRef.current) return;
    lastFocusNonceRef.current = focusNonce;
    if (!focusTarget) return;
    map.flyTo(focusTarget, 17, { duration: 0.7 });
  }, [focusNonce, focusTarget, map]);

  return null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

const STATUS_META: Record<
  ParentChild['todayStatus'],
  { label: string; wrap: string; dot: string }
> = {
  BOARDED: {
    label: 'لە پاسدایە',
    wrap: 'bg-emerald-50 text-[#0d6e4f] border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    dot: 'bg-[#0d6e4f] dark:bg-emerald-400',
  },
  ALIGHTED: {
    label: 'دابەزی',
    wrap: 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    dot: 'bg-slate-500',
  },
  WAITING: {
    label: 'چاوەڕوانە',
    wrap: 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    dot: 'bg-amber-500',
  },
  ABSENT: {
    label: 'نەهاتوو',
    wrap: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    dot: 'bg-rose-500',
  },
};

export default function ParentPortal() {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PARENT_TOKEN_KEY);
    } catch {
      return null;
    }
  });

  // Login form state
  const [phone, setPhone] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Tracking state
  const [children, setChildren] = useState<ParentChild[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [vapidPublicKey, setVapidPublicKey] = useState<string>('');
  const [loadingChildren, setLoadingChildren] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Push notification state
  const [pushState, setPushState] = useState<'idle' | 'subscribing' | 'enabled' | 'error'>('idle');
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const eventMarkerRefs = useRef<Map<string, L.Marker>>(new Map());

  const selectedChild = useMemo(
    () => children.find((c) => c.id === selectedChildId) ?? children[0] ?? null,
    [children, selectedChildId],
  );

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem(PARENT_TOKEN_KEY);
    } catch {
      /* noop */
    }
    setToken(null);
    setChildren([]);
    setSelectedChildId(null);
    setFetchError(null);
    setPushState('idle');
    setPushNote(null);
  }, []);

  const fetchChildren = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoadingChildren(true);
      try {
        const res = await fetch('/api/parent/children', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          handleLogout();
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          setFetchError(data?.message || 'نەتوانرا زانیارییەکان بهێنرێت');
          return;
        }
        const list: ParentChild[] = Array.isArray(data?.children) ? data.children : [];
        setChildren(list);
        if (data?.vapidPublicKey) setVapidPublicKey(data.vapidPublicKey);
        setSelectedChildId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? null,
        );
        setFetchError(null);
      } catch {
        setFetchError('کێشە لە هێڵی ئینتەرنێت هەیە');
      } finally {
        if (!silent) setLoadingChildren(false);
      }
    },
    [token, handleLogout],
  );

  useEffect(() => {
    if (!token) return;
    void fetchChildren(false);
  }, [token, fetchChildren]);

  // Poll every 5s while selected child's bus is live (or every 20s when idle)
  const isLive = Boolean(selectedChild?.activeTrip?.isLive);
  useEffect(() => {
    if (!token) return;
    const ms = isLive ? 5000 : 20000;
    const id = window.setInterval(() => {
      void fetchChildren(true);
    }, ms);
    return () => window.clearInterval(id);
  }, [token, isLive, fetchChildren]);

  // Detect already-active push subscription
  useEffect(() => {
    if (!token || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager?.getSubscription())
      .then((sub) => {
        if (sub) setPushState('enabled');
      })
      .catch(() => {});
  }, [token]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!phone.trim() || !studentCode.trim()) {
      setLoginError('تکایە ژمارەی تەلەفۆن و کۆدی خوێندکار بنووسە');
      return;
    }
    setLoginLoading(true);
    try {
      const res = await fetch('/api/parent/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.trim(), studentCode: studentCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token) {
        setLoginError(data?.message || 'ژمارەی تەلەفۆن یان کۆدی خوێندکار هەڵەیە');
        return;
      }
      localStorage.setItem(PARENT_TOKEN_KEY, data.token);
      setToken(data.token);
    } catch {
      setLoginError('کێشە لە هێڵی ئینتەرنێت هەیە');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleEnablePush = async () => {
    setPushNote(null);
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      setPushState('error');
      setPushNote('ئاگاداری (Push) تەنها لەسەر HTTPS و وێبگەڕی پشتیوانیکراو کاردەکات.');
      return;
    }
    if (!vapidPublicKey || !token) {
      setPushState('error');
      setPushNote('کلیلی ئاگاداری لە سێرڤەرەوە نەهاتووە.');
      return;
    }

    setPushState('subscribing');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushState('error');
        setPushNote('مۆڵەتی نۆتیفیکەیشن ڕەتکرایەوە. لە ڕێکخستنەکانی وێبگەڕەوە ڕێگەی پێبدە.');
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const appKey = urlBase64ToUint8Array(vapidPublicKey);
      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appKey.buffer.slice(
            appKey.byteOffset,
            appKey.byteOffset + appKey.byteLength,
          ) as ArrayBuffer,
        });
      }

      const json = sub.toJSON();
      const res = await fetch('/api/parent/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          p256dh: json.keys?.p256dh,
          auth: json.keys?.auth,
        }),
      });
      if (!res.ok) {
        setPushState('error');
        setPushNote('تۆمارکردنی ئاگاداری سەرکەوتوو نەبوو');
        return;
      }
      setPushState('enabled');
      setPushNote('ئاگاداری چالاککرا — کاتێک خوێندکارەکەت سوار بێت یان دابەزێت ئاگادار دەکرێیتەوە.');
    } catch {
      setPushState('error');
      setPushNote('هەڵەیەک ڕوویدا لە چالاککردنی ئاگاداری (دڵنیابە بە HTTPS کراوەتەوە).');
    }
  };

  // ── Login Screen ───────────────────────────────────────────────────────────
  if (!token) {
    return (
      <div
        dir="rtl"
        className="min-h-[100dvh] w-full bg-[#f8fafc] dark:bg-slate-950 flex items-center justify-center p-4 font-sans"
      >
        <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-[0_8px_30px_rgba(15,23,42,0.06)] p-6 space-y-5">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-14 h-14 rounded-2xl bg-[#0d6e4f] text-white flex items-center justify-center">
              <Bus className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0f172a] dark:text-white">
                پاسی مەکتەب
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                پۆرتاڵی سەرپەرشتیاران بۆ چاودێریکردنی گەشت
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                ژمارەی تەلەفۆنی سەرپەرشتیار
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3.5 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  placeholder="0770..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-12 px-4 pe-10 text-sm text-right font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-[#0f172a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0d6e4f] focus:bg-white dark:focus:bg-slate-900 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                کۆدی خوێندکار
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3.5 pointer-events-none" />
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="12345"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  className="w-full h-12 px-4 pe-10 text-sm text-right font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-[#0f172a] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0d6e4f] focus:bg-white dark:focus:bg-slate-900 transition-colors"
                />
              </div>
            </div>

            {loginError && (
              <div className="flex items-center gap-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 rounded-xl px-3 py-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full h-12 rounded-xl bg-[#0d6e4f] hover:bg-[#0a583f] active:bg-[#094a35] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {loginLoading ? 'چاوەڕوانبە...' : 'چوونەژوورەوە'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Main Live Tracking Screen ──────────────────────────────────────────────
  const statusMeta = selectedChild ? STATUS_META[selectedChild.todayStatus] : STATUS_META.WAITING;
  const busLat = selectedChild?.activeTrip?.lat ?? null;
  const busLng = selectedChild?.activeTrip?.lng ?? null;
  const stopLat = selectedChild?.stop?.lat ?? null;
  const stopLng = selectedChild?.stop?.lng ?? null;
  const todayEvents = useMemo(
    () => (Array.isArray(selectedChild?.todayEvents) ? selectedChild!.todayEvents : []),
    [selectedChild],
  );
  const lastEventLocation = selectedChild?.lastEventLocation ?? null;
  const hasBusCoords = isLive && busLat != null && busLng != null;
  const hasStopCoords = stopLat != null && stopLng != null;
  const hasEventCoords = todayEvents.length > 0;
  const showMap = hasBusCoords || hasEventCoords || (isLive && hasStopCoords);

  const mapPoints: Array<[number, number]> = [
    ...(hasBusCoords ? [[busLat!, busLng!] as [number, number]] : []),
    ...todayEvents.map((ev) => [ev.lat, ev.lng] as [number, number]),
    ...(hasStopCoords ? [[stopLat!, stopLng!] as [number, number]] : []),
  ];
  const idleEventCenter: [number, number] | null =
    !isLive && lastEventLocation ? [lastEventLocation.lat, lastEventLocation.lng] : null;
  const mapCenter: [number, number] = idleEventCenter ?? mapPoints[0] ?? KALAR_DEFAULT;

  const handleFocusLastEvent = useCallback(() => {
    if (!lastEventLocation) return;
    setFocusNonce((n) => n + 1);
    const key = `${lastEventLocation.status}:${lastEventLocation.at}`;
    const marker = eventMarkerRefs.current.get(key);
    if (marker) {
      window.setTimeout(() => {
        marker.openPopup();
      }, 280);
    }
  }, [lastEventLocation]);

  return (
    <div
      dir="rtl"
      className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#f8fafc] dark:bg-slate-950 text-[#0f172a] dark:text-slate-100 font-sans"
    >
      {/* Full-Bleed Map Area */}
      <div className="relative flex-1 min-h-0 w-full">
        {loadingChildren && children.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-3">
            <div className="w-9 h-9 rounded-full border-[3px] border-slate-200 border-t-[#0d6e4f] animate-spin" />
            <p className="text-xs text-slate-500">بارکردنی زانیارییەکان...</p>
          </div>
        ) : showMap ? (
          <div dir="ltr" className="h-full w-full">
            <MapContainer
              center={mapCenter}
              zoom={idleEventCenter ? 16 : 15}
              zoomControl={false}
              style={{ height: '100%', width: '100%', zIndex: 1 }}
            >
              <TileLayer
                attribution="&copy; Google"
                url="https://mt{s}.google.com/vt/lyrs=y&hl=ar&x={x}&y={y}&z={z}"
                subdomains={['0', '1', '2', '3']}
                maxZoom={20}
              />
              <FitChildBounds
                points={mapPoints}
                fitKey={`${selectedChild?.id || 'none'}:${isLive ? 'live' : 'idle'}:${lastEventLocation?.at || 'none'}`}
                idleCenter={idleEventCenter}
                focusTarget={lastEventLocation ? [lastEventLocation.lat, lastEventLocation.lng] : null}
                focusNonce={focusNonce}
              />

              {hasBusCoords && (
                <Marker
                  position={[busLat!, busLng!]}
                  icon={getParentBusIcon(selectedChild?.activeTrip?.heading ?? null)}
                  zIndexOffset={1000}
                >
                  <Popup>
                    <div dir="rtl">
                      <strong>{selectedChild?.route?.busPlate || 'پاس'}</strong>
                      {selectedChild?.activeTrip?.updatedAt && (
                        <div>دواین نوێکردنەوە: {fmtTime(selectedChild.activeTrip.updatedAt)}</div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              )}

              {todayEvents.map((ev) => {
                const isBoardedEv = ev.status === 'BOARDED';
                const key = `${ev.status}:${ev.at}`;
                const label = `${isBoardedEv ? 'لێرە سوار بوو' : 'لێرە دابەزی'} • ${fmtTime(ev.at)}`;
                return (
                  <Marker
                    key={key}
                    ref={(instance) => {
                      if (instance) eventMarkerRefs.current.set(key, instance);
                      else eventMarkerRefs.current.delete(key);
                    }}
                    position={[ev.lat, ev.lng]}
                    icon={getEventPinIcon(ev.status, label)}
                    zIndexOffset={isBoardedEv ? 700 : 800}
                  >
                    <Popup>
                      <div dir="rtl" className="text-xs font-bold" style={{ color: isBoardedEv ? '#0d6e4f' : '#2563eb' }}>
                        {label}
                      </div>
                    </Popup>
                  </Marker>
                );
              })}

              {hasStopCoords && (
                <Marker position={[stopLat!, stopLng!]} icon={homeStopIcon}>
                  <Popup>
                    <div dir="rtl">وێستگە: {selectedChild?.stop?.name}</div>
                  </Popup>
                </Marker>
              )}
            </MapContainer>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
              <Bus className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              پاسەکە ئێستا لە گەراجە
            </p>
            <p className="text-xs text-slate-400">
              کاتێک گەشت دەست پێبکات، شوێنی زیندووی پاس لێرە دەردەکەوێت.
            </p>
          </div>
        )}

        {/* Top Overlay: Multi-Child Switcher + Refresh */}
        <div className="absolute top-3 inset-x-3 z-[500] flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
            {children.length > 1 ? (
              <div className="inline-flex items-center gap-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-1 rounded-full border border-slate-200/70 dark:border-slate-800 shadow-sm">
                {children.map((c) => {
                  const active = selectedChild?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedChildId(c.id)}
                      className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0d6e4f] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {c.fullName.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            ) : selectedChild ? (
              <div className="inline-flex items-center gap-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-full px-3.5 py-2 border border-slate-200/70 dark:border-slate-800 shadow-sm">
                <span className="relative inline-flex h-2 w-2 flex-shrink-0">
                  {isLive && (
                    <span className="absolute inline-flex h-full w-full rounded-full bg-[#0d6e4f] opacity-60 animate-ping" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      isLive ? 'bg-[#0d6e4f]' : 'bg-slate-400 dark:bg-slate-500'
                    }`}
                  />
                </span>
                <span className="text-xs font-semibold text-[#0f172a] dark:text-white truncate">
                  {isLive ? 'گەشتی زیندوو' : 'پاسەکە ئێستا لە گەراجە'}
                </span>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => void fetchChildren(false)}
            aria-label="نوێکردنەوە"
            className="pointer-events-auto inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/70 dark:border-slate-800 shadow-sm text-slate-600 dark:text-slate-300 cursor-pointer active:scale-95 transition-transform flex-shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loadingChildren ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Floating Garage Pill when multiple children switcher occupies top bar and bus is idle */}
        {!isLive && showMap && children.length > 1 && (
          <div className="absolute top-15 inset-x-4 z-[500] flex justify-center pointer-events-none">
            <div className="inline-flex items-center gap-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 shadow-sm rounded-full px-4 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <span>پاسەکە ئێستا لە گەراجە</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sheet */}
      <div className="relative z-[400] -mt-5 bg-white dark:bg-slate-900 rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.08)] border-t border-slate-200/70 dark:border-slate-800 px-5 pt-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3.5">
        <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto" />

        {fetchError && (
          <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 rounded-lg px-3 py-2">
            {fetchError}
          </div>
        )}

        {selectedChild ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#0f172a] dark:text-white truncate">
                  {selectedChild.fullName}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {selectedChild.className}
                  {selectedChild.route?.name ? ` · ${selectedChild.route.name}` : ''}
                </p>
                {selectedChild.route?.busPlate && (
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums" dir="ltr">
                    {selectedChild.route.busModel ? `${selectedChild.route.busModel} · ` : ''}
                    {selectedChild.route.busPlate}
                  </p>
                )}
              </div>

              <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${statusMeta.wrap}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                  {statusMeta.label}
                </span>
                {selectedChild.lastEventAt && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
                    <Clock className="w-3 h-3" />
                    {selectedChild.lastEventAt}
                  </span>
                )}
                {lastEventLocation && (
                  <button
                    type="button"
                    onClick={handleFocusLastEvent}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold border whitespace-nowrap cursor-pointer transition-colors ${
                      lastEventLocation.status === 'BOARDED'
                        ? 'bg-emerald-50/80 hover:bg-emerald-100 text-[#0d6e4f] border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                        : 'bg-blue-50/80 hover:bg-blue-100 text-[#2563eb] border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60'
                    }`}
                  >
                    <MapPin className="w-3 h-3 flex-shrink-0" />
                    <span>بینینی شوێن لەسەر نەخشە</span>
                  </button>
                )}
              </div>
            </div>

            {/* 1-Tap Push Enable Button */}
            <button
              type="button"
              disabled={pushState === 'subscribing' || pushState === 'enabled'}
              onClick={handleEnablePush}
              className={`w-full h-12 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-default ${
                pushState === 'enabled'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-[#0d6e4f] dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
                  : 'bg-[#0d6e4f] hover:bg-[#0a583f] text-white'
              }`}
            >
              {pushState === 'enabled' ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>ئاگاداری چالاکە</span>
                </>
              ) : pushState === 'subscribing' ? (
                <>
                  <BellRing className="w-4 h-4 animate-pulse" />
                  <span>چالاککردن...</span>
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4" />
                  <span>چالاککردنی ئاگاداری (Push)</span>
                </>
              )}
            </button>

            {pushNote && (
              <p
                className={`text-[11px] text-center ${
                  pushState === 'error'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-[#0d6e4f] dark:text-emerald-400'
                }`}
              >
                {pushNote}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-center text-slate-400 py-2">
            هیچ خوێندکارێک بۆ ئەم ژمارە تەلەفۆنە نەدۆزرایەوە.
          </p>
        )}

        <button
          type="button"
          onClick={handleLogout}
          className="w-full h-9 text-xs font-medium text-slate-400 hover:text-rose-600 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>دەرچوون</span>
        </button>
      </div>
    </div>
  );
}
