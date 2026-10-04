import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { Box, Typography, Button, CircularProgress } from '@mui/material';
import { MapPinOff } from 'lucide-react';
import { getPositionWithFallback } from '../utils/getPosition';

/**
 * GpsGuard
 *
 * Wraps the app and shows a full-screen blocker ONLY when the user has
 * explicitly DENIED location permission (error code 1 / PERMISSION_DENIED).
 *
 * Transient failures (TIMEOUT, POSITION_UNAVAILABLE) are handled silently:
 *  - If a valid position was obtained at least once this session it is cached
 *    and the guard stays open.
 *  - A fallback low-accuracy call is attempted before giving up.
 *  - This prevents the "GPS is on but desktop browser can't get a fix right
 *    now" scenario from randomly locking the whole UI.
 */

const PERMISSION_DENIED_CODE = 1;
const isPermissionDenied = (err: any): boolean => {
  if (err?.code === PERMISSION_DENIED_CODE) return true;
  const msg = (err?.message || '').toLowerCase();
  return msg.includes('permission denied') || msg.includes('denied');
};

export default function GpsGuard({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [hasGps, setHasGps] = useState(false);
  // Cache the last known good coords in a ref — used to keep the guard open
  // during transient GPS drops without triggering a re-render storm.
  const lastKnownRef = useRef<{ lat: number; lng: number } | null>(null);

  const checkGps = useCallback(async () => {
    setChecking(true);
    try {
      if (import.meta.env.VITE_BYPASS_GPS === 'true') {
        setHasGps(true);
        setChecking(false);
        return;
      }

      // 1. On native Android/iOS, explicitly check/request the OS permission
      //    before trying to get a position, so we get a clean error code.
      if (Capacitor.isNativePlatform()) {
        let perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted') {
          perm = await Geolocation.requestPermissions();
        }
        if (perm.location !== 'granted') {
          console.warn('[GpsGuard] Native permission denied.');
          setHasGps(false);
          setChecking(false);
          return;
        }
      }

      // 2. Try high-accuracy → low-accuracy fallback.
      //    Only PERMISSION_DENIED sets hasGps = false.
      try {
        const coords = await getPositionWithFallback();
        lastKnownRef.current = { lat: coords.latitude, lng: coords.longitude };
        setHasGps(true);
      } catch (err: any) {
        if (isPermissionDenied(err)) {
          console.warn('[GpsGuard] Permission denied by browser/OS.');
          setHasGps(false);
        } else {
          // Transient failure (timeout / unavailable).
          // If we have a cached fix from this session, keep the guard open.
          if (lastKnownRef.current) {
            console.warn('[GpsGuard] Transient GPS failure — using cached position.');
            setHasGps(true);
          } else {
            // No cached position yet. Block the UI.
            console.warn('[GpsGuard] GPS unavailable, no cached position.');
            setHasGps(false);
          }
        }
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkGps();

    // Re-run the check when the user switches back to the tab (in case they
    // just enabled location in system settings).
    const onFocus = () => { checkGps(); };
    const onVis = () => { if (document.visibilityState === 'visible') checkGps(); };

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
    };
  }, [checkGps]);

  if (checking && !hasGps) {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh', justifyContent: 'center', alignItems: 'center', bgcolor: 'background.default' }}>
        <CircularProgress size={40} sx={{ mb: 2 }} />
        <Typography>چاوەڕوان بە...</Typography>
      </Box>
    );
  }

  if (!hasGps) {
    return (
      <Box sx={{
        position: 'fixed', inset: 0, zIndex: 9999,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        bgcolor: 'background.default', p: 3, textAlign: 'center'
      }}>
        <Box sx={{ p: 3, bgcolor: 'rgba(239, 68, 68, 0.1)', borderRadius: '50%', mb: 3 }}>
          <MapPinOff size={64} color="#ef4444" />
        </Box>
        <Typography variant="h4" sx={{ fontWeight: 800, mb: 2 }}>
          تکایە GPS دابگیرسێنە
        </Typography>
        <Typography variant="body1" sx={{ color: 'text.secondary', maxWidth: 400, mb: 4 }}>
          پێویستە ڕێگە بە شوێنگە (Location) بدەیت و GPS دابگیرسێنیت بۆ ئەوەی بتوانیت ئەپڵیکەیشنەکە بەکاربهێنیت.
        </Typography>
        <Button
          variant="contained"
          color="primary"
          size="large"
          onClick={checkGps}
          disabled={checking}
          sx={{ borderRadius: 3, px: 6, py: 1.5, fontWeight: 700 }}
        >
          {checking ? <CircularProgress size={24} color="inherit" /> : 'دووبارە هەوڵبدەرەوە'}
        </Button>
      </Box>
    );
  }

  return <>{children}</>;
}
