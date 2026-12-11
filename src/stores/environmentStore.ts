import { create } from 'zustand';
import type { AiProviderName, EnvironmentResult } from '@/types/ai';

/**
 * The latest environment analysis. In memory only: a result describes one place at one moment, and the photo it came from is
 * never kept. Reloading the app clears it.
 */
interface EnvState {
  latest: { result: EnvironmentResult; provider: AiProviderName; at: number } | null;
  set: (result: EnvironmentResult, provider: AiProviderName) => void;
  clear: () => void;
}
export const useEnvironmentStore = create<EnvState>()((set) => ({
  latest: null,
  set: (result, provider) => set({ latest: { result, provider, at: Date.now() } }),
  clear: () => set({ latest: null }),
}));
