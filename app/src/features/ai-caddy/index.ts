/**
 * AI Caddy Feature — public API
 *
 * AI chat interface with offline fallback to structured recommendations.
 */

// ── Types ──────────────────────────────────────────────

export interface CaddyMessage {
  id: string;
  role: 'user' | 'caddy';
  text: string;
  timestamp: number;
}

export interface CaddyResponse {
  message: CaddyMessage;
  source: 'server' | 'offline-fallback';
  // TODO: add structured data (club rec card, strategy diagram, etc.)
}

// ── Functions ──────────────────────────────────────────

/**
 * Send current shot context to the AI caddy server and return advice.
 * TODO: Implement server call with context-store snapshot
 *   - POST to /api/caddy with shot context
 *   - Parse streaming response
 *   - Fall back to getOfflineFallback() on network failure
 */
export async function askCaddy(
  _userMessage: string,
  _contextSnapshot: unknown, // TODO: type from context-store
): Promise<CaddyResponse> {
  throw new Error('Not implemented');
}

/**
 * Build a structured recommendation card when offline.
 * TODO: Combine club-rec output with context into a readable card
 */
export function getOfflineFallback(
  _clubRecommendation: unknown, // TODO: use ClubRecommendation from club-rec
  _contextSnapshot: unknown,
): CaddyResponse {
  throw new Error('Not implemented');
}

/**
 * AI Caddy chat UI component.
 * TODO: Implement as React Native component
 */
export const AiCaddyChat = null as unknown;
// TODO: export actual React component
