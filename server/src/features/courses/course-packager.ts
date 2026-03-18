/**
 * Assembles a complete course data package from OSM + elevation data.
 * The package contains everything needed for an offline round.
 */

import {
  fetchCoursePolygons,
  type GeoJSONFeature,
  type GeoJSONFeatureCollection,
  type CoursePolygons,
} from './osm-fetcher.js';

// ---------- Types ----------

export interface GreenInfo {
  hole?: number;
  center: { lat: number; lon: number };
  front: { lat: number; lon: number };
  back: { lat: number; lon: number };
  elevation_ft?: number;
}

export interface HazardInfo {
  type: 'bunker' | 'water';
  center: { lat: number; lon: number };
  polygon: number[][];
}

export interface CoursePackage {
  id: string;
  name: string;
  center: { lat: number; lon: number };
  greens: GreenInfo[];
  hazards: HazardInfo[];
  polygons: CoursePolygons;
  built_at: string;
}

// ---------- Helpers ----------

/**
 * Calculate the centroid of a polygon ring (array of [lon, lat]).
 */
function polygonCentroid(ring: number[][]): { lat: number; lon: number } {
  let sumLon = 0;
  let sumLat = 0;
  // Exclude the closing duplicate point if present
  const count = ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
    ? ring.length - 1
    : ring.length;

  for (let i = 0; i < count; i++) {
    sumLon += ring[i][0];
    sumLat += ring[i][1];
  }

  return {
    lon: sumLon / count,
    lat: sumLat / count,
  };
}

/**
 * Get the bounding extent of a polygon ring along the north-south axis.
 * Returns front (southernmost) and back (northernmost) points at the
 * center longitude, as an approximation for approach direction.
 */
function polygonFrontBack(ring: number[][]): {
  front: { lat: number; lon: number };
  back: { lat: number; lon: number };
} {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let sumLon = 0;
  let count = 0;

  for (const [lon, lat] of ring) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    sumLon += lon;
    count++;
  }

  const centerLon = sumLon / count;

  return {
    front: { lat: minLat, lon: centerLon },
    back: { lat: maxLat, lon: centerLon },
  };
}

/**
 * Fetch elevation in feet for a given coordinate using the USGS 3DEP API.
 * Returns undefined if the API call fails (e.g., for non-US locations).
 */
async function fetchElevation(lat: number, lon: number): Promise<number | undefined> {
  try {
    const url = `https://epqs.nationalmap.gov/v1/json?x=${lon}&y=${lat}&wkid=4326&units=Feet&includeDate=false`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });

    if (!response.ok) return undefined;

    const data = (await response.json()) as { value: number };
    const elevation = data.value;

    if (typeof elevation === 'number' && elevation > -1000) {
      return Math.round(elevation * 10) / 10;
    }
    // Sometimes the API returns a string
    const parsed = Number(elevation);
    if (!isNaN(parsed) && parsed > -1000) {
      return Math.round(parsed * 10) / 10;
    }

    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Extract green info from a GeoJSON FeatureCollection of green polygons.
 */
function extractGreens(greens: GeoJSONFeatureCollection): GreenInfo[] {
  return greens.features
    .filter((f) => f.geometry.type === 'Polygon')
    .map((f) => {
      const ring = (f.geometry.coordinates as number[][][])[0];
      const center = polygonCentroid(ring);
      const { front, back } = polygonFrontBack(ring);

      // Try to extract hole number from OSM tags
      const holeTag = (f.properties.ref ?? f.properties.hole ?? f.properties.name) as string | undefined;
      const hole = holeTag ? parseInt(holeTag, 10) : undefined;

      return {
        hole: isNaN(hole as number) ? undefined : hole,
        center,
        front,
        back,
      };
    });
}

/**
 * Extract hazard info from bunker and water FeatureCollections.
 */
function extractHazards(
  bunkers: GeoJSONFeatureCollection,
  water: GeoJSONFeatureCollection,
): HazardInfo[] {
  const hazards: HazardInfo[] = [];

  const addFromCollection = (
    collection: GeoJSONFeatureCollection,
    type: 'bunker' | 'water',
  ) => {
    for (const f of collection.features) {
      if (f.geometry.type === 'Polygon') {
        const ring = (f.geometry.coordinates as number[][][])[0];
        const center = polygonCentroid(ring);
        hazards.push({ type, center, polygon: ring });
      }
    }
  };

  addFromCollection(bunkers, 'bunker');
  addFromCollection(water, 'water');

  return hazards;
}

// ---------- Public API ----------

/**
 * Build a complete course package for a given golf course.
 *
 * Steps:
 * 1. Fetch polygons from OSM
 * 2. Extract green center coordinates from green polygons
 * 3. Calculate front/back of green from polygon extent
 * 4. Identify hazards from bunker and water polygons
 * 5. Fetch elevation data for greens (USGS 3DEP API for US courses)
 * 6. Package into CoursePackage type
 */
export async function buildCoursePackage(
  courseId: string,
  name: string,
  centerLat: number,
  centerLon: number,
): Promise<CoursePackage> {
  console.log(`[courses] Building package for "${name}" at ${centerLat},${centerLon}`);

  // 1. Fetch all polygon data from OSM
  const polygons = await fetchCoursePolygons(centerLat, centerLon);

  // 2-3. Extract green info with center and front/back
  const greens = extractGreens(polygons.greens);

  // 4. Extract hazard info
  const hazards = extractHazards(polygons.bunkers, polygons.water);

  // 5. Fetch elevation for each green (in parallel, with concurrency limit)
  const CONCURRENCY = 3;
  for (let i = 0; i < greens.length; i += CONCURRENCY) {
    const batch = greens.slice(i, i + CONCURRENCY);
    const elevations = await Promise.all(
      batch.map((g) => fetchElevation(g.center.lat, g.center.lon)),
    );
    for (let j = 0; j < batch.length; j++) {
      batch[j].elevation_ft = elevations[j];
    }
  }

  console.log(
    `[courses] Package built: ${greens.length} greens, ${hazards.length} hazards`,
  );

  // 6. Package everything
  return {
    id: courseId,
    name,
    center: { lat: centerLat, lon: centerLon },
    greens,
    hazards,
    polygons,
    built_at: new Date().toISOString(),
  };
}
