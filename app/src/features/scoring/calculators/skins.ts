/**
 * Skins Calculator — win the hole outright to claim the skin.
 * Supports both regular skins and skins with carryover.
 * Pure function: (scores, players, config) => GameResult
 */

import type { HoleScore, GameResult, GamePlayer, PlayerStanding, HoleDetail, Settlement, SettlementTransaction } from '@shared-types/scoring';

interface SkinsConfig {
  carryover: boolean;
  bet_unit: number;
}

export function calculateSkins(
  scores: Record<string, HoleScore[]>,
  players: GamePlayer[],
  config: SkinsConfig = { carryover: true, bet_unit: 1 },
): GameResult {
  const skinsWon: Record<string, number> = {};
  for (const p of players) {
    skinsWon[p.player_id] = 0;
  }

  const holeDetails: HoleDetail[] = [];
  const holesPlayed = Math.max(...Object.values(scores).map((s) => s.length), 0);
  let carryoverSkins = 0;

  for (let h = 1; h <= holesPlayed; h++) {
    const holeScores: Array<{ player: GamePlayer; strokes: number }> = [];

    for (const player of players) {
      const hs = scores[player.player_id]?.[h - 1];
      if (hs && hs.strokes > 0) {
        holeScores.push({ player, strokes: hs.strokes });
      }
    }

    if (holeScores.length === 0) {
      holeDetails.push({ hole_number: h, notes: 'No scores' });
      continue;
    }

    const minStrokes = Math.min(...holeScores.map((s) => s.strokes));
    const winners = holeScores.filter((s) => s.strokes === minStrokes);

    const skinsAtStake = 1 + (config.carryover ? carryoverSkins : 0);

    if (winners.length === 1) {
      // Outright winner — claim the skin(s)
      skinsWon[winners[0].player.player_id] += skinsAtStake;
      carryoverSkins = 0;

      holeDetails.push({
        hole_number: h,
        winner: winners[0].player.name,
        notes: skinsAtStake > 1 ? `Won ${skinsAtStake} skins (${skinsAtStake - 1} carried over)` : 'Won 1 skin',
      });
    } else {
      // Tied — skin carries over (or is lost in non-carryover mode)
      if (config.carryover) {
        carryoverSkins += 1;
        holeDetails.push({
          hole_number: h,
          notes: `Tied — ${carryoverSkins} skin(s) carry over`,
        });
      } else {
        holeDetails.push({
          hole_number: h,
          notes: 'Tied — no skin awarded',
        });
      }
    }
  }

  // Build standings
  const standings: PlayerStanding[] = players
    .map((player) => ({
      player_id: player.player_id,
      name: player.name,
      score: skinsWon[player.player_id],
      label: `${skinsWon[player.player_id]} skins`,
      rank: 0,
    }))
    .sort((a, b) => b.score - a.score);

  let currentRank = 1;
  for (let i = 0; i < standings.length; i++) {
    if (i > 0 && standings[i].score < standings[i - 1].score) {
      currentRank = i + 1;
    }
    standings[i].rank = currentRank;
  }

  // Calculate settlement
  const settlement = calculateSettlement(skinsWon, players, config.bet_unit);

  return {
    game_type: config.carryover ? 'skins_carryover' : 'skins',
    standings,
    hole_details: holeDetails,
    settlement,
  };
}

function calculateSettlement(
  skinsWon: Record<string, number>,
  players: GamePlayer[],
  betUnit: number,
): Settlement {
  const totalSkins = Object.values(skinsWon).reduce((sum, s) => sum + s, 0);
  if (totalSkins === 0) return { transactions: [] };

  const avgSkins = totalSkins / players.length;
  const transactions: SettlementTransaction[] = [];

  // Players below average pay those above average
  const losers = players.filter((p) => skinsWon[p.player_id] < avgSkins);
  const winners = players.filter((p) => skinsWon[p.player_id] > avgSkins);

  for (const loser of losers) {
    const deficit = avgSkins - skinsWon[loser.player_id];
    for (const winner of winners) {
      const surplus = skinsWon[winner.player_id] - avgSkins;
      const totalWinnerSurplus = winners.reduce((s, w) => s + (skinsWon[w.player_id] - avgSkins), 0);
      const share = totalWinnerSurplus > 0 ? surplus / totalWinnerSurplus : 0;
      const amount = Math.round(deficit * share * betUnit * 100) / 100;

      if (amount > 0) {
        transactions.push({
          from_player: loser.name,
          to_player: winner.name,
          amount,
          game_type: 'skins',
        });
      }
    }
  }

  return { transactions };
}
