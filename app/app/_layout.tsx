import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { runMigrations } from '../src/shared/db/schema';
import { useProfileStore } from '../src/shared/store/profile-store';

export default function RootLayout() {
  const loadFromDb = useProfileStore((s) => s.loadFromDb);

  useEffect(() => {
    runMigrations()
      .then(() => loadFromDb())
      .catch(console.error);
  }, [loadFromDb]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#1a472a' },
          headerTintColor: '#fff',
          headerTitleStyle: { fontWeight: 'bold' },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="round/[courseId]" options={{ title: 'Round', presentation: 'fullScreenModal' }} />
        <Stack.Screen name="profile/edit-bag" options={{ title: 'Edit Bag' }} />
        <Stack.Screen name="course/[courseId]" options={{ title: 'Course Details' }} />
      </Stack>
    </>
  );
}
