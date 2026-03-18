/**
 * Stroke Play Calculator — lowest total strokes wins.
 * Pure function: (scores, players) => GameResult
 */

import type { HoleScore, GameResult, GamePlayer, PlayerStanding, HoleDetail } from '@shared-types/scoring';

export function calculateStrokePlay(
  scores: Record<string, HoleScore[]>,
  players: GamePlayer[],
): GameResult {
  const standings: PlayerStanding[] = players
    .map((player) => {
      const playerScores = scores[player.player_id] ?? [];
      const totalStrokes = playerScores.reduce((sum, s) => sum + s.strokes, 0);
      return {
        player_id: player.player_id,
        name: player.name,
        score: totalStrokes,
        label: `${totalStrokes}`,
        rank: 0,
      };
    })
    .sort((a, b) => a.score - b.score);

  // Assign ranks (handle ties)
  let currentRank = 1;
  for (let i = 0; i < standings.length; i++) {
    if (i > 0 && standings[i].score > standings[i - 1].score) {
      currentRank = i + 1;
    }
    standings[i].rank = currentRank;
  }

  const holeDetails: HoleDetail[] = [];
  const holesPlayed = Math.max(...Object.values(scores).map((s) => s.length), 0);

  for (let h = 1; h <= holesPlayed; h++) {
    const holeScores = players.map((p) => ({
      player: p.name,
      strokes: scores[p.player_id]?.[h - 1]?.strokes ?? 0,
    }));
    const minStrokes = Math.min(...holeScores.map((s) => s.strokes).filter((s) => s > 0));
    const winners = holeScores.filter((s) => s.strokes === minStrokes);

    holeDetails.push({
      hole_number: h,
      winner: winners.length === 1 ? winners[0].player : undefined,
      notes: winners.length > 1 ? 'Tied' : undefined,
    });
  }

  return {
    game_type: 'stroke_play',
    standings,
    hole_details: holeDetails,
  };
}
