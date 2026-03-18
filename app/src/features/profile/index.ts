/**
 * Profile Feature — public API
 *
 * Player profile and bag setup management.
 */

// ── Types ──────────────────────────────────────────────

/** TODO: Define full player profile schema */
export interface PlayerProfile {
  id: string;
  name: string;
  handicap: number;
  // TODO: add avatar, preferences, units, etc.
}

/** TODO: Define club bag schema */
export interface ClubBag {
  profileId: string;
  clubs: ClubEntry[];
}

/** TODO: Define individual club entry */
export interface ClubEntry {
  name: string;
  type: 'driver' | 'wood' | 'hybrid' | 'iron' | 'wedge' | 'putter';
  loft: number;
  avgDistance: number; // yards
}

// ── Functions ──────────────────────────────────────────

/** TODO: Implement profile creation with SQLite persistence */
export async function createProfile(
  _name: string,
  _handicap: number,
): Promise<PlayerProfile> {
  throw new Error('Not implemented');
}

/** TODO: Implement profile update */
export async function updateProfile(
  _id: string,
  _updates: Partial<PlayerProfile>,
): Promise<PlayerProfile> {
  throw new Error('Not implemented');
}

/** TODO: Implement profile retrieval */
export async function getProfile(_id: string): Promise<PlayerProfile | null> {
  throw new Error('Not implemented');
}

/**
 * Return a quick-start bag template for the given handicap range.
 * TODO: Define templates for beginner / intermediate / advanced / scratch
 */
export function getBagTemplate(
  _handicap: number,
): ClubEntry[] {
  throw new Error('Not implemented');
}
