/**
 * Lie Detection — determines player's lie from GPS + cached OSM polygons.
 * PRD Section 5.3.
 *
 * Runs entirely on-device, fully offline.
 * Checks polygons in priority order: green > bunker > fairway > tee > water > course boundary.
 * Falls back to "unknown" when polygon data is unavailable.
 */

import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import type { CoursePolygons, GeoJSONFeatureCollection } from '@shared-types/course';
import type { LieType, LieContext, LieSource } from '@shared-types/context';

/**
 * Detect the player's lie by intersecting their GPS position with cached course polygons.
 *
 * @param lat Player latitude
 * @param lon Player longitude
 * @param polygons Cached OSM polygon data for the course (may be null/partial)
 * @param gpsAccuracyMeters GPS accuracy — affects confidence level
 * @returns LieContext with lie type, source, and confidence
 */
export function detectLie(
  lat: number,
  lon: number,
  polygons: CoursePolygons | null,
  gpsAccuracyMeters: number,
): LieContext {
  if (!polygons) {
    return { lie: 'unknown', lie_source: 'unknown', confidence: 'low' };
  }

  const playerPoint = point([lon, lat]);

  // Check from most specific to least specific
  const checks: Array<{ collection: GeoJSONFeatureCollection | null; lie: LieType }> = [
    { collection: polygons.greens, lie: 'green' },
    { collection: polygons.bunkers, lie: 'bunker' },
    { collection: polygons.fairways, lie: 'fairway' },
    { collection: polygons.tee_boxes, lie: 'tee' },
    { collection: polygons.water, lie: 'penalty_area' },
  ];

  for (const check of checks) {
    if (check.collection && isInAnyPolygon(playerPoint, check.collection)) {
      return {
        lie: check.lie,
        lie_source: 'osm_polygon_intersection',
        confidence: gpsAccuracyMeters <= 5 ? 'high' : gpsAccuracyMeters <= 15 ? 'medium' : 'low',
      };
    }
  }

  // Player is within course boundary but not on a mapped feature = rough
  if (polygons.course_boundary && isInAnyPolygon(playerPoint, polygons.course_boundary)) {
    return {
      lie: 'rough',
      lie_source: 'osm_polygon_intersection',
      confidence: gpsAccuracyMeters <= 10 ? 'medium' : 'low',
    };
  }

  // Off course or no polygon data
  return { lie: 'unknown', lie_source: 'unknown', confidence: 'low' };
}

function isInAnyPolygon(
  pt: ReturnType<typeof point>,
  collection: GeoJSONFeatureCollection,
): boolean {
  for (const feature of collection.features) {
    try {
      if (booleanPointInPolygon(pt, feature as any)) {
        return true;
      }
    } catch {
      // Skip malformed polygons
      continue;
    }
  }
  return false;
}

/**
 * Create a LieContext from manual player override (one-tap selector).
 * Used when polygon data is unavailable or player disagrees with auto-detection.
 */
export function manualLie(lie: LieType): LieContext {
  return {
    lie,
    lie_source: 'manual_override',
    confidence: 'high',
  };
}
