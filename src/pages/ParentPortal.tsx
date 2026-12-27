import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useSearchParams } from 'react-router-dom';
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
  Plus,
  Minus,
  Crosshair,
  WifiOff,
} from 'lucide-react';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const PARENT_TOKEN_KEY = 'parent_auth_token';
const KALAR_DEFAULT: [number, number] = [34.6289, 45.3219];
const EVENT_ICON_CACHE_LIMIT = 40;
const LOGOUT_CONFIRM_MS = 4000;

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

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const busMarkerCache = new Map<number, L.DivIcon>();
function getParentBusIcon(heading: number | null): L.DivIcon {
  const q =
    heading != null && Number.isFinite(heading)
      ? ((Math.round(heading / 10) * 10) % 360 + 360) % 360
      : -1;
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
  // unslop-anything-ignore decorative-pulse, reduced-motion: live GPS beacon with motion-reduce:hidden
  const icon = L.divIcon({
    html: `<div style="position:relative;width:50px;height:50px;display:flex;align-items:center;justify-content:center;">
      <span class="animate-ping motion-reduce:hidden" style="position:absolute;inset:5px;border-radius:50%;background:rgba(13,110,79,0.28);"></span>
      ${arrowHtml}
      <div style="position:relative;background:#0d6e4f;color:#fff;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.35);">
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
function getEventPinIcon(
  status: 'BOARDED' | 'ALIGHTED',
  statusText: string,
  timeText: string,
): L.DivIcon {
  const cacheKey = `${status}:${statusText}:${timeText}`;
  const cached = eventPinIconCache.get(cacheKey);
  if (cached) return cached;
  if (eventPinIconCache.size >= EVENT_ICON_CACHE_LIMIT) {
    const oldestKey = eventPinIconCache.keys().next().value;
    if (oldestKey) eventPinIconCache.delete(oldestKey);
  }
  const color = status === 'BOARDED' ? '#0d6e4f' : '#2563eb';
  const safeStatus = escapeHtml(statusText);
  const safeTime = escapeHtml(timeText);
  const icon = L.divIcon({
    html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:flex-start;justify-content:center;">
      <div style="position:absolute;bottom:100%;left:50%;transform:translateX(-50%);margin-bottom:6px;white-space:nowrap;direction:rtl;background:#ffffff;color:${color};font-size:12px;font-weight:700;padding:4px 10px;border-radius:9999px;box-shadow:0 3px 10px rgba(15,23,42,0.22);border:1px solid rgba(15,23,42,0.1);line-height:1.5;pointer-events:auto;">${safeStatus} <span dir="ltr" style="unicode-bidi:isolate;display:inline-block;margin-inline-start:4px;">${safeTime}</span></div>
      <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 6px rgba(15,23,42,0.32));">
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
  onFocusComplete,
  recenterTarget,
  recenterNonce,
}: {
  points: Array<[number, number]>;
  fitKey: string;
  idleCenter: [number, number] | null;
  focusTarget: [number, number] | null;
  focusNonce: number;
  onFocusComplete: () => void;
  recenterTarget: [number, number] | null;
  recenterNonce: number;
}) {
  const map = useMap();
  const lastKeyRef = useRef<string | null>(null);
  const lastFocusNonceRef = useRef<number>(0);
  const lastRecenterNonceRef = useRef<number>(0);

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

    const current = map.getCenter();
    const target = L.latLng(focusTarget[0], focusTarget[1]);
    const reduced = prefersReducedMotion();
    if (reduced || (current.distanceTo(target) < 5 && map.getZoom() === 17)) {
      map.setView(focusTarget, 17, { animate: false });
      onFocusComplete();
      return;
    }

    const handleMoveEnd = () => {
      onFocusComplete();
    };
    map.once('moveend', handleMoveEnd);
    map.flyTo(focusTarget, 17, { duration: 0.7 });
    return () => {
      map.off('moveend', handleMoveEnd);
    };
  }, [focusNonce, focusTarget, map, onFocusComplete]);

  useEffect(() => {
    if (recenterNonce === 0 || recenterNonce === lastRecenterNonceRef.current) return;
    lastRecenterNonceRef.current = recenterNonce;
    if (!recenterTarget) return;
    const reduced = prefersReducedMotion();
    if (reduced) {
      map.setView(recenterTarget, Math.max(map.getZoom(), 16), { animate: false });
    } else {
      map.flyTo(recenterTarget, Math.max(map.getZoom(), 16), { duration: 0.6 });
    }
  }, [recenterNonce, recenterTarget, map]);

  return null;
}

function MapControls({
  canRecenter,
  onRecenter,
}: {
  canRecenter: boolean;
  onRecenter: () => void;
}) {
  const map = useMap();
  const btnCls =
    'w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]';

  return (
    <div className="absolute bottom-8 start-3 z-[500] flex flex-col gap-2 pointer-events-auto">
      {canRecenter && (
        <button
          type="button"
          onClick={onRecenter}
          aria-label="گەڕانەوە بۆ شوێنی پاس"
          className={btnCls}
        >
          <Crosshair className="w-5 h-5 text-[#0d6e4f] dark:text-emerald-400" />
        </button>
      )}
      <button
        type="button"
        onClick={() => map.zoomIn()}
        aria-label="گەورەکردنی نەخشە"
        className={btnCls}
      >
        <Plus className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={() => map.zoomOut()}
        aria-label="بچووککردنەوەی نەخشە"
        className={btnCls}
      >
        <Minus className="w-5 h-5" />
      </button>
    </div>
  );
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
    wrap: 'bg-blue-50 text-[#2563eb] border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    dot: 'bg-[#2563eb] dark:bg-blue-400',
  },
  WAITING: {
    label: 'چاوەڕوانە',
    wrap: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    dot: 'bg-amber-500',
  },
  ABSENT: {
    label: 'نەهاتوو',
    wrap: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    dot: 'bg-rose-500',
  },
};

export default function ParentPortal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const childParam = searchParams.get('child');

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
  const [vapidPublicKey, setVapidPublicKey] = useState<string>('');
  const [loadingChildren, setLoadingChildren] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Push notification state
  const [pushState, setPushState] = useState<'idle' | 'subscribing' | 'enabled' | 'error'>('idle');
  const [pushNote, setPushNote] = useState<string | null>(null);

  // Map focus state
  const [focusNonce, setFocusNonce] = useState(0);
  const [recenterNonce, setRecenterNonce] = useState(0);
  const eventMarkerRefs = useRef<Map<string, L.Marker>>(new Map());
  const pendingPopupKeyRef = useRef<string | null>(null);

  // Two-step logout confirmation state
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const logoutTimerRef = useRef<number | null>(null);

  // Connectivity & visibility state (pause polling in background / offline)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [isVisible, setIsVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  );

  // All derived values & hooks live above any conditional return (Rules of Hooks)
  const selectedChild = useMemo(() => {
    if (children.length === 0) return null;
    if (childParam) {
      const found = children.find((c) => c.id === childParam);
      if (found) return found;
    }
    return children[0];
  }, [children, childParam]);

  const firstNameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of children) {
      const first = c.fullName.trim().split(/\s+/)[0] || c.fullName;
      counts.set(first, (counts.get(first) ?? 0) + 1);
    }
    return counts;
  }, [children]);

  const todayEvents = useMemo(
    () => (Array.isArray(selectedChild?.todayEvents) ? selectedChild.todayEvents : []),
    [selectedChild],
  );

  const lastEventLocation = selectedChild?.lastEventLocation ?? null;
  const isLive = Boolean(selectedChild?.activeTrip?.isLive);

  const clearLogoutTimer = useCallback(() => {
    if (logoutTimerRef.current !== null) {
      window.clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearLogoutTimer();
    };
  }, [clearLogoutTimer]);

  const handleSelectChild = useCallback(
    (id: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('child', id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleLogout = useCallback(() => {
    clearLogoutTimer();
    setLogoutConfirm(false);
    try {
      localStorage.removeItem(PARENT_TOKEN_KEY);
    } catch {
      /* noop */
    }
    setToken(null);
    setChildren([]);
    setFetchError(null);
    setPushState('idle');
    setPushNote(null);
    setSearchParams(
      (prev) => {
        if (!prev.has('child')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('child');
        return next;
      },
      { replace: true },
    );
  }, [clearLogoutTimer, setSearchParams]);

  const handleLogoutClick = useCallback(() => {
    if (logoutConfirm) {
      handleLogout();
      return;
    }
    setLogoutConfirm(true);
    clearLogoutTimer();
    logoutTimerRef.current = window.setTimeout(() => {
      setLogoutConfirm(false);
      logoutTimerRef.current = null;
    }, LOGOUT_CONFIRM_MS);
  }, [logoutConfirm, handleLogout, clearLogoutTimer]);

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
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFetchError(data?.message || 'نەتوانرا زانیارییەکان لە سێرڤەرەوە بهێنرێت');
          return;
        }
        const list: ParentChild[] = Array.isArray(data?.children) ? data.children : [];
        setChildren(list);
        if (data?.vapidPublicKey) setVapidPublicKey(data.vapidPublicKey);
        setFetchError(null);
      } catch {
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        setFetchError(
          offline
            ? 'پەیوەندی ئینتەرنێت نییە'
            : 'کێشە لە پەیوەندیکردن بە سێرڤەرەوە هەیە',
        );
      } finally {
        if (!silent) setLoadingChildren(false);
      }
    },
    [token, handleLogout],
  );

  // Sync invalid ?child= query param back to first child once data loads
  useEffect(() => {
    if (children.length === 0) return;
    if (childParam && !children.some((c) => c.id === childParam)) {
      handleSelectChild(children[0].id);
    }
  }, [children, childParam, handleSelectChild]);

  // Initial fetch on sign-in
  useEffect(() => {
    if (!token) return;
    void fetchChildren(false);
  }, [token, fetchChildren]);

  // Online/offline listeners
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (token) void fetchChildren(true);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [token, fetchChildren]);

  // Visibility listener — pause polling when tab is hidden, refresh & re-check push permission on return
  const checkPushSubscription = useCallback(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if ('Notification' in window && Notification.permission !== 'granted') {
      setPushState((prev) => (prev === 'enabled' ? 'idle' : prev));
      return;
    }
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager?.getSubscription())
      .then((sub) => {
        if (sub) setPushState('enabled');
        else setPushState((prev) => (prev === 'enabled' ? 'idle' : prev));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      const visible = !document.hidden;
      setIsVisible(visible);
      if (visible && token) {
        void fetchChildren(true);
        checkPushSubscription();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [token, fetchChildren, checkPushSubscription]);

  // Poll every 5s while live (20s when idle), only when online and tab visible
  useEffect(() => {
    if (!token || !isOnline || !isVisible) return;
    const ms = isLive ? 5000 : 20000;
    const id = window.setInterval(() => {
      void fetchChildren(true);
    }, ms);
    return () => window.clearInterval(id);
  }, [token, isLive, isOnline, isVisible, fetchChildren]);

  // Detect already-active push subscription on login
  useEffect(() => {
    if (!token) return;
    checkPushSubscription();
  }, [token, checkPushSubscription]);

  const handleFocusLastEvent = useCallback(() => {
    if (!lastEventLocation) return;
    pendingPopupKeyRef.current = `${lastEventLocation.status}:${lastEventLocation.at}`;
    setFocusNonce((n) => n + 1);
  }, [lastEventLocation]);

  const handleFocusComplete = useCallback(() => {
    const key = pendingPopupKeyRef.current;
    if (!key) return;
    pendingPopupKeyRef.current = null;
    const marker = eventMarkerRefs.current.get(key);
    marker?.openPopup();
  }, []);

  const handleRecenterBus = useCallback(() => {
    setRecenterNonce((n) => n + 1);
  }, []);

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
      try {
        localStorage.setItem(PARENT_TOKEN_KEY, data.token);
      } catch {
        // Storage may be unavailable (e.g. private browsing); keep token in memory for this session.
      }
      setToken(data.token);
    } catch {
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setLoginError(
        offline
          ? 'پەیوەندی ئینتەرنێت نییە'
          : 'کێشە لە پەیوەندیکردن بە سێرڤەرەوە هەیە',
      );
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
      setPushNote('ئاگاداری دەستبەجێ تەنها لەسەر HTTPS و وێبگەڕی پشتیوانیکراو کاردەکات.');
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
      setPushNote('ئاگاداری چالاککرا. کاتێک خوێندکارەکەت سوار بێت یان دابەزێت ئاگادار دەکرێیتەوە.');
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

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                htmlFor="parent-phone"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                ژمارەی تەلەفۆنی سەرپەرشتیار
              </label>
              <div dir="ltr" className="relative">
                <Phone
                  className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="parent-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  dir="ltr"
                  placeholder="0770..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-invalid={Boolean(loginError)}
                  aria-describedby={loginError ? 'parent-login-error' : undefined}
                  className="w-full h-12 ps-10 pe-4 text-base text-start font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-[#0f172a] dark:text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0d6e4f] focus-visible:ring-2 focus-visible:ring-[#0d6e4f]/30 focus-visible:bg-white dark:focus-visible:bg-slate-900 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="parent-student-code"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                کۆدی خوێندکار
              </label>
              <div dir="ltr" className="relative">
                <KeyRound
                  className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="parent-student-code"
                  name="studentCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  dir="ltr"
                  placeholder="12345"
                  value={studentCode}
                  onChange={(e) => setStudentCode(e.target.value)}
                  aria-invalid={Boolean(loginError)}
                  aria-describedby={loginError ? 'parent-login-error' : undefined}
                  className="w-full h-12 ps-10 pe-4 text-base text-start font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 text-[#0f172a] dark:text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0d6e4f] focus-visible:ring-2 focus-visible:ring-[#0d6e4f]/30 focus-visible:bg-white dark:focus-visible:bg-slate-900 transition-colors"
                />
              </div>
            </div>

            {loginError && (
              <div
                id="parent-login-error"
                role="alert"
                aria-live="polite"
                className="flex items-center gap-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 rounded-xl px-3 py-2.5"
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full h-12 rounded-xl bg-[#0d6e4f] hover:bg-[#0a583f] active:bg-[#094a35] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]"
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
  const busTarget: [number, number] | null = hasBusCoords ? [busLat!, busLng!] : null;

  return (
    <div
      dir="rtl"
      className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#f8fafc] dark:bg-slate-950 text-[#0f172a] dark:text-slate-100 font-sans"
    >
      {/* Full-Bleed Map Area */}
      <div className="relative flex-1 min-h-0 w-full">
        {loadingChildren && children.length === 0 ? (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="h-full flex flex-col items-center justify-center gap-3"
          >
            <div className="w-9 h-9 rounded-full border-[3px] border-slate-200 border-t-[#0d6e4f] animate-spin motion-reduce:animate-none" />
            <p className="text-xs text-slate-500">بارکردنی زانیارییەکان...</p>
          </div>
        ) : fetchError && children.length === 0 ? (
          <div
            role="alert"
            className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3"
          >
            <AlertCircle className="w-8 h-8 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {fetchError}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تکایە هێڵی ئینتەرنێتەکەت بپشکنە و دووبارە هەوڵبدەرەوە.
            </p>
            <button
              type="button"
              onClick={() => void fetchChildren(false)}
              className="min-h-[44px] px-5 rounded-xl bg-[#0d6e4f] hover:bg-[#0a583f] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>دووبارە هەوڵبدەرەوە</span>
            </button>
          </div>
        ) : showMap ? (
          <div dir="ltr" className="relative h-full w-full">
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
                onFocusComplete={handleFocusComplete}
                recenterTarget={busTarget}
                recenterNonce={recenterNonce}
              />
              <MapControls canRecenter={Boolean(busTarget)} onRecenter={handleRecenterBus} />

              {hasBusCoords && (
                <Marker
                  position={[busLat!, busLng!]}
                  icon={getParentBusIcon(selectedChild?.activeTrip?.heading ?? null)}
                  zIndexOffset={1000}
                >
                  <Popup>
                    <div dir="rtl" className="text-xs leading-relaxed">
                      <strong>
                        <bdi dir="ltr">{selectedChild?.route?.busPlate || 'پاس'}</bdi>
                      </strong>
                      {selectedChild?.activeTrip?.updatedAt && (
                        <div>
                          دواین نوێکردنەوە:{' '}
                          <bdi dir="ltr">{fmtTime(selectedChild.activeTrip.updatedAt)}</bdi>
                        </div>
                      )}
                    </div>
                  </Popup>
                </Marker>
              )}

              {todayEvents.map((ev) => {
                const isBoardedEv = ev.status === 'BOARDED';
                const key = `${ev.status}:${ev.at}`;
                const statusText = isBoardedEv ? 'لێرە سوار بوو' : 'لێرە دابەزی';
                const timeText = fmtTime(ev.at);
                return (
                  <Marker
                    key={key}
                    ref={(instance) => {
                      if (instance) eventMarkerRefs.current.set(key, instance);
                      else eventMarkerRefs.current.delete(key);
                    }}
                    position={[ev.lat, ev.lng]}
                    icon={getEventPinIcon(ev.status, statusText, timeText)}
                    zIndexOffset={isBoardedEv ? 700 : 800}
                  >
                    <Popup>
                      <div
                        dir="rtl"
                        className="text-xs font-bold leading-relaxed"
                        style={{ color: isBoardedEv ? '#0d6e4f' : '#2563eb' }}
                      >
                        {statusText} <bdi dir="ltr">{timeText}</bdi>
                      </div>
                    </Popup>
                  </Marker>
                );
              })}

              {hasStopCoords && (
                <Marker position={[stopLat!, stopLng!]} icon={homeStopIcon}>
                  <Popup>
                    <div dir="rtl" className="text-xs">
                      وێستگە: {selectedChild?.stop?.name}
                    </div>
                  </Popup>
                </Marker>
              )}
            </MapContainer>
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
            {/* unslop-anything-ignore icon-tile: single empty-state focal mark */}
            <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
              <Bus className="w-6 h-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              پاسەکە ئێستا لە گەراجە
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              کاتێک گەشت دەست پێبکات، شوێنی زیندووی پاس لێرە دەردەکەوێت.
            </p>
          </div>
        )}

        {/* Top Overlay: Multi-Child Switcher + Refresh */}
        <div className="absolute top-3 inset-x-3 z-[500] flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
            {children.length > 1 ? (
              <div
                role="tablist"
                aria-label="خوێندکارەکان"
                className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-full border border-slate-200 dark:border-slate-700 shadow-sm"
              >
                {children.map((c) => {
                  const active = selectedChild?.id === c.id;
                  const first = c.fullName.trim().split(/\s+/)[0] || c.fullName;
                  const label = (firstNameCounts.get(first) ?? 0) > 1 ? c.fullName : first;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectChild(c.id)}
                      className={`h-10 px-4 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f] ${
                        active
                          ? 'bg-[#0d6e4f] text-white'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : selectedChild ? (
              <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 rounded-full px-3.5 py-2.5 border border-slate-200 dark:border-slate-700 shadow-sm">
                <span className="relative inline-flex h-2 w-2 flex-shrink-0" aria-hidden="true">
                  {isLive && (
                    // unslop-anything-ignore decorative-pulse: live GPS indicator only shown while isLive is true
                    <span className="absolute inline-flex h-full w-full rounded-full bg-[#0d6e4f] opacity-60 animate-ping motion-reduce:hidden" />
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
            disabled={loadingChildren}
            aria-busy={loadingChildren}
            onClick={() => void fetchChildren(false)}
            aria-label="نوێکردنەوە"
            className="pointer-events-auto inline-flex items-center justify-center w-11 h-11 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm text-slate-700 dark:text-slate-200 cursor-pointer active:scale-95 transition-transform flex-shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f]"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingChildren ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Floating Garage Pill when multiple children switcher occupies top bar and bus is idle */}
        {!isLive && showMap && children.length > 1 && (
          <div className="absolute top-16 inset-x-4 z-[500] flex justify-center pointer-events-none">
            <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm rounded-full px-4 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <span className="w-2 h-2 rounded-full bg-slate-400" aria-hidden="true" />
              <span>پاسەکە ئێستا لە گەراجە</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sheet */}
      <div className="relative z-[400] -mt-5 max-h-[60dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.08)] border-t border-slate-200/70 dark:border-slate-800 px-5 pt-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3.5">
        <div className="w-10 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto" aria-hidden="true" />

        {!isOnline && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl px-3 py-2"
          >
            <WifiOff className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>پەیوەندی ئینتەرنێت پچڕاوە. دواین زانیارییە پاشەکەوتکراوەکان پیشان دەدرێن.</span>
          </div>
        )}

        {fetchError && children.length > 0 && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/60 rounded-xl px-3 py-2"
          >
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={() => void fetchChildren(false)}
              className="text-xs font-bold underline flex-shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
            >
              دووبارە
            </button>
          </div>
        )}

        {selectedChild ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-base font-bold text-[#0f172a] dark:text-white truncate">
                  {selectedChild.fullName}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  <bdi>{selectedChild.className}</bdi>
                  {selectedChild.route?.name ? ` - ${selectedChild.route.name}` : ''}
                </p>
                {selectedChild.route?.busPlate && (
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {selectedChild.route.busModel && (
                      <span>
                        <bdi>{selectedChild.route.busModel}</bdi>{' '}
                      </span>
                    )}
                    <bdi dir="ltr">{selectedChild.route.busPlate}</bdi>
                  </p>
                )}
                {isLive && selectedChild.activeTrip?.updatedAt && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    دواین نوێکردنەوە:{' '}
                    <bdi dir="ltr" className="font-mono tabular-nums">
                      {fmtTime(selectedChild.activeTrip.updatedAt)}
                    </bdi>
                  </p>
                )}
              </div>

              <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap ${statusMeta.wrap}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
                  {statusMeta.label}
                </span>
                {selectedChild.lastEventAt && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <bdi dir="ltr">{selectedChild.lastEventAt}</bdi>
                  </span>
                )}
                {lastEventLocation && (
                  <button
                    type="button"
                    onClick={handleFocusLastEvent}
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f] ${
                      lastEventLocation.status === 'BOARDED'
                        ? 'bg-emerald-50/80 hover:bg-emerald-100 text-[#0d6e4f] border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60'
                        : 'bg-blue-50/80 hover:bg-blue-100 text-[#2563eb] border-blue-200/80 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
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
              className={`w-full h-12 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d6e4f] ${
                pushState === 'enabled'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-[#0d6e4f] dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
                  : 'bg-[#0d6e4f] hover:bg-[#0a583f] text-white'
              }`}
            >
              {pushState === 'enabled' ? (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>ئاگاداری چالاکە</span>
                </>
              ) : pushState === 'subscribing' ? (
                <>
                  {/* unslop-anything-ignore decorative-pulse: busy feedback while awaiting browser permission */}
                  <BellRing className="w-4 h-4 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
                  <span>چالاککردن...</span>
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  <span>چالاککردنی ئاگادارییەکان</span>
                </>
              )}
            </button>

            {pushNote && (
              <p
                role="status"
                aria-live="polite"
                className={`text-xs text-center ${
                  pushState === 'error'
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-[#0d6e4f] dark:text-emerald-400'
                }`}
              >
                {pushNote}
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-center text-slate-500 dark:text-slate-400 py-2">
            هیچ خوێندکارێک بۆ ئەم ژمارە تەلەفۆنە نەدۆزرایەوە.
          </p>
        )}

        <button
          type="button"
          onClick={handleLogoutClick}
          aria-live="polite"
          className={`w-full min-h-[44px] rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 ${
            logoutConfirm
              ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold border border-rose-200/80 dark:border-rose-800/60'
              : 'text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400'
          }`}
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>{logoutConfirm ? 'دڵنیایت؟ دووبارە دابگرە' : 'دەرچوون'}</span>
        </button>
      </div>
    </div>
  );
}
