import { useState, useCallback } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, Alert } from 'react-native';
import { useProfileStore } from '../../src/shared/store/profile-store';
import { BAG_TEMPLATES, templateForHandicap } from '../../src/features/profile/bag-templates';
import type { Club } from '../../packages/shared-types/player';

export default function ProfileScreen() {
  const { profile, setProfile, applyTemplate } = useProfileStore();

  const [name, setName] = useState(profile?.name ?? '');
  const [handicap, setHandicap] = useState(profile?.handicap?.toString() ?? '');
  const [hand, setHand] = useState<'left' | 'right'>(profile?.dominant_hand ?? 'right');

  const handleSaveProfile = useCallback(() => {
    const hcap = Number(handicap) || 28;
    const template = templateForHandicap(hcap);

    const newProfile = {
      id: profile?.id ?? `player_${Date.now()}`,
      name: name || 'Golfer',
      handicap: hcap,
      dominant_hand: hand,
      preferences: {
        distance_unit: 'yards' as const,
        default_pin_position: 'center' as const,
      },
      clubs: profile?.clubs ?? [],
      created_at: profile?.created_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setProfile(newProfile);

    // Apply bag template if no clubs set yet
    if (newProfile.clubs.length === 0) {
      applyTemplate(template);
      Alert.alert('Profile Saved', `Applied "${template.name}" bag template with ${template.clubs.length} clubs.`);
    } else {
      Alert.alert('Profile Saved', 'Your profile has been updated.');
    }
  }, [name, handicap, hand, profile, setProfile, applyTemplate]);

  return (
    <ScrollView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Player Info</Text>

        <Text style={styles.label}>Name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Your name"
        />

        <Text style={styles.label}>Handicap</Text>
        <TextInput
          style={styles.input}
          value={handicap}
          onChangeText={setHandicap}
          keyboardType="numeric"
          placeholder="e.g., 18"
        />

        <Text style={styles.label}>Dominant Hand</Text>
        <View style={styles.toggleRow}>
          <Pressable
            style={[styles.toggle, hand === 'right' && styles.toggleActive]}
            onPress={() => setHand('right')}
          >
            <Text style={[styles.toggleText, hand === 'right' && styles.toggleTextActive]}>
              Right
            </Text>
          </Pressable>
          <Pressable
            style={[styles.toggle, hand === 'left' && styles.toggleActive]}
            onPress={() => setHand('left')}
          >
            <Text style={[styles.toggleText, hand === 'left' && styles.toggleTextActive]}>
              Left
            </Text>
          </Pressable>
        </View>

        <Pressable style={styles.saveButton} onPress={handleSaveProfile}>
          <Text style={styles.saveButtonText}>Save Profile</Text>
        </Pressable>
      </View>

      {/* Bag Overview */}
      {profile && profile.clubs.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Your Bag ({profile.clubs.length} clubs)</Text>
          {profile.clubs
            .filter((c) => c.type !== 'putter')
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((club) => (
              <ClubRow key={club.id} club={club} />
            ))}
        </View>
      )}

      {/* Bag Templates */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Quick-Start Templates</Text>
        <Text style={styles.helperText}>Select a template to pre-fill your bag distances</Text>
        {BAG_TEMPLATES.map((template) => (
          <Pressable
            key={template.name}
            style={styles.templateRow}
            onPress={() => {
              applyTemplate(template);
              Alert.alert('Template Applied', `"${template.name}" bag loaded with ${template.clubs.length} clubs.`);
            }}
          >
            <Text style={styles.templateName}>{template.name}</Text>
            <Text style={styles.templateRange}>
              HCP {template.handicap_range[0]}-{template.handicap_range[1]}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

function ClubRow({ club }: { club: Club }) {
  return (
    <View style={styles.clubRow}>
      <Text style={styles.clubName}>{club.name}</Text>
      <Text style={styles.clubDistance}>{club.carry_distance} carry</Text>
      <Text style={styles.clubShape}>{club.shot_shape}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f0' },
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
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1a472a', marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '600', color: '#555', marginBottom: 4, marginTop: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#fafafa',
  },
  toggleRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  toggle: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
  toggleActive: { backgroundColor: '#1a472a', borderColor: '#1a472a' },
  toggleText: { fontSize: 15, color: '#555' },
  toggleTextActive: { color: '#fff', fontWeight: '600' },
  saveButton: {
    backgroundColor: '#1a472a',
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 20,
  },
  saveButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  clubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  clubName: { fontSize: 15, fontWeight: '500', color: '#333', width: 100 },
  clubDistance: { fontSize: 14, color: '#555' },
  clubShape: { fontSize: 14, color: '#999', width: 60, textAlign: 'right' },
  helperText: { fontSize: 13, color: '#777', marginBottom: 12 },
  templateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  templateName: { fontSize: 15, fontWeight: '600', color: '#1a472a' },
  templateRange: { fontSize: 14, color: '#999' },
});
