/**
 * Geospatial utility functions for FairwayIQ.
 * All computations run on-device, fully offline.
 *
 * Used by: rangefinder (distances), lie detection (polygon intersection),
 * club-rec (adjusted distances), weather (wind relative direction).
 */

const EARTH_RADIUS_YARDS = 6_371_000 * 1.09361; // meters to yards
const YARDS_PER_METER = 1.09361;

/**
 * Haversine distance between two GPS coordinates, in yards.
 */
export function haversine(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_YARDS * c);
}

/**
 * Distances to front, center, and back of green from player position.
 */
export function distancesToGreen(
  playerLat: number,
  playerLon: number,
  green: { front_lat: number; front_lon: number; center_lat: number; center_lon: number; back_lat: number; back_lon: number },
): { front: number; center: number; back: number } {
  return {
    front: haversine(playerLat, playerLon, green.front_lat, green.front_lon),
    center: haversine(playerLat, playerLon, green.center_lat, green.center_lon),
    back: haversine(playerLat, playerLon, green.back_lat, green.back_lon),
  };
}

/**
 * Adjust raw distance for elevation change.
 * Rule: +1 yard per 3 feet of rise (PRD Section 5.2).
 */
export function adjustedDistance(rawDistance: number, elevationDeltaFeet: number): number {
  return Math.round(rawDistance + elevationDeltaFeet / 3);
}

/**
 * Calculate effective distance accounting for elevation and wind.
 * Used by the club recommendation engine (PRD Section 5.2).
 */
export function effectiveDistance(
  rawDistance: number,
  elevationDeltaFeet: number,
  windSpeedMph: number,
  windRelative: 'headwind' | 'tailwind' | 'crosswind' | 'calm',
): number {
  let adjusted = adjustedDistance(rawDistance, elevationDeltaFeet);

  if (windRelative === 'headwind') {
    adjusted = adjusted * (1 + windSpeedMph * 0.01);
  } else if (windRelative === 'tailwind') {
    adjusted = adjusted * (1 - windSpeedMph * 0.005);
  }
  // Crosswind doesn't change playing distance, only aim point

  return Math.round(adjusted);
}

/**
 * Bearing from point A to point B, in degrees (0-360).
 * Used to calculate wind direction relative to shot line.
 */
export function bearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Determine wind direction relative to the shot line.
 * shotBearing: bearing from player to green (degrees).
 * windDirectionDegrees: meteorological wind direction (where wind comes FROM).
 */
export function windRelativeToShot(
  shotBearing: number,
  windDirectionDegrees: number,
): 'headwind' | 'tailwind' | 'crosswind_left' | 'crosswind_right' | 'quartering_head_left' | 'quartering_head_right' | 'quartering_tail_left' | 'quartering_tail_right' | 'calm' {
  // Wind direction is where it comes FROM, so wind hitting you in the face
  // means wind direction = shot bearing (±180)
  const windFrom = windDirectionDegrees;
  let angle = ((windFrom - shotBearing) + 360) % 360;

  // Normalize to -180 to 180
  if (angle > 180) angle -= 360;

  const absAngle = Math.abs(angle);

  if (absAngle <= 22.5) return 'headwind';
  if (absAngle >= 157.5) return 'tailwind';
  if (absAngle <= 67.5) return angle > 0 ? 'quartering_head_right' : 'quartering_head_left';
  if (absAngle <= 112.5) return angle > 0 ? 'crosswind_right' : 'crosswind_left';
  return angle > 0 ? 'quartering_tail_right' : 'quartering_tail_left';
}

/**
 * Lie penalties for club recommendation (PRD Section 5.2).
 * Returns the carry distance reduction factor (0 = no penalty, 0.20 = 20% loss).
 */
export const LIE_PENALTIES: Record<string, number> = {
  tee: 0,
  fairway: 0,
  rough: 0.08,
  deep_rough: 0.20,
  bunker: 0.15,
  fringe: 0.03,
  green: 0,
  penalty_area: 0,
  unknown: 0.05, // conservative default
};
