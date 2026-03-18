import { View, Text, StyleSheet } from 'react-native';

export default function RoundsScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.emptyState}>
        <Text style={styles.emptyTitle}>No Rounds Yet</Text>
        <Text style={styles.emptyText}>
          Start your first round to see it here. Your round history, scores, and game results will be tracked automatically.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f0', justifyContent: 'center' },
  emptyState: { alignItems: 'center', padding: 40 },
  emptyTitle: { fontSize: 20, fontWeight: 'bold', color: '#1a472a', marginBottom: 12 },
  emptyText: { fontSize: 15, color: '#777', textAlign: 'center', lineHeight: 22 },
});
