import { useCallback, useEffect, useRef, useState } from 'react';
import { ai } from '@/services/ai';
import { downscaleToJpeg, type Downscaled } from '@/services/ai/image';
import { toAiError } from '@/services/ai/service';
import { loadVisionNote } from '@/services/ai/notes';
import { aiErrorText } from '@/types/ai';
import { useEnvironmentStore } from '@/stores/environmentStore';
import { useSettingsStore } from '@/stores/settingsStore';

export type EnvStage = 'idle' | 'preparing' | 'confirm' | 'sending' | 'done' | 'error';

/** One environment analysis. Nothing leaves the device until `confirm()`, which the screen calls only from the confirm button. */
export function useEnvironmentAnalysis() {
  const [stage, setStage] = useState<EnvStage>('idle');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const prepared = useRef<Downscaled | null>(null);
  const abort = useRef<AbortController | null>(null);

  const revoke = useCallback(() => {
    setPreviewUrl((u) => { if (u) URL.revokeObjectURL(u); return null; });
    prepared.current = null;
  }, []);
  useEffect(() => () => { abort.current?.abort(); }, []);
  useEffect(() => () => revoke(), [revoke]);

  const prepare = useCallback(async (file: Blob) => {
    setStage('preparing');
    setError(null);
    try {
      void loadVisionNote().then(setNote);
      const d = await downscaleToJpeg(file, { maxEdge: 1024, maxBytes: 1_200_000 });
      prepared.current = d;
      setPreviewUrl(URL.createObjectURL(new Blob([d.bytes], { type: 'image/jpeg' })));
      setStage('confirm');
    } catch {
      setError(aiErrorText['invalid-image']);
      setStage('error');
    }
  }, []);

  const cancel = useCallback(() => { abort.current?.abort(); revoke(); setStage('idle'); }, [revoke]);

  const confirm = useCallback(async (selectedSceneId?: string) => {
    const d = prepared.current;
    if (!d) return;
    useSettingsStore.getState().setConsentAiUpload(true);
    setStage('sending');
    abort.current = new AbortController();
    try {
      const out = await ai.analyzeEnvironment({ image: d.image, selectedSceneId, userConfirmed: true }, abort.current.signal);
      useEnvironmentStore.getState().set(out.result, out.provider);
      setStage('done');
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return;
      setError(aiErrorText[toAiError(e).kind]);
      setStage('error');
    } finally {
      revoke();
    }
  }, [revoke]);

  const reset = useCallback(() => { setError(null); setStage('idle'); }, []);
  return { stage, previewUrl, error, note, prepare, confirm, cancel, reset };
}
