/**
 * Hook to fetch course data (holes + polygons) from the backend.
 *
 * The backend computes hole positions from multiple sources:
 * - GolfAPI.io CSV seed data (when available)
 * - Algorithmically generated routing from course center + par/yardage data
 * - OSM polygon overlays for map visuals
 * - USGS 3DEP elevation for green slope analysis
 */

import { useState, useEffect } from 'react';
import type { MapHoleData, CoursePolygons } from '../rangefinder/course-map';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:58460';

interface CourseData {
  holes: MapHoleData[];
  polygons: CoursePolygons | null;
  courseName: string;
  par: number;
  tier: 'gold' | 'silver' | 'bronze';
  loading: boolean;
  error: string | null;
}

/**
 * Fetches complete course data: hole positions + OSM polygon overlays.
 * Holes come from the /api/courses/:id/holes endpoint.
 * Polygons come from the /api/courses/:id/polygons endpoint (loaded separately, non-blocking).
 */
export function useCourseData(courseId: string): CourseData {
  const [data, setData] = useState<CourseData>({
    holes: [],
    polygons: null,
    courseName: '',
    par: 72,
    tier: 'bronze',
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;

    async function loadHoles() {
      try {
        setData((d) => ({ ...d, loading: true, error: null }));

        const res = await fetch(`${API_URL}/api/courses/${courseId}/holes`);
        if (!res.ok) throw new Error(`Holes fetch failed: ${res.status}`);
        const pkg = await res.json();

        if (cancelled) return;

        const holes: MapHoleData[] = pkg.holes.map((h: any) => ({
          holeNumber: h.holeNumber,
          par: h.par,
          tee: h.tee as [number, number],
          green: {
            center: h.green.center as [number, number],
            front: h.green.front as [number, number],
            back: h.green.back as [number, number],
          },
          hazards: (h.hazards || []).map((hz: any) => ({
            type: hz.type,
            position: hz.position as [number, number],
            label: hz.label,
          })),
        }));

        setData((d) => ({
          ...d,
          holes,
          courseName: pkg.name,
          par: pkg.par,
          tier: pkg.tier,
          loading: false,
          error: null,
        }));
      } catch (err) {
        if (cancelled) return;
        console.warn('[course-data] Failed to fetch holes:', err);
        setData((d) => ({
          ...d,
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to load',
        }));
      }
    }

    async function loadPolygons() {
      try {
        const res = await fetch(`${API_URL}/api/courses/${courseId}/polygons`);
        if (!res.ok) return; // Polygons are optional
        const pkg = await res.json();

        if (cancelled) return;

        const polygons: CoursePolygons = {
          fairways: pkg.polygons?.fairways ?? undefined,
          greens: pkg.polygons?.greens ?? undefined,
          bunkers: pkg.polygons?.bunkers ?? undefined,
          water: pkg.polygons?.water ?? undefined,
          tee_boxes: pkg.polygons?.tee_boxes ?? undefined,
          course_boundary: pkg.polygons?.course_boundary ?? undefined,
        };

        setData((d) => ({ ...d, polygons }));
      } catch {
        // Polygons are non-critical — silently fail
      }
    }

    // Load holes first (critical), then polygons (enhancement)
    loadHoles();
    loadPolygons();

    return () => { cancelled = true; };
  }, [courseId]);

  return data;
}

// Re-export for backward compat
export function useCoursePolygons(courseId: string) {
  const data = useCourseData(courseId);
  return { polygons: data.polygons, loading: data.loading, error: data.error };
}
