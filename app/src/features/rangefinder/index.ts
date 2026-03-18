/**
 * Rangefinder Feature — public API
 *
 * GPS distances to green and lie detection.
 */

// ── Types ──────────────────────────────────────────────

export interface GreenDistances {
  front: number;  // yards
  center: number; // yards
  back: number;   // yards
}

/** TODO: Expand with more granular lie types */
export type LieType =
  | 'tee'
  | 'fairway'
  | 'rough'
  | 'bunker'
  | 'green'
  | 'fringe'
  | 'penalty'
  | 'unknown';

// ── Functions ──────────────────────────────────────────

/**
 * Calculate distances from the player's current position to the green.
 * TODO: Implement using shared/utils/geo haversine + course hole data
 */
export function getGreenDistances(
  _playerLat: number,
  _playerLng: number,
  _holeLayout: unknown, // TODO: use HoleLayout from course feature
): GreenDistances {
  throw new Error('Not implemented');
}

/**
 * Determine the player's lie based on GPS position and OSM polygon data.
 * TODO: Implement point-in-polygon test against OSM surface polygons
 */
export function detectLie(
  _playerLat: number,
  _playerLng: number,
): LieType {
  throw new Error('Not implemented');
}

/**
 * MapLibre map component with course overlay.
 * TODO: Implement as React Native component
 */
export const RangefinderMap = null as unknown;
// TODO: export actual React component
