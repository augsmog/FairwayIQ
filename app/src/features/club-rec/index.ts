/**
 * Club Recommendation Feature — public API
 *
 * On-device club recommendation engine. Pure computation, fully offline.
 */

// ── Types ──────────────────────────────────────────────

/** All inputs needed for a club recommendation */
export interface ShotContext {
  distanceYards: number;
  elevationDeltaFeet: number;
  lie: string; // LieType from rangefinder
  windSpeedMph: number;
  windDirectionDeg: number; // 0 = headwind, 180 = tailwind
  // TODO: add temperature, altitude for air density
}

/** Result of a club recommendation */
export interface ClubRecommendation {
  clubName: string;
  expectedDistance: number; // yards
  confidence: number; // 0-1
  adjustedDistance: number; // playing distance after wind/elevation
  // TODO: add alternates, reasoning text
}

// ── Functions ──────────────────────────────────────────

/**
 * Recommend the best club given shot context and player bag.
 * TODO: Implement recommendation algorithm
 *   - Compute playing distance (wind + elevation adjustments)
 *   - Find best-matching club from bag by avg distance
 *   - Apply lie penalty factors
 *   - Return ranked recommendation with confidence
 */
export function recommendClub(
  _context: ShotContext,
  _bag: unknown, // TODO: use ClubBag from profile feature
): ClubRecommendation {
  throw new Error('Not implemented');
}

/**
 * Adjust raw distance for wind and elevation effects.
 * TODO: Implement physics model
 *   - Wind: headwind adds ~1% per mph, tailwind subtracts ~0.5% per mph
 *   - Elevation: +1 yard per 3 feet uphill, -1 yard per 3 feet downhill
 */
export function computePlayingDistance(
  _rawDistance: number,
  _elevationDelta: number,
  _windSpeed: number,
  _windDirection: number,
): number {
  throw new Error('Not implemented');
}
