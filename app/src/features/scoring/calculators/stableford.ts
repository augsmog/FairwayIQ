/**
 * Stableford Calculator — points per hole based on score vs. par.
 * Pure function: (scores, players, pars) => GameResult
 *
 * Standard Stableford scoring:
 *   Double eagle+: 5 points
 *   Eagle: 4 points
 *   Birdie: 3 points
 *   Par: 2 points
 *   Bogey: 1 point
 *   Double bogey+: 0 points
 */

import type { HoleScore, GameResult, GamePlayer, PlayerStanding, HoleDetail } from '@shared-types/scoring';

export function calculateStableford(
  scores: Record<string, HoleScore[]>,
  players: GamePlayer[],
  holePars: number[],
): GameResult {
  const standings: PlayerStanding[] = players
    .map((player) => {
      const playerScores = scores[player.player_id] ?? [];
      let totalPoints = 0;

      for (let i = 0; i < playerScores.length; i++) {
        totalPoints += stablefordPoints(playerScores[i].strokes, holePars[i] ?? 4);
      }

      return {
        player_id: player.player_id,
        name: player.name,
        score: totalPoints,
        label: `${totalPoints} pts`,
        rank: 0,
      };
    })
    .sort((a, b) => b.score - a.score); // Higher points = better

  let currentRank = 1;
  for (let i = 0; i < standings.length; i++) {
    if (i > 0 && standings[i].score < standings[i - 1].score) {
      currentRank = i + 1;
    }
    standings[i].rank = currentRank;
  }

  const holeDetails: HoleDetail[] = [];
  const holesPlayed = Math.max(...Object.values(scores).map((s) => s.length), 0);

  for (let h = 1; h <= holesPlayed; h++) {
    const par = holePars[h - 1] ?? 4;
    const points: Record<string, number> = {};

    for (const player of players) {
      const hs = scores[player.player_id]?.[h - 1];
      if (hs) {
        points[player.name] = stablefordPoints(hs.strokes, par);
      }
    }

    holeDetails.push({
      hole_number: h,
      points,
    });
  }

  return {
    game_type: 'stableford',
    standings,
    hole_details: holeDetails,
  };
}

export function stablefordPoints(strokes: number, par: number): number {
  const diff = strokes - par;
  if (diff <= -3) return 5; // Double eagle or better
  if (diff === -2) return 4; // Eagle
  if (diff === -1) return 3; // Birdie
  if (diff === 0) return 2;  // Par
  if (diff === 1) return 1;  // Bogey
  return 0;                   // Double bogey or worse
}
