/**
 * Server Database Schema — Drizzle ORM for Supabase (PostgreSQL + PostGIS).
 *
 * Tables: players, courses, course_holes, rounds, hole_scores, chat_messages
 * This is the server-side schema. The app uses SQLite (see app/src/shared/db/schema.ts).
 */

import {
  pgTable,
  uuid,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ─── Players ──────────────────────────────────────────────────────────

export const players = pgTable('players', {
  id: uuid('id').primaryKey().defaultRandom(),
  device_id: text('device_id').notNull(),
  name: text('name').notNull(),
  handicap: real('handicap').notNull().default(18),
  dominant_hand: text('dominant_hand').notNull().default('right'),
  bag: jsonb('bag').notNull().default('[]'), // Club[] JSON
  preferences: jsonb('preferences').default('{}'),
  created_at: timestamp('created_at').notNull().defaultNow(),
  updated_at: timestamp('updated_at').notNull().defaultNow(),
}, (table) => [
  uniqueIndex('players_device_id_idx').on(table.device_id),
]);

// ─── Courses ──────────────────────────────────────────────────────────

export const courses = pgTable('courses', {
  id: uuid('id').primaryKey().defaultRandom(),
  external_id: text('external_id'), // OSM ID or CSV source ID
  name: text('name').notNull(),
  city: text('city'),
  state: text('state'),
  country: text('country').default('US'),
  lat: real('lat').notNull(),
  lon: real('lon').notNull(),
  par: integer('par').notNull().default(72),
  holes_count: integer('holes_count').notNull().default(18),
  slope_rating: real('slope_rating'),
  course_rating: real('course_rating'),
  tier: text('tier').notNull().default('bronze'), // bronze | silver | gold
  polygon_data: jsonb('polygon_data'), // GeoJSON FeatureCollection
  package_json: jsonb('package_json'), // Full course package for app download
  package_built_at: timestamp('package_built_at'),
  created_at: timestamp('created_at').notNull().defaultNow(),
  updated_at: timestamp('updated_at').notNull().defaultNow(),
}, (table) => [
  index('courses_name_idx').on(table.name),
  index('courses_location_idx').on(table.lat, table.lon),
  index('courses_tier_idx').on(table.tier),
]);

// ─── Course Holes ─────────────────────────────────────────────────────

export const courseHoles = pgTable('course_holes', {
  id: uuid('id').primaryKey().defaultRandom(),
  course_id: uuid('course_id').notNull().references(() => courses.id, { onDelete: 'cascade' }),
  hole_number: integer('hole_number').notNull(),
  par: integer('par').notNull(),
  handicap_index: integer('handicap_index'),
  yards: integer('yards'),
  tee_lat: real('tee_lat'),
  tee_lon: real('tee_lon'),
  green_center_lat: real('green_center_lat'),
  green_center_lon: real('green_center_lon'),
  green_front_lat: real('green_front_lat'),
  green_front_lon: real('green_front_lon'),
  green_back_lat: real('green_back_lat'),
  green_back_lon: real('green_back_lon'),
  green_elevation_ft: real('green_elevation_ft'),
  tee_elevation_ft: real('tee_elevation_ft'),
  green_slope_direction: text('green_slope_direction'),
  green_slope_severity: text('green_slope_severity'),
  green_notes: text('green_notes'),
  best_miss: text('best_miss'),
  worst_miss: text('worst_miss'),
  hazards: jsonb('hazards').default('[]'), // Hazard[] JSON
}, (table) => [
  index('course_holes_course_idx').on(table.course_id),
  uniqueIndex('course_holes_unique_idx').on(table.course_id, table.hole_number),
]);

// ─── Rounds ───────────────────────────────────────────────────────────

export const rounds = pgTable('rounds', {
  id: uuid('id').primaryKey().defaultRandom(),
  device_round_id: text('device_round_id').notNull(), // SQLite round ID from device
  player_id: uuid('player_id').notNull().references(() => players.id),
  course_id: uuid('course_id').references(() => courses.id),
  course_name: text('course_name').notNull(),
  status: text('status').notNull().default('completed'), // active | paused | completed
  total_strokes: integer('total_strokes'),
  total_putts: integer('total_putts'),
  score_relative_to_par: integer('score_relative_to_par'),
  fairways_hit: integer('fairways_hit'),
  fairways_total: integer('fairways_total'),
  greens_in_regulation: integer('greens_in_regulation'),
  started_at: timestamp('started_at'),
  completed_at: timestamp('completed_at'),
  synced_at: timestamp('synced_at').notNull().defaultNow(),
  game_formats: jsonb('game_formats').default('[]'), // string[] of active game types
  game_results: jsonb('game_results').default('{}'), // GameResult per format
}, (table) => [
  index('rounds_player_idx').on(table.player_id),
  index('rounds_course_idx').on(table.course_id),
  uniqueIndex('rounds_device_id_idx').on(table.device_round_id),
]);

// ─── Hole Scores ──────────────────────────────────────────────────────

export const holeScores = pgTable('hole_scores', {
  id: uuid('id').primaryKey().defaultRandom(),
  round_id: uuid('round_id').notNull().references(() => rounds.id, { onDelete: 'cascade' }),
  hole_number: integer('hole_number').notNull(),
  par: integer('par').notNull(),
  strokes: integer('strokes').notNull(),
  putts: integer('putts'),
  fairway_hit: text('fairway_hit'), // 'left' | 'center' | 'right' | 'miss' | null
  green_in_regulation: boolean('green_in_regulation'),
  penalty_strokes: integer('penalty_strokes').default(0),
  sand_save: boolean('sand_save'),
  up_and_down: boolean('up_and_down'),
  club_used: text('club_used'),
  lie_detected: text('lie_detected'),
}, (table) => [
  index('hole_scores_round_idx').on(table.round_id),
  uniqueIndex('hole_scores_unique_idx').on(table.round_id, table.hole_number),
]);

// ─── Chat Messages ────────────────────────────────────────────────────

export const chatMessages = pgTable('chat_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  round_id: uuid('round_id').references(() => rounds.id, { onDelete: 'cascade' }),
  player_id: uuid('player_id').notNull().references(() => players.id),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  hole_number: integer('hole_number'),
  context_snapshot: jsonb('context_snapshot'), // FairwayContext at time of message
  source: text('source').default('server'), // 'server' | 'offline-fallback'
  created_at: timestamp('created_at').notNull().defaultNow(),
}, (table) => [
  index('chat_messages_round_idx').on(table.round_id),
  index('chat_messages_player_idx').on(table.player_id),
]);
