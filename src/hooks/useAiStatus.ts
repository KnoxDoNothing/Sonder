import { useEffect, useState } from 'react';
import { ai } from '@/services/ai';
import type { AiStatus } from '@/types/ai';

export type AiStatusState = { state: 'loading' } | { state: 'unavailable' } | { state: 'ok'; status: AiStatus };

/**
 * Which AI services the server has set up (public, no identity, no user data). `unavailable` = no cloud in this build,
 * offline or the server unreachable: the screens then say so instead of guessing.
 */
export function useAiStatus(): AiStatusState {
  const [s, setS] = useState<AiStatusState>({ state: ai.configured ? 'loading' : 'unavailable' } as AiStatusState);
  useEffect(() => {
    if (!ai.configured) return;
    const ac = new AbortController();
    ai.status(ac.signal).then(
      (status) => setS({ state: 'ok', status }),
      () => { if (!ac.signal.aborted) setS({ state: 'unavailable' }); },
    );
    return () => ac.abort();
  }, []);
  return s;
}

export const imageProviderLabel: Record<AiStatus['imageProvider'], string> = {
  cloudflare: 'Cloudflare FLUX（有免費額度）',
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  mock: '示範模式',
  none: '沒有設定',
};
