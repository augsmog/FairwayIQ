/**
 * CSV Import Pipeline for GolfAPI.io Course Data
 *
 * Reads 4 CSV files (clubs, courses, tees, coordinates) and produces
 * unified ImportedCourse objects with full hole-by-hole data including
 * tee/green GPS coordinates and hazard positions.
 *
 * Expected CSV formats:
 *   clubs.csv:       id, name, address, city, state, country, latitude, longitude, website, phone
 *   courses.csv:     id, club_id, name, holes_count, par_hole_1..18, si_hole_1..18
 *   tees.csv:        id, course_id, name, color, gender, par, length_hole_1..18, slope_rating, course_rating
 *   coordinates.csv: id, course_id, hole_number, type, latitude, longitude, description
 */

import { readFile } from 'fs/promises';
import { join } from 'path';

// ---------- Types ----------

export interface ImportedHole {
  holeNumber: number;
  par: number;
  strokeIndex: number;
  yardages: Record<string, number>; // tee name -> yardage
  greenCenter: [number, number] | null; // [lng, lat]
  greenFront: [number, number] | null;
  greenBack: [number, number] | null;
  tee: [number, number] | null; // [lng, lat] — from best available tee
  hazards: Array<{
    type: 'bunker' | 'water' | 'hazard';
    position: [number, number]; // [lng, lat]
    description: string;
  }>;
}

export interface ImportedTee {
  id: string;
  name: string;
  color: string;
  gender: string;
  par: number;
  slopeRating: number;
  courseRating: number;
  lengths: number[]; // yardage per hole (index 0 = hole 1)
}

export interface ImportedCourse {
  id: string;
  clubId: string;
  clubName: string;
  courseName: string;
  address: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  website: string;
  phone: string;
  holesCount: number;
  totalPar: number;
  tees: ImportedTee[];
  holes: ImportedHole[];
}

// ---------- CSV Parsing ----------

interface CSVRow {
  [key: string]: string;
}

function parseCSV(content: string): CSVRow[] {
  const lines = content.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const rows: CSVRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    if (values.length !== headers.length) continue; // skip malformed rows

    const row: CSVRow = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]] = values[j].trim();
    }
    rows.push(row);
  }

  return rows;
}

/**
 * Parse a single CSV line, respecting quoted fields that may contain commas.
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

// ---------- Geo Helpers ----------

const YARDS_TO_METERS = 0.9144;
const METERS_PER_DEG_LAT = 111_320;

/** Offset a [lng, lat] point by a given yardage along a bearing (degrees, 0=north). */
function offsetPosition(
  lng: number,
  lat: number,
  yardage: number,
  bearingDeg: number,
): [number, number] {
  const distMeters = yardage * YARDS_TO_METERS;
  const bearingRad = (bearingDeg * Math.PI) / 180;
  const dLat = (distMeters * Math.cos(bearingRad)) / METERS_PER_DEG_LAT;
  const dLng =
    (distMeters * Math.sin(bearingRad)) /
    (METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  return [lng + dLng, lat + dLat];
}

/** Calculate bearing from point A to point B in degrees (0=north, 90=east). */
function bearing(
  lng1: number,
  lat1: number,
  lng2: number,
  lat2: number,
): number {
  const dLng = lng2 - lng1;
  const dLat = lat2 - lat1;
  const angle = Math.atan2(dLng, dLat) * (180 / Math.PI);
  return (angle + 360) % 360;
}

/**
 * Compute front/back of green from center, offset ~15 yards along approach direction.
 * Approach direction is from tee toward green.
 */
function computeGreenFrontBack(
  greenCenter: [number, number],
  tee: [number, number] | null,
): { front: [number, number]; back: [number, number] } {
  const GREEN_DEPTH_YARDS = 15;
  // If we have a tee position, compute approach direction
  let approachBearing = 0; // default: north
  if (tee) {
    approachBearing = bearing(tee[0], tee[1], greenCenter[0], greenCenter[1]);
  }

  // Front of green faces the tee (approach direction - 180 degrees)
  const frontBearing = (approachBearing + 180) % 360;
  const front = offsetPosition(
    greenCenter[0],
    greenCenter[1],
    GREEN_DEPTH_YARDS,
    frontBearing,
  );
  // Back of green is behind center from tee's perspective
  const back = offsetPosition(
    greenCenter[0],
    greenCenter[1],
    GREEN_DEPTH_YARDS,
    approachBearing,
  );

  return { front, back };
}

// ---------- Import Logic ----------

async function readCSVFile(filePath: string): Promise<CSVRow[]> {
  try {
    const content = await readFile(filePath, 'utf-8');
    return parseCSV(content);
  } catch (err: any) {
    if (err.code === 'ENOENT') {
      console.warn(`[csv-importer] File not found: ${filePath}`);
      return [];
    }
    throw err;
  }
}

function safeFloat(value: string | undefined): number {
  if (!value) return 0;
  const n = parseFloat(value);
  return isNaN(n) ? 0 : n;
}

function safeInt(value: string | undefined): number {
  if (!value) return 0;
  const n = parseInt(value, 10);
  return isNaN(n) ? 0 : n;
}

/**
 * Import all courses from the GolfAPI.io CSV files in the given directory.
 */
export async function importFromCSV(dataDir: string): Promise<ImportedCourse[]> {
  console.log(`[csv-importer] Importing from ${dataDir}`);

  const [clubRows, courseRows, teeRows, coordRows] = await Promise.all([
    readCSVFile(join(dataDir, 'clubs.csv')),
    readCSVFile(join(dataDir, 'courses.csv')),
    readCSVFile(join(dataDir, 'tees.csv')),
    readCSVFile(join(dataDir, 'coordinates.csv')),
  ]);

  if (clubRows.length === 0 && courseRows.length === 0) {
    console.warn('[csv-importer] No data found in CSV files');
    return [];
  }

  // Index clubs by ID
  const clubMap = new Map<string, CSVRow>();
  for (const row of clubRows) {
    clubMap.set(row.id, row);
  }

  // Index tees by course_id
  const teesByCourse = new Map<string, CSVRow[]>();
  for (const row of teeRows) {
    const courseId = row.course_id;
    if (!teesByCourse.has(courseId)) teesByCourse.set(courseId, []);
    teesByCourse.get(courseId)!.push(row);
  }

  // Index coordinates by course_id + hole_number
  const coordsByCourseHole = new Map<string, CSVRow[]>();
  for (const row of coordRows) {
    const key = `${row.course_id}:${row.hole_number}`;
    if (!coordsByCourseHole.has(key)) coordsByCourseHole.set(key, []);
    coordsByCourseHole.get(key)!.push(row);
  }

  // Also index all coords by course_id for hazard lookup
  const coordsByCourse = new Map<string, CSVRow[]>();
  for (const row of coordRows) {
    const cid = row.course_id;
    if (!coordsByCourse.has(cid)) coordsByCourse.set(cid, []);
    coordsByCourse.get(cid)!.push(row);
  }

  // Build ImportedCourse for each course row
  const courses: ImportedCourse[] = [];

  for (const courseRow of courseRows) {
    const courseId = courseRow.id;
    const clubId = courseRow.club_id;
    const club = clubMap.get(clubId);
    const holesCount = safeInt(courseRow.holes_count) || 18;

    // Parse per-hole pars and stroke indices
    const pars: number[] = [];
    const strokeIndices: number[] = [];
    for (let h = 1; h <= holesCount; h++) {
      pars.push(safeInt(courseRow[`par_hole_${h}`]) || 4);
      strokeIndices.push(safeInt(courseRow[`si_hole_${h}`]) || h);
    }

    // Parse tee data
    const courseTeeRows = teesByCourse.get(courseId) || [];
    const tees: ImportedTee[] = courseTeeRows.map((tr) => {
      const lengths: number[] = [];
      for (let h = 1; h <= holesCount; h++) {
        lengths.push(safeInt(tr[`length_hole_${h}`]));
      }
      return {
        id: tr.id,
        name: tr.name || 'Default',
        color: tr.color || '',
        gender: tr.gender || 'male',
        par: safeInt(tr.par) || pars.reduce((a, b) => a + b, 0),
        slopeRating: safeFloat(tr.slope_rating),
        courseRating: safeFloat(tr.course_rating),
        lengths,
      };
    });

    // Find the "primary" tee (longest men's tee, for distance estimation)
    const primaryTee =
      tees.find((t) => t.gender === 'male') || tees[0] || null;

    // Build per-hole data
    const holes: ImportedHole[] = [];
    let prevGreenCenter: [number, number] | null = null;

    for (let h = 1; h <= holesCount; h++) {
      const holeCoords = coordsByCourseHole.get(`${courseId}:${h}`) || [];

      // Find green center from coordinates
      const greenRow = holeCoords.find(
        (r) => r.type === 'green_center' || r.type === 'green',
      );
      let greenCenter: [number, number] | null = null;
      if (greenRow) {
        const lat = safeFloat(greenRow.latitude);
        const lng = safeFloat(greenRow.longitude);
        if (lat !== 0 && lng !== 0) {
          greenCenter = [lng, lat];
        }
      }

      // Find tee coordinates
      const teeRow = holeCoords.find((r) => r.type === 'tee');
      let teePos: [number, number] | null = null;
      if (teeRow) {
        const lat = safeFloat(teeRow.latitude);
        const lng = safeFloat(teeRow.longitude);
        if (lat !== 0 && lng !== 0) {
          teePos = [lng, lat];
        }
      }

      // Yardages per tee
      const yardages: Record<string, number> = {};
      const primaryYardage = primaryTee?.lengths[h - 1] || pars[h - 1] * 100;
      for (const tee of tees) {
        yardages[tee.name] = tee.lengths[h - 1] || 0;
      }

      // Estimate missing tee position from green center + yardage
      if (!teePos && greenCenter) {
        // Estimate: tee is behind previous green, roughly in the approach direction
        // If this is hole 1 or we lack prev green, default to south of green
        let teeBearing = 180; // default: tee is south
        if (prevGreenCenter) {
          // Approach: from prevGreen toward current green, so tee is near prevGreen
          teeBearing = bearing(
            greenCenter[0],
            greenCenter[1],
            prevGreenCenter[0],
            prevGreenCenter[1],
          );
        }
        teePos = offsetPosition(
          greenCenter[0],
          greenCenter[1],
          primaryYardage,
          teeBearing,
        );
      }

      // Estimate missing green center from tee position + yardage
      if (!greenCenter && teePos) {
        // Assume hole plays roughly north if no other info
        greenCenter = offsetPosition(
          teePos[0],
          teePos[1],
          primaryYardage,
          0,
        );
      }

      // Compute front/back of green
      let greenFront: [number, number] | null = null;
      let greenBack: [number, number] | null = null;
      if (greenCenter) {
        const fb = computeGreenFrontBack(greenCenter, teePos);
        greenFront = fb.front;
        greenBack = fb.back;
      }

      // Extract hazards for this hole
      const hazards: ImportedHole['hazards'] = [];
      for (const coord of holeCoords) {
        if (
          coord.type === 'hazard' ||
          coord.type === 'bunker' ||
          coord.type === 'water'
        ) {
          const lat = safeFloat(coord.latitude);
          const lng = safeFloat(coord.longitude);
          if (lat !== 0 && lng !== 0) {
            hazards.push({
              type:
                coord.type === 'water'
                  ? 'water'
                  : coord.type === 'bunker'
                    ? 'bunker'
                    : 'hazard',
              position: [lng, lat],
              description: coord.description || coord.type,
            });
          }
        }
      }

      holes.push({
        holeNumber: h,
        par: pars[h - 1],
        strokeIndex: strokeIndices[h - 1],
        yardages,
        greenCenter,
        greenFront,
        greenBack,
        tee: teePos,
        hazards,
      });

      // Track previous green for next hole's tee estimation
      if (greenCenter) {
        prevGreenCenter = greenCenter;
      }
    }

    const totalPar = pars.reduce((a, b) => a + b, 0);

    courses.push({
      id: courseId,
      clubId,
      clubName: club?.name || courseRow.name || 'Unknown Club',
      courseName: courseRow.name || 'Unknown Course',
      address: club?.address || '',
      city: club?.city || '',
      state: club?.state || '',
      country: club?.country || '',
      latitude: safeFloat(club?.latitude) || 0,
      longitude: safeFloat(club?.longitude) || 0,
      website: club?.website || '',
      phone: club?.phone || '',
      holesCount,
      totalPar,
      tees,
      holes,
    });
  }

  console.log(`[csv-importer] Imported ${courses.length} courses`);
  return courses;
}

/**
 * Import a single course by ID from CSV data.
 * Loads all files but filters to the requested course.
 */
export async function importSingleCourse(
  courseId: string,
  dataDir: string = 'data',
): Promise<ImportedCourse | null> {
  const all = await importFromCSV(dataDir);
  return all.find((c) => c.id === courseId) || null;
}
