/**
 * SQLite Database Schema — the offline truth layer.
 * All persistent state lives here first. Server is sync destination.
 *
 * Uses expo-sqlite for React Native.
 */

import * as SQLite from 'expo-sqlite';

const DB_NAME = 'fairwayiq.db';

let db: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!db) {
    db = await SQLite.openDatabaseAsync(DB_NAME);
    await db.execAsync('PRAGMA journal_mode = WAL;');
    await db.execAsync('PRAGMA foreign_keys = ON;');
  }
  return db;
}

/**
 * Run all migrations in order. Called at app startup.
 */
export async function runMigrations(): Promise<void> {
  const database = await getDatabase();

  // Migration tracking table
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  for (const migration of MIGRATIONS) {
    const applied = await database.getFirstAsync<{ name: string }>(
      'SELECT name FROM migrations WHERE name = ?',
      migration.name,
    );

    if (!applied) {
      await database.execAsync(migration.up);
      await database.runAsync(
        'INSERT INTO migrations (name) VALUES (?)',
        migration.name,
      );
      console.log(`Migration applied: ${migration.name}`);
    }
  }
}

interface Migration {
  name: string;
  up: string;
  down: string;
}

const MIGRATIONS: Migration[] = [
  {
    name: '001_create_player_profile',
    up: `
      CREATE TABLE IF NOT EXISTS player_profile (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        handicap REAL NOT NULL DEFAULT 28,
        dominant_hand TEXT NOT NULL DEFAULT 'right' CHECK(dominant_hand IN ('left', 'right')),
        distance_unit TEXT NOT NULL DEFAULT 'yards' CHECK(distance_unit IN ('yards', 'meters')),
        default_pin_position TEXT NOT NULL DEFAULT 'center' CHECK(default_pin_position IN ('front', 'center', 'back')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS clubs (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL REFERENCES player_profile(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('driver', 'wood', 'hybrid', 'iron', 'wedge', 'putter')),
        carry_distance INTEGER NOT NULL DEFAULT 0,
        total_distance INTEGER NOT NULL DEFAULT 0,
        shot_shape TEXT NOT NULL DEFAULT 'straight' CHECK(shot_shape IN ('draw', 'fade', 'straight')),
        trajectory TEXT NOT NULL DEFAULT 'mid' CHECK(trajectory IN ('low', 'mid', 'high')),
        dispersion TEXT NOT NULL DEFAULT 'average' CHECK(dispersion IN ('tight', 'average', 'wide')),
        sort_order INTEGER NOT NULL DEFAULT 0
      );
    `,
    down: `
      DROP TABLE IF EXISTS clubs;
      DROP TABLE IF EXISTS player_profile;
    `,
  },
  {
    name: '002_create_courses',
    up: `
      CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        address TEXT,
        center_lat REAL NOT NULL,
        center_lon REAL NOT NULL,
        par INTEGER NOT NULL DEFAULT 72,
        tier TEXT NOT NULL DEFAULT 'bronze' CHECK(tier IN ('gold', 'silver', 'bronze')),
        package_json TEXT,
        polygons_json TEXT,
        downloaded_at TEXT,
        last_updated TEXT
      );

      CREATE INDEX idx_courses_location ON courses(center_lat, center_lon);
    `,
    down: `
      DROP INDEX IF EXISTS idx_courses_location;
      DROP TABLE IF EXISTS courses;
    `,
  },
  {
    name: '003_create_rounds',
    up: `
      CREATE TABLE IF NOT EXISTS rounds (
        id TEXT PRIMARY KEY,
        course_id TEXT NOT NULL REFERENCES courses(id),
        player_id TEXT NOT NULL REFERENCES player_profile(id),
        tee_name TEXT NOT NULL DEFAULT 'white',
        status TEXT NOT NULL DEFAULT 'not_started' CHECK(status IN ('not_started', 'in_progress', 'paused', 'completed')),
        start_time TEXT,
        end_time TEXT,
        synced INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS hole_scores (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
        hole_number INTEGER NOT NULL CHECK(hole_number BETWEEN 1 AND 18),
        strokes INTEGER NOT NULL DEFAULT 0,
        putts INTEGER NOT NULL DEFAULT 0,
        fairway_hit TEXT NOT NULL DEFAULT 'na' CHECK(fairway_hit IN ('left', 'center', 'right', 'miss', 'na')),
        gir INTEGER NOT NULL DEFAULT 0,
        penalties INTEGER NOT NULL DEFAULT 0,
        UNIQUE(round_id, hole_number)
      );
    `,
    down: `
      DROP TABLE IF EXISTS hole_scores;
      DROP TABLE IF EXISTS rounds;
    `,
  },
  {
    name: '004_create_chat_messages',
    up: `
      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        round_id TEXT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
        content TEXT NOT NULL,
        context_snapshot TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX idx_chat_messages_round ON chat_messages(round_id);
    `,
    down: `
      DROP INDEX IF EXISTS idx_chat_messages_round;
      DROP TABLE IF EXISTS chat_messages;
    `,
  },
  {
    name: '005_create_weather_cache',
    up: `
      CREATE TABLE IF NOT EXISTS weather_cache (
        course_id TEXT PRIMARY KEY REFERENCES courses(id),
        forecast_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL
      );
    `,
    down: `
      DROP TABLE IF EXISTS weather_cache;
    `,
  },
];
