/**
 * Quick-start bag templates by handicap range (PRD Section 6.2).
 * Reduces onboarding to under 2 minutes.
 */

import type { BagTemplate, ClubType, ShotShape, Trajectory, Dispersion } from '@shared-types/player';

function club(
  name: string,
  type: ClubType,
  carry: number,
  total: number,
  shape: ShotShape,
  trajectory: Trajectory,
  dispersion: Dispersion,
  order: number,
) {
  return { name, type, carry_distance: carry, total_distance: total, shot_shape: shape, trajectory, dispersion, sort_order: order };
}

export const BAG_TEMPLATES: BagTemplate[] = [
  {
    name: 'Beginner',
    handicap_range: [25, 54],
    clubs: [
      club('Driver', 'driver', 180, 195, 'straight', 'mid', 'wide', 1),
      club('5-Wood', 'wood', 155, 170, 'straight', 'high', 'wide', 2),
      club('5-Hybrid', 'hybrid', 140, 155, 'straight', 'high', 'wide', 3),
      club('6-Iron', 'iron', 130, 142, 'straight', 'mid', 'wide', 4),
      club('7-Iron', 'iron', 120, 132, 'straight', 'mid', 'wide', 5),
      club('8-Iron', 'iron', 110, 120, 'straight', 'mid', 'wide', 6),
      club('9-Iron', 'iron', 100, 108, 'straight', 'mid', 'wide', 7),
      club('PW', 'wedge', 90, 96, 'straight', 'high', 'wide', 8),
      club('SW', 'wedge', 70, 74, 'straight', 'high', 'wide', 9),
      club('Putter', 'putter', 0, 0, 'straight', 'low', 'tight', 10),
    ],
  },
  {
    name: 'Intermediate',
    handicap_range: [15, 24],
    clubs: [
      club('Driver', 'driver', 210, 230, 'straight', 'mid', 'average', 1),
      club('3-Wood', 'wood', 190, 210, 'straight', 'mid', 'average', 2),
      club('5-Wood', 'wood', 175, 192, 'straight', 'high', 'average', 3),
      club('4-Hybrid', 'hybrid', 165, 180, 'fade', 'mid', 'average', 4),
      club('5-Iron', 'iron', 155, 170, 'straight', 'mid', 'average', 5),
      club('6-Iron', 'iron', 145, 158, 'straight', 'mid', 'average', 6),
      club('7-Iron', 'iron', 140, 150, 'straight', 'mid', 'average', 7),
      club('8-Iron', 'iron', 130, 138, 'straight', 'mid', 'average', 8),
      club('9-Iron', 'iron', 120, 127, 'straight', 'high', 'average', 9),
      club('PW', 'wedge', 110, 115, 'straight', 'high', 'average', 10),
      club('GW', 'wedge', 95, 100, 'straight', 'high', 'average', 11),
      club('SW', 'wedge', 80, 84, 'straight', 'high', 'average', 12),
      club('LW', 'wedge', 65, 68, 'straight', 'high', 'average', 13),
      club('Putter', 'putter', 0, 0, 'straight', 'low', 'tight', 14),
    ],
  },
  {
    name: 'Advanced',
    handicap_range: [5, 14],
    clubs: [
      club('Driver', 'driver', 240, 265, 'fade', 'mid', 'average', 1),
      club('3-Wood', 'wood', 215, 235, 'fade', 'mid', 'average', 2),
      club('5-Wood', 'wood', 200, 218, 'draw', 'high', 'average', 3),
      club('4-Iron', 'iron', 185, 200, 'fade', 'mid', 'tight', 4),
      club('5-Iron', 'iron', 175, 190, 'fade', 'mid', 'tight', 5),
      club('6-Iron', 'iron', 165, 178, 'fade', 'mid', 'tight', 6),
      club('7-Iron', 'iron', 155, 167, 'straight', 'mid', 'tight', 7),
      club('8-Iron', 'iron', 145, 155, 'straight', 'mid', 'tight', 8),
      club('9-Iron', 'iron', 135, 143, 'straight', 'high', 'tight', 9),
      club('PW', 'wedge', 125, 132, 'straight', 'high', 'tight', 10),
      club('GW', 'wedge', 110, 115, 'straight', 'high', 'tight', 11),
      club('SW', 'wedge', 95, 98, 'straight', 'high', 'tight', 12),
      club('LW', 'wedge', 78, 80, 'straight', 'high', 'average', 13),
      club('Putter', 'putter', 0, 0, 'straight', 'low', 'tight', 14),
    ],
  },
  {
    name: 'Scratch',
    handicap_range: [0, 4],
    clubs: [
      club('Driver', 'driver', 265, 290, 'fade', 'mid', 'tight', 1),
      club('3-Wood', 'wood', 240, 260, 'draw', 'mid', 'tight', 2),
      club('3-Iron', 'iron', 210, 225, 'fade', 'low', 'tight', 3),
      club('4-Iron', 'iron', 200, 215, 'fade', 'mid', 'tight', 4),
      club('5-Iron', 'iron', 190, 205, 'straight', 'mid', 'tight', 5),
      club('6-Iron', 'iron', 180, 193, 'straight', 'mid', 'tight', 6),
      club('7-Iron', 'iron', 170, 182, 'draw', 'mid', 'tight', 7),
      club('8-Iron', 'iron', 160, 170, 'straight', 'mid', 'tight', 8),
      club('9-Iron', 'iron', 148, 157, 'straight', 'high', 'tight', 9),
      club('PW', 'wedge', 137, 144, 'straight', 'high', 'tight', 10),
      club('GW', 'wedge', 120, 125, 'straight', 'high', 'tight', 11),
      club('SW', 'wedge', 105, 108, 'straight', 'high', 'tight', 12),
      club('LW', 'wedge', 85, 88, 'straight', 'high', 'tight', 13),
      club('Putter', 'putter', 0, 0, 'straight', 'low', 'tight', 14),
    ],
  },
];

/**
 * Find the best matching template for a given handicap.
 */
export function templateForHandicap(handicap: number): BagTemplate {
  const match = BAG_TEMPLATES.find(
    (t) => handicap >= t.handicap_range[0] && handicap <= t.handicap_range[1],
  );
  return match ?? BAG_TEMPLATES[0]; // Default to Beginner
}
