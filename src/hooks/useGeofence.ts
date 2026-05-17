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
    if (!navigator.geolocation) {
      setState({
        isAllowed: false,
        distance: null,
        error: 'Geolocation is not supported by your browser.',
        loading: false,
      });
      return;
    }

    const checkPosition = (position: GeolocationPosition) => {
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
    };

    const handleError = (err: GeolocationPositionError) => {
      let errorMessage = `Location error: ${err.message}`;
      if (err.code === err.PERMISSION_DENIED) {
        errorMessage = 'PERMISSION_DENIED';
      }

      setState({
        isAllowed: false,
        distance: null,
        error: errorMessage,
        loading: false,
      });
    };

    // Get current position once
    navigator.geolocation.getCurrentPosition(checkPosition, handleError, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0,
    });
  }, []);

  return state;
}
