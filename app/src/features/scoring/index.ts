/**
 * Scoring Feature — public API
 *
 * Scorecard management and game calculators (ScoreSnap port).
 */

// Re-export types
export type {
  GameType,
  GameConfig,
  GameResult,
  GamePlayer,
  PlayerStanding,
  HoleDetail,
  HoleScore,
  Settlement,
  SettlementTransaction,
  Round,
  RoundStatus,
  FairwayHit,
  Contest,
  GameInstance,
} from '@shared-types/scoring';

export { MVP_GAME_TYPES } from '@shared-types/scoring';

// Re-export calculators
export { calculateStrokePlay } from './calculators/stroke-play';
export { calculateStableford, stablefordPoints } from './calculators/stableford';
export { calculateSkins } from './calculators/skins';
export { calculateMatchPlay } from './calculators/match-play';
export { calculateNassau } from './calculators/nassau';
