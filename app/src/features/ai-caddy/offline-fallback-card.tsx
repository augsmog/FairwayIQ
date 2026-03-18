/**
 * Offline Fallback Card
 * Displays a structured AI caddy recommendation when connectivity is unavailable.
 * Uses data from the FairwayContext object to present distance, lie, wind,
 * club recommendation, green info, and miss guidance.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

import type { FairwayContext, WindRelative } from '../../../packages/shared-types/context';

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------

const COLORS = {
  cardBg: '#1a472a',
  cardBorder: '#2d6a3f',
  headerBg: '#153820',
  text: '#e8f5ec',
  textMuted: '#a3c5ae',
  accent: '#4caf50',
  badgeBg: '#2d6a3f',
  badgeText: '#c8e6c9',
  footerText: '#78a886',
  separator: '#2d6a3f',
} as const;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface OfflineFallbackCardProps {
  context: FairwayContext | null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function OfflineFallbackCard({ context }: OfflineFallbackCardProps) {
  if (!context) {
    return (
      <View style={styles.card}>
        <View style={styles.header}>
          <Text style={styles.headerIcon}>{'\u{1F4E1}'}</Text>
          <Text style={styles.headerText}>Caddy is offline</Text>
        </View>
        <View style={styles.body}>
          <Text style={styles.emptyText}>
            No shot context available. Move closer to the course or check your GPS signal.
          </Text>
        </View>
        <View style={styles.footer}>
          <Text style={styles.footerText}>Full caddy available with signal</Text>
        </View>
      </View>
    );
  }

  const { situation, lie, conditions, bag, green } = context;

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerIcon}>{'\u{1F4E1}'}</Text>
        <Text style={styles.headerText}>Caddy is offline</Text>
      </View>

      <View style={styles.body}>
        {/* Distance */}
        <DistanceSection situation={situation} />

        <View style={styles.separator} />

        {/* Lie + Wind row */}
        <View style={styles.row}>
          <LieBadge lie={lie.lie} />
          <WindInfo conditions={conditions} />
        </View>

        <View style={styles.separator} />

        {/* Club recommendation */}
        <ClubSection bag={bag} />

        <View style={styles.separator} />

        {/* Green + miss */}
        <GreenSection green={green} />
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <Text style={styles.footerText}>Full caddy available with signal</Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function DistanceSection({ situation }: { situation: FairwayContext['situation'] }) {
  const { front, center, back } = situation.distance_to_green;
  const adjusted = situation.adjusted_distance;
  const delta = situation.elevation_delta_feet;
  const elevationWord = delta > 0 ? 'uphill' : delta < 0 ? 'downhill' : 'flat';

  return (
    <View>
      <Text style={styles.sectionIcon}>{'\u{1F4CD}'}</Text>
      <View style={styles.distanceRow}>
        <Text style={styles.distancePrimary}>{center} yds</Text>
        <Text style={styles.distanceLabel}> to center</Text>
      </View>
      <Text style={styles.distanceDetail}>
        {front} front / {back} back
      </Text>
      <Text style={styles.distancePlays}>
        Plays {adjusted} ({elevationWord}, {Math.abs(delta)} ft)
      </Text>
    </View>
  );
}

function LieBadge({ lie }: { lie: string }) {
  const labels: Record<string, string> = {
    tee: 'Tee',
    fairway: 'Fairway',
    rough: 'Rough',
    deep_rough: 'Deep Rough',
    bunker: 'Bunker',
    green: 'Green',
    fringe: 'Fringe',
    penalty_area: 'Penalty',
    unknown: 'Unknown',
  };
  const label = labels[lie] ?? lie;

  return (
    <View style={styles.badge}>
      <Text style={styles.badgeLabel}>{'\u{1F33F}'} {label}</Text>
    </View>
  );
}

function WindInfo({ conditions }: { conditions: FairwayContext['conditions'] }) {
  if (conditions.wind_speed_mph === 0 || conditions.wind_relative_to_shot === 'calm') {
    return (
      <View style={styles.windContainer}>
        <Text style={styles.windText}>{'\u{1F4A8}'} Calm</Text>
      </View>
    );
  }

  const dirLabels: Record<WindRelative, string> = {
    headwind: 'headwind',
    tailwind: 'tailwind',
    crosswind_left: 'cross L',
    crosswind_right: 'cross R',
    quartering_head_left: 'QH left',
    quartering_head_right: 'QH right',
    quartering_tail_left: 'QT left',
    quartering_tail_right: 'QT right',
    calm: 'calm',
  };

  const label = dirLabels[conditions.wind_relative_to_shot] ?? conditions.wind_direction;

  return (
    <View style={styles.windContainer}>
      <Text style={styles.windText}>
        {'\u{1F4A8}'} {conditions.wind_speed_mph} mph {label}
      </Text>
    </View>
  );
}

function ClubSection({ bag }: { bag: FairwayContext['bag'] }) {
  return (
    <View>
      <Text style={styles.clubName}>
        {'\u{1F3CC}\u{FE0F}'} {bag.recommended_club}
      </Text>
      <Text style={styles.clubDetail}>
        {bag.recommended_club_carry} carry / ~{bag.effective_carry_from_lie} from lie
      </Text>
      <Text style={styles.clubReasoning}>{bag.reasoning}</Text>

      {bag.alternatives.length > 0 && (
        <View style={styles.alternativesContainer}>
          <Text style={styles.alternativesLabel}>Alternatives:</Text>
          {bag.alternatives.map((alt) => (
            <Text key={alt.club} style={styles.alternativeItem}>
              {alt.club} ({alt.effective_carry}) — {alt.rationale}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

function GreenSection({ green }: { green: FairwayContext['green'] }) {
  return (
    <View>
      <Text style={styles.greenSlope}>
        {'\u{26F3}'} Green slopes {green.general_slope} ({green.slope_severity})
      </Text>
      {green.notes ? <Text style={styles.greenNotes}>{green.notes}</Text> : null}
      <View style={styles.missRow}>
        <Text style={styles.missGood}>
          {'\u{2705}'} Best miss: {green.best_miss}
        </Text>
        <Text style={styles.missBad}>
          {'\u{274C}'} Worst miss: {green.worst_miss}
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.cardBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    overflow: 'hidden',
    marginHorizontal: 12,
    marginVertical: 8,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.headerBg,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  headerText: {
    color: COLORS.textMuted,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
  },

  // Body
  body: {
    padding: 16,
  },

  // Distance
  distanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 4,
  },
  distancePrimary: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: '700',
  },
  distanceLabel: {
    color: COLORS.textMuted,
    fontSize: 14,
    marginLeft: 4,
  },
  distanceDetail: {
    color: COLORS.textMuted,
    fontSize: 13,
    marginTop: 2,
  },
  distancePlays: {
    color: COLORS.accent,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },

  // Section icon (used before distance heading)
  sectionIcon: {
    fontSize: 14,
  },

  // Lie + Wind row
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  // Lie badge
  badge: {
    backgroundColor: COLORS.badgeBg,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  badgeLabel: {
    color: COLORS.badgeText,
    fontSize: 13,
    fontWeight: '600',
  },

  // Wind
  windContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  windText: {
    color: COLORS.textMuted,
    fontSize: 13,
  },

  // Club
  clubName: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '700',
  },
  clubDetail: {
    color: COLORS.textMuted,
    fontSize: 13,
    marginTop: 4,
  },
  clubReasoning: {
    color: COLORS.text,
    fontSize: 14,
    marginTop: 6,
    lineHeight: 20,
  },
  alternativesContainer: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.separator,
  },
  alternativesLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  alternativeItem: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },

  // Green
  greenSlope: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  greenNotes: {
    color: COLORS.textMuted,
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  missRow: {
    marginTop: 8,
  },
  missGood: {
    color: COLORS.accent,
    fontSize: 13,
    marginBottom: 2,
  },
  missBad: {
    color: '#ef9a9a',
    fontSize: 13,
  },

  // Separator
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.separator,
    marginVertical: 14,
  },

  // Footer
  footer: {
    backgroundColor: COLORS.headerBg,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  footerText: {
    color: COLORS.footerText,
    fontSize: 12,
    fontStyle: 'italic',
  },

  // Empty state
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: 16,
  },
});

export default OfflineFallbackCard;
