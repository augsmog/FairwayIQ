/**
 * Unified Course Store
 *
 * Aggregates course data from multiple sources (sample data, CSV import,
 * on-demand OSM fetch) into a single queryable store with LRU caching.
 *
 * Course tiers:
 *   gold   — OSM polygons + elevation data available
 *   silver — Satellite ML polygons + elevation (or OSM partial)
 *   bronze — GPS coordinates only (no polygons)
 */

import type { ImportedCourse, ImportedHole } from './csv-importer.js';
import { importFromCSV } from './csv-importer.js';
import { generateSampleCourses } from './sample-data.js';
import {
  fetchCoursePolygons,
  type CoursePolygons,
} from './osm-fetcher.js';
import { loadMLPolygons, hasMLPolygons } from './ml-polygon-loader.js';

// ---------- Public Types ----------

export interface CourseListItem {
  id: string;
  name: string;
  clubName: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lon: number;
  par: number;
  holes: number;
  tier: 'gold' | 'silver' | 'bronze';
}

export interface HoleData {
  holeNumber: number;
  par: number;
  yardage: number;
  tee: [number, number]; // [lng, lat]
  green: {
    center: [number, number];
    front: [number, number];
    back: [number, number];
  };
  hazards: Array<{
    type: 'bunker' | 'water';
    position: [number, number];
    label: string;
  }>;
  elevation_ft?: number;
}

export interface AppCoursePackage {
  courseId: string;
  name: string;
  par: number;
  tier: 'gold' | 'silver' | 'bronze';
  holes: HoleData[];
}

export interface UnifiedCourse {
  id: string;
  clubName: string;
  courseName: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lon: number;
  par: number;
  holesCount: number;
  tier: 'gold' | 'silver' | 'bronze';
  imported: ImportedCourse;
  polygons?: CoursePolygons;
  elevations?: Map<number, number>; // hole number -> elevation_ft
}

// ---------- LRU Cache ----------

class LRUCache<K, V> {
  private map = new Map<K, V>();
  constructor(private maxSize: number) {}

  get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val !== undefined) {
      // Move to end (most recently used)
      this.map.delete(key);
      this.map.set(key, val);
    }
    return val;
  }

  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxSize) {
      // Evict least recently used (first entry)
      const first = this.map.keys().next().value;
      if (first !== undefined) this.map.delete(first);
    }
    this.map.set(key, value);
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  values(): IterableIterator<V> {
    return this.map.values();
  }

  get size(): number {
    return this.map.size;
  }
}

// ---------- Haversine Distance ----------

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ---------- Elevation Helper ----------

async function fetchElevation(
  lat: number,
  lon: number,
): Promise<number | undefined> {
  try {
    const url = `https://epqs.nationalmap.gov/v1/json?x=${lon}&y=${lat}&wkid=4326&units=Feet&includeDate=false`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return undefined;
    const data = (await response.json()) as { value: number };
    const v = Number(data.value);
    return !isNaN(v) && v > -1000 ? Math.round(v * 10) / 10 : undefined;
  } catch {
    return undefined;
  }
}

// ---------- Store ----------

const courseCache = new LRUCache<string, UnifiedCourse>(500);
const polygonCache = new LRUCache<string, CoursePolygons>(100);
let initialized = false;

/**
 * Convert an ImportedCourse into a UnifiedCourse entry.
 */
function toUnified(ic: ImportedCourse): UnifiedCourse {
  const hasCoords = ic.holes.some((h) => h.greenCenter !== null);
  return {
    id: ic.id,
    clubName: ic.clubName,
    courseName: ic.courseName,
    city: ic.city,
    state: ic.state,
    country: ic.country,
    lat: ic.latitude,
    lon: ic.longitude,
    par: ic.totalPar,
    holesCount: ic.holesCount,
    tier: 'bronze', // upgraded after polygon/elevation fetch
    imported: ic,
  };
}

/**
 * Initialize the store by loading sample data (and optionally CSV data).
 */
async function ensureInitialized(): Promise<void> {
  if (initialized) return;
  initialized = true;

  console.log('[course-store] Initializing with sample data...');
  const samples = generateSampleCourses();
  for (const course of samples) {
    const unified = toUnified(course);
    // Sample data has coordinates, so at least bronze
    unified.tier = 'bronze';
    courseCache.set(course.id, unified);
  }
  console.log(`[course-store] Loaded ${samples.length} sample courses`);

  // Attempt CSV import in background (non-blocking)
  tryCSVImport().catch((err) => {
    console.log('[course-store] CSV import not available:', (err as Error).message);
  });
}

async function tryCSVImport(): Promise<void> {
  const dataDir = process.env.COURSE_DATA_DIR || 'data';
  const csvCourses = await importFromCSV(dataDir);
  if (csvCourses.length > 0) {
    console.log(`[course-store] Importing ${csvCourses.length} courses from CSV`);
    for (const course of csvCourses) {
      // Don't overwrite sample data if CSV has less data
      if (!courseCache.has(course.id)) {
        courseCache.set(course.id, toUnified(course));
      }
    }
  }
}

/**
 * Determine and upgrade the tier for a course based on available data.
 */
function determineTier(course: UnifiedCourse): 'gold' | 'silver' | 'bronze' {
  const hasCoords = course.imported.holes.some((h) => h.greenCenter !== null);
  if (!hasCoords) return 'bronze';

  const hasPolygons = course.polygons !== undefined;
  const hasElevation =
    course.elevations !== undefined && course.elevations.size > 0;

  if (hasPolygons && hasElevation) return 'gold';
  if (hasElevation) return 'silver';
  return 'bronze';
}

/**
 * Convert an ImportedHole to the app-facing HoleData format.
 */
function toHoleData(hole: ImportedHole, elevation?: number): HoleData {
  // Use championship tee yardage as default
  const yardage =
    hole.yardages['Championship'] ||
    Object.values(hole.yardages)[0] ||
    hole.par * 100;

  return {
    holeNumber: hole.holeNumber,
    par: hole.par,
    yardage,
    tee: hole.tee || [0, 0],
    green: {
      center: hole.greenCenter || [0, 0],
      front: hole.greenFront || [0, 0],
      back: hole.greenBack || [0, 0],
    },
    hazards: hole.hazards
      .filter((h): h is typeof h & { type: 'bunker' | 'water' } =>
        h.type === 'bunker' || h.type === 'water')
      .map((h) => ({
        type: h.type,
        position: h.position,
        label: h.description,
      })),
    elevation_ft: elevation,
  };
}

// ---------- Public API ----------

/**
 * Get a unified course by ID.
 */
export async function getCourse(
  courseId: string,
): Promise<UnifiedCourse | null> {
  await ensureInitialized();
  return courseCache.get(courseId) ?? null;
}

/**
 * Search courses by name (case-insensitive substring match).
 */
export async function searchCourses(query: string): Promise<CourseListItem[]> {
  await ensureInitialized();
  const q = query.toLowerCase();
  const results: CourseListItem[] = [];

  for (const course of courseCache.values()) {
    const name = `${course.clubName} ${course.courseName}`.toLowerCase();
    if (name.includes(q)) {
      results.push({
        id: course.id,
        name: course.courseName,
        clubName: course.clubName,
        city: course.city,
        state: course.state,
        country: course.country,
        lat: course.lat,
        lon: course.lon,
        par: course.par,
        holes: course.holesCount,
        tier: course.tier,
      });
    }
  }

  return results;
}

/**
 * Find courses within a radius of a coordinate.
 */
export async function nearbyCourses(
  lat: number,
  lon: number,
  radiusKm: number,
): Promise<CourseListItem[]> {
  await ensureInitialized();
  const results: CourseListItem[] = [];

  for (const course of courseCache.values()) {
    const dist = haversineKm(lat, lon, course.lat, course.lon);
    if (dist <= radiusKm) {
      results.push({
        id: course.id,
        name: course.courseName,
        clubName: course.clubName,
        city: course.city,
        state: course.state,
        country: course.country,
        lat: course.lat,
        lon: course.lon,
        par: course.par,
        holes: course.holesCount,
        tier: course.tier,
      });
    }
  }

  // Sort by distance
  results.sort((a, b) => {
    const da = haversineKm(lat, lon, a.lat, a.lon);
    const db = haversineKm(lat, lon, b.lat, b.lon);
    return da - db;
  });

  return results;
}

/**
 * Get all courses as a paginated list.
 */
export async function listCourses(
  page: number = 1,
  limit: number = 50,
): Promise<{ courses: CourseListItem[]; total: number; page: number; pages: number }> {
  await ensureInitialized();
  const all: CourseListItem[] = [];

  for (const course of courseCache.values()) {
    all.push({
      id: course.id,
      name: course.courseName,
      clubName: course.clubName,
      city: course.city,
      state: course.state,
      country: course.country,
      lat: course.lat,
      lon: course.lon,
      par: course.par,
      holes: course.holesCount,
      tier: course.tier,
    });
  }

  const total = all.length;
  const pages = Math.ceil(total / limit);
  const start = (page - 1) * limit;
  const courses = all.slice(start, start + limit);

  return { courses, total, page, pages };
}

/**
 * Get the full course package for the mobile app.
 * This is the primary endpoint data source for the rangefinder.
 */
export async function getCoursePackageForApp(
  courseId: string,
): Promise<AppCoursePackage | null> {
  const course = await getCourse(courseId);
  if (!course) return null;

  // Fetch elevation for US courses if not already available
  if (!course.elevations && course.country === 'US') {
    course.elevations = new Map();
    const BATCH_SIZE = 3;
    for (let i = 0; i < course.imported.holes.length; i += BATCH_SIZE) {
      const batch = course.imported.holes.slice(i, i + BATCH_SIZE);
      const elevations = await Promise.all(
        batch.map((h) => {
          if (h.greenCenter) {
            return fetchElevation(h.greenCenter[1], h.greenCenter[0]);
          }
          return Promise.resolve(undefined);
        }),
      );
      for (let j = 0; j < batch.length; j++) {
        if (elevations[j] !== undefined) {
          course.elevations.set(batch[j].holeNumber, elevations[j]!);
        }
      }
    }

    // Upgrade tier after elevation fetch
    course.tier = determineTier(course);
  }

  const holes = course.imported.holes.map((h) =>
    toHoleData(h, course.elevations?.get(h.holeNumber)),
  );

  return {
    courseId: course.id,
    name: course.courseName,
    par: course.par,
    tier: course.tier,
    holes,
  };
}

/**
 * Fetch and cache polygon overlays for a course.
 *
 * Data source priority:
 *   1. Cache (already fetched this session)
 *   2. OSM detailed polygons (Gold quality — community-mapped)
 *   3. Satellite ML polygons (pipeline/output/ — pre-computed from NAIP)
 *   4. null (Bronze fallback — lie detection defaults to "unknown")
 */
export async function getCoursePolygons(
  courseId: string,
): Promise<CoursePolygons | null> {
  const course = await getCourse(courseId);
  if (!course) return null;

  // Check polygon cache
  const cached = polygonCache.get(courseId);
  if (cached) return cached;

  // Try OSM first (highest quality when available)
  try {
    console.log(`[course-store] Fetching OSM polygons for ${course.courseName}`);
    const osmPolygons = await fetchCoursePolygons(course.lat, course.lon);

    // Check if OSM returned meaningful detail (not just a boundary)
    const hasFairways = (osmPolygons.fairways?.features?.length ?? 0) > 0;
    const hasGreens = (osmPolygons.greens?.features?.length ?? 0) > 0;

    if (hasFairways && hasGreens) {
      // OSM has Gold-quality data — use it
      polygonCache.set(courseId, osmPolygons);
      course.polygons = osmPolygons;
      course.tier = determineTier(course);
      return osmPolygons;
    }
  } catch (err) {
    console.warn(`[course-store] OSM fetch failed for ${courseId}:`, err);
  }

  // Fall back to satellite ML polygons
  try {
    if (hasMLPolygons(courseId)) {
      console.log(`[course-store] Loading ML polygons for ${course.courseName}`);
      const mlPolygons = await loadMLPolygons(courseId);
      if (mlPolygons) {
        polygonCache.set(courseId, mlPolygons);
        course.polygons = mlPolygons;
        course.tier = determineTier(course);
        return mlPolygons;
      }
    }
  } catch (err) {
    console.warn(`[course-store] ML polygon load failed for ${courseId}:`, err);
  }

  return null;
}

/**
 * Get course summary metadata (fast, no external fetches).
 */
export async function getCourseSummary(courseId: string): Promise<{
  id: string;
  name: string;
  clubName: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lon: number;
  par: number;
  holes: number;
  tier: 'gold' | 'silver' | 'bronze';
  tees: Array<{ name: string; color: string; rating: number; slope: number }>;
} | null> {
  const course = await getCourse(courseId);
  if (!course) return null;

  return {
    id: course.id,
    name: course.courseName,
    clubName: course.clubName,
    city: course.city,
    state: course.state,
    country: course.country,
    lat: course.lat,
    lon: course.lon,
    par: course.par,
    holes: course.holesCount,
    tier: course.tier,
    tees: course.imported.tees.map((t) => ({
      name: t.name,
      color: t.color,
      rating: t.courseRating,
      slope: t.slopeRating,
    })),
  };
}
