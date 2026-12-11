import { useCallback, useEffect, useRef, useState } from 'react';
import { ai } from '@/services/ai';
import { downscaleToJpeg, type Downscaled } from '@/services/ai/image';
import { toAiError } from '@/services/ai/service';
import { loadVisionNote } from '@/services/ai/notes';
import { aiErrorText, type AiProviderName, type CompareContext, type LiveCompareResult, type ResultCompareResult } from '@/types/ai';
import { useSettingsStore } from '@/stores/settingsStore';

export type CompareStage = 'idle' | 'preparing' | 'confirm' | 'sending' | 'done' | 'error';
export interface Preview { actualUrl: string; targetUrl: string }

interface Prepared { actual: Downscaled; target: Downscaled }

/**
 * One AI comparison between the target photo and an image. Nothing leaves the device until `confirm()` is called, and the
 * screen only calls it from the "agree and send this one" button, which shows exactly the two pictures being sent.
 */
export function useAiCompare<M extends 'live' | 'result'>(mode: M) {
  type R = M extends 'live' ? LiveCompareResult : ResultCompareResult;
  const [stage, setStage] = useState<CompareStage>('idle');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [data, setData] = useState<{ provider: AiProviderName; result: R } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const prepared = useRef<Prepared | null>(null);
  const abort = useRef<AbortController | null>(null);

  const revoke = useCallback(() => {
    setPreview((p) => {
      if (p) { URL.revokeObjectURL(p.actualUrl); URL.revokeObjectURL(p.targetUrl); }
      return null;
    });
    prepared.current = null;
  }, []);

  useEffect(() => () => { abort.current?.abort(); }, []);
  useEffect(() => () => revoke(), [revoke]);

  /** Shrinks both pictures and shows them for confirmation. Sends nothing. */
  const prepare = useCallback(async (args: { actual: Blob; target: Blob; mirrorActual: boolean }) => {
    setStage('preparing');
    setError(null);
    try {
      void loadVisionNote().then(setNote);
      const [actual, target] = await Promise.all([
        downscaleToJpeg(args.actual, { maxEdge: mode === 'result' ? 1280 : 1024, maxBytes: 1_200_000, mirror: args.mirrorActual }),
        downscaleToJpeg(args.target, { maxEdge: 768, maxBytes: 700_000 }),
      ]);
      prepared.current = { actual, target };
      setPreview({
        actualUrl: URL.createObjectURL(new Blob([actual.bytes], { type: 'image/jpeg' })),
        targetUrl: URL.createObjectURL(new Blob([target.bytes], { type: 'image/jpeg' })),
      });
      setStage('confirm');
    } catch {
      setError(aiErrorText['invalid-image']);
      setStage('error');
    }
  }, [mode]);

  const cancel = useCallback(() => {
    abort.current?.abort();
    revoke();
    setStage('idle');
  }, [revoke]);

  /** The user agreed to send exactly these two pictures. */
  const confirm = useCallback(async (context: CompareContext) => {
    const p = prepared.current;
    if (!p) return;
    useSettingsStore.getState().setConsentAiUpload(true);
    setStage('sending');
    abort.current = new AbortController();
    try {
      const args = { target: p.target.image, actual: p.actual.image, context, userConfirmed: true as const };
      const out = mode === 'live' ? await ai.compareLive(args, abort.current.signal) : await ai.compareResult(args, abort.current.signal);
      setData(out as { provider: AiProviderName; result: R });
      setStage('done');
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return;
      setError(aiErrorText[toAiError(e).kind]);
      setStage('error');
    } finally {
      revoke(); // the pictures are dropped from memory as soon as the answer (or error) is in
    }
  }, [mode, revoke]);

  const clear = useCallback(() => { setData(null); setError(null); setStage('idle'); }, []);

  return { stage, preview, data, error, note, prepare, confirm, cancel, clear };
}
