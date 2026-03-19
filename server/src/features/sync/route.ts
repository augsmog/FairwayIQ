/**
 * Sync API — bidirectional sync between device SQLite and server PostgreSQL.
 *
 * Endpoints:
 *   POST /api/sync/rounds     — upload a completed round from device
 *   GET  /api/sync/rounds     — fetch round history for a device
 *   POST /api/sync/profile    — upsert player profile from device
 *   GET  /api/sync/profile    — fetch player profile by device ID
 */

import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../shared/db/connection.js';

const router = Router();

// ─── Middleware: require database ──────────────────────────────────────

function requireDb(res: import('express').Response) {
  const db = getDb();
  if (!db) {
    res.status(503).json({ error: 'Database not configured' });
    return null;
  }
  return db;
}

// ─── POST /api/sync/profile — upsert player profile ──────────────────

router.post('/profile', async (req, res) => {
  try {
    const db = requireDb(res);
    if (!db) return;

    const { device_id, name, handicap, dominant_hand, bag, preferences } = req.body;
    if (!device_id || !name) {
      res.status(400).json({ error: 'Missing device_id or name' });
      return;
    }

    const existing = await db.query.players.findFirst({
      where: eq(schema.players.device_id, device_id),
    });

    if (existing) {
      await db.update(schema.players)
        .set({ name, handicap, dominant_hand, bag, preferences, updated_at: new Date() })
        .where(eq(schema.players.device_id, device_id));

      res.json({ status: 'updated', player_id: existing.id });
    } else {
      const [created] = await db.insert(schema.players)
        .values({ device_id, name, handicap, dominant_hand, bag, preferences })
        .returning({ id: schema.players.id });

      res.json({ status: 'created', player_id: created.id });
    }
  } catch (error) {
    console.error('Profile sync error:', error);
    res.status(500).json({ error: 'Profile sync failed' });
  }
});

// ─── GET /api/sync/profile?device_id= ────────────────────────────────

router.get('/profile', async (req, res) => {
  try {
    const db = requireDb(res);
    if (!db) return;

    const device_id = req.query.device_id as string;
    if (!device_id) {
      res.status(400).json({ error: 'Missing device_id' });
      return;
    }

    const player = await db.query.players.findFirst({
      where: eq(schema.players.device_id, device_id),
    });

    if (!player) {
      res.status(404).json({ error: 'Player not found' });
      return;
    }

    res.json({ player });
  } catch (error) {
    console.error('Profile fetch error:', error);
    res.status(500).json({ error: 'Profile fetch failed' });
  }
});

// ─── POST /api/sync/rounds — upload a completed round ─────────────────

router.post('/rounds', async (req, res) => {
  try {
    const db = requireDb(res);
    if (!db) return;

    const { device_id, round } = req.body;
    if (!device_id || !round) {
      res.status(400).json({ error: 'Missing device_id or round data' });
      return;
    }

    // Find or create player
    let player = await db.query.players.findFirst({
      where: eq(schema.players.device_id, device_id),
    });
    if (!player) {
      const [created] = await db.insert(schema.players)
        .values({ device_id, name: round.player_name || 'Unknown', handicap: 18 })
        .returning();
      player = created;
    }

    // Check if round already synced (idempotent)
    const existing = await db.query.rounds.findFirst({
      where: eq(schema.rounds.device_round_id, round.device_round_id),
    });

    if (existing) {
      res.json({ status: 'already_synced', round_id: existing.id });
      return;
    }

    // Insert round
    const [insertedRound] = await db.insert(schema.rounds).values({
      device_round_id: round.device_round_id,
      player_id: player.id,
      course_name: round.course_name,
      course_id: round.course_id || undefined,
      status: 'completed',
      total_strokes: round.total_strokes,
      total_putts: round.total_putts,
      score_relative_to_par: round.score_relative_to_par,
      fairways_hit: round.fairways_hit,
      fairways_total: round.fairways_total,
      greens_in_regulation: round.greens_in_regulation,
      started_at: round.started_at ? new Date(round.started_at) : undefined,
      completed_at: round.completed_at ? new Date(round.completed_at) : undefined,
      game_formats: round.game_formats || [],
      game_results: round.game_results || {},
    }).returning();

    // Insert hole scores
    if (round.hole_scores && round.hole_scores.length > 0) {
      await db.insert(schema.holeScores).values(
        round.hole_scores.map((hs: Record<string, unknown>) => ({
          round_id: insertedRound.id,
          hole_number: hs.hole_number as number,
          par: hs.par as number,
          strokes: hs.strokes as number,
          putts: hs.putts as number | undefined,
          fairway_hit: hs.fairway_hit as string | undefined,
          green_in_regulation: hs.green_in_regulation as boolean | undefined,
          penalty_strokes: hs.penalty_strokes as number | undefined,
          club_used: hs.club_used as string | undefined,
          lie_detected: hs.lie_detected as string | undefined,
        })),
      );
    }

    res.json({ status: 'synced', round_id: insertedRound.id });
  } catch (error) {
    console.error('Round sync error:', error);
    res.status(500).json({ error: 'Round sync failed' });
  }
});

// ─── GET /api/sync/rounds?device_id=&limit=&offset= ──────────────────

router.get('/rounds', async (req, res) => {
  try {
    const db = requireDb(res);
    if (!db) return;

    const device_id = req.query.device_id as string;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = parseInt(req.query.offset as string) || 0;

    if (!device_id) {
      res.status(400).json({ error: 'Missing device_id' });
      return;
    }

    const player = await db.query.players.findFirst({
      where: eq(schema.players.device_id, device_id),
    });

    if (!player) {
      res.json({ rounds: [], total: 0 });
      return;
    }

    const playerRounds = await db.query.rounds.findMany({
      where: eq(schema.rounds.player_id, player.id),
      orderBy: (rounds, { desc }) => [desc(rounds.completed_at)],
      limit,
      offset,
    });

    // Fetch hole scores for each round
    const roundsWithScores = await Promise.all(
      playerRounds.map(async (round) => {
        const scores = await db.query.holeScores.findMany({
          where: eq(schema.holeScores.round_id, round.id),
          orderBy: (hs, { asc }) => [asc(hs.hole_number)],
        });
        return { ...round, hole_scores: scores };
      }),
    );

    res.json({ rounds: roundsWithScores, total: playerRounds.length });
  } catch (error) {
    console.error('Rounds fetch error:', error);
    res.status(500).json({ error: 'Rounds fetch failed' });
  }
});

export default router;
