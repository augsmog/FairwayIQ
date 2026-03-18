/**
 * Course Feature — public API
 *
 * Course selection, download, and offline storage management.
 */

// ── Types ──────────────────────────────────────────────

/** TODO: Define full course schema matching server package format */
export interface Course {
  id: string;
  name: string;
  location: { lat: number; lng: number };
  holes: HoleLayout[];
  // TODO: add tee box sets, par, slope/rating, etc.
}

/** TODO: Define per-hole geometry */
export interface HoleLayout {
  number: number;
  par: number;
  greenCenter: { lat: number; lng: number };
  greenFront: { lat: number; lng: number };
  greenBack: { lat: number; lng: number };
  // TODO: add tee boxes, hazards, elevation profile
}

// ── Functions ──────────────────────────────────────────

/** TODO: Implement course search against server API */
export async function searchCourses(
  _query: string,
): Promise<Course[]> {
  throw new Error('Not implemented');
}

/** TODO: Implement nearby course lookup using GPS coordinates */
export async function getNearbyCourses(
  _lat: number,
  _lng: number,
  _radiusMiles?: number,
): Promise<Course[]> {
  throw new Error('Not implemented');
}

/** TODO: Implement course package download + SQLite caching */
export async function downloadCourse(_courseId: string): Promise<Course> {
  throw new Error('Not implemented');
}

/** TODO: Retrieve a course from local SQLite cache */
export async function getCachedCourse(
  _courseId: string,
): Promise<Course | null> {
  throw new Error('Not implemented');
}

/** TODO: Remove a cached course package from local storage */
export async function deleteCachedCourse(_courseId: string): Promise<void> {
  throw new Error('Not implemented');
}
