/**
 * Round Store — manages the active round lifecycle and scorecard state.
 * Persisted to SQLite. Works fully offline.
 */

import { create } from 'zustand';
import type { HoleScore, FairwayHit, RoundStatus } from '../../../packages/shared-types/scoring';
import { createRound, updateRoundStatus, saveHoleScore } from '../db/rounds-db';

interface RoundState {
  roundId: string | null;
  courseId: string | null;
  status: RoundStatus;
  currentHole: number;
  scores: HoleScore[];
  holePars: number[];

  // Lifecycle
  startRound: (courseId: string, playerId: string, teeName: string, pars: number[]) => Promise<void>;
  pauseRound: () => void;
  resumeRound: () => void;
  completeRound: () => Promise<void>;

  // Hole navigation
  setCurrentHole: (hole: number) => void;
  nextHole: () => void;
  prevHole: () => void;

  // Scoring
  setStrokes: (hole: number, strokes: number) => void;
  setPutts: (hole: number, putts: number) => void;
  setFairwayHit: (hole: number, hit: FairwayHit) => void;

  // Computed
  getTotalStrokes: () => number;
  getFront9Total: () => number;
  getBack9Total: () => number;
  getScoreRelativeToPar: () => number;
}

function emptyScore(hole: number): HoleScore {
  return { hole_number: hole, strokes: 0, putts: 0, fairway_hit: 'na', gir: false, penalties: 0 };
}

export const useRoundStore = create<RoundState>((set, get) => ({
  roundId: null,
  courseId: null,
  status: 'not_started',
  currentHole: 1,
  scores: Array.from({ length: 18 }, (_, i) => emptyScore(i + 1)),
  holePars: [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],

  startRound: async (courseId, playerId, teeName, pars) => {
    try {
      const roundId = await createRound(courseId, playerId, teeName);
      set({
        roundId,
        courseId,
        status: 'in_progress',
        currentHole: 1,
        scores: Array.from({ length: 18 }, (_, i) => emptyScore(i + 1)),
        holePars: pars.length === 18 ? pars : [4, 5, 3, 4, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5],
      });
    } catch (error) {
      // Fallback: start without DB persistence
      console.error('Failed to create round in DB:', error);
      set({
        roundId: `local_${Date.now()}`,
        courseId,
        status: 'in_progress',
        currentHole: 1,
        scores: Array.from({ length: 18 }, (_, i) => emptyScore(i + 1)),
        holePars: pars.length === 18 ? pars : [4, 5, 3, 4, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5],
      });
    }
  },

  pauseRound: () => {
    const { roundId } = get();
    set({ status: 'paused' });
    if (roundId) updateRoundStatus(roundId, 'paused').catch(console.error);
  },

  resumeRound: () => {
    const { roundId } = get();
    set({ status: 'in_progress' });
    if (roundId) updateRoundStatus(roundId, 'in_progress').catch(console.error);
  },

  completeRound: async () => {
    const { roundId } = get();
    set({ status: 'completed' });
    if (roundId) {
      await updateRoundStatus(roundId, 'completed').catch(console.error);
    }
  },

  setCurrentHole: (hole) => set({ currentHole: Math.max(1, Math.min(18, hole)) }),
  nextHole: () => set((s) => ({ currentHole: Math.min(18, s.currentHole + 1) })),
  prevHole: () => set((s) => ({ currentHole: Math.max(1, s.currentHole - 1) })),

  setStrokes: (hole, strokes) => {
    set((state) => {
      const scores = [...state.scores];
      const idx = hole - 1;
      const par = state.holePars[idx] ?? 4;
      const gir = strokes > 0 && (strokes - scores[idx].putts) <= (par - 2);
      scores[idx] = { ...scores[idx], strokes: Math.max(0, strokes), gir };
      return { scores };
    });
    // Persist async
    const { roundId, scores } = get();
    if (roundId) {
      saveHoleScore(roundId, scores[hole - 1]).catch(console.error);
    }
  },

  setPutts: (hole, putts) => {
    set((state) => {
      const scores = [...state.scores];
      const idx = hole - 1;
      const par = state.holePars[idx] ?? 4;
      const gir = scores[idx].strokes > 0 && (scores[idx].strokes - putts) <= (par - 2);
      scores[idx] = { ...scores[idx], putts: Math.max(0, putts), gir };
      return { scores };
    });
    const { roundId, scores } = get();
    if (roundId) {
      saveHoleScore(roundId, scores[hole - 1]).catch(console.error);
    }
  },

  setFairwayHit: (hole, hit) => {
    set((state) => {
      const scores = [...state.scores];
      scores[hole - 1] = { ...scores[hole - 1], fairway_hit: hit };
      return { scores };
    });
    const { roundId, scores } = get();
    if (roundId) {
      saveHoleScore(roundId, scores[hole - 1]).catch(console.error);
    }
  },

  getTotalStrokes: () => get().scores.reduce((sum, s) => sum + s.strokes, 0),

  getFront9Total: () =>
    get()
      .scores.slice(0, 9)
      .reduce((sum, s) => sum + s.strokes, 0),

  getBack9Total: () =>
    get()
      .scores.slice(9)
      .reduce((sum, s) => sum + s.strokes, 0),

  getScoreRelativeToPar: () => {
    const { scores, holePars } = get();
    let total = 0;
    for (let i = 0; i < 18; i++) {
      if (scores[i].strokes > 0) {
        total += scores[i].strokes - (holePars[i] ?? 4);
      }
    }
    return total;
  },
}));
