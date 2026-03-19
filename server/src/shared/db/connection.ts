/**
 * Database connection — Drizzle ORM + postgres.js driver for Supabase.
 *
 * Uses the SUPABASE_DB_URL or DATABASE_URL env var.
 * Falls back to a dummy connection that logs warnings if no URL is configured.
 */

import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';

const connectionString =
  process.env.SUPABASE_DB_URL ||
  process.env.DATABASE_URL ||
  '';

let db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (!connectionString) {
    console.warn('[db] No DATABASE_URL configured — database operations will fail');
    return null;
  }

  if (!db) {
    const client = postgres(connectionString, { max: 10 });
    db = drizzle(client, { schema });
    console.log('[db] Connected to Supabase PostgreSQL');
  }

  return db;
}

export { schema };
