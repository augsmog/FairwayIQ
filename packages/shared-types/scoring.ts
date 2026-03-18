/**
 * Scoring engine and games module types.
 * PRD Section 8 — "ScoreSnap" integration.
 */

export interface Round {
  id: string;
  course_id: string;
  player_id: string;
  tee_name: string;
  start_time: string;
  end_time: string | null;
  status: RoundStatus;
  hole_scores: HoleScore[];
  active_games: GameInstance[];
  synced: boolean;
}

export type RoundStatus = 'not_started' | 'in_progress' | 'paused' | 'completed';

export interface HoleScore {
  hole_number: number;
  strokes: number;
  putts: number;
  fairway_hit: FairwayHit;
  gir: boolean;
  penalties: number;
}

export type FairwayHit = 'left' | 'center' | 'right' | 'miss' | 'na';

/**
 * Game types supported by the scoring engine.
 * MVP includes: stroke_play, stableford, skins.
 * Full list of 25+ types unlocked with premium.
 */
export type GameType =
  // Classic (MVP)
  | 'stroke_play'
  | 'stableford'
  | 'modified_stableford'
  | 'skins'
  | 'skins_carryover'
  // Money Games (Premium)
  | 'match_play'
  | 'nassau'
  | 'nassau_presses'
  | 'vegas'
  | 'hammer'
  // Strategy & Points (Premium)
  | 'wolf'
  | 'banker'
  | 'bingo_bango_bongo'
  | 'dots'
  | 'nines'
  | 'rabbit'
  // Team Formats (Premium)
  | 'best_ball'
  | 'scramble'
  | 'shamble'
  | 'alternate_shot'
  | 'chapman'
  // Handicap Games (Premium)
  | 'quota'
  | 'chicago';

export const MVP_GAME_TYPES: GameType[] = ['stroke_play', 'stableford', 'skins'];

export interface GameConfig {
  game_type: GameType;
  bet_unit?: number;
  handicap_strokes?: Record<string, number>;
  custom_rules?: Record<string, unknown>;
}

export interface GameInstance {
  id: string;
  game_type: GameType;
  config: GameConfig;
  players: GamePlayer[];
  results: GameResult | null;
}

export interface GamePlayer {
  player_id: string;
  name: string;
  handicap: number;
  team?: string;
}

/**
 * Game result — output of a pure game calculator function.
 * Each game type implements: (scores, players, config) => GameResult
 */
export interface GameResult {
  game_type: GameType;
  standings: PlayerStanding[];
  hole_details: HoleDetail[];
  settlement?: Settlement;
}

export interface PlayerStanding {
  player_id: string;
  name: string;
  score: number;
  label: string;
  rank: number;
}

export interface HoleDetail {
  hole_number: number;
  winner?: string;
  points?: Record<string, number>;
  notes?: string;
}

export interface Settlement {
  transactions: SettlementTransaction[];
}

export interface SettlementTransaction {
  from_player: string;
  to_player: string;
  amount: number;
  game_type: GameType;
}

/**
 * Contest — a multi-game session across a round.
 */
export interface Contest {
  id: string;
  name: string;
  course_id: string;
  players: GamePlayer[];
  teams?: Team[];
  games: GameInstance[];
  created_at: string;
  status: 'setup' | 'active' | 'completed';
}

export interface Team {
  name: string;
  color: string;
  player_ids: string[];
}
