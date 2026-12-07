import { useState, useEffect } from 'react';
import { calculateDistance, HOSPITAL_LAT, HOSPITAL_LNG, MAX_DISTANCE_METERS } from '../utils/geo';

interface GeofenceState {
  isAllowed: boolean | null;
  distance: number | null;
  error: string | null;
  loading: boolean;
}

export function useGeofence() {
  const [state, setState] = useState<GeofenceState>({
    isAllowed: null,
    distance: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    let isMounted = true;
    
    const checkPosition = async () => {
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          if (typeof navigator === 'undefined' || !navigator.geolocation) {
            reject(new Error('Geolocation is not supported'));
            return;
          }
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0,
          });
        });

        if (!isMounted) return;

        const userLat = position.coords.latitude;
        const userLng = position.coords.longitude;
        
        const dist = calculateDistance(userLat, userLng, HOSPITAL_LAT, HOSPITAL_LNG);
        const roundedDist = Math.round(dist);

        if (dist <= MAX_DISTANCE_METERS) {
          setState({
            isAllowed: true,
            distance: roundedDist,
            error: null,
            loading: false,
          });
        } else {
          setState({
            isAllowed: false,
            distance: roundedDist,
            error: 'تۆ لە دەرەوەی سنووری نەخۆشخانەیت.', // "You are outside the hospital boundary."
            loading: false,
          });
        }
      } catch (err: any) {
        if (!isMounted) return;
        
        let errorMessage = `Location error: ${err.message}`;
        if (err.message && err.message.toLowerCase().includes('permission denied')) {
          errorMessage = 'PERMISSION_DENIED';
        }

        setState({
          isAllowed: false,
          distance: null,
          error: errorMessage,
          loading: false,
        });
      }
    };

    checkPosition();

    return () => {
      isMounted = false;
    };
  }, []);

  return state;
}
