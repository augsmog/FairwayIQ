import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useProfileStore } from '../../src/shared/store/profile-store';
import { useContextStore } from '../../src/shared/store/context-store';

export default function HomeScreen() {
  const router = useRouter();
  const profile = useProfileStore((s) => s.profile);
  const activeRound = useContextStore((s) => s.isActive);

  return (
    <ScrollView style={styles.container}>
      {/* Active Round Banner */}
      {activeRound && (
        <Pressable
          style={styles.activeRound}
          onPress={() => {
            // TODO: Navigate to active round
          }}
        >
          <Text style={styles.activeRoundText}>Round in progress</Text>
          <Text style={styles.activeRoundSub}>Tap to return</Text>
        </Pressable>
      )}

      {/* Welcome / Setup */}
      {!profile ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Welcome to FairwayIQ</Text>
          <Text style={styles.cardText}>
            Set up your player profile and bag to get started with personalized club recommendations.
          </Text>
          <Pressable
            style={styles.button}
            onPress={() => router.push('/profile')}
          >
            <Text style={styles.buttonText}>Set Up Profile</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            {profile.name} | {profile.handicap} HCP
          </Text>
          <Text style={styles.cardText}>
            {profile.clubs.length} clubs in bag
          </Text>
        </View>
      )}

      {/* Quick Actions */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Start a Round</Text>
        <Text style={styles.cardText}>
          Select a course to begin your round with GPS rangefinder, AI caddy, and live scoring.
        </Text>
        <Pressable
          style={styles.button}
          onPress={() => router.push('/courses')}
        >
          <Text style={styles.buttonText}>Find a Course</Text>
        </Pressable>
      </View>

      {/* Features Overview */}
      <View style={styles.featureGrid}>
        <FeatureCard title="GPS Rangefinder" desc="Front/center/back distances with elevation adjustment" />
        <FeatureCard title="AI Caddy" desc="Context-aware advice that knows your position, lie, and conditions" />
        <FeatureCard title="Smart Club Recs" desc="Accounts for lie, wind, elevation, and hazards" />
        <FeatureCard title="Live Scoring" desc="Stroke play, Stableford, skins, and 20+ game types" />
      </View>
    </ScrollView>
  );
}

function FeatureCard({ title, desc }: { title: string; desc: string }) {
  return (
    <View style={styles.featureCard}>
      <Text style={styles.featureTitle}>{title}</Text>
      <Text style={styles.featureDesc}>{desc}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f0' },
  activeRound: {
    backgroundColor: '#1a472a',
    padding: 16,
    margin: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  activeRoundText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  activeRoundSub: { color: '#aad4aa', fontSize: 14, marginTop: 4 },
  card: {
    backgroundColor: '#fff',
    margin: 16,
    marginBottom: 8,
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardTitle: { fontSize: 20, fontWeight: 'bold', color: '#1a472a', marginBottom: 8 },
  cardText: { fontSize: 15, color: '#555', lineHeight: 22, marginBottom: 12 },
  button: {
    backgroundColor: '#1a472a',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  featureGrid: { padding: 16, paddingTop: 8 },
  featureCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 10,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  featureTitle: { fontSize: 16, fontWeight: '600', color: '#1a472a', marginBottom: 4 },
  featureDesc: { fontSize: 13, color: '#777', lineHeight: 18 },
});
