import { CloudService } from './service';
import { createSupabaseApi } from './supabaseApi';
import { useSettingsStore } from '@/stores/settingsStore';
import { useProfileStore } from '@/stores/profileStore';
import type { ProfileBackup } from '@/types/cloud';

/** App-wide cloud service. Reading consent live means withdrawing it takes effect immediately. */
export const cloud = new CloudService(createSupabaseApi(), () => useSettingsStore.getState().consentCloudBackup);

export function currentProfileBackup(): ProfileBackup {
  const p = useProfileStore.getState().profile;
  return {
    nickname: p.nickname,
    preferences: { favoriteStyles: p.favoriteStyles, bestSide: p.bestSide, avoid: p.avoid, comfort: p.comfort, notes: p.notes },
  };
}
