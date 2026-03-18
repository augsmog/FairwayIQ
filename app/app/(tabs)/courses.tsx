import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useProfileStore } from '../../src/shared/store/profile-store';
import { useRoundStore } from '../../src/shared/store/round-store';
import { useContextStore } from '../../src/shared/store/context-store';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:58460';

interface CourseItem {
  id: string;
  name: string;
  par: number;
  tier: 'gold' | 'silver' | 'bronze';
  lat: number;
  lon: number;
  pars?: number[];
}

export default function CoursesScreen() {
  const router = useRouter();
  const profile = useProfileStore((s) => s.profile);
  const startRound = useRoundStore((s) => s.startRound);
  const startContext = useContextStore((s) => s.startRound);
  const isActiveRound = useContextStore((s) => s.isActive);

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Fetch courses from backend API
  useEffect(() => {
    async function fetchCourses() {
      try {
        const res = await fetch(`${API_URL}/api/courses`);
        if (res.ok) {
          const data = await res.json();
          setCourses(data.courses.map((c: any) => ({
            id: c.id,
            name: c.name,
            par: c.par,
            tier: c.tier ?? 'bronze',
            lat: c.lat,
            lon: c.lon,
            pars: c.pars,
          })));
        }
      } catch {
        // Fallback to hardcoded if API is down
        setCourses([
          { id: 'pebble-beach', name: 'Pebble Beach Golf Links', par: 72, tier: 'gold', lat: 36.5683, lon: -121.9506, pars: [4, 5, 3, 4, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5] },
          { id: 'augusta-national', name: 'Augusta National', par: 72, tier: 'gold', lat: 33.5032, lon: -82.0232 },
          { id: 'tpc-sawgrass', name: 'TPC Sawgrass Stadium', par: 72, tier: 'silver', lat: 30.1975, lon: -81.3945 },
        ]);
      } finally {
        setLoading(false);
      }
    }
    fetchCourses();
  }, []);

  const handleStartRound = async (course: CourseItem) => {
    if (!profile) {
      Alert.alert('Profile Required', 'Set up your player profile and bag first.', [
        { text: 'Go to Profile', onPress: () => router.push('/profile') },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }

    if (isActiveRound) {
      Alert.alert('Round in Progress', 'You already have an active round.', [
        { text: 'Continue Current', onPress: () => router.push(`/round/${course.id}`) },
        {
          text: 'Start New', style: 'destructive',
          onPress: async () => {
            const pars = course.pars ?? Array(18).fill(4);
            await startRound(course.id, profile.id, 'white', pars);
            startContext(profile.name, profile.handicap, profile.dominant_hand);
            router.push(`/round/${course.id}`);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }

    const pars = course.pars ?? Array(18).fill(4);
    await startRound(course.id, profile.id, 'white', pars);
    startContext(profile.name, profile.handicap, profile.dominant_hand);
    router.push(`/round/${course.id}`);
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color="#1a472a" />
        <Text style={{ color: '#666', marginTop: 12 }}>Loading courses...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>Available Courses ({courses.length})</Text>
      <FlatList
        data={courses}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.courseCard} onPress={() => handleStartRound(item)}>
            <View style={styles.courseHeader}>
              <Text style={styles.courseName}>{item.name}</Text>
              <TierBadge tier={item.tier} />
            </View>
            <Text style={styles.courseDetail}>Par {item.par}</Text>
            <View style={styles.playButton}>
              <Text style={styles.playButtonText}>Start Round</Text>
            </View>
          </Pressable>
        )}
        contentContainerStyle={{ padding: 16 }}
      />
    </View>
  );
}

function TierBadge({ tier }: { tier: 'gold' | 'silver' | 'bronze' }) {
  const colors = { gold: '#DAA520', silver: '#A9A9A9', bronze: '#CD7F32' };
  return (
    <View style={[styles.badge, { backgroundColor: colors[tier] }]}>
      <Text style={styles.badgeText}>{tier}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f0' },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1a472a', padding: 16, paddingBottom: 0 },
  courseCard: {
    backgroundColor: '#fff', padding: 16, borderRadius: 10, marginBottom: 10,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  courseHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  courseName: { fontSize: 16, fontWeight: '600', color: '#333', flex: 1 },
  courseDetail: { fontSize: 14, color: '#777', marginTop: 4 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold', textTransform: 'uppercase' },
  playButton: { marginTop: 12, backgroundColor: '#1a472a', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  playButtonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
});
