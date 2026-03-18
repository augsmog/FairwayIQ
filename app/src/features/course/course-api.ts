/**
 * Course API client — fetches course data from the backend.
 * The backend fetches from OSM Overpass and packages the data.
 */

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:58460';

export interface CourseSearchResult {
  osm_id: number;
  name: string;
  lat: number;
  lon: number;
}

export interface CoursePackageResponse {
  source: 'cache' | 'built';
  package: {
    id: string;
    name: string;
    center: { lat: number; lon: number };
    greens: Array<{
      hole?: number;
      center: { lat: number; lon: number };
      front: { lat: number; lon: number };
      back: { lat: number; lon: number };
      elevation_ft?: number;
    }>;
    hazards: Array<{
      type: 'bunker' | 'water';
      center: { lat: number; lon: number };
      polygon: number[][];
    }>;
    polygons: {
      fairways: GeoJSONCollection | null;
      greens: GeoJSONCollection | null;
      bunkers: GeoJSONCollection | null;
      water: GeoJSONCollection | null;
      tee_boxes: GeoJSONCollection | null;
      course_boundary: GeoJSONCollection | null;
    };
    built_at: string;
  };
}

interface GeoJSONCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: { type: string; coordinates: unknown };
  }>;
}

/**
 * Search for courses by name.
 */
export async function searchCourses(query: string): Promise<CourseSearchResult[]> {
  const res = await fetch(`${API_URL}/api/courses/search?q=${encodeURIComponent(query)}`);
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  const data = await res.json();
  return data.courses;
}

/**
 * Find nearby courses.
 */
export async function findNearbyCourses(
  lat: number,
  lon: number,
  radiusMeters = 25000,
): Promise<CourseSearchResult[]> {
  const res = await fetch(`${API_URL}/api/courses/nearby?lat=${lat}&lon=${lon}&radius=${radiusMeters}`);
  if (!res.ok) throw new Error(`Nearby search failed: ${res.status}`);
  const data = await res.json();
  return data.courses;
}

/**
 * Fetch a complete course data package (polygons, greens, hazards, elevation).
 * The backend builds it from OSM + USGS if not cached.
 */
export async function fetchCoursePackage(courseId: string): Promise<CoursePackageResponse> {
  const res = await fetch(`${API_URL}/api/courses/${courseId}/package`);
  if (!res.ok) throw new Error(`Package fetch failed: ${res.status}`);
  return res.json();
}

/**
 * List all seeded courses.
 */
export async function listCourses(): Promise<Array<{
  id: string;
  name: string;
  lat: number;
  lon: number;
  par: number;
  cached: boolean;
}>> {
  const res = await fetch(`${API_URL}/api/courses`);
  if (!res.ok) throw new Error(`List failed: ${res.status}`);
  const data = await res.json();
  return data.courses;
}
