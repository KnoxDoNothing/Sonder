import { AiService } from './service';
import { cloud } from '@/services/cloud';
import { useSettingsStore } from '@/stores/settingsStore';


/**
 * App-wide AI client. It reuses the cloud service's API object so there is ONE Supabase client and ONE anonymous identity.
 * Consent is read live from settings, so withdrawing it takes effect immediately.
 */
export const ai = new AiService(cloud.apiForAi(), {
  aiUpload: () => useSettingsStore.getState().consentAiUpload,
  targetGeneration: () => useSettingsStore.getState().consentTargetGeneration,
});
