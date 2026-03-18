/**
 * Claude Vision Course Analyzer
 *
 * Analyzes satellite imagery of golf courses using Claude's vision capability
 * to detect greens, bunkers, fairways, water, and tee boxes.
 *
 * This provides immediate course feature extraction for any course without
 * ML training. Results can also serve as training labels for the NAIP
 * segmentation pipeline.
 *
 * Cost: ~$0.01-0.02 per course (one image analysis per course).
 * Accuracy: Good for green/bunker detection, moderate for fairway boundaries.
 */

import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

export interface VisionAnalysisResult {
  courseId: string;
  greens: VisionFeature[];
  bunkers: VisionFeature[];
  fairways: VisionFeature[];
  water: VisionFeature[];
  teeBoxes: VisionFeature[];
  confidence: number;
  analysisTime: string;
  model: string;
}

export interface VisionFeature {
  /** Approximate center position [lng, lat] */
  center: [number, number];
  /** Feature type */
  type: 'green' | 'bunker' | 'fairway' | 'water' | 'tee_box';
  /** Associated hole number if identifiable */
  hole?: number;
  /** Confidence 0-1 */
  confidence: number;
  /** Approximate size in square meters */
  areaSqM?: number;
  /** Description from vision analysis */
  description?: string;
}

/**
 * Fetch a satellite tile image for a given area and return as base64.
 * Uses Esri World Imagery (same source as the MapLibre map).
 */
async function fetchSatelliteTile(
  centerLat: number,
  centerLon: number,
  zoomLevel: number = 17,
  width: number = 1280,
  height: number = 1280,
): Promise<{ base64: string; mediaType: string; bounds: { north: number; south: number; east: number; west: number } }> {
  // Calculate tile bounds from center + zoom
  // At zoom 17, each pixel ≈ 1.2m at equator, adjusted by latitude
  const metersPerPixel = (156543.03 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, zoomLevel);
  const halfWidthDeg = ((width / 2) * metersPerPixel) / 111320;
  const halfHeightDeg = ((height / 2) * metersPerPixel) / (111320 * Math.cos((centerLat * Math.PI) / 180));

  const bounds = {
    north: centerLat + halfHeightDeg,
    south: centerLat - halfHeightDeg,
    east: centerLon + halfWidthDeg,
    west: centerLon - halfWidthDeg,
  };

  // Use Esri's static map export endpoint
  const bbox = `${bounds.west},${bounds.south},${bounds.east},${bounds.north}`;
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${bbox}&bboxSR=4326&size=${width},${height}&imageSR=4326&format=png&f=image`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Satellite tile fetch failed: ${response.status}`);
  }

  const buffer = await response.arrayBuffer();
  const base64 = Buffer.from(buffer).toString('base64');

  return { base64, mediaType: 'image/png', bounds };
}

/**
 * Analyze a satellite image of a golf course using Claude Vision.
 * Detects greens, bunkers, fairways, water, and tee boxes.
 */
export async function analyzeCourseSatellite(
  courseId: string,
  courseName: string,
  centerLat: number,
  centerLon: number,
): Promise<VisionAnalysisResult> {
  console.log(`[vision] Analyzing satellite imagery for "${courseName}" at ${centerLat},${centerLon}`);

  // Fetch satellite tile
  const tile = await fetchSatelliteTile(centerLat, centerLon, 16, 1280, 1280);

  const systemPrompt = `You are an expert golf course aerial image analyst. You analyze satellite/aerial imagery of golf courses to identify and locate key features.

Your task: Given a satellite image centered on a golf course, identify ALL visible greens, bunkers (sand traps), fairways, water hazards, and tee boxes.

For each feature, estimate its approximate position as a percentage from the image edges:
- x_pct: 0% = left edge, 100% = right edge
- y_pct: 0% = top edge, 100% = bottom edge

Also estimate:
- The feature's approximate area in square meters
- A confidence score (0.0-1.0) for your identification
- Which hole number it likely belongs to (if you can determine the routing)

IMPORTANT GUIDELINES:
- Greens are small, smooth, bright green circular/oval shapes, usually with a closely mown collar
- Bunkers are tan/white/beige sand areas, usually near greens or alongside fairways
- Fairways are the maintained grass corridors between tee and green, darker green than rough
- Water hazards are dark blue/black ponds, lakes, or streams
- Tee boxes are small rectangular maintained areas at the start of each hole
- The rough is lighter/longer grass surrounding fairways — do NOT identify rough as fairway
- Cart paths are narrow gray lines — do NOT identify as bunkers

Respond in valid JSON format only, no markdown. Use this exact structure:
{
  "greens": [{"x_pct": 45.2, "y_pct": 30.1, "confidence": 0.95, "area_sqm": 600, "hole": 1, "description": "Kidney-shaped green with bunkers left and right"}],
  "bunkers": [{"x_pct": 44.0, "y_pct": 31.5, "confidence": 0.9, "area_sqm": 80, "hole": 1, "description": "Greenside bunker, left of green"}],
  "fairways": [{"x_pct": 50.0, "y_pct": 60.0, "confidence": 0.8, "area_sqm": 5000, "hole": 1, "description": "Straight fairway running north to south"}],
  "water": [{"x_pct": 30.0, "y_pct": 45.0, "confidence": 0.95, "area_sqm": 2000, "description": "Pond between holes 3 and 4"}],
  "tee_boxes": [{"x_pct": 50.0, "y_pct": 85.0, "confidence": 0.7, "area_sqm": 200, "hole": 1, "description": "Tee box at bottom of image"}],
  "overall_confidence": 0.85,
  "notes": "Clear image, 12 greens visible, coastal course"
}`;

  const response = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 4096,
    system: systemPrompt,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: tile.mediaType as 'image/png',
              data: tile.base64,
            },
          },
          {
            type: 'text',
            text: `Analyze this satellite image of "${courseName}" golf course. The image covers approximately ${Math.round((tile.bounds.east - tile.bounds.west) * 111320)}m x ${Math.round((tile.bounds.north - tile.bounds.south) * 111320)}m. Identify all visible golf course features.`,
          },
        ],
      },
    ],
  });

  // Parse the response
  const textContent = response.content.find((c) => c.type === 'text');
  if (!textContent || textContent.type !== 'text') {
    throw new Error('No text response from Vision API');
  }

  let parsed: any;
  try {
    // Strip any markdown code fences if present
    const jsonStr = textContent.text.replace(/^```json?\s*\n?/m, '').replace(/\n?```\s*$/m, '').trim();
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    console.error('[vision] Failed to parse response:', textContent.text.slice(0, 200));
    throw new Error('Failed to parse Vision API response as JSON');
  }

  // Convert percentage positions to GPS coordinates
  const toGps = (xPct: number, yPct: number): [number, number] => {
    const lng = tile.bounds.west + (xPct / 100) * (tile.bounds.east - tile.bounds.west);
    const lat = tile.bounds.north - (yPct / 100) * (tile.bounds.north - tile.bounds.south);
    return [lng, lat];
  };

  const mapFeatures = (features: any[], type: VisionFeature['type']): VisionFeature[] => {
    return (features || []).map((f: any) => ({
      center: toGps(f.x_pct, f.y_pct),
      type,
      hole: f.hole,
      confidence: f.confidence ?? 0.5,
      areaSqM: f.area_sqm,
      description: f.description,
    }));
  };

  const result: VisionAnalysisResult = {
    courseId,
    greens: mapFeatures(parsed.greens, 'green'),
    bunkers: mapFeatures(parsed.bunkers, 'bunker'),
    fairways: mapFeatures(parsed.fairways, 'fairway'),
    water: mapFeatures(parsed.water, 'water'),
    teeBoxes: mapFeatures(parsed.tee_boxes, 'tee_box'),
    confidence: parsed.overall_confidence ?? 0.5,
    analysisTime: new Date().toISOString(),
    model: 'claude-haiku-4-5-20251001',
  };

  console.log(
    `[vision] Analysis complete: ${result.greens.length} greens, ${result.bunkers.length} bunkers, ` +
    `${result.fairways.length} fairways, ${result.water.length} water, ${result.teeBoxes.length} tee boxes ` +
    `(confidence: ${result.confidence})`,
  );

  return result;
}

/**
 * Convert Vision analysis results to CoursePolygons format for the map.
 * Creates point-based GeoJSON features (not true polygons, but renderable as markers).
 */
export function visionResultToPolygons(result: VisionAnalysisResult): any {
  const toFeature = (feat: VisionFeature) => ({
    type: 'Feature' as const,
    properties: {
      type: feat.type,
      hole: feat.hole,
      confidence: feat.confidence,
      area_sqm: feat.areaSqM,
      description: feat.description,
      source: 'claude-vision',
    },
    geometry: {
      type: 'Point' as const,
      coordinates: feat.center,
    },
  });

  return {
    greens: { type: 'FeatureCollection', features: result.greens.map(toFeature) },
    bunkers: { type: 'FeatureCollection', features: result.bunkers.map(toFeature) },
    fairways: { type: 'FeatureCollection', features: result.fairways.map(toFeature) },
    water: { type: 'FeatureCollection', features: result.water.map(toFeature) },
    tee_boxes: { type: 'FeatureCollection', features: result.teeBoxes.map(toFeature) },
    course_boundary: null,
  };
}

/**
 * Convert Vision analysis to hole-by-hole MapHoleData format.
 * Uses detected greens + tee boxes to build hole positions.
 */
export function visionResultToHoles(
  result: VisionAnalysisResult,
  pars: number[],
): Array<{
  holeNumber: number;
  par: number;
  tee: [number, number];
  green: { center: [number, number]; front: [number, number]; back: [number, number] };
  hazards: Array<{ type: 'bunker' | 'water'; position: [number, number]; label: string }>;
}> {
  // Sort greens by hole number if available, otherwise by position
  const sortedGreens = [...result.greens].sort((a, b) => {
    if (a.hole && b.hole) return a.hole - b.hole;
    return a.center[1] - b.center[1]; // Sort by latitude as fallback
  });

  return sortedGreens.slice(0, 18).map((green, idx) => {
    const holeNum = green.hole ?? idx + 1;
    const par = pars[idx] ?? 4;

    // Find matching tee box
    const matchingTee = result.teeBoxes.find((t) => t.hole === holeNum);

    // Find nearby hazards (within ~100m / ~0.001 degrees)
    const nearbyHazards = [
      ...result.bunkers.filter((b) => {
        const dist = Math.sqrt((b.center[0] - green.center[0]) ** 2 + (b.center[1] - green.center[1]) ** 2);
        return dist < 0.002;
      }).map((b) => ({ type: 'bunker' as const, position: b.center, label: b.description ?? 'Bunker' })),
      ...result.water.filter((w) => {
        const dist = Math.sqrt((w.center[0] - green.center[0]) ** 2 + (w.center[1] - green.center[1]) ** 2);
        return dist < 0.003;
      }).map((w) => ({ type: 'water' as const, position: w.center, label: w.description ?? 'Water' })),
    ];

    // Estimate front/back of green (offset ~15 yards from center)
    const offset = 0.00012; // ~13 yards
    const front: [number, number] = [green.center[0], green.center[1] - offset];
    const back: [number, number] = [green.center[0], green.center[1] + offset];

    return {
      holeNumber: holeNum,
      par,
      tee: matchingTee?.center ?? [green.center[0], green.center[1] - 0.003],
      green: { center: green.center, front, back },
      hazards: nearbyHazards,
    };
  });
}
