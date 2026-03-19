/**
 * Rounds History Screen — shows completed rounds with stats and trends.
 */

import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { useProfileStore } from '../../src/shared/store/profile-store';

interface RoundSummary {
  id: string;
  courseName: string;
  date: string;
  totalStrokes: number;
  totalPutts: number;
  par: number;
  scoreToPar: number;
  fairwaysHit: number;
  fairwaysTotal: number;
  holesPlayed: number;
}

// Mock data for demo — in production this reads from SQLite via getRecentRounds()
const DEMO_ROUNDS: RoundSummary[] = [
  {
    id: 'r1', courseName: 'Pebble Beach', date: '2026-03-15',
    totalStrokes: 88, totalPutts: 32, par: 72, scoreToPar: 16,
    fairwaysHit: 8, fairwaysTotal: 14, holesPlayed: 18,
  },
  {
    id: 'r2', courseName: 'Torrey Pines South', date: '2026-03-08',
    totalStrokes: 92, totalPutts: 35, par: 72, scoreToPar: 20,
    fairwaysHit: 6, fairwaysTotal: 14, holesPlayed: 18,
  },
  {
    id: 'r3', courseName: 'TPC Sawgrass', date: '2026-02-28',
    totalStrokes: 85, totalPutts: 30, par: 72, scoreToPar: 13,
    fairwaysHit: 9, fairwaysTotal: 14, holesPlayed: 18,
  },
];

export default function RoundsScreen() {
  const profile = useProfileStore((s) => s.profile);
  const [rounds, setRounds] = useState<RoundSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    // TODO: Replace with getRecentRounds(profile.id) from rounds-db
    setRounds(DEMO_ROUNDS);
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => {
      setRounds(DEMO_ROUNDS);
      setRefreshing(false);
    }, 500);
  }, []);

  if (rounds.length === 0) {
    return (
      <View style={styles.container}>
        <View style={styles.emptyState}>
          <Text style={styles.emptyIcon}>⛳</Text>
          <Text style={styles.emptyTitle}>No Rounds Yet</Text>
          <Text style={styles.emptyText}>
            Start your first round from the Courses tab. Your scores, stats, and game results will appear here.
          </Text>
        </View>
      </View>
    );
  }

  // Compute aggregate stats
  const avgScore = Math.round(rounds.reduce((s, r) => s + r.totalStrokes, 0) / rounds.length);
  const avgPutts = (rounds.reduce((s, r) => s + r.totalPutts, 0) / rounds.length).toFixed(1);
  const firPct = Math.round(
    (rounds.reduce((s, r) => s + r.fairwaysHit, 0) /
      rounds.reduce((s, r) => s + r.fairwaysTotal, 0)) * 100,
  );
  const bestRound = Math.min(...rounds.map((r) => r.totalStrokes));

  return (
    <View style={styles.container}>
      {/* Stats summary */}
      <View style={styles.statsBar}>
        <StatBox label="Avg Score" value={`${avgScore}`} />
        <StatBox label="Avg Putts" value={avgPutts} />
        <StatBox label="FIR %" value={`${firPct}%`} />
        <StatBox label="Best" value={`${bestRound}`} />
      </View>

      {/* Round list */}
      <FlatList
        data={rounds}
        keyExtractor={(r) => r.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: 20 }}
        renderItem={({ item }) => <RoundCard round={item} />}
      />
    </View>
  );
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function RoundCard({ round }: { round: RoundSummary }) {
  const scoreColor =
    round.scoreToPar <= 0 ? '#2ecc71' :
    round.scoreToPar <= 10 ? '#f39c12' :
    '#e74c3c';

  const scoreLabel = round.scoreToPar === 0 ? 'E' :
    round.scoreToPar > 0 ? `+${round.scoreToPar}` : `${round.scoreToPar}`;

  const firPct = round.fairwaysTotal > 0
    ? Math.round((round.fairwaysHit / round.fairwaysTotal) * 100)
    : 0;

  return (
    <TouchableOpacity style={styles.roundCard} activeOpacity={0.7}>
      <View style={styles.roundHeader}>
        <View>
          <Text style={styles.courseName}>{round.courseName}</Text>
          <Text style={styles.roundDate}>
            {new Date(round.date).toLocaleDateString('en-US', {
              month: 'short', day: 'numeric', year: 'numeric',
            })}
          </Text>
        </View>
        <View style={styles.scoreBox}>
          <Text style={[styles.scoreNumber, { color: scoreColor }]}>
            {round.totalStrokes}
          </Text>
          <Text style={[styles.scoreToPar, { color: scoreColor }]}>
            {scoreLabel}
          </Text>
        </View>
      </View>

      <View style={styles.roundStats}>
        <MiniStat label="Putts" value={`${round.totalPutts}`} />
        <MiniStat label="FIR" value={`${firPct}%`} />
        <MiniStat label="Holes" value={`${round.holesPlayed}`} />
      </View>
    </TouchableOpacity>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.miniStat}>
      <Text style={styles.miniStatValue}>{value}</Text>
      <Text style={styles.miniStatLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f0' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon: { fontSize: 48, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: 'bold', color: '#1a472a', marginBottom: 12 },
  emptyText: { fontSize: 15, color: '#777', textAlign: 'center', lineHeight: 22 },

  statsBar: {
    flexDirection: 'row', backgroundColor: '#1a472a', paddingVertical: 16,
    paddingHorizontal: 8, justifyContent: 'space-around',
  },
  statBox: { alignItems: 'center', flex: 1 },
  statValue: { fontSize: 22, fontWeight: 'bold', color: '#fff' },
  statLabel: { fontSize: 11, color: '#adc5b4', marginTop: 2 },

  roundCard: {
    backgroundColor: '#fff', marginHorizontal: 16, marginTop: 12,
    borderRadius: 12, padding: 16, shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 4,
    elevation: 2,
  },
  roundHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  courseName: { fontSize: 16, fontWeight: '600', color: '#1a472a' },
  roundDate: { fontSize: 13, color: '#888', marginTop: 2 },
  scoreBox: { alignItems: 'flex-end' },
  scoreNumber: { fontSize: 28, fontWeight: 'bold' },
  scoreToPar: { fontSize: 13, fontWeight: '600', marginTop: -2 },

  roundStats: {
    flexDirection: 'row', marginTop: 12, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: '#f0f0e8',
  },
  miniStat: { flex: 1, alignItems: 'center' },
  miniStatValue: { fontSize: 15, fontWeight: '600', color: '#333' },
  miniStatLabel: { fontSize: 11, color: '#888', marginTop: 2 },
});
