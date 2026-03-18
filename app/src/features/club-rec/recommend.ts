/**
 * Club Recommendation Engine — runs entirely on-device, fully offline.
 * PRD Section 5.4.
 *
 * This is the single feature that differentiates FairwayIQ from competitors
 * even without connectivity. It won't recommend 3-wood from deep rough
 * and won't recommend a club that carries into water behind the green.
 */

import type { Club, ClubType } from '@shared-types/player';
import type { ClubRecommendation, ClubAlternative, LieType, NearestHazard } from '@shared-types/context';
import { LIE_PENALTIES } from '@shared/utils/geo';

interface RecommendationInput {
  effectiveDistance: number;
  lie: LieType;
  clubs: Club[];
  hazards: NearestHazard[];
  greenBackDistance: number;
  greenFrontDistance: number;
}

interface PenalizedClub extends Club {
  adjustedCarry: number;
  delta: number;
}

/** Club types that are unrealistic from certain lies */
const LIE_CLUB_FILTERS: Partial<Record<LieType, ClubType[]>> = {
  rough: ['driver'],
  deep_rough: ['driver', 'wood', 'hybrid'],
  bunker: ['driver', 'wood', 'hybrid'],
};

/**
 * Main recommendation function.
 * Pure function with no side effects — trivially testable.
 */
export function recommendClub(input: RecommendationInput): ClubRecommendation {
  const { effectiveDistance, lie, clubs, hazards, greenBackDistance, greenFrontDistance } = input;

  // Step 1: Apply lie penalty to each club's carry distance
  const liePenalty = LIE_PENALTIES[lie] ?? 0;
  let penalizedBag: PenalizedClub[] = clubs
    .filter((c) => c.type !== 'putter') // Never recommend putter for approach
    .map((club) => ({
      ...club,
      adjustedCarry: Math.round(club.carry_distance * (1 - liePenalty)),
      delta: 0,
    }));

  // Step 2: Filter out unrealistic clubs for the lie
  const disallowed = LIE_CLUB_FILTERS[lie];
  if (disallowed) {
    penalizedBag = penalizedBag.filter((c) => !disallowed.includes(c.type));
  }

  // Also filter: no irons over 160 carry from bunker
  if (lie === 'bunker') {
    penalizedBag = penalizedBag.filter(
      (c) => c.type === 'wedge' || (c.type === 'iron' && c.carry_distance < 160),
    );
  }

  if (penalizedBag.length === 0) {
    return {
      recommended_club: 'Wedge',
      recommended_club_carry: 0,
      effective_carry_from_lie: 0,
      reasoning: 'No suitable clubs for this lie. Play a safe wedge back to the fairway.',
      alternatives: [],
    };
  }

  // Step 3: Find best club match by minimum delta to effective distance
  const candidates = penalizedBag
    .map((club) => ({
      ...club,
      delta: Math.abs(club.adjustedCarry - effectiveDistance),
    }))
    .sort((a, b) => a.delta - b.delta);

  let bestClub = candidates[0];

  // Step 4: Hazard safety check — if water behind green, prefer shorter club
  const waterBehind = hazards.find(
    (h) => h.type === 'water' && (h.side.includes('behind') || h.side.includes('back')),
  );

  if (waterBehind && bestClub.adjustedCarry > greenBackDistance) {
    const saferClub = candidates.find((c) => c.adjustedCarry <= greenBackDistance);
    if (saferClub) {
      bestClub = saferClub;
    }
  }

  // Step 5: Build alternatives (up to 2)
  const alternatives: ClubAlternative[] = candidates
    .filter((c) => c.id !== bestClub.id)
    .slice(0, 2)
    .map((c) => ({
      club: c.name,
      carry: c.carry_distance,
      effective_carry: c.adjustedCarry,
      rationale: buildAlternativeRationale(c, effectiveDistance, hazards, greenBackDistance),
    }));

  // Step 6: Build reasoning string
  const reasoning = buildReasoning(
    bestClub,
    effectiveDistance,
    lie,
    liePenalty,
    hazards,
    greenFrontDistance,
    greenBackDistance,
  );

  return {
    recommended_club: bestClub.name,
    recommended_club_carry: bestClub.carry_distance,
    effective_carry_from_lie: bestClub.adjustedCarry,
    reasoning,
    alternatives,
  };
}

function buildReasoning(
  club: PenalizedClub,
  effectiveDistance: number,
  lie: LieType,
  liePenalty: number,
  hazards: NearestHazard[],
  greenFront: number,
  greenBack: number,
): string {
  const parts: string[] = [];

  parts.push(`${club.name} (${club.carry_distance} carry`);

  if (liePenalty > 0) {
    const pctLoss = Math.round(liePenalty * 100);
    parts[0] += `, ~${club.adjustedCarry} from ${lie.replace('_', ' ')} with ${pctLoss}% distance loss)`;
  } else {
    parts[0] += ')';
  }

  if (club.adjustedCarry >= greenFront && club.adjustedCarry <= greenBack) {
    parts.push('Carries to the green.');
  } else if (club.adjustedCarry < greenFront) {
    const shortBy = greenFront - club.adjustedCarry;
    parts.push(`Lands ${shortBy} yards short of front edge.`);
  } else {
    const longBy = club.adjustedCarry - greenBack;
    parts.push(`Carries ${longBy} yards past back edge.`);
  }

  const waterBehind = hazards.find(
    (h) => h.type === 'water' && (h.side.includes('behind') || h.side.includes('back')),
  );
  if (waterBehind) {
    parts.push(`Water behind green at ${waterBehind.distance} yards — don't go long.`);
  }

  return parts.join(' ');
}

function buildAlternativeRationale(
  club: PenalizedClub,
  effectiveDistance: number,
  hazards: NearestHazard[],
  greenBack: number,
): string {
  if (club.adjustedCarry > greenBack) {
    return `Risk: may carry past the green (${club.adjustedCarry} vs ${greenBack} back edge).`;
  }
  if (club.adjustedCarry < effectiveDistance - 15) {
    return `Conservative option — leaves ${effectiveDistance - club.adjustedCarry} yards short.`;
  }
  return `Close match at ${club.adjustedCarry} effective carry.`;
}
