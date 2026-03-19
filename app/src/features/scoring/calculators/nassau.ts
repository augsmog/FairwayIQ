/**
 * Nassau Calculator — three separate match play bets:
 *   1. Front 9 (holes 1-9)
 *   2. Back 9 (holes 10-18)
 *   3. Overall (all 18)
 *
 * Each sub-match is scored like match play (hole-by-hole comparison).
 * Optional auto-press: when 2 down, a new side bet starts from that hole.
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

interface NassauConfig {
  bet_unit: number;
  auto_press?: boolean; // auto-press when 2 down
}

interface SubMatch {
  name: string;
  status: number; // positive = p1 leads
  startHole: number;
  endHole: number;
}

export function calculateNassau(
  scores: Record<string, HoleScore[]>,
  players: GamePlayer[],
  config: NassauConfig = { bet_unit: 1, auto_press: false },
): GameResult {
  const p1 = players[0];
  const p2 = players[1];
  if (!p1 || !p2) {
    return { game_type: 'nassau', standings: [], hole_details: [] };
  }

  const p1Scores = scores[p1.player_id] ?? [];
  const p2Scores = scores[p2.player_id] ?? [];
  const holesPlayed = Math.min(p1Scores.length, p2Scores.length, 18);

  // Core sub-matches
  const matches: SubMatch[] = [
    { name: 'Front 9', status: 0, startHole: 1, endHole: 9 },
    { name: 'Back 9', status: 0, startHole: 10, endHole: 18 },
    { name: 'Overall', status: 0, startHole: 1, endHole: 18 },
  ];

  // Presses (dynamic side bets)
  const presses: SubMatch[] = [];
  let pressCount = 0;

  const holeDetails: HoleDetail[] = [];

  for (let h = 0; h < holesPlayed; h++) {
    const holeNum = h + 1;
    const s1 = p1Scores[h]?.strokes ?? 0;
    const s2 = p2Scores[h]?.strokes ?? 0;

    // Update all active sub-matches that include this hole
    const delta = s1 < s2 ? 1 : s2 < s1 ? -1 : 0;

    for (const match of [...matches, ...presses]) {
      if (holeNum >= match.startHole && holeNum <= match.endHole) {
        match.status += delta;
      }
    }

    // Auto-press check: if any sub-match reaches -2 (p1 is 2 down)
    if (config.auto_press) {
      for (const match of [...matches, ...presses]) {
        if (
          holeNum >= match.startHole &&
          holeNum <= match.endHole &&
          Math.abs(match.status) === 2 &&
          holeNum < match.endHole // don't press on the last hole
        ) {
          // Check if press already exists starting at next hole for this match
          const nextHole = holeNum + 1;
          const pressExists = presses.some(
            (p) => p.startHole === nextHole && p.endHole === match.endHole,
          );
          if (!pressExists) {
            pressCount++;
            presses.push({
              name: `Press #${pressCount}`,
              status: 0,
              startHole: nextHole,
              endHole: match.endHole,
            });
          }
        }
      }
    }

    // Build hole detail
    const allStatuses = [...matches, ...presses]
      .filter((m) => holeNum >= m.startHole && holeNum <= m.endHole)
      .map((m) => `${m.name}: ${formatMatchStatus(m.status, p1.name, p2.name)}`)
      .join(' | ');

    holeDetails.push({
      hole_number: holeNum,
      winner: s1 < s2 ? p1.name : s2 < s1 ? p2.name : undefined,
      notes: allStatuses,
    });
  }

  // Calculate total result
  const p1Wins = [...matches, ...presses].filter((m) => m.status > 0).length;
  const p2Wins = [...matches, ...presses].filter((m) => m.status < 0).length;

  const standings: PlayerStanding[] = [
    {
      player_id: p1.player_id,
      name: p1.name,
      score: p1Wins,
      label: formatNassauLabel(matches, presses, true),
      rank: p1Wins >= p2Wins ? 1 : 2,
    },
    {
      player_id: p2.player_id,
      name: p2.name,
      score: p2Wins,
      label: formatNassauLabel(matches, presses, false),
      rank: p2Wins >= p1Wins ? 1 : 2,
    },
  ];

  // Settlement
  const settlement = calculateSettlement(matches, presses, p1, p2, config.bet_unit);

  return {
    game_type: 'nassau',
    standings,
    hole_details: holeDetails,
    settlement,
  };
}

function formatMatchStatus(status: number, p1Name: string, p2Name: string): string {
  if (status === 0) return 'AS';
  const leader = status > 0 ? p1Name : p2Name;
  return `${leader} ${Math.abs(status)} UP`;
}

function formatNassauLabel(matches: SubMatch[], presses: SubMatch[], isP1: boolean): string {
  const allMatches = [...matches, ...presses];
  const wins = allMatches.filter((m) => (isP1 ? m.status > 0 : m.status < 0)).length;
  const losses = allMatches.filter((m) => (isP1 ? m.status < 0 : m.status > 0)).length;
  const halved = allMatches.filter((m) => m.status === 0).length;
  return `${wins}W-${losses}L${halved > 0 ? `-${halved}H` : ''}`;
}

function calculateSettlement(
  matches: SubMatch[],
  presses: SubMatch[],
  p1: GamePlayer,
  p2: GamePlayer,
  betUnit: number,
): Settlement {
  const transactions: SettlementTransaction[] = [];
  let p1Owes = 0;
  let p2Owes = 0;

  for (const match of [...matches, ...presses]) {
    if (match.status > 0) {
      p2Owes += betUnit;
    } else if (match.status < 0) {
      p1Owes += betUnit;
    }
  }

  const net = p2Owes - p1Owes;
  if (net > 0) {
    transactions.push({
      from_player: p2.name,
      to_player: p1.name,
      amount: net,
      game_type: 'nassau',
    });
  } else if (net < 0) {
    transactions.push({
      from_player: p1.name,
      to_player: p2.name,
      amount: Math.abs(net),
      game_type: 'nassau',
    });
  }

  return { transactions };
}
