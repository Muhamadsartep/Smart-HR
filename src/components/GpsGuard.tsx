import React, { useEffect, useState, useCallback } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { Box, Typography, Button, CircularProgress } from '@mui/material';
import { MapPinOff } from 'lucide-react';

export default function GpsGuard({ children }: { children: React.ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [hasGps, setHasGps] = useState(false);

  const checkGps = useCallback(async () => {
    setChecking(true);
    try {
      if (import.meta.env.VITE_BYPASS_GPS === 'true') {
        if (typeof navigator !== 'undefined') {
          Object.defineProperty(navigator, 'geolocation', {
            value: {
              getCurrentPosition: (success: any) => {
                success({
                  coords: { latitude: 34.62, longitude: 45.3, accuracy: 10 },
                  timestamp: Date.now()
                });
              },
              watchPosition: () => 1,
              clearWatch: () => {}
            },
            configurable: true
          });
        }
        Geolocation.getCurrentPosition = async () => ({
          coords: { latitude: 34.62, longitude: 45.3, accuracy: 10, altitude: null, altitudeAccuracy: null, heading: null, speed: null },
          timestamp: Date.now()
        });
        setHasGps(true);
        setChecking(false);
        return;
      }

      if (Capacitor.isNativePlatform()) {
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted' && perm.location !== 'prompt-with-rationale') {
          const req = await Geolocation.requestPermissions();
          if (req.location !== 'granted') {
            setHasGps(false);
            setChecking(false);
            return;
          }
        }
      }

      // We actually attempt to grab a fast position. 
      // If GPS hardware is toggled OFF on Android, this will throw.
      await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0,
      });

      setHasGps(true);
    } catch (e) {
      console.error('GPS Check Failed:', e);
      setHasGps(false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkGps();
    
    // Check again when user returns to app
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
