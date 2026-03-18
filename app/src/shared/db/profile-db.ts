/**
 * SQLite persistence for player profile and bag.
 * Source of truth on device — syncs to server when connected.
 */

import type { PlayerProfile, Club } from '../../../packages/shared-types/player';
import { getDatabase } from './schema';

export async function loadProfile(): Promise<PlayerProfile | null> {
  const db = await getDatabase();

  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    handicap: number;
    dominant_hand: string;
    distance_unit: string;
    default_pin_position: string;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM player_profile LIMIT 1');

  if (!row) return null;

  const clubs = await db.getAllAsync<{
    id: string;
    player_id: string;
    name: string;
    type: string;
    carry_distance: number;
    total_distance: number;
    shot_shape: string;
    trajectory: string;
    dispersion: string;
    sort_order: number;
  }>('SELECT * FROM clubs WHERE player_id = ? ORDER BY sort_order', row.id);

  return {
    id: row.id,
    name: row.name,
    handicap: row.handicap,
    dominant_hand: row.dominant_hand as 'left' | 'right',
    preferences: {
      distance_unit: row.distance_unit as 'yards' | 'meters',
      default_pin_position: row.default_pin_position as 'front' | 'center' | 'back',
    },
    clubs: clubs.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type as Club['type'],
      carry_distance: c.carry_distance,
      total_distance: c.total_distance,
      shot_shape: c.shot_shape as Club['shot_shape'],
      trajectory: c.trajectory as Club['trajectory'],
      dispersion: c.dispersion as Club['dispersion'],
      sort_order: c.sort_order,
    })),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function saveProfile(profile: PlayerProfile): Promise<void> {
  const db = await getDatabase();

  await db.runAsync(
    `INSERT OR REPLACE INTO player_profile (id, name, handicap, dominant_hand, distance_unit, default_pin_position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    profile.id,
    profile.name,
    profile.handicap,
    profile.dominant_hand,
    profile.preferences.distance_unit,
    profile.preferences.default_pin_position,
    profile.created_at,
    profile.updated_at,
  );

  // Delete existing clubs and reinsert
  await db.runAsync('DELETE FROM clubs WHERE player_id = ?', profile.id);

  for (const club of profile.clubs) {
    await db.runAsync(
      `INSERT INTO clubs (id, player_id, name, type, carry_distance, total_distance, shot_shape, trajectory, dispersion, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      club.id,
      profile.id,
      club.name,
      club.type,
      club.carry_distance,
      club.total_distance,
      club.shot_shape,
      club.trajectory,
      club.dispersion,
      club.sort_order,
    );
  }
}
