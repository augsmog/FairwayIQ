/**
 * ML Polygon Loader
 *
 * Loads pre-computed satellite ML polygons from the pipeline output directory.
 * These polygons are produced by the Python pipeline (pipeline/05_export.py)
 * and match the CoursePolygons type exactly.
 *
 * Data source priority in getCoursePolygons():
 *   1. OSM detailed polygons (Gold quality, ~15% of US courses)
 *   2. Satellite ML polygons (this module, ~85% of US courses)
 *   3. Empty polygons (Bronze fallback)
 */

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { CoursePolygons } from './osm-fetcher.js';

// Path to pipeline output directory (relative to server working dir)
// When server runs from server/, pipeline output is at ../pipeline/output/
const PIPELINE_OUTPUT_DIR = resolve(
  process.cwd(),
  '../pipeline/output',
);

/**
 * Check if ML-generated polygons exist for a course.
 */
export function hasMLPolygons(courseId: string): boolean {
  const polygonPath = join(PIPELINE_OUTPUT_DIR, courseId, 'polygons.geojson');
  return existsSync(polygonPath);
}

/**
 * Load ML-generated polygons for a course.
 * Returns null if no ML polygons are available.
 *
 * The GeoJSON format matches CoursePolygons exactly:
 * {
 *   course_boundary: FeatureCollection,
 *   fairways: FeatureCollection,
 *   greens: FeatureCollection,
 *   bunkers: FeatureCollection,
 *   water: FeatureCollection,
 *   tee_boxes: FeatureCollection,
 * }
 */
export async function loadMLPolygons(
  courseId: string,
): Promise<CoursePolygons | null> {
  const polygonPath = join(PIPELINE_OUTPUT_DIR, courseId, 'polygons.geojson');

  if (!existsSync(polygonPath)) {
    return null;
  }

  try {
    const raw = await readFile(polygonPath, 'utf-8');
    const data = JSON.parse(raw) as CoursePolygons;

    // Basic validation — ensure it has the expected structure
    if (!data.fairways || !data.greens || !data.course_boundary) {
      console.warn(
        `[ml-polygons] Invalid polygon structure for ${courseId}`,
      );
      return null;
    }

    // Tag all features with their source
    for (const [key, fc] of Object.entries(data)) {
      if (fc && typeof fc === 'object' && 'features' in fc) {
        for (const feature of (fc as { features: Array<{ properties: Record<string, unknown> }> }).features) {
          if (feature.properties) {
            feature.properties.source = 'satellite-ml';
          }
        }
      }
    }

    return data;
  } catch (err) {
    console.error(
      `[ml-polygons] Failed to load polygons for ${courseId}:`,
      err,
    );
    return null;
  }
}

/**
 * Count the total number of features across all polygon layers.
 * Useful for quality assessment — a well-mapped course should have
 * at least 18+ fairway polygons and 18 green polygons.
 */
export function countMLPolygonFeatures(polygons: CoursePolygons): {
  fairways: number;
  greens: number;
  bunkers: number;
  water: number;
  teeBoxes: number;
  total: number;
} {
  const counts = {
    fairways: polygons.fairways?.features?.length ?? 0,
    greens: polygons.greens?.features?.length ?? 0,
    bunkers: polygons.bunkers?.features?.length ?? 0,
    water: polygons.water?.features?.length ?? 0,
    teeBoxes: polygons.tee_boxes?.features?.length ?? 0,
    total: 0,
  };
  counts.total =
    counts.fairways +
    counts.greens +
    counts.bunkers +
    counts.water +
    counts.teeBoxes;
  return counts;
}
