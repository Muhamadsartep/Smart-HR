import { useState, useEffect, useRef, useCallback } from 'react';
import { schoolTransportApi } from '../services/api';

const OFFLINE_GPS_QUEUE_KEY = 'st_gps_offline_queue_v1';
const OFFLINE_GPS_QUEUE_MAX = 200;
const PERMANENT_CLIENT_STATUSES = new Set([400, 403, 404, 409, 410, 422]);

export interface QueuedGpsPoint {
  tripId?: string;
  routeId?: string;
  vehicleId?: string;
  latitude: number;
  longitude: number;
  accuracy?: number;
  speedKmh?: number;
  timestamp: string;
}

export interface LiveTrackingTarget {
  vehicleId?: string;
  routeId?: string;
  mode: 'TRIP' | 'AUTO_WATCH';
  tripId?: string;
}

function localDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function loadGpsQueue(): QueuedGpsPoint[] {
  try {
    const raw = localStorage.getItem(OFFLINE_GPS_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGpsQueue(items: QueuedGpsPoint[]): void {
  try {
    const trimmed =
      items.length > OFFLINE_GPS_QUEUE_MAX
        ? items.slice(items.length - OFFLINE_GPS_QUEUE_MAX)
        : items;
    localStorage.setItem(OFFLINE_GPS_QUEUE_KEY, JSON.stringify(trimmed));
  } catch {
    /* quota full or private mode */
  }
}

function enqueueGpsPoint(pt: QueuedGpsPoint): number {
  const next = [...loadGpsQueue(), pt];
  const trimmed =
    next.length > OFFLINE_GPS_QUEUE_MAX
      ? next.slice(next.length - OFFLINE_GPS_QUEUE_MAX)
      : next;
  saveGpsQueue(trimmed);
  return trimmed.length;
}

function fmtBaghdadTime(iso: string): string {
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

export interface UseDriverLiveTrackingOptions {
  target: LiveTrackingTarget | null;
  onAutoStarted?: (tripId: string) => void;
  onTripLogged?: (tripId: string) => void;
  onLocationSent?: (point: { latitude: number; longitude: number; timestamp: string }) => void;
}

/**
 * Shared browser live GPS tracker for both Admin/HR SchoolTransport modal
 * and the isolated /driver mobile portal.
 *
 * - Uses navigator.geolocation.watchPosition with enableHighAccuracy: true
 *   (never falls back to low-accuracy IP/cell jumps).
 * - Throttles sends to >= 10s OR >= 20m movement.
 * - Drops fixes with accuracy > 100m locally.
 * - Converts coords.speed (m/s) -> km/h (* 3.6).
 * - Manages Screen Wake Lock (+ visibilitychange re-acquire).
 * - Persists failed offline/5xx pings sequentially in localStorage (cap 200),
 *   while dropping permanent 4xx errors (e.g. 400 Trip is not active).
 */
export function useDriverLiveTracking({
  target,
  onAutoStarted,
  onTripLogged,
  onLocationSent,
}: UseDriverLiveTrackingOptions) {
  const [isTracking, setIsTracking] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [liveAccuracyM, setLiveAccuracyM] = useState<number | null>(null);
  const [liveSpeedKmh, setLiveSpeedKmh] = useState<number | null>(null);
  const [lastCoords, setLastCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);
  const [lastStatus, setLastStatus] = useState<string>('');
  const [gpsError, setGpsError] = useState<string>('');
  const [offlineCount, setOfflineCount] = useState<number>(() => loadGpsQueue().length);

  const watchIdRef = useRef<number | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const lastFixReceivedAtRef = useRef<number>(0);
  const wakeLockRef = useRef<any>(null);
  const lastSentMetaRef = useRef<{ time: number; lat: number; lng: number } | null>(null);
  const flushingQueueRef = useRef(false);
  const targetRef = useRef(target);
  const callbacksRef = useRef({ onAutoStarted, onTripLogged, onLocationSent });

  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  useEffect(() => {
    callbacksRef.current = { onAutoStarted, onTripLogged, onLocationSent };
  }, [onAutoStarted, onTripLogged, onLocationSent]);

  const flushQueue = useCallback(async () => {
    if (flushingQueueRef.current) return;
    const items = loadGpsQueue().sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );
    if (items.length === 0) {
      setOfflineCount(0);
      return;
    }
    flushingQueueRef.current = true;
    try {
      const remaining: QueuedGpsPoint[] = [];
      let stoppedOnTransient = false;
      for (const item of items) {
        if (stoppedOnTransient) {
          remaining.push(item);
          continue;
        }
        try {
          if (item.tripId) {
            await schoolTransportApi.logLocation(item.tripId, {
              latitude: item.latitude,
              longitude: item.longitude,
              accuracy: item.accuracy,
              speedKmh: item.speedKmh,
              timestamp: item.timestamp,
            });
          } else {
            await schoolTransportApi.driverPing({
              routeId: item.routeId,
              vehicleId: item.vehicleId,
              latitude: item.latitude,
              longitude: item.longitude,
              accuracy: item.accuracy,
              speedKmh: item.speedKmh,
              timestamp: item.timestamp,
            });
          }
        } catch (err: any) {
          const status = Number(err?.status ?? 0);
          const isPermanentClientError = PERMANENT_CLIENT_STATUSES.has(status);
          if (!isPermanentClientError && (status === 0 || status >= 500 || !navigator.onLine)) {
            stoppedOnTransient = true;
            remaining.push(item);
          }
          // Permanent 4xx errors (e.g. 400 Trip is not active) are dropped so queue never blocks
        }
      }
      saveGpsQueue(remaining);
      setOfflineCount(remaining.length);
    } finally {
      flushingQueueRef.current = false;
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      if (!('wakeLock' in navigator) || !(navigator as any).wakeLock?.request) return;
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      const lock = await (navigator as any).wakeLock.request('screen');
      wakeLockRef.current = lock;
      setWakeLockActive(true);
      lock.addEventListener?.('release', () => {
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    try {
      if (wakeLockRef.current) {
        wakeLockRef.current.release?.().catch(() => {});
        wakeLockRef.current = null;
      }
    } catch {
      /* noop */
    }
    setWakeLockActive(false);
  }, []);

  const helpersRef = useRef({ acquireWakeLock, releaseWakeLock, flushQueue });
  useEffect(() => {
    helpersRef.current = { acquireWakeLock, releaseWakeLock, flushQueue };
  }, [acquireWakeLock, releaseWakeLock, flushQueue]);

  useEffect(() => {
    const onOnline = () => {
      helpersRef.current.flushQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  const targetVehicleId = target?.vehicleId;
  const targetMode = target?.mode;
  const targetTripId = target?.tripId;

  useEffect(() => {
    if (!isTracking || !targetRef.current) {
      if (watchdogTimerRef.current != null) {
        window.clearInterval(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      if (watchIdRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      helpersRef.current.releaseWakeLock();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('وێبگەڕەکە پشتگیری GPS ناکات.');
      setIsTracking(false);
      return;
    }

    let cancelled = false;
    setGpsError('');
    helpersRef.current.acquireWakeLock();
    lastSentMetaRef.current = null;
    lastFixReceivedAtRef.current = Date.now();

    const geoOptions: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 5_000,
      timeout: 15_000,
    };

    const handleGeoPosition = async (pos: GeolocationPosition) => {
      if (cancelled) return;
      lastFixReceivedAtRef.current = Date.now();

      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined;
      const speedKmh =
        pos.coords.speed != null && Number.isFinite(pos.coords.speed) && pos.coords.speed >= 0
          ? Number((pos.coords.speed * 3.6).toFixed(1))
          : undefined;

      setLiveAccuracyM(accuracy != null ? Math.round(accuracy) : null);
      setLiveSpeedKmh(speedKmh ?? null);
      setLastCoords({ latitude: lat, longitude: lng });
      setGpsError('');

      if (accuracy != null && accuracy > 100) {
        setLastStatus('دەقێکی کەم (±>100م) — فەرامۆش کرا');
        return;
      }

      const nowMs = Date.now();
      const prev = lastSentMetaRef.current;
      if (prev) {
        const elapsed = nowMs - prev.time;
        const moved = localDistanceMeters(prev.lat, prev.lng, lat, lng);
        if (elapsed < 10_000 && moved < 20) {
          return;
        }
      }
      lastSentMetaRef.current = { time: nowMs, lat, lng };

      const curTarget = targetRef.current;
      if (!curTarget) return;
      const timestamp = new Date(pos.timestamp || nowMs).toISOString();

      if (loadGpsQueue().length > 0 && navigator.onLine) {
        await helpersRef.current.flushQueue();
        if (cancelled) return;
      }

      try {
        if (curTarget.mode === 'TRIP' && curTarget.tripId) {
          await schoolTransportApi.logLocation(curTarget.tripId, {
            latitude: lat,
            longitude: lng,
            accuracy,
            speedKmh,
            timestamp,
          });
          if (cancelled) return;
          setLastStatus('شوێن نێردرا');
          callbacksRef.current.onLocationSent?.({ latitude: lat, longitude: lng, timestamp });
        } else {
          const resp = await schoolTransportApi.driverPing({
            routeId: curTarget.routeId,
            vehicleId: curTarget.vehicleId,
            latitude: lat,
            longitude: lng,
            accuracy,
            speedKmh,
            timestamp,
          });
          if (cancelled) return;
          if (resp?.status === 'AUTO_STARTED' && resp.tripId) {
            setLastStatus('گەشت بە خۆکار دەستی پێکرد');
            callbacksRef.current.onAutoStarted?.(resp.tripId);
          } else if (resp?.status === 'LOGGED' && resp.tripId) {
            setLastStatus('شوێن نێردرا');
            callbacksRef.current.onTripLogged?.(resp.tripId);
          } else if (resp?.status === 'ARMED') {
            setLastStatus('خاڵی دەستپێک تۆمارکرا — چاوەڕێی جووڵەیە');
          } else if (resp?.status === 'MOTION_DETECTED') {
            setLastStatus('جووڵە دۆزرایەوە — دڵنیابوونەوە...');
          } else if (resp?.status === 'STATIONARY') {
            setLastStatus('پاس وەستاوە');
          } else if (resp?.status === 'OUTSIDE_SHIFT_WINDOW') {
            setLastStatus('لە دەرەوەی کاتی دەوامدایە');
          } else if (resp?.status === 'AUTO_START_DISABLED') {
            setLastStatus('دەستپێکردنی خۆکار ناچالاکە بۆ ئەم هێڵە');
          } else {
            setLastStatus(resp?.status || 'چالاکە');
          }
        }
        setLastSentAt(fmtBaghdadTime(new Date().toISOString()));
      } catch (err: any) {
        if (cancelled) return;
        const status = Number(err?.status ?? 0);
        if (!PERMANENT_CLIENT_STATUSES.has(status) && (status === 0 || status >= 500 || !navigator.onLine)) {
          const count = enqueueGpsPoint({
            tripId: curTarget.mode === 'TRIP' ? curTarget.tripId : undefined,
            routeId: curTarget.routeId,
            vehicleId: curTarget.vehicleId,
            latitude: lat,
            longitude: lng,
            accuracy,
            speedKmh,
            timestamp,
          });
          setOfflineCount(count);
          setLastStatus(`ئۆفلاین — ${count} خاڵ پاشەکەوتکرا`);
        } else {
          setGpsError(err?.message || 'ناردنی شوێن سەرکەوتوو نەبوو');
        }
      }
    };

    const handleGeoError = (err: GeolocationPositionError) => {
      if (cancelled) return;
      if (err.code === 1) {
        setGpsError('مۆڵەتی GPS ڕەتکرایەوە. تکایە لە ڕێکخستنی وێبگەڕ ڕێگەی پێبدە.');
      } else {
        setGpsError('چاوەڕێی سیگناڵی ڕوونی GPS...');
      }
    };

    const startWatch = () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      watchIdRef.current = navigator.geolocation.watchPosition(
        handleGeoPosition,
        handleGeoError,
        geoOptions,
      );
    };

    const pollOnceIfStale = (thresholdMs: number) => {
      if (cancelled) return;
      if (Date.now() - lastFixReceivedAtRef.current < thresholdMs) return;
      navigator.geolocation.getCurrentPosition(
        handleGeoPosition,
        (err) => {
          if (err.code === 1) handleGeoError(err);
        },
        geoOptions,
      );
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        helpersRef.current.acquireWakeLock();
        pollOnceIfStale(15_000);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    startWatch();

    // Watchdog: mobile browsers occasionally stop firing watchPosition callbacks
    // when stationary or after a transient timeout; trigger a gentle one-shot poll
    // (and refresh watchPosition after >45s silence) so pings never stall at ~20s.
    watchdogTimerRef.current = window.setInterval(() => {
      if (cancelled) return;
      const silenceMs = Date.now() - lastFixReceivedAtRef.current;
      if (silenceMs >= 45_000) {
        lastFixReceivedAtRef.current = Date.now() - 20_000;
        startWatch();
        pollOnceIfStale(15_000);
      } else if (silenceMs >= 20_000) {
        pollOnceIfStale(20_000);
      }
    }, 15_000);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (watchdogTimerRef.current != null) {
        window.clearInterval(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
      if (watchIdRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      helpersRef.current.releaseWakeLock();
    };
  }, [isTracking, targetVehicleId, targetMode, targetTripId]);

  return {
    isTracking,
    setIsTracking,
    wakeLockActive,
    wakeLockSupported,
    liveAccuracyM,
    liveSpeedKmh,
    lastCoords,
    lastSentAt,
    lastStatus,
    gpsError,
    offlineCount,
    flushQueue,
  };
}
