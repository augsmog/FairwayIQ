/**
 * Player profile and bag configuration types.
 * PRD Section 6.
 */

export interface PlayerProfile {
  id: string;
  name: string;
  handicap: number;
  dominant_hand: 'left' | 'right';
  preferences: PlayerPreferences;
  clubs: Club[];
  created_at: string;
  updated_at: string;
}

export interface PlayerPreferences {
  distance_unit: 'yards' | 'meters';
  default_pin_position: 'front' | 'center' | 'back';
}

export interface Club {
  id: string;
  name: string;
  type: ClubType;
  carry_distance: number;
  total_distance: number;
  shot_shape: ShotShape;
  trajectory: Trajectory;
  dispersion: Dispersion;
  sort_order: number;
}

export type ClubType = 'driver' | 'wood' | 'hybrid' | 'iron' | 'wedge' | 'putter';
export type ShotShape = 'draw' | 'fade' | 'straight';
export type Trajectory = 'low' | 'mid' | 'high';
export type Dispersion = 'tight' | 'average' | 'wide';

/**
 * Quick-start bag templates by handicap range (PRD 6.2).
 */
export interface BagTemplate {
  name: string;
  handicap_range: [number, number];
  clubs: Omit<Club, 'id'>[];
}
