/**
 * SQLite persistence for rounds and hole scores.
 */

import type { Round, HoleScore, RoundStatus } from '../../../packages/shared-types/scoring';
import { getDatabase } from './schema';

export async function createRound(
  courseId: string,
  playerId: string,
  teeName: string,
): Promise<string> {
  const db = await getDatabase();
  const id = `round_${Date.now()}`;

  await db.runAsync(
    `INSERT INTO rounds (id, course_id, player_id, tee_name, status, start_time)
     VALUES (?, ?, ?, ?, 'in_progress', datetime('now'))`,
    id,
    courseId,
    playerId,
    teeName,
  );

  return id;
}

export async function updateRoundStatus(
  roundId: string,
  status: RoundStatus,
): Promise<void> {
  const db = await getDatabase();
  const endTime = status === 'completed' ? "datetime('now')" : 'NULL';

  await db.runAsync(
    `UPDATE rounds SET status = ?, end_time = ${status === 'completed' ? "datetime('now')" : 'NULL'} WHERE id = ?`,
    status,
    roundId,
  );
}

export async function saveHoleScore(
  roundId: string,
  score: HoleScore,
): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `INSERT OR REPLACE INTO hole_scores (round_id, hole_number, strokes, putts, fairway_hit, gir, penalties)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    roundId,
    score.hole_number,
    score.strokes,
    score.putts,
    score.fairway_hit,
    score.gir ? 1 : 0,
    score.penalties,
  );
}

export async function getHoleScores(roundId: string): Promise<HoleScore[]> {
  const db = await getDatabase();

  const rows = await db.getAllAsync<{
    hole_number: number;
    strokes: number;
    putts: number;
    fairway_hit: string;
    gir: number;
    penalties: number;
  }>('SELECT * FROM hole_scores WHERE round_id = ? ORDER BY hole_number', roundId);

  return rows.map((r) => ({
    hole_number: r.hole_number,
    strokes: r.strokes,
    putts: r.putts,
    fairway_hit: r.fairway_hit as HoleScore['fairway_hit'],
    gir: r.gir === 1,
    penalties: r.penalties,
  }));
}

export async function getRecentRounds(playerId: string, limit = 10): Promise<Round[]> {
  const db = await getDatabase();

  const rows = await db.getAllAsync<{
    id: string;
    course_id: string;
    player_id: string;
    tee_name: string;
    status: string;
    start_time: string;
    end_time: string | null;
    synced: number;
    created_at: string;
  }>(
    'SELECT * FROM rounds WHERE player_id = ? ORDER BY created_at DESC LIMIT ?',
    playerId,
    limit,
  );

  const rounds: Round[] = [];
  for (const row of rows) {
    const scores = await getHoleScores(row.id);
    rounds.push({
      id: row.id,
      course_id: row.course_id,
      player_id: row.player_id,
      tee_name: row.tee_name,
      start_time: row.start_time,
      end_time: row.end_time ?? '',
      status: row.status as RoundStatus,
      hole_scores: scores,
      active_games: [],
      synced: row.synced === 1,
    });
  }

  return rounds;
}
