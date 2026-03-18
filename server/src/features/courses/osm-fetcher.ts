/**
 * Fetches golf course geometry data from OpenStreetMap via the Overpass API.
 * Returns GeoJSON polygons for fairways, greens, bunkers, water, and tee boxes.
 */

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

// ---------- Types ----------

interface OverpassNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

interface OverpassWayGeom {
  lat: number;
  lon: number;
}

interface OverpassWay {
  type: 'way';
  id: number;
  tags?: Record<string, string>;
  geometry?: OverpassWayGeom[];
}

interface OverpassRelation {
  type: 'relation';
  id: number;
  tags?: Record<string, string>;
  members?: Array<{
    type: string;
    ref: number;
    role: string;
    geometry?: OverpassWayGeom[];
  }>;
}

type OverpassElement = OverpassNode | OverpassWay | OverpassRelation;

interface OverpassResponse {
  elements: OverpassElement[];
}

export interface GeoJSONFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: 'Polygon' | 'Point' | 'MultiPolygon';
    coordinates: number[][] | number[][][] | number[][][][];
  };
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJSONFeature[];
}

export interface CourseSearchResult {
  osm_id: number;
  name: string;
  lat: number;
  lon: number;
}

export interface CoursePolygons {
  fairways: GeoJSONFeatureCollection;
  greens: GeoJSONFeatureCollection;
  bunkers: GeoJSONFeatureCollection;
  water: GeoJSONFeatureCollection;
  tee_boxes: GeoJSONFeatureCollection;
  course_boundary: GeoJSONFeatureCollection;
}

// ---------- Helpers ----------

async function queryOverpass(query: string): Promise<OverpassResponse> {
  const response = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(query)}`,
  });

  if (!response.ok) {
    throw new Error(`Overpass API returned ${response.status}: ${await response.text()}`);
  }

  return response.json() as Promise<OverpassResponse>;
}

/**
 * Convert an array of {lat, lon} pairs from Overpass geometry into
 * a GeoJSON-compatible ring of [lon, lat] coordinates.
 */
function toGeoJSONRing(geom: OverpassWayGeom[]): number[][] {
  return geom.map((p) => [p.lon, p.lat]);
}

/**
 * Convert Overpass API response elements to a GeoJSON FeatureCollection.
 * Ways with geometry become Polygon features.
 * Nodes become Point features.
 * Relations with outer members become MultiPolygon or Polygon features.
 */
function overpassToGeoJSON(elements: OverpassElement[]): GeoJSONFeatureCollection {
  const features: GeoJSONFeature[] = [];

  for (const el of elements) {
    if (el.type === 'way' && (el as OverpassWay).geometry?.length) {
      const way = el as OverpassWay;
      const ring = toGeoJSONRing(way.geometry!);

      // Ensure the ring is closed
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) {
        ring.push([...first]);
      }

      features.push({
        type: 'Feature',
        properties: {
          osm_id: way.id,
          osm_type: 'way',
          ...way.tags,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      });
    } else if (el.type === 'node') {
      const node = el as OverpassNode;
      features.push({
        type: 'Feature',
        properties: {
          osm_id: node.id,
          osm_type: 'node',
          ...node.tags,
        },
        geometry: {
          type: 'Point',
          coordinates: [node.lon, node.lat],
        },
      });
    } else if (el.type === 'relation') {
      const rel = el as OverpassRelation;
      const outerRings: number[][][] = [];

      for (const member of rel.members ?? []) {
        if (member.role === 'outer' && member.geometry?.length) {
          const ring = toGeoJSONRing(member.geometry);
          const first = ring[0];
          const last = ring[ring.length - 1];
          if (first[0] !== last[0] || first[1] !== last[1]) {
            ring.push([...first]);
          }
          outerRings.push(ring);
        }
      }

      if (outerRings.length === 1) {
        features.push({
          type: 'Feature',
          properties: {
            osm_id: rel.id,
            osm_type: 'relation',
            ...rel.tags,
          },
          geometry: {
            type: 'Polygon',
            coordinates: outerRings,
          },
        });
      } else if (outerRings.length > 1) {
        features.push({
          type: 'Feature',
          properties: {
            osm_id: rel.id,
            osm_type: 'relation',
            ...rel.tags,
          },
          geometry: {
            type: 'MultiPolygon',
            coordinates: outerRings.map((r) => [r]),
          },
        });
      }
    }
  }

  return { type: 'FeatureCollection', features };
}

// ---------- Public API ----------

/**
 * Search for golf courses near a coordinate.
 * Uses Overpass to find leisure=golf_course within a radius.
 */
export async function searchGolfCourses(
  lat: number,
  lon: number,
  radiusMeters: number = 25000,
): Promise<CourseSearchResult[]> {
  const query = `
    [out:json][timeout:25];
    (
      way["leisure"="golf_course"](around:${radiusMeters},${lat},${lon});
      relation["leisure"="golf_course"](around:${radiusMeters},${lat},${lon});
    );
    out center tags;
  `;

  const result = await queryOverpass(query);

  return result.elements
    .filter((el) => el.tags?.name)
    .map((el) => {
      // The `out center` directive gives us a center lat/lon on ways/relations
      const center = (el as any).center as { lat: number; lon: number } | undefined;
      return {
        osm_id: el.id,
        name: el.tags!.name!,
        lat: center?.lat ?? lat,
        lon: center?.lon ?? lon,
      };
    });
}

/**
 * Search for golf courses by name using Overpass.
 * Searches globally for courses matching the name string.
 */
export async function searchGolfCoursesByName(name: string): Promise<CourseSearchResult[]> {
  const escaped = name.replace(/"/g, '\\"');
  const query = `
    [out:json][timeout:25];
    (
      way["leisure"="golf_course"]["name"~"${escaped}",i];
      relation["leisure"="golf_course"]["name"~"${escaped}",i];
    );
    out center tags;
  `;

  const result = await queryOverpass(query);

  return result.elements
    .filter((el) => el.tags?.name)
    .map((el) => {
      const center = (el as any).center as { lat: number; lon: number } | undefined;
      return {
        osm_id: el.id,
        name: el.tags!.name!,
        lat: center?.lat ?? 0,
        lon: center?.lon ?? 0,
      };
    });
}

/**
 * Fetch all polygon features for a specific golf course area.
 * Gets: fairways, greens, bunkers, water hazards, tee boxes, and course boundary.
 * Returns data as GeoJSON FeatureCollections organized by type.
 */
export async function fetchCoursePolygons(
  lat: number,
  lon: number,
  radiusMeters: number = 1500,
): Promise<CoursePolygons> {
  // Build a single Overpass query that fetches all feature types at once
  // to minimize API calls. Each feature type uses a separate statement.
  const query = `
    [out:json][timeout:30];
    (
      // Course boundary
      way["leisure"="golf_course"](around:${radiusMeters},${lat},${lon});
      relation["leisure"="golf_course"](around:${radiusMeters},${lat},${lon});

      // Fairways
      way["golf"="fairway"](around:${radiusMeters},${lat},${lon});

      // Greens
      way["golf"="green"](around:${radiusMeters},${lat},${lon});
      way["golf"="putting_green"](around:${radiusMeters},${lat},${lon});

      // Bunkers
      way["golf"="bunker"](around:${radiusMeters},${lat},${lon});
      way["natural"="sand"](around:${radiusMeters},${lat},${lon});

      // Water hazards
      way["natural"="water"](around:${radiusMeters},${lat},${lon});
      relation["natural"="water"](around:${radiusMeters},${lat},${lon});

      // Tee boxes
      way["golf"="tee"](around:${radiusMeters},${lat},${lon});
    );
    out geom;
  `;

  const result = await queryOverpass(query);

  // Separate elements by their tags into categories
  const boundary: OverpassElement[] = [];
  const fairways: OverpassElement[] = [];
  const greens: OverpassElement[] = [];
  const bunkers: OverpassElement[] = [];
  const water: OverpassElement[] = [];
  const teeBoxes: OverpassElement[] = [];

  for (const el of result.elements) {
    const tags = el.tags ?? {};

    if (tags.leisure === 'golf_course') {
      boundary.push(el);
    } else if (tags.golf === 'fairway') {
      fairways.push(el);
    } else if (tags.golf === 'green' || tags.golf === 'putting_green') {
      greens.push(el);
    } else if (tags.golf === 'bunker' || tags.natural === 'sand') {
      bunkers.push(el);
    } else if (tags.natural === 'water') {
      water.push(el);
    } else if (tags.golf === 'tee') {
      teeBoxes.push(el);
    }
  }

  return {
    course_boundary: overpassToGeoJSON(boundary),
    fairways: overpassToGeoJSON(fairways),
    greens: overpassToGeoJSON(greens),
    bunkers: overpassToGeoJSON(bunkers),
    water: overpassToGeoJSON(water),
    tee_boxes: overpassToGeoJSON(teeBoxes),
  };
}
