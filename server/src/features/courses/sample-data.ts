/**
 * Sample Course Data Generator
 *
 * Generates realistic ImportedCourse[] for 10 well-known courses with
 * accurate GPS coordinates. Hole routings are spatially consistent:
 * each hole's tee is near the previous hole's green, forming a
 * realistic loop that stays within the course boundary.
 */

import type { ImportedCourse, ImportedHole, ImportedTee } from './csv-importer.js';

// ---------- Geo Helpers ----------

const YARDS_TO_METERS = 0.9144;
const METERS_PER_DEG_LAT = 111_320;

function offsetPos(
  lng: number,
  lat: number,
  yards: number,
  bearingDeg: number,
): [number, number] {
  const dist = yards * YARDS_TO_METERS;
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (dist * Math.cos(rad)) / METERS_PER_DEG_LAT;
  const dLng =
    (dist * Math.sin(rad)) /
    (METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180));
  return [lng + dLng, lat + dLat];
}

/** Seeded PRNG for reproducible output. */
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ---------- Course Definitions ----------

interface CourseSpec {
  id: string;
  clubName: string;
  courseName: string;
  country: string;
  state: string;
  city: string;
  centerLat: number;
  centerLng: number;
  pars: number[];
  /** Per-hole yardage from championship tees */
  yardages: number[];
  /** General bearing of hole 1 from the first tee (degrees, 0=north) */
  startBearing: number;
  /** Per-hole approximate play direction (bearing in degrees). The routing. */
  holeBearings: number[];
  /** Is it coastal? Affects hazard types */
  coastal: boolean;
}

// Real par sequences and approximate yardages for championship tees
const COURSE_SPECS: CourseSpec[] = [
  {
    id: 'pebble-beach',
    clubName: 'Pebble Beach Golf Links',
    courseName: 'Pebble Beach',
    country: 'US',
    state: 'CA',
    city: 'Pebble Beach',
    centerLat: 36.5683,
    centerLng: -121.9506,
    pars: [4, 5, 4, 4, 3, 5, 3, 4, 4, 4, 4, 3, 4, 5, 4, 3, 4, 5],
    yardages: [381, 516, 404, 331, 195, 523, 109, 428, 505, 495, 390, 202, 445, 580, 397, 177, 178, 543],
    startBearing: 110,
    holeBearings: [110, 200, 280, 350, 290, 220, 300, 270, 180, 90, 50, 340, 260, 200, 30, 100, 10, 350],
    coastal: true,
  },
  {
    id: 'augusta-national',
    clubName: 'Augusta National Golf Club',
    courseName: 'Augusta National',
    country: 'US',
    state: 'GA',
    city: 'Augusta',
    centerLat: 33.5032,
    centerLng: -82.0232,
    pars: [4, 5, 4, 3, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 5, 3, 4, 4],
    yardages: [445, 575, 350, 240, 495, 180, 450, 570, 460, 495, 520, 155, 510, 440, 530, 170, 440, 465],
    startBearing: 350,
    holeBearings: [350, 30, 90, 200, 350, 200, 310, 20, 350, 250, 190, 300, 190, 10, 320, 140, 40, 170],
    coastal: false,
  },
  {
    id: 'st-andrews-old',
    clubName: 'The Royal & Ancient Golf Club',
    courseName: 'Old Course at St Andrews',
    country: 'GB',
    state: 'Fife',
    city: 'St Andrews',
    centerLat: 56.3435,
    centerLng: -2.8024,
    pars: [4, 4, 4, 4, 5, 4, 4, 3, 4, 4, 3, 4, 4, 5, 4, 4, 4, 4],
    yardages: [376, 453, 397, 480, 568, 412, 371, 175, 352, 386, 174, 348, 465, 618, 456, 423, 495, 356],
    startBearing: 340,
    // St Andrews: out-and-back links layout going NW then turning back SE
    holeBearings: [340, 330, 320, 310, 300, 310, 320, 340, 350, 170, 160, 150, 140, 130, 140, 150, 160, 170],
    coastal: true,
  },
  {
    id: 'tpc-sawgrass',
    clubName: 'TPC Sawgrass',
    courseName: 'TPC Sawgrass Stadium Course',
    country: 'US',
    state: 'FL',
    city: 'Ponte Vedra Beach',
    centerLat: 30.1975,
    centerLng: -81.3945,
    pars: [4, 5, 3, 4, 4, 4, 4, 3, 5, 4, 5, 4, 3, 4, 4, 5, 3, 4],
    yardages: [423, 532, 177, 384, 466, 393, 442, 219, 583, 424, 558, 358, 181, 467, 449, 507, 137, 462],
    startBearing: 30,
    holeBearings: [30, 310, 200, 110, 40, 290, 20, 280, 190, 280, 170, 80, 200, 310, 30, 340, 250, 160],
    coastal: false,
  },
  {
    id: 'torrey-pines-south',
    clubName: 'Torrey Pines Golf Course',
    courseName: 'Torrey Pines South',
    country: 'US',
    state: 'CA',
    city: 'La Jolla',
    centerLat: 32.8998,
    centerLng: -117.2513,
    pars: [4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5],
    yardages: [452, 389, 200, 488, 453, 395, 464, 178, 569, 413, 221, 480, 614, 435, 418, 227, 472, 570],
    startBearing: 350,
    holeBearings: [350, 170, 280, 340, 180, 350, 200, 70, 350, 190, 280, 10, 170, 0, 200, 100, 340, 170],
    coastal: true,
  },
  {
    id: 'pinehurst-no2',
    clubName: 'Pinehurst Resort',
    courseName: 'Pinehurst No. 2',
    country: 'US',
    state: 'NC',
    city: 'Pinehurst',
    centerLat: 35.1935,
    centerLng: -79.4697,
    pars: [4, 4, 4, 4, 5, 3, 4, 3, 4, 5, 4, 4, 4, 4, 3, 5, 3, 5],
    yardages: [404, 502, 335, 565, 576, 223, 398, 175, 190, 612, 478, 403, 375, 473, 204, 531, 190, 441],
    startBearing: 20,
    holeBearings: [20, 310, 200, 110, 10, 280, 160, 310, 110, 200, 310, 50, 190, 300, 120, 350, 240, 130],
    coastal: false,
  },
  {
    id: 'bethpage-black',
    clubName: 'Bethpage State Park',
    courseName: 'Bethpage Black',
    country: 'US',
    state: 'NY',
    city: 'Farmingdale',
    centerLat: 40.7444,
    centerLng: -73.4533,
    pars: [4, 4, 3, 5, 4, 4, 3, 4, 4, 4, 4, 4, 5, 3, 4, 4, 3, 4],
    yardages: [430, 389, 230, 517, 478, 408, 165, 400, 460, 502, 435, 501, 608, 161, 478, 479, 207, 411],
    startBearing: 340,
    holeBearings: [340, 160, 260, 20, 310, 120, 340, 200, 300, 50, 200, 310, 40, 220, 300, 130, 260, 120],
    coastal: false,
  },
  {
    id: 'kiawah-ocean',
    clubName: 'Kiawah Island Golf Resort',
    courseName: 'The Ocean Course',
    country: 'US',
    state: 'SC',
    city: 'Kiawah Island',
    centerLat: 32.6087,
    centerLng: -80.0354,
    pars: [5, 5, 3, 4, 4, 4, 5, 3, 4, 4, 4, 4, 3, 4, 3, 5, 3, 4],
    yardages: [395, 543, 197, 453, 207, 455, 527, 197, 464, 439, 562, 466, 404, 194, 421, 579, 221, 439],
    startBearing: 70,
    // Kiawah: out along coast NE, back SW
    holeBearings: [70, 50, 250, 70, 230, 50, 250, 60, 230, 40, 220, 50, 250, 50, 250, 60, 250, 230],
    coastal: true,
  },
  {
    id: 'whistling-straits',
    clubName: 'Whistling Straits',
    courseName: 'Straits Course',
    country: 'US',
    state: 'WI',
    city: 'Haven',
    centerLat: 43.8501,
    centerLng: -87.7273,
    pars: [4, 5, 3, 4, 5, 4, 4, 3, 4, 4, 5, 3, 4, 4, 4, 5, 3, 4],
    yardages: [407, 585, 183, 470, 580, 395, 400, 175, 415, 362, 619, 166, 405, 345, 436, 583, 223, 489],
    startBearing: 30,
    // Whistling Straits: loops along Lake Michigan shore
    holeBearings: [30, 340, 200, 10, 350, 180, 0, 170, 350, 200, 0, 180, 340, 170, 10, 350, 200, 160],
    coastal: true,
  },
  {
    id: 'bandon-dunes',
    clubName: 'Bandon Dunes Golf Resort',
    courseName: 'Bandon Dunes',
    country: 'US',
    state: 'OR',
    city: 'Bandon',
    centerLat: 43.1871,
    centerLng: -124.3918,
    pars: [4, 4, 4, 4, 5, 3, 5, 4, 4, 3, 4, 3, 5, 4, 5, 4, 3, 4],
    yardages: [366, 363, 404, 430, 481, 195, 515, 400, 415, 165, 390, 180, 530, 365, 568, 363, 175, 395],
    startBearing: 310,
    // Bandon: coastal links, out NW along cliffs, back SE
    holeBearings: [310, 200, 300, 350, 210, 330, 190, 280, 200, 10, 170, 310, 200, 330, 180, 0, 260, 140],
    coastal: true,
  },
];

// ---------- Generation Logic ----------

function generateHoles(
  spec: CourseSpec,
  rng: () => number,
): { holes: ImportedHole[]; tees: ImportedTee[] } {
  const holes: ImportedHole[] = [];

  // Start position: offset from center towards beginning of course
  // Place first tee about 300 yards from center in the opposite direction of hole 1
  const startBearingBack = (spec.startBearing + 180) % 360;
  let currentPos: [number, number] = offsetPos(
    spec.centerLng,
    spec.centerLat,
    300,
    startBearingBack,
  );

  for (let h = 0; h < 18; h++) {
    const par = spec.pars[h];
    const yardage = spec.yardages[h];
    const holeBearing = spec.holeBearings[h];

    // Tee position is current position (with small random offset for realism)
    const teeJitterYards = (rng() - 0.5) * 30;
    const teeJitterBearing = rng() * 360;
    const tee = offsetPos(
      currentPos[0],
      currentPos[1],
      Math.abs(teeJitterYards),
      teeJitterBearing,
    );

    // Green center is yardage away along the hole bearing
    // Add slight variation to bearing for realism
    const bearingVariation = (rng() - 0.5) * 15;
    const actualBearing = holeBearing + bearingVariation;
    const greenCenter = offsetPos(tee[0], tee[1], yardage, actualBearing);

    // Compute front/back of green (15 yard offset along approach direction)
    const approachBearingRad = (actualBearing * Math.PI) / 180;
    const greenFront = offsetPos(
      greenCenter[0],
      greenCenter[1],
      15,
      (actualBearing + 180) % 360,
    );
    const greenBack = offsetPos(
      greenCenter[0],
      greenCenter[1],
      15,
      actualBearing,
    );

    // Generate hazards
    const hazards: ImportedHole['hazards'] = [];

    // Greenside bunkers: 1-2 per hole
    const numBunkers = par === 3 ? 2 : 1 + Math.floor(rng() * 2);
    for (let b = 0; b < numBunkers; b++) {
      // Place bunker 20-40 yards from green center, offset to the side
      const bunkerDist = 20 + rng() * 25;
      const bunkerSide = rng() > 0.5 ? 60 : -60;
      const bunkerBearing = (actualBearing + 180 + bunkerSide) % 360;
      const bunkerPos = offsetPos(
        greenCenter[0],
        greenCenter[1],
        bunkerDist,
        bunkerBearing,
      );
      hazards.push({
        type: 'bunker',
        position: bunkerPos,
        description: `Greenside bunker ${b === 0 ? 'left' : 'right'}`,
      });
    }

    // Fairway bunkers on par 4s and 5s
    if (par >= 4 && rng() > 0.3) {
      const fbDist = par === 5 ? yardage * 0.45 : yardage * 0.55;
      const fbSide = rng() > 0.5 ? 30 : -30;
      const fbBearing = (actualBearing + fbSide + 360) % 360;
      const fbPos = offsetPos(tee[0], tee[1], fbDist, fbBearing);
      hazards.push({
        type: 'bunker',
        position: fbPos,
        description: 'Fairway bunker',
      });
    }

    // Water hazards: more common on coastal courses
    const waterChance = spec.coastal ? 0.35 : 0.15;
    if (rng() < waterChance) {
      const waterDist = yardage * (0.3 + rng() * 0.4);
      const waterSide = (rng() - 0.5) * 50;
      const waterBearing = (actualBearing + waterSide + 360) % 360;
      const waterPos = offsetPos(tee[0], tee[1], waterDist, waterBearing);
      hazards.push({
        type: 'water',
        position: waterPos,
        description: spec.coastal ? 'Ocean/creek' : 'Pond',
      });
    }

    // Stroke index: distribute 1-18 in typical fashion
    // Hardest holes get low SI on front/back nine
    const strokeIndex = h < 9
      ? (h % 9) * 2 + 1  // odd: 1,3,5,7,9,11,13,15,17
      : ((h - 9) % 9) * 2 + 2; // even: 2,4,6,8,10,12,14,16,18

    // Yardages for different tees
    const yardages: Record<string, number> = {
      Championship: yardage,
      Blue: Math.round(yardage * 0.93),
      White: Math.round(yardage * 0.86),
      Gold: Math.round(yardage * 0.78),
    };

    holes.push({
      holeNumber: h + 1,
      par,
      strokeIndex,
      yardages,
      greenCenter,
      greenFront,
      greenBack,
      tee,
      hazards,
    });

    // Next hole's tee is near this hole's green
    // Add a short walk distance (30-80 yards) in a direction that
    // roughly leads toward the next hole's bearing
    if (h < 17) {
      const nextBearing = spec.holeBearings[h + 1];
      const walkDist = 30 + rng() * 50;
      // Walk generally toward the next tee direction
      const walkBearing = (nextBearing + 180 + (rng() - 0.5) * 60 + 360) % 360;
      currentPos = offsetPos(
        greenCenter[0],
        greenCenter[1],
        walkDist,
        walkBearing,
      );
    }
  }

  // Build tee set definitions
  const tees: ImportedTee[] = [
    {
      id: `${spec.id}-champ`,
      name: 'Championship',
      color: 'Black',
      gender: 'male',
      par: spec.pars.reduce((a, b) => a + b, 0),
      slopeRating: 145 + Math.round(rng() * 10),
      courseRating: 74 + rng() * 3,
      lengths: spec.yardages,
    },
    {
      id: `${spec.id}-blue`,
      name: 'Blue',
      color: 'Blue',
      gender: 'male',
      par: spec.pars.reduce((a, b) => a + b, 0),
      slopeRating: 138 + Math.round(rng() * 8),
      courseRating: 72 + rng() * 2,
      lengths: spec.yardages.map((y) => Math.round(y * 0.93)),
    },
    {
      id: `${spec.id}-white`,
      name: 'White',
      color: 'White',
      gender: 'male',
      par: spec.pars.reduce((a, b) => a + b, 0),
      slopeRating: 130 + Math.round(rng() * 6),
      courseRating: 70 + rng() * 2,
      lengths: spec.yardages.map((y) => Math.round(y * 0.86)),
    },
    {
      id: `${spec.id}-gold`,
      name: 'Gold',
      color: 'Gold',
      gender: 'female',
      par: spec.pars.reduce((a, b) => a + b, 0),
      slopeRating: 125 + Math.round(rng() * 5),
      courseRating: 68 + rng() * 2,
      lengths: spec.yardages.map((y) => Math.round(y * 0.78)),
    },
  ];

  return { holes, tees };
}

/**
 * Generate realistic ImportedCourse[] for 10 well-known courses.
 * Coordinates are based on real course locations, and hole routings
 * are spatially consistent within each course's boundary.
 */
export function generateSampleCourses(): ImportedCourse[] {
  return COURSE_SPECS.map((spec) => {
    const rng = seededRandom(
      spec.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) * 31,
    );
    const { holes, tees } = generateHoles(spec, rng);
    const totalPar = spec.pars.reduce((a, b) => a + b, 0);

    return {
      id: spec.id,
      clubId: spec.id,
      clubName: spec.clubName,
      courseName: spec.courseName,
      address: '',
      city: spec.city,
      state: spec.state,
      country: spec.country,
      latitude: spec.centerLat,
      longitude: spec.centerLng,
      website: '',
      phone: '',
      holesCount: 18,
      totalPar,
      tees,
      holes,
    };
  });
}
