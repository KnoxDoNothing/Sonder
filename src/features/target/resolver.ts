import type { LibraryEntry } from '@/data/targets/manifest';
import type { TargetAttrs } from '@/types/ai';
import { AiError } from '@/types/ai';
import { FALLBACK_LEVELS, PRIMARY_LEVELS, matchLibrary, type LibraryMatch, type LibraryQuery } from './library';
import type { TargetFailed, TargetFailure, TargetImage, TargetOutcome, TargetSource } from './types';

export interface CachedTarget {
  key: string;
  image: TargetImage;
  url: string;
  source: 'ai-generated';
  savedAt: number;
}

/** A reference photo the person supplied themselves for ONE task (e.g. made in their own Gemini or ChatGPT). Never leaves the device. */
export interface UserTarget {
  /** The task key: scene.style.task */
  key: string;
  image: TargetImage;
  savedAt: number;
}

export interface ResolverDeps {
  library: readonly LibraryEntry[];
  /** Downloads an image. Throws on any HTTP/network failure. */
  fetchImage(url: string, signal?: AbortSignal): Promise<{ bytes: ArrayBuffer; mime: string }>;
  /** Really decodes the picture. Throws if the bytes are not a displayable image. */
  decode(bytes: ArrayBuffer, mime: string): Promise<{ width: number; height: number }>;
  cache: { get(key: string): Promise<CachedTarget | undefined>; put(v: CachedTarget): Promise<void>; delete(key: string): Promise<void> };
  /** Photos the person imported for a specific task. Optional so older callers and tests keep working. */
  userTargets?: { get(taskKey: string): Promise<UserTarget | undefined>; delete(taskKey: string): Promise<void> };
  /** Asks the server to generate (or return the cached) reference. Throws AiError. */
  generate(attrs: TargetAttrs, signal?: AbortSignal): Promise<{ status: 'ready'; url: string } | { status: 'generating'; retryAfterSec: number }>;
  hasGenerateConsent(): boolean;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  /** Poll limit while the server says "generating" (default 30 polls). */
  maxPolls?: number;
  libraryBase?: string;
}

export interface ResolveInput {
  attrs: TargetAttrs;
  key: string;
  query: LibraryQuery;
  /** Skip the cloud and use only an approximate licensed photo (the user chose this after a failure). */
  fallbackOnly?: boolean;
  /** Identifies the task (scene.style.task) for user-imported photos. */
  taskKey?: string;
  /** Look only on this device: never ask for consent and never contact the server. Misses end as "not-generated". */
  localOnly?: boolean;
}

export const MIN_SIDE = 256;
export const MAX_ASPECT = 2.5;

/** A reference photo must be a real picture of usable size and shape. Anything else is refused, never shown as "ready". */
export function isUsableImage(w: number, h: number): boolean {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < MIN_SIDE || h < MIN_SIDE) return false;
  const r = w / h;
  return r >= 1 / MAX_ASPECT && r <= MAX_ASPECT;
}

const aiKindToFailure: Partial<Record<AiError['kind'], TargetFailure>> = {
  consent: 'consent',
  'not-configured': 'not-configured',
  network: 'network',
  busy: 'busy',
  rate: 'busy',
  'daily-cap': 'daily-cap',
  quota: 'quota',
  refused: 'refused',
  timeout: 'timeout',
  'invalid-output': 'unavailable',
  unavailable: 'unavailable',
  auth: 'unavailable',
};

export function failureOf(e: unknown): TargetFailure {
  if (e instanceof AiError) return aiKindToFailure[e.kind] ?? 'unavailable';
  if ((e as { name?: string })?.name === 'AbortError') throw e;
  return 'unavailable';
}

const describeLibrary = (m: LibraryMatch): string => m.entry.description;

/**
 * Finds a real reference photo for one task. Order (from the product spec):
 *   1. licensed library photo made for this task/pose
 *   2. AI-generated photo (shared server cache first), only with the user's permission
 *   3. if generation fails: a licensed same-scene, same-style photo, clearly marked approximate
 *   4. otherwise: failed, with the reason, so the screen can show a retry. Never a placeholder.
 * "ready" is returned only after the bytes were fetched AND decoded as a usable picture.
 */
export async function resolveTarget(deps: ResolverDeps, input: ResolveInput, signal?: AbortSignal, onPhase?: (p: 'library' | 'cloud') => void): Promise<TargetOutcome> {
  const base = deps.libraryBase ?? '/targets/';
  const fallback = matchLibrary(deps.library, input.query, FALLBACK_LEVELS);

  const loadLibrary = async (m: LibraryMatch, source: TargetSource, approximate: boolean) => {
    const url = `${base}${m.entry.file}`;
    try {
      const got = await deps.fetchImage(url, signal);
      const dim = await deps.decode(got.bytes, got.mime);
      if (!isUsableImage(dim.width, dim.height)) return null;
      return { status: 'ready' as const, source, url, image: { bytes: got.bytes, mime: got.mime, ...dim }, description: describeLibrary(m), approximate };
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') throw e;
      return null; // a broken library file counts as "not available", and the next source is tried
    }
  };

  const fallbackResult = async () => {
    const r = fallback ? await loadLibrary(fallback, 'library-fallback', true) : null;
    return r;
  };

  if (input.fallbackOnly) {
    return (await fallbackResult()) ?? ({ status: 'failed', reason: 'unavailable', fallbackAvailable: false } as const);
  }

  onPhase?.('library');

  // The person's own photo for this task wins over everything: it is their explicit choice.
  if (input.taskKey && deps.userTargets) {
    const mine = await deps.userTargets.get(input.taskKey).catch(() => undefined);
    if (mine) {
      try {
        const dim = await deps.decode(mine.image.bytes, mine.image.mime);
        if (isUsableImage(dim.width, dim.height)) {
          return { status: 'ready', source: 'user-imported', url: `user-import:${input.taskKey}`, image: { ...mine.image, ...dim }, description: '你自己匯入的照片（只存在這支手機）', approximate: false };
        }
      } catch {
        /* unreadable: fall through to the other sources, and drop the broken entry */
      }
      await deps.userTargets.delete(input.taskKey).catch(() => {});
    }
  }

  const primary = matchLibrary(deps.library, input.query, PRIMARY_LEVELS);
  if (primary) {
    const r = await loadLibrary(primary, 'library', false);
    if (r) return r;
  }

  // Previously generated on this device: no network, no consent needed to show it again.
  const cached = await deps.cache.get(input.key);
  if (cached) {
    try {
      const dim = await deps.decode(cached.image.bytes, cached.image.mime);
      if (isUsableImage(dim.width, dim.height)) {
        return { status: 'ready', source: 'ai-generated', url: cached.url, image: { ...cached.image, ...dim }, description: 'AI 依這個任務的場景、風格與姿勢生成的示意照片', approximate: false };
      }
    } catch {
      /* corrupt cache entry */
    }
    await deps.cache.delete(input.key).catch(() => {});
  }

  const failed = (reason: TargetFailure): TargetFailed => ({ status: 'failed', reason, fallbackAvailable: !!fallback });

  if (input.localOnly) return failed('not-generated');
  if (!deps.hasGenerateConsent()) return failed('consent');

  onPhase?.('cloud');
  try {
    let url: string | null = null;
    const maxPolls = deps.maxPolls ?? 30;
    for (let i = 0; i < maxPolls && !url; i++) {
      const r = await deps.generate(input.attrs, signal);
      if (r.status === 'ready') url = r.url;
      else await deps.sleep(Math.min(Math.max(r.retryAfterSec, 2), 15) * 1000, signal);
    }
    if (!url) return failed('timeout');

    const got = await deps.fetchImage(url, signal).catch((e) => {
      if ((e as { name?: string })?.name === 'AbortError') throw e;
      throw new AiError('network');
    });
    const dim = await deps.decode(got.bytes, got.mime).catch(() => null);
    if (!dim || !isUsableImage(dim.width, dim.height)) return failed('invalid-image');

    const image: TargetImage = { bytes: got.bytes, mime: got.mime, ...dim };
    await deps.cache.put({ key: input.key, image, url, source: 'ai-generated', savedAt: Date.now() }).catch(() => {});
    return { status: 'ready', source: 'ai-generated', url, image, description: 'AI 依這個任務的場景、風格與姿勢生成的示意照片', approximate: false };
  } catch (e) {
    const reason = failureOf(e);
    // Generation failed: a licensed same-scene, same-style photo is the next best honest answer.
    const fb = await fallbackResult();
    return fb ?? failed(reason);
  }
}
