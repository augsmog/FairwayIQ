/**
 * Scoring Feature — public API
 *
 * Scorecard entry and game calculators (ScoreSnap port).
 */

// ── Types ──────────────────────────────────────────────

export type GameFormat = 'stroke-play' | 'stableford' | 'skins' | 'match-play';

export interface HoleScore {
  holeNumber: number;
  strokes: number;
  putts?: number;
  fairwayHit?: boolean;
  greenInRegulation?: boolean;
  // TODO: add penalty strokes, sand saves, etc.
}

export interface Scorecard {
  id: string;
  roundId: string;
  profileId: string;
  courseId: string;
  holes: HoleScore[];
  format: GameFormat;
  createdAt: number;
  // TODO: add tee box, handicap strokes, contest reference
}

// ── Functions ──────────────────────────────────────────

/** TODO: Initialize a blank scorecard for a new round */
export async function createScorecard(
  _roundId: string,
  _profileId: string,
  _courseId: string,
  _format: GameFormat,
): Promise<Scorecard> {
  throw new Error('Not implemented');
}

/** TODO: Record or update the score for a single hole */
export async function recordHoleScore(
  _scorecardId: string,
  _score: HoleScore,
): Promise<Scorecard> {
  throw new Error('Not implemented');
}

/** TODO: Compute stroke play totals (gross, net, front/back/total) */
export function calculateStrokePlay(
  _scorecard: Scorecard,
  _coursePars: number[],
): { gross: number; net: number; front: number; back: number } {
  throw new Error('Not implemented');
}

/** TODO: Compute Stableford points per hole and total */
export function calculateStableford(
  _scorecard: Scorecard,
  _coursePars: number[],
  _handicapStrokes: number[],
): { points: number[]; total: number } {
  throw new Error('Not implemented');
}

/** TODO: Compute skins results across players */
export function calculateSkins(
  _scorecards: Scorecard[],
  _coursePars: number[],
): { holeWinners: Array<{ hole: number; winner: string | null }> } {
  throw new Error('Not implemented');
}
