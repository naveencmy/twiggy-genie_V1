const EARTH_RADIUS_KM = 6371;
const AVERAGE_DELIVERY_SPEED_KMH = 25;
const TRAFFIC_BUFFER_MINS = 5;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle distance in kilometers between two lat/lng coordinates.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export interface EtaInput {
  prepTimeMins: number;
  restaurantLat: number;
  restaurantLng: number;
  userLat: number;
  userLng: number;
}

/**
 * Computes dynamic delivery ETA in minutes:
 * prepTimeMins + Math.ceil((distanceKm / 25) * 60) + 5 (traffic buffer).
 */
export function calculateDynamicEtaMins(input: EtaInput): number {
  const distanceKm = calculateHaversineDistanceKm(
    input.restaurantLat,
    input.restaurantLng,
    input.userLat,
    input.userLng
  );
  const travelMins = Math.ceil((distanceKm / AVERAGE_DELIVERY_SPEED_KMH) * 60);
  return Math.max(1, Math.round(input.prepTimeMins)) + travelMins + TRAFFIC_BUFFER_MINS;
}
