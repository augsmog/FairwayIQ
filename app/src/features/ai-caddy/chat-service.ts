/**
 * AI Caddy Chat Service
 * Sends context + question to the server, returns AI response.
 * Falls back to structured offline recommendation when no connectivity.
 */

import type {
  FairwayContext,
  ClubRecommendation,
  WindRelative,
} from '../../../packages/shared-types/context';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
}

/**
 * Send a message to the AI caddy and get a response.
 * Falls back to offline response if the server is unreachable.
 */
export async function sendCaddyMessage(
  message: string,
  context: FairwayContext | null,
  history: ChatMessage[],
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(`${API_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        context,
        conversationHistory: history.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Server responded with ${response.status}`);
    }

    // Parse SSE stream — each line is "data: <json>\n\n"
    const text = await readSSEStream(response);
    return text;
  } catch {
    // Network error, timeout, bad response — fall back to offline
    return buildOfflineFallback(context);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Read an SSE response stream and accumulate the text content.
 * Expects lines in the format: data: {"text":"..."}
 * A line of data: [DONE] signals the end of the stream.
 */
async function readSSEStream(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('No response body');
  }

  const decoder = new TextDecoder();
  let accumulated = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // Process complete lines
    const lines = buffer.split('\n');
    // Keep the last (possibly incomplete) line in the buffer
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data: ')) continue;

      const payload = trimmed.slice(6); // strip "data: "
      if (payload === '[DONE]') {
        return accumulated;
      }

      try {
        const parsed = JSON.parse(payload) as { text?: string };
        if (parsed.text) {
          accumulated += parsed.text;
        }
      } catch {
        // Skip malformed JSON chunks
      }
    }
  }

  return accumulated;
}

/**
 * Build the offline fallback response from the context object.
 * This is the structured recommendation from Layer 6 presented conversationally.
 * PRD Section 4.4.
 */
export function buildOfflineFallback(context: FairwayContext | null): string {
  if (!context) {
    return (
      "I'm offline right now and don't have shot context available. " +
      'Move closer to the course or check your GPS signal, and I\'ll have a recommendation ready.\n\n' +
      '[Full caddy available with signal]'
    );
  }

  const { situation, lie, conditions, bag, green } = context;

  // --- Distance line ---
  const { front, center, back } = situation.distance_to_green;
  const adjusted = situation.adjusted_distance;
  const elevationWord =
    situation.elevation_delta_feet > 0
      ? 'uphill'
      : situation.elevation_delta_feet < 0
        ? 'downhill'
        : 'flat';
  const distanceLine =
    `\u{1F4CD} ${center} yards to center (${front} front / ${back} back) — plays ${adjusted} ${elevationWord}`;

  // --- Lie line ---
  const lieLabel = formatLie(lie.lie);
  const lieLine = `\u{1F33F} Lie: ${lieLabel}`;

  // --- Wind line ---
  const windLine = formatWind(conditions);

  // --- Club recommendation ---
  const clubLine = formatClubRec(bag);

  // --- Green info ---
  const greenLine = `\u{26F3} Green slopes ${green.general_slope} (${green.slope_severity}). ${green.notes}`;

  // --- Miss guidance ---
  const missLine =
    `\u{1F3AF} Best miss: ${green.best_miss} | Worst miss: ${green.worst_miss}`;

  const parts = [
    "I'm offline right now, but here's what I can see:",
    '',
    distanceLine,
    lieLine,
    windLine,
    '',
    clubLine,
    '',
    greenLine,
    missLine,
    '',
    '[Full caddy available with signal]',
  ];

  return parts.join('\n');
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function formatLie(lie: string): string {
  const labels: Record<string, string> = {
    tee: 'Tee box',
    fairway: 'Fairway',
    rough: 'Rough',
    deep_rough: 'Deep rough',
    bunker: 'Bunker',
    green: 'Green',
    fringe: 'Fringe',
    penalty_area: 'Penalty area',
    unknown: 'Unknown',
  };
  return labels[lie] ?? lie;
}

function formatWind(conditions: FairwayContext['conditions']): string {
  if (conditions.wind_speed_mph === 0 || conditions.wind_relative_to_shot === 'calm') {
    return '\u{1F4A8} Wind: Calm';
  }

  const directionLabels: Record<WindRelative, string> = {
    headwind: 'headwind',
    tailwind: 'tailwind',
    crosswind_left: 'crosswind left',
    crosswind_right: 'crosswind right',
    quartering_head_left: 'quartering headwind left',
    quartering_head_right: 'quartering headwind right',
    quartering_tail_left: 'quartering tailwind left',
    quartering_tail_right: 'quartering tailwind right',
    calm: 'calm',
  };

  const label = directionLabels[conditions.wind_relative_to_shot] ?? conditions.wind_direction;
  return `\u{1F4A8} Wind: ${conditions.wind_speed_mph} mph ${label}`;
}

function formatClubRec(bag: ClubRecommendation): string {
  const { recommended_club, recommended_club_carry, effective_carry_from_lie, reasoning } = bag;
  return (
    `\u{1F3CC}\u{FE0F} Club: ${recommended_club} ` +
    `(${recommended_club_carry} carry, ~${effective_carry_from_lie} from lie). ` +
    reasoning
  );
}

/**
 * Generate a unique message ID.
 */
export function createMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
