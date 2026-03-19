/**
 * Match Play Calculator — hole-by-hole head-to-head competition.
 * Lower score wins the hole. Track running status (e.g., "2 UP", "1 DOWN").
 * Match can end early when lead exceeds remaining holes ("dormie" / "closed out").
 *
 * Pure function: (scores, players, config) => GameResult
 */

import type {
  HoleScore,
  GameResult,
  GamePlayer,
  PlayerStanding,
  HoleDetail,
  Settlement,
  SettlementTransaction,
} from '@shared-types/scoring';

interface MatchPlayConfig {
  bet_unit: number;
  holes?: number; // default 18
}

export function calculateMatchPlay(
  scores: Record<string, HoleScore[]>,
  players: GamePlayer[],
  config: MatchPlayConfig = { bet_unit: 1 },
): GameResult {
  const totalHoles = config.holes ?? 18;

  // Match play is 2-player; use first two
  const p1 = players[0];
  const p2 = players[1];
  if (!p1 || !p2) {
    return { game_type: 'match_play', standings: [], hole_details: [] };
  }

  const p1Scores = scores[p1.player_id] ?? [];
  const p2Scores = scores[p2.player_id] ?? [];
  const holesPlayed = Math.min(p1Scores.length, p2Scores.length, totalHoles);

  let status = 0; // positive = p1 leads, negative = p2 leads
  let matchOver = false;
  let matchEndedAtHole = totalHoles;
  const holeDetails: HoleDetail[] = [];

  for (let h = 0; h < holesPlayed; h++) {
    if (matchOver) {
      holeDetails.push({ hole_number: h + 1, notes: 'Match over' });
      continue;
    }

    const s1 = p1Scores[h]?.strokes ?? 0;
    const s2 = p2Scores[h]?.strokes ?? 0;
    const holesRemaining = totalHoles - (h + 1);

    if (s1 > 0 && s2 > 0) {
      if (s1 < s2) status++;
      else if (s2 < s1) status--;
    }

    const statusLabel = formatStatus(status, p1.name, p2.name);

    // Check if match is closed out
    if (Math.abs(status) > holesRemaining && holesRemaining >= 0) {
      matchOver = true;
      matchEndedAtHole = h + 1;
      const winner = status > 0 ? p1.name : p2.name;
      const margin = Math.abs(status);
      holeDetails.push({
        hole_number: h + 1,
        winner: s1 < s2 ? p1.name : s2 < s1 ? p2.name : undefined,
        notes: `${winner} wins ${margin}&${holesRemaining} — match closed`,
      });
    } else {
      holeDetails.push({
        hole_number: h + 1,
        winner: s1 < s2 ? p1.name : s2 < s1 ? p2.name : undefined,
        notes: statusLabel,
      });
    }
  }

  // Build standings
  const p1Score = status >= 0 ? Math.abs(status) : 0;
  const p2Score = status <= 0 ? Math.abs(status) : 0;

  const standings: PlayerStanding[] = [
    {
      player_id: p1.player_id,
      name: p1.name,
      score: p1Score,
      label: status > 0 ? `${status} UP` : status < 0 ? `${Math.abs(status)} DN` : 'AS',
      rank: status > 0 ? 1 : status < 0 ? 2 : 1,
    },
    {
      player_id: p2.player_id,
      name: p2.name,
      score: p2Score,
      label: status < 0 ? `${Math.abs(status)} UP` : status > 0 ? `${status} DN` : 'AS',
      rank: status < 0 ? 1 : status > 0 ? 2 : 1,
    },
  ];

  // Settlement
  const settlement = calculateSettlement(status, p1, p2, config.bet_unit);

  return {
    game_type: 'match_play',
    standings,
    hole_details: holeDetails,
    settlement,
  };
}

function formatStatus(status: number, p1Name: string, p2Name: string): string {
  if (status === 0) return 'All Square';
  const leader = status > 0 ? p1Name : p2Name;
  return `${leader} ${Math.abs(status)} UP`;
}

function calculateSettlement(
  finalStatus: number,
  p1: GamePlayer,
  p2: GamePlayer,
  betUnit: number,
): Settlement {
  if (finalStatus === 0) return { transactions: [] };

  const amount = Math.abs(finalStatus) * betUnit;
  const winner = finalStatus > 0 ? p1 : p2;
  const loser = finalStatus > 0 ? p2 : p1;

  return {
    transactions: [
      {
        from_player: loser.name,
        to_player: winner.name,
        amount,
        game_type: 'match_play',
      },
    ],
  };
}
