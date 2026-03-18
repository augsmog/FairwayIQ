/**
 * Course Data API — Unified Course Store
 *
 * GET  /api/courses              — List all courses (paginated, searchable)
 * GET  /api/courses/nearby       — Nearby courses by lat/lon/radius
 * GET  /api/courses/search       — Search by name
 * GET  /api/courses/:id          — Course summary (metadata, fast)
 * GET  /api/courses/:id/holes    — Full hole-by-hole data for the rangefinder
 * GET  /api/courses/:id/polygons — OSM polygon overlay data (on-demand, cached)
 */

import { Router } from 'express';
import {
  listCourses,
  nearbyCourses,
  searchCourses,
  getCourseSummary,
  getCoursePackageForApp,
  getCoursePolygons,
} from './unified-course-store.js';

const router = Router();

// ---------- Routes ----------

/**
 * GET /
 * List all available courses. Supports pagination and optional name filter.
 * Query params: page (default 1), limit (default 50), q (optional name filter)
 */
router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const q = req.query.q as string | undefined;

    if (q && q.trim().length >= 2) {
      // If a query is provided, use search instead of list
      const results = await searchCourses(q.trim());
      res.json({
        query: q,
        count: results.length,
        courses: results,
      });
      return;
    }

    const result = await listCourses(page, limit);
    res.json(result);
  } catch (error) {
    console.error('[courses] List error:', error);
    res.status(500).json({ error: 'Failed to list courses' });
  }
});

/**
 * GET /search?q=name
 * Search for golf courses by name.
 */
router.get('/search', async (req, res) => {
  try {
    const q = req.query.q as string | undefined;

    if (!q || q.trim().length < 2) {
      res.status(400).json({
        error: 'Query parameter "q" is required (min 2 characters)',
      });
      return;
    }

    const results = await searchCourses(q.trim());

    res.json({
      query: q,
      count: results.length,
      courses: results,
    });
  } catch (error) {
    console.error('[courses] Search error:', error);
    res.status(500).json({ error: 'Course search failed' });
  }
});

/**
 * GET /nearby?lat=&lon=&radius=
 * Find golf courses near a coordinate.
 * radius is in km (default 25, max 200).
 */
router.get('/nearby', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const radiusKm = Math.min(200, Math.max(1, Number(req.query.radius) || 25));

    if (isNaN(lat) || isNaN(lon)) {
      res.status(400).json({
        error: 'Missing or invalid lat/lon query parameters',
      });
      return;
    }

    const results = await nearbyCourses(lat, lon, radiusKm);

    res.json({
      center: { lat, lon },
      radius_km: radiusKm,
      count: results.length,
      courses: results,
    });
  } catch (error) {
    console.error('[courses] Nearby search error:', error);
    res.status(500).json({ error: 'Nearby course search failed' });
  }
});

/**
 * GET /:id
 * Course summary — metadata only, no external fetches. Fast response.
 */
router.get('/:id', async (req, res) => {
  try {
    const summary = await getCourseSummary(req.params.id);
    if (!summary) {
      res.status(404).json({ error: `Course "${req.params.id}" not found` });
      return;
    }
    res.json(summary);
  } catch (error) {
    console.error('[courses] Summary error:', error);
    res.status(500).json({ error: 'Failed to get course summary' });
  }
});

/**
 * GET /:id/holes
 * Full hole-by-hole data for the rangefinder app.
 * Returns the MapHoleData[] array the frontend renders on the map.
 * May fetch elevation data on first call (US courses only).
 */
router.get('/:id/holes', async (req, res) => {
  try {
    const pkg = await getCoursePackageForApp(req.params.id);
    if (!pkg) {
      res.status(404).json({ error: `Course "${req.params.id}" not found` });
      return;
    }
    res.json(pkg);
  } catch (error) {
    console.error('[courses] Holes error:', error);
    res.status(500).json({ error: 'Failed to get course hole data' });
  }
});

/**
 * GET /:id/polygons
 * OSM polygon overlay data (fairways, greens, bunkers, water, tee boxes).
 * Fetched on demand from Overpass API and cached.
 */
router.get('/:id/polygons', async (req, res) => {
  try {
    const polygons = await getCoursePolygons(req.params.id);
    if (!polygons) {
      res.status(404).json({
        error: `Course "${req.params.id}" not found or polygon fetch failed`,
      });
      return;
    }
    res.json(polygons);
  } catch (error) {
    console.error('[courses] Polygons error:', error);
    res.status(500).json({ error: 'Failed to fetch course polygons' });
  }
});

/**
 * POST /api/courses/:id/analyze
 * Run Claude Vision analysis on satellite imagery for a course.
 * Returns detected features (greens, bunkers, fairways, water, tee boxes).
 * Results are cached in memory.
 */
const visionCache = new Map<string, any>();

router.post('/:id/analyze', async (req, res) => {
  try {
    const { id } = req.params;

    // Check cache
    const cached = visionCache.get(id);
    if (cached) {
      res.json({ source: 'cache', ...cached });
      return;
    }

    // Get course metadata
    const summary = getCourseSummary(id);
    if (!summary) {
      res.status(404).json({ error: `Course "${id}" not found` });
      return;
    }

    // Lazy import to avoid loading Anthropic SDK unless needed
    const { analyzeCourseSatellite, visionResultToHoles } = await import('./vision-analyzer.js');

    const result = await analyzeCourseSatellite(
      id,
      summary.name,
      summary.lat,
      summary.lon,
    );

    const holes = visionResultToHoles(result, summary.pars || []);

    const response = {
      source: 'vision',
      analysis: result,
      holes,
    };

    visionCache.set(id, response);
    res.json(response);
  } catch (error) {
    console.error('[courses] Vision analysis error:', error);
    res.status(500).json({ error: 'Vision analysis failed' });
  }
});

export default router;
