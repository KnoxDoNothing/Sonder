import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { StyleId } from '@/types/content';

export interface WifeProfile {
  nickname: string;
  favoriteStyles: StyleId[];
  bestSide: 'left' | 'right' | 'unsure';
  avoid: string;
  comfort: 'shy' | 'ok' | 'confident';
  notes: string;
}

interface ProfileState {
  profile: WifeProfile;
  update: (patch: Partial<WifeProfile>) => void;
  reset: () => void;
}

export const defaultProfile: WifeProfile = {
  nickname: '',
  favoriteStyles: [],
  bestSide: 'unsure',
  avoid: '',
  comfort: 'ok',
  notes: '',
};

export const useProfileStore = create<ProfileState>()(
  persist(
    (set) => ({
      profile: defaultProfile,
      update: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),
      reset: () => set({ profile: defaultProfile }),
    }),
    { name: 'wifeshot-profile' },
  ),
);
