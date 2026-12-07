/**
 * getPositionWithFallback
 *
 * Wraps the browser Geolocation API with a two-tier fallback:
 *  1. Try high-accuracy (GPS chip, short timeout).
 *  2. On TIMEOUT (code 3) or POSITION_UNAVAILABLE (code 2), retry with
 *     low-accuracy + maximumAge so the OS can serve a cached fix.
 *  3. Only PERMISSION_DENIED (code 1) is re-thrown immediately.
 *
 * This prevents desktop browsers — where GPS hardware is absent but WiFi /
 * IP geolocation is available — from constantly throwing and locking the UI.
 */

export interface GpsCoords {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

/** Geolocation error codes (standard Web Geolocation API). */
const PERMISSION_DENIED = 1;

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const err = new Error('Geolocation is not supported by this browser');
      (err as any).code = 2; // POSITION_UNAVAILABLE
      reject(err);
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function getPositionWithFallback(): Promise<GpsCoords> {
  try {
    const pos = await getBrowserPosition({
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 0,
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? undefined,
    };
  } catch (err: any) {
    // PERMISSION_DENIED — nothing we can do, propagate immediately.
    const code: number =
      err?.code ?? (err?.message?.toLowerCase().includes('permission') ? PERMISSION_DENIED : 0);
    if (code === PERMISSION_DENIED) throw err;

    // TIMEOUT (3) or POSITION_UNAVAILABLE (2) — retry with lower accuracy
    // and accept a recently cached fix (up to 60 s old).
    try {
      const pos = await getBrowserPosition({
        enableHighAccuracy: false,
        timeout: 15_000,
        maximumAge: 60_000,
      });
      return {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? undefined,
      };
    } catch (fallbackErr: any) {
      // If the fallback also fails with PERMISSION_DENIED, bubble that up.
      const fc: number =
        fallbackErr?.code ??
        (fallbackErr?.message?.toLowerCase().includes('permission') ? PERMISSION_DENIED : 0);
      if (fc === PERMISSION_DENIED) throw fallbackErr;
      // Otherwise rethrow the original error with a clear label.
      const wrappedErr = new Error(`GPS unavailable: ${err?.message ?? 'unknown'}`);
      (wrappedErr as any).code = code;
      throw wrappedErr;
    }
  }
}
