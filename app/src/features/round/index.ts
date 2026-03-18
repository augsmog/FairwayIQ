/**
 * Round Feature — public API
 *
 * Round lifecycle management and context orchestration.
 */

// ── Types ──────────────────────────────────────────────

export type RoundStatus = 'not-started' | 'active' | 'paused' | 'completed';

export interface Round {
  id: string;
  profileId: string;
  courseId: string;
  status: RoundStatus;
  currentHole: number;
  startedAt: number | null;
  completedAt: number | null;
  // TODO: add elapsed time, GPS track, scoring reference
}

// ── Functions ──────────────────────────────────────────

/**
 * Begin a new round on the given course.
 * TODO: Initialize round state, start GPS tracking, trigger first context build
 */
export async function startRound(
  _profileId: string,
  _courseId: string,
): Promise<Round> {
  throw new Error('Not implemented');
}

/** TODO: Pause the active round (stop GPS tracking, preserve state) */
export async function pauseRound(_roundId: string): Promise<Round> {
  throw new Error('Not implemented');
}

/** TODO: Resume a paused round (restart GPS tracking) */
export async function resumeRound(_roundId: string): Promise<Round> {
  throw new Error('Not implemented');
}

/**
 * Finalize the round: stop tracking, compute final scores, persist.
 * TODO: Trigger final context flush, generate round summary
 */
export async function completeRound(_roundId: string): Promise<Round> {
  throw new Error('Not implemented');
}

/**
 * Auto-detect the current hole based on GPS position and course layout.
 * TODO: Find nearest tee box or green, advance hole when player moves
 */
export function detectCurrentHole(
  _playerLat: number,
  _playerLng: number,
  _courseHoles: unknown, // TODO: use HoleLayout[] from course feature
): number {
  throw new Error('Not implemented');
}

/**
 * Run one iteration of the context rebuild loop.
 * Assembles a fresh context snapshot from all feature outputs:
 *   GPS position -> distances -> lie -> weather -> club rec
 * and writes it to the shared context store.
 *
 * TODO: Implement the full orchestration pipeline
 */
export async function rebuildContext(_roundId: string): Promise<void> {
  throw new Error('Not implemented');
}
