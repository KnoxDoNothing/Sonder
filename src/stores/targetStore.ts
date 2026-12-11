import { create } from 'zustand';
import { libraryManifest } from '@/data/targets/manifest';
import { resolveTarget, type ResolveInput, type ResolverDeps } from '@/features/target/resolver';
import type { TargetState } from '@/features/target/types';
import { ai } from '@/services/ai';
import { decodeImage, fetchImage, sleep, targetCache, userTargetStore } from '@/services/target/browser';
import { useSettingsStore } from '@/stores/settingsStore';

export function appResolverDeps(): ResolverDeps {
  return {
    library: libraryManifest,
    fetchImage,
    decode: decodeImage,
    cache: targetCache,
    userTargets: userTargetStore,
    generate: (attrs, signal) => ai.generateTarget(attrs, signal),
    hasGenerateConsent: () => useSettingsStore.getState().consentTargetGeneration,
    sleep,
  };
}

interface TargetStoreState {
  /** Per task key. In memory only: the picture bytes are large and are re-found from the library or the on-device cache. */
  states: Record<string, TargetState>;
  load(key: string, input: ResolveInput, opts?: { deps?: ResolverDeps }): Promise<void>;
  /** Cancels any running lookup for this key and forgets its state. */
  forget(key: string): void;
}

const inflight = new Map<string, { controller: AbortController; promise: Promise<void> }>();

export const useTargetStore = create<TargetStoreState>()((set, get) => ({
  states: {},

  load(key, input, opts) {
    const existing = inflight.get(key);
    if (existing) return existing.promise;
    // A task that is already "ready" stays ready; failures are retried by calling load again.
    if (get().states[key]?.status === 'ready' && !input.fallbackOnly) return Promise.resolve();

    const controller = new AbortController();
    set((s) => ({ states: { ...s.states, [key]: { status: 'generating', phase: 'library' } } }));
    const promise = (async () => {
      try {
        const out = await resolveTarget(opts?.deps ?? appResolverDeps(), input, controller.signal, (phase) =>
          set((s) => (s.states[key]?.status === 'generating' ? { states: { ...s.states, [key]: { status: 'generating', phase } } } : s)),
        );
        set((s) => ({ states: { ...s.states, [key]: out } }));
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') {
          set((s) => ({ states: { ...s.states, [key]: { status: 'idle' } } }));
        } else {
          set((s) => ({ states: { ...s.states, [key]: { status: 'failed', reason: 'unavailable', fallbackAvailable: false } } }));
        }
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, { controller, promise });
    return promise;
  },

  forget(key) {
    inflight.get(key)?.controller.abort();
    set((s) => {
      const { [key]: _drop, ...rest } = s.states;
      void _drop;
      return { states: rest };
    });
  },
}));
