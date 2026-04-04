/**
 * Haversine formula — calculates the great-circle distance between two
 * geographic points on Earth and returns the result in meters.
 *
 * @param lat1 - Latitude of point A (decimal degrees)
 * @param lon1 - Longitude of point A (decimal degrees)
 * @param lat2 - Latitude of point B (decimal degrees)
 * @param lon2 - Longitude of point B (decimal degrees)
 * @returns Distance in metres (accurate to within ~0.5 % globally)
 */
export function calculateDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000; // Earth's mean radius in metres (WGS-84)

  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) * Math.sin(Δλ / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // metres
}

// ── Garmyan Medical City — clock-in anchor point (HR-approved coordinates) ──
// Used for the strict 30-metre geofence. Do NOT change without HR sign-off.
export const HOSPITAL_COORDS = {
  latitude:  34.623994,
  longitude: 45.299989,
  radius:    30, // strict 30-metre geofence
};

// Hospital allowed IP ranges (reserved for future server-side IP verification)
export const ALLOWED_IPS = ['192.168.1.1', '10.0.0.1', '::1'];
