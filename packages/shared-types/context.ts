/**
 * The Context Object — central data structure of FairwayIQ.
 * Assembled every 2 seconds from 7 layers during an active round.
 * Injected into every AI caddy conversation automatically.
 */

import type { Club, PlayerProfile } from './player';
import type { CourseHole, GreenInfo, Hazard } from './course';

// --- Layer 1: GPS ---

export interface PlayerPosition {
  lat: number;
  lon: number;
  accuracy_meters: number;
  timestamp: number;
}

// --- Layer 2: Course Data (from cached course package) ---

export interface SituationContext {
  hole: number;
  par: number;
  hole_distance_yards: number;
  distance_to_green: {
    front: number;
    center: number;
    back: number;
  };
  elevation_delta_feet: number;
  adjusted_distance: number;
  nearest_hazards: NearestHazard[];
}

export interface NearestHazard {
  type: HazardType;
  side: string;
  distance: number;
  description?: string;
}

export type HazardType = 'bunker' | 'water' | 'lateral_water' | 'ob' | 'trees';

// --- Layer 3: Lie Detection ---

export type LieType =
  | 'tee'
  | 'fairway'
  | 'rough'
  | 'deep_rough'
  | 'bunker'
  | 'green'
  | 'fringe'
  | 'penalty_area'
  | 'unknown';

export type LieSource = 'osm_polygon_intersection' | 'manual_override' | 'unknown';

export interface LieContext {
  lie: LieType;
  lie_source: LieSource;
  confidence: 'high' | 'medium' | 'low';
}

// --- Layer 4: Weather ---

export interface WeatherContext {
  wind_speed_mph: number;
  wind_direction: string;
  wind_relative_to_shot: WindRelative;
  temperature_f: number;
  precipitation_chance: number;
  fetched_at: string;
  is_stale: boolean;
}

export type WindRelative =
  | 'headwind'
  | 'tailwind'
  | 'crosswind_left'
  | 'crosswind_right'
  | 'quartering_head_left'
  | 'quartering_head_right'
  | 'quartering_tail_left'
  | 'quartering_tail_right'
  | 'calm';

// --- Layer 5: Player Profile (from on-device storage) ---
// Reuses PlayerProfile and Club from player.ts

// --- Layer 6: Club Recommendation ---

export interface ClubRecommendation {
  recommended_club: string;
  recommended_club_carry: number;
  effective_carry_from_lie: number;
  reasoning: string;
  alternatives: ClubAlternative[];
}

export interface ClubAlternative {
  club: string;
  carry: number;
  effective_carry: number;
  rationale: string;
}

// --- Layer 7: Green Info ---

export interface GreenContext {
  general_slope: string;
  slope_severity: 'mild' | 'moderate' | 'severe';
  notes: string;
  best_miss: string;
  worst_miss: string;
}

// --- The Full Context Object ---

export interface FairwayContext {
  player: {
    position: PlayerPosition;
    handicap: number;
    dominant_hand: 'left' | 'right';
    name: string;
  };
  situation: SituationContext;
  lie: LieContext;
  conditions: WeatherContext;
  green: GreenContext;
  bag: ClubRecommendation;
  scoring?: ScoringContext;
}

export interface ScoringContext {
  current_score_relative_to_par: number;
  holes_completed: number;
  active_games: ActiveGameContext[];
}

export interface ActiveGameContext {
  game_type: string;
  status_summary: string;
}
