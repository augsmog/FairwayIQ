/**
 * AI Caddy System Prompt Builder — PRD Section 4.1.
 *
 * Assembles the system prompt from the context object so the AI caddy
 * knows everything about the player's situation without them typing a word.
 */

import type { FairwayContext } from '@shared-types/context';
import type { Club } from '@shared-types/player';

export function buildSystemPrompt(context: FairwayContext, playerBag: Club[]): string {
  const { player, situation, lie, conditions, green, bag, scoring } = context;

  const sections: string[] = [];

  // Role
  sections.push(
    `You are an expert golf caddy for ${player.name}, a ${player.handicap}-handicap golfer who plays ${player.dominant_hand}-handed.`,
  );

  // Current situation
  sections.push(`CURRENT SITUATION:
- Hole ${situation.hole}, Par ${situation.par}, ${situation.hole_distance_yards} yards
- Player is ${situation.distance_to_green.center} yards from the center of the green
- Front: ${situation.distance_to_green.front} yds | Center: ${situation.distance_to_green.center} yds | Back: ${situation.distance_to_green.back} yds
- Lie: ${formatLie(lie.lie)} (${lie.confidence} confidence)
- Elevation change to green: ${situation.elevation_delta_feet > 0 ? '+' : ''}${situation.elevation_delta_feet} feet (${situation.elevation_delta_feet > 0 ? 'uphill' : situation.elevation_delta_feet < 0 ? 'downhill' : 'flat'})
- Adjusted playing distance: ${situation.adjusted_distance} yards`);

  // Hazards
  if (situation.nearest_hazards.length > 0) {
    const hazardLines = situation.nearest_hazards.map(
      (h) => `- ${capitalize(h.type)}: ${h.side}, ${h.distance} yards${h.description ? ` — ${h.description}` : ''}`,
    );
    sections.push(`HAZARDS IN PLAY:\n${hazardLines.join('\n')}`);
  }

  // Green info
  sections.push(`GREEN INFORMATION:
- General slope: ${green.general_slope}, ${green.slope_severity}
- Best miss: ${green.best_miss || 'unknown'}
- Worst miss: ${green.worst_miss || 'unknown'}
- Notes: ${green.notes || 'none'}`);

  // Weather
  sections.push(`WEATHER:
- Wind: ${conditions.wind_speed_mph} mph, ${conditions.wind_relative_to_shot.replace(/_/g, ' ')}
- Temperature: ${conditions.temperature_f}F
- Rain probability: ${conditions.precipitation_chance}%${conditions.is_stale ? '\n- (weather data may be stale)' : ''}`);

  // Player's bag
  const bagLines = playerBag
    .filter((c) => c.type !== 'putter')
    .sort((a, b) => b.carry_distance - a.carry_distance)
    .map((c) => `- ${c.name}: ${c.carry_distance} carry, ${c.total_distance} total, ${c.shot_shape}, ${c.trajectory}`)
    .join('\n');
  sections.push(`PLAYER'S BAG:\n${bagLines}`);

  // Pre-computed recommendation
  if (bag.recommended_club) {
    sections.push(`CLUB RECOMMENDATION (pre-computed):
${bag.recommended_club} (${bag.recommended_club_carry} carry, ~${bag.effective_carry_from_lie} from ${formatLie(lie.lie)}).
Reasoning: ${bag.reasoning}`);
  }

  // Scoring context (if available)
  if (scoring) {
    const scoreLine = scoring.current_score_relative_to_par >= 0
      ? `+${scoring.current_score_relative_to_par}`
      : `${scoring.current_score_relative_to_par}`;
    sections.push(`ROUND STATUS:
- Score: ${scoreLine} through ${scoring.holes_completed} holes`);

    if (scoring.active_games.length > 0) {
      const gameLines = scoring.active_games.map((g) => `- ${g.game_type}: ${g.status_summary}`);
      sections.push(`ACTIVE GAMES:\n${gameLines.join('\n')}`);
    }
  }

  // Guidelines
  sections.push(`GUIDELINES:
- Keep responses to 2-3 sentences unless the player asks for more detail.
- Be specific and actionable: give aim points, club choices, and shot shapes.
- Account for the player's typical shot shape when suggesting aim points.
- If the lie makes a club selection unrealistic, say so directly and suggest an alternative.
- Reference specific hazards by position when relevant.
- If the player asks about putting, reference the green slope data.
- If you're unsure about something (e.g., lie confidence is low), say so.
- Never recommend a shot the player's bag can't execute (check their distances).
- If the player is in a game situation (skins, nassau), factor that into strategic advice.`);

  return sections.join('\n\n');
}

function formatLie(lie: string): string {
  return lie.replace(/_/g, ' ');
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
