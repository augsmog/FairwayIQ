/**
 * Context Store — the central nervous system of FairwayIQ.
 *
 * Rebuilds the 7-layer context object every 2 seconds during an active round.
 * Every feature writes to this store, and the AI caddy reads from it.
 *
 * Layers:
 * 1. GPS — player position from device
 * 2. Course Data — from cached course package in SQLite
 * 3. Lie Detection — GPS intersected with OSM polygons
 * 4. Weather — cached forecast
 * 5. Player Profile — bag distances, handicap
 * 6. Club Recommendation — on-device engine output
 * 7. AI Chat — online only, conversational context
 */

import { create } from 'zustand';
import type {
  FairwayContext,
  PlayerPosition,
  SituationContext,
  LieContext,
  WeatherContext,
  GreenContext,
  ClubRecommendation,
  ScoringContext,
} from '@shared-types/context';

interface ContextState {
  /** The assembled context object, null when no round is active */
  context: FairwayContext | null;

  /** Whether the context rebuild loop is running */
  isActive: boolean;

  /** Timestamp of last context rebuild */
  lastRebuiltAt: number | null;

  // --- Layer setters (called by individual features) ---
  setPlayerPosition: (position: PlayerPosition) => void;
  setSituation: (situation: SituationContext) => void;
  setLie: (lie: LieContext) => void;
  setWeather: (weather: WeatherContext) => void;
  setGreen: (green: GreenContext) => void;
  setClubRecommendation: (rec: ClubRecommendation) => void;
  setScoring: (scoring: ScoringContext) => void;

  // --- Lifecycle ---
  startRound: (playerName: string, handicap: number, dominantHand: 'left' | 'right') => void;
  endRound: () => void;
}

export const useContextStore = create<ContextState>((set, get) => ({
  context: null,
  isActive: false,
  lastRebuiltAt: null,

  setPlayerPosition: (position) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: {
          ...state.context,
          player: { ...state.context.player, position },
        },
        lastRebuiltAt: Date.now(),
      };
    }),

  setSituation: (situation) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: { ...state.context, situation },
        lastRebuiltAt: Date.now(),
      };
    }),

  setLie: (lie) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: { ...state.context, lie },
        lastRebuiltAt: Date.now(),
      };
    }),

  setWeather: (weather) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: { ...state.context, conditions: weather },
        lastRebuiltAt: Date.now(),
      };
    }),

  setGreen: (green) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: { ...state.context, green },
        lastRebuiltAt: Date.now(),
      };
    }),

  setClubRecommendation: (rec) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: { ...state.context, bag: rec },
        lastRebuiltAt: Date.now(),
      };
    }),

  setScoring: (scoring) =>
    set((state) => {
      if (!state.context) return state;
      return {
        context: { ...state.context, scoring },
        lastRebuiltAt: Date.now(),
      };
    }),

  startRound: (playerName, handicap, dominantHand) =>
    set({
      isActive: true,
      lastRebuiltAt: Date.now(),
      context: {
        player: {
          name: playerName,
          handicap,
          dominant_hand: dominantHand,
          position: { lat: 0, lon: 0, accuracy_meters: 0, timestamp: 0 },
        },
        situation: {
          hole: 1,
          par: 4,
          hole_distance_yards: 0,
          distance_to_green: { front: 0, center: 0, back: 0 },
          elevation_delta_feet: 0,
          adjusted_distance: 0,
          nearest_hazards: [],
        },
        lie: {
          lie: 'unknown',
          lie_source: 'unknown',
          confidence: 'low',
        },
        conditions: {
          wind_speed_mph: 0,
          wind_direction: 'N',
          wind_relative_to_shot: 'calm',
          temperature_f: 72,
          precipitation_chance: 0,
          fetched_at: new Date().toISOString(),
          is_stale: true,
        },
        green: {
          general_slope: 'unknown',
          slope_severity: 'mild',
          notes: '',
          best_miss: '',
          worst_miss: '',
        },
        bag: {
          recommended_club: '',
          recommended_club_carry: 0,
          effective_carry_from_lie: 0,
          reasoning: '',
          alternatives: [],
        },
      },
    }),

  endRound: () =>
    set({
      context: null,
      isActive: false,
      lastRebuiltAt: null,
    }),
}));
