/**
 * Player Profile Store — manages player profile and bag configuration.
 * Persisted to SQLite for offline access.
 */

import { create } from 'zustand';
import type { PlayerProfile, Club, BagTemplate } from '@shared-types/player';
import { loadProfile, saveProfile } from '../db/profile-db';

interface ProfileState {
  profile: PlayerProfile | null;
  isLoaded: boolean;

  setProfile: (profile: PlayerProfile) => void;
  updateHandicap: (handicap: number) => void;
  updateClub: (clubId: string, updates: Partial<Club>) => void;
  addClub: (club: Club) => void;
  removeClub: (clubId: string) => void;
  applyTemplate: (template: BagTemplate) => void;
  loadFromDb: () => Promise<void>;
  saveToDb: () => Promise<void>;
}

export const useProfileStore = create<ProfileState>((set, get) => ({
  profile: null,
  isLoaded: false,

  setProfile: (profile) => {
    set({ profile, isLoaded: true });
    saveProfile(profile).catch(console.error);
  },

  updateHandicap: (handicap) =>
    set((state) => {
      if (!state.profile) return state;
      return {
        profile: { ...state.profile, handicap, updated_at: new Date().toISOString() },
      };
    }),

  updateClub: (clubId, updates) =>
    set((state) => {
      if (!state.profile) return state;
      return {
        profile: {
          ...state.profile,
          clubs: state.profile.clubs.map((c) => (c.id === clubId ? { ...c, ...updates } : c)),
          updated_at: new Date().toISOString(),
        },
      };
    }),

  addClub: (club) =>
    set((state) => {
      if (!state.profile) return state;
      if (state.profile.clubs.length >= 14) return state; // Max 14 clubs per rules of golf
      return {
        profile: {
          ...state.profile,
          clubs: [...state.profile.clubs, club],
          updated_at: new Date().toISOString(),
        },
      };
    }),

  removeClub: (clubId) =>
    set((state) => {
      if (!state.profile) return state;
      return {
        profile: {
          ...state.profile,
          clubs: state.profile.clubs.filter((c) => c.id !== clubId),
          updated_at: new Date().toISOString(),
        },
      };
    }),

  applyTemplate: (template) =>
    set((state) => {
      if (!state.profile) return state;
      const clubs: Club[] = template.clubs.map((c, i) => ({
        ...c,
        id: `club_${Date.now()}_${i}`,
      }));
      return {
        profile: {
          ...state.profile,
          clubs,
          updated_at: new Date().toISOString(),
        },
      };
    }),

  loadFromDb: async () => {
    try {
      const profile = await loadProfile();
      if (profile) {
        set({ profile, isLoaded: true });
      } else {
        set({ isLoaded: true });
      }
    } catch (error) {
      console.error('Failed to load profile from DB:', error);
      set({ isLoaded: true });
    }
  },

  saveToDb: async () => {
    const { profile } = get();
    if (profile) {
      await saveProfile(profile);
    }
  },
}));
