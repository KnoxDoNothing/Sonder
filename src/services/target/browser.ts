import { db } from '@/services/storage/db';
import type { CachedTarget, ResolverDeps, UserTarget } from '@/features/target/resolver';

const MAX_BYTES = 8 * 1024 * 1024;

export async function fetchImage(url: string, signal?: AbortSignal): Promise<{ bytes: ArrayBuffer; mime: string }> {
  const res = await fetch(url, { signal, credentials: 'omit' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('not an image');
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength < 1000 || bytes.byteLength > MAX_BYTES) throw new Error('bad size');
  return { bytes, mime };
}

/** Really decodes the picture; a file that merely has an image content-type but is broken fails here. */
export async function decodeImage(bytes: ArrayBuffer, mime: string): Promise<{ width: number; height: number }> {
  const blob = new Blob([bytes], { type: mime });
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    const dim = { width: bmp.width, height: bmp.height };
    bmp.close();
    return dim;
  }
  const url = URL.createObjectURL(blob);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('decode failed'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const targetCache: ResolverDeps['cache'] = {
  get: (key) => db.targets.get(key),
  put: async (v: CachedTarget) => {
    await db.targets.put(v);
    // Keep the cache small: generated references are re-fetchable, so evict the oldest beyond 60.
    const n = await db.targets.count();
    if (n > 60) {
      const old = await db.targets.orderBy('savedAt').limit(n - 60).primaryKeys();
      await db.targets.bulkDelete(old);
    }
  },
  delete: (key) => db.targets.delete(key),
};

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
  });

/** Removes every picture the person imported for themselves. Generic AI reference copies are separate: see clearGeneratedTargets. */
export async function clearImportedTargets(): Promise<void> {
  await db.userTargets.clear();
}
/** Removes the on-device copies of generated reference photos (they can be generated or fetched again). */
export async function clearGeneratedTargets(): Promise<void> {
  await db.targets.clear();
}

export const userTargetStore = {
  get: (taskKey: string) => db.userTargets.get(taskKey),
  put: (v: UserTarget) => db.userTargets.put(v),
  delete: (taskKey: string) => db.userTargets.delete(taskKey),
  /** Task keys that have an imported photo (no image data is loaded). */
  keys: () => db.userTargets.toCollection().primaryKeys(),
  clear: () => db.userTargets.clear(),
};
