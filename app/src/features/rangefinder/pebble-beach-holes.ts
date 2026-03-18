/**
 * Curated hole data for Pebble Beach Golf Links.
 *
 * Coordinates derived from satellite imagery analysis.
 * Pebble Beach layout: Holes 1-3 head east along the ridgeline,
 * Holes 4-10 run along the oceanfront cliffs (the iconic stretch),
 * Holes 11-18 return inland and back along the coast to the clubhouse.
 *
 * All coordinates are [longitude, latitude] (MapLibre/GeoJSON convention).
 */

import type { MapHoleData } from './course-map';

export const PEBBLE_BEACH_HOLES: MapHoleData[] = [
  {
    // Hole 1: Par 4, 380 yards. Plays east-southeast from clubhouse.
    // Slight dogleg right. Bunkers guard right side of green.
    holeNumber: 1, par: 4,
    tee: [-121.9520, 36.5694],
    green: { center: [-121.9483, 36.5685], front: [-121.9485, 36.5685], back: [-121.9481, 36.5685] },
    hazards: [
      { type: 'bunker', position: [-121.9484, 36.5688], label: 'Bunker R' },
      { type: 'bunker', position: [-121.9487, 36.5683], label: 'Bunker L' },
    ],
  },
  {
    // Hole 2: Par 5, 502 yards. Plays east, downhill to green near coast.
    holeNumber: 2, par: 5,
    tee: [-121.9479, 36.5690],
    green: { center: [-121.9425, 36.5679], front: [-121.9427, 36.5679], back: [-121.9423, 36.5679] },
    hazards: [
      { type: 'bunker', position: [-121.9428, 36.5681], label: 'Greenside' },
    ],
  },
  {
    // Hole 3: Par 3, 170 yards. Plays southeast toward coast.
    holeNumber: 3, par: 3,
    tee: [-121.9421, 36.5685],
    green: { center: [-121.9409, 36.5677], front: [-121.9411, 36.5678], back: [-121.9407, 36.5676] },
    hazards: [
      { type: 'bunker', position: [-121.9408, 36.5679], label: 'Bunker R' },
    ],
  },
  {
    // Hole 4: Par 4, 327 yards. Plays south along the cliffs. Short par 4.
    holeNumber: 4, par: 4,
    tee: [-121.9413, 36.5678],
    green: { center: [-121.9418, 36.5659], front: [-121.9418, 36.5661], back: [-121.9418, 36.5657] },
    hazards: [
      { type: 'water', position: [-121.9425, 36.5655], label: 'Ocean' },
      { type: 'bunker', position: [-121.9416, 36.5661], label: 'Bunker L' },
    ],
  },
  {
    // Hole 5: Par 3, 188 yards. Plays southwest, ocean on left.
    holeNumber: 5, par: 3,
    tee: [-121.9413, 36.5654],
    green: { center: [-121.9427, 36.5643], front: [-121.9425, 36.5645], back: [-121.9429, 36.5641] },
    hazards: [
      { type: 'water', position: [-121.9432, 36.5639], label: 'Ocean' },
    ],
  },
  {
    // Hole 6: Par 5, 523 yards. Plays south-southwest along cliffs.
    // Dramatic elevated tee with ocean views.
    holeNumber: 6, par: 5,
    tee: [-121.9423, 36.5647],
    green: { center: [-121.9451, 36.5615], front: [-121.9449, 36.5617], back: [-121.9453, 36.5613] },
    hazards: [
      { type: 'water', position: [-121.9458, 36.5610], label: 'Cliffs' },
      { type: 'bunker', position: [-121.9449, 36.5618], label: 'Greenside' },
    ],
  },
  {
    // Hole 7: Par 3, 106 yards. The famous tiny par 3 on the rocky point.
    // Plays west-northwest, green perched on cliff edge.
    holeNumber: 7, par: 3,
    tee: [-121.9454, 36.5614],
    green: { center: [-121.9464, 36.5618], front: [-121.9462, 36.5617], back: [-121.9466, 36.5619] },
    hazards: [
      { type: 'water', position: [-121.9470, 36.5620], label: 'Ocean' },
      { type: 'bunker', position: [-121.9462, 36.5620], label: 'Bunker' },
    ],
  },
  {
    // Hole 8: Par 4, 428 yards. Plays northwest along cliff edge.
    // One of the most spectacular holes in golf.
    holeNumber: 8, par: 4,
    tee: [-121.9464, 36.5622],
    green: { center: [-121.9487, 36.5645], front: [-121.9485, 36.5643], back: [-121.9489, 36.5647] },
    hazards: [
      { type: 'water', position: [-121.9492, 36.5650], label: 'Cliffs' },
      { type: 'bunker', position: [-121.9485, 36.5647], label: 'Greenside R' },
    ],
  },
  {
    // Hole 9: Par 4, 505 yards. Plays north-northwest, uphill finish.
    holeNumber: 9, par: 4,
    tee: [-121.9488, 36.5649],
    green: { center: [-121.9500, 36.5673], front: [-121.9499, 36.5671], back: [-121.9501, 36.5675] },
    hazards: [
      { type: 'bunker', position: [-121.9503, 36.5674], label: 'Bunker R' },
    ],
  },
  {
    // Hole 10: Par 4, 446 yards. Plays south from high point back toward ocean.
    holeNumber: 10, par: 4,
    tee: [-121.9498, 36.5677],
    green: { center: [-121.9487, 36.5655], front: [-121.9488, 36.5657], back: [-121.9486, 36.5653] },
    hazards: [
      { type: 'bunker', position: [-121.9489, 36.5653], label: 'Greenside' },
    ],
  },
  {
    // Hole 11: Par 4, 390 yards. Plays south-southeast.
    holeNumber: 11, par: 4,
    tee: [-121.9483, 36.5651],
    green: { center: [-121.9473, 36.5632], front: [-121.9474, 36.5634], back: [-121.9472, 36.5630] },
    hazards: [
      { type: 'bunker', position: [-121.9470, 36.5632], label: 'Bunker L' },
    ],
  },
  {
    // Hole 12: Par 3, 202 yards. Plays south.
    holeNumber: 12, par: 3,
    tee: [-121.9470, 36.5635],
    green: { center: [-121.9467, 36.5620], front: [-121.9467, 36.5622], back: [-121.9467, 36.5618] },
    hazards: [
      { type: 'bunker', position: [-121.9464, 36.5620], label: 'Bunker L' },
    ],
  },
  {
    // Hole 13: Par 4, 445 yards. Plays southeast.
    holeNumber: 13, par: 4,
    tee: [-121.9470, 36.5618],
    green: { center: [-121.9450, 36.5602], front: [-121.9451, 36.5604], back: [-121.9449, 36.5600] },
    hazards: [
      { type: 'bunker', position: [-121.9448, 36.5604], label: 'Greenside' },
    ],
  },
  {
    // Hole 14: Par 5, 580 yards. Plays east-southeast, long par 5.
    holeNumber: 14, par: 5,
    tee: [-121.9453, 36.5599],
    green: { center: [-121.9400, 36.5587], front: [-121.9402, 36.5587], back: [-121.9398, 36.5587] },
    hazards: [
      { type: 'bunker', position: [-121.9401, 36.5589], label: 'Greenside R' },
    ],
  },
  {
    // Hole 15: Par 4, 397 yards. Plays southwest inland.
    holeNumber: 15, par: 4,
    tee: [-121.9405, 36.5618],
    green: { center: [-121.9420, 36.5602], front: [-121.9419, 36.5604], back: [-121.9421, 36.5600] },
    hazards: [
      { type: 'bunker', position: [-121.9422, 36.5601], label: 'Bunker R' },
    ],
  },
  {
    // Hole 16: Par 3, 178 yards. Plays southwest.
    holeNumber: 16, par: 3,
    tee: [-121.9420, 36.5603],
    green: { center: [-121.9432, 36.5594], front: [-121.9431, 36.5596], back: [-121.9433, 36.5592] },
    hazards: [
      { type: 'bunker', position: [-121.9434, 36.5593], label: 'Bunker' },
    ],
  },
  {
    // Hole 17: Par 4, 178 yards. Plays northwest along Stillwater Cove.
    holeNumber: 17, par: 4,
    tee: [-121.9437, 36.5622],
    green: { center: [-121.9449, 36.5639], front: [-121.9448, 36.5637], back: [-121.9450, 36.5641] },
    hazards: [
      { type: 'water', position: [-121.9455, 36.5637], label: 'Ocean' },
      { type: 'bunker', position: [-121.9447, 36.5641], label: 'Bunker R' },
    ],
  },
  {
    // Hole 18: Par 5, 543 yards. The iconic finishing hole.
    // Plays north-northwest along Carmel Bay back to clubhouse.
    // Ocean all along the left side. Green near the Lodge.
    holeNumber: 18, par: 5,
    tee: [-121.9450, 36.5642],
    green: { center: [-121.9490, 36.5688], front: [-121.9489, 36.5686], back: [-121.9491, 36.5690] },
    hazards: [
      { type: 'water', position: [-121.9498, 36.5670], label: 'Ocean L' },
      { type: 'bunker', position: [-121.9488, 36.5689], label: 'Greenside R' },
    ],
  },
];
