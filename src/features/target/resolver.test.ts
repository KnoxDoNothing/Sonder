import { describe, expect, it, vi } from 'vitest';
import type { LibraryEntry } from '@/data/targets/manifest';
import { AiError, type TargetAttrs } from '@/types/ai';
import { PRIMARY_LEVELS, matchLibrary, type LibraryQuery } from './library';
import { isUsableImage, resolveTarget, type CachedTarget, type ResolverDeps } from './resolver';

const ATTRS: TargetAttrs = { sceneId: 'cafe', styleId: 'korean', shotType: 'half', category: 'sitting', bodyDirection: 'threeQuarter', headDirection: 'camera', cameraPosition: 'eyeLevel', armL: 'hold', armR: 'down', legs: 'sitCross', seated: true };
const Q: LibraryQuery = { taskId: 'cafe-01', poseId: 'pose-x', sceneId: 'cafe', styleId: 'korean', shotType: 'half' };
const entry = (o: Partial<LibraryEntry> = {}): LibraryEntry => ({
  id: 'e1', file: 'e1.jpg', sceneId: 'cafe', styleId: 'korean', description: '範例', license: { name: 'CC0', attribution: 'x' }, width: 800, height: 1200, ...o,
});
const buf = (n = 4) => new Uint8Array(n).buffer;

function make(over: Partial<ResolverDeps> = {}, opts: { dim?: { width: number; height: number } } = {}) {
  const store = new Map<string, CachedTarget>();
  const fetchImage = vi.fn(async (url: string) => ({ bytes: buf(), mime: url.endsWith('.png') ? 'image/png' : 'image/jpeg' }));
  const decode = vi.fn(async () => opts.dim ?? { width: 1024, height: 1536 });
  const generate = vi.fn(async () => ({ status: 'ready' as const, url: 'https://cdn/x.jpg' }));
  const sleep = vi.fn(async () => {});
  const deps: ResolverDeps = {
    library: [], fetchImage, decode, generate, sleep,
    hasGenerateConsent: () => true,
    cache: { get: async (k) => store.get(k), put: async (v) => void store.set(v.key, v), delete: async (k) => void store.delete(k) },
    ...over,
  };
  return { deps, store, fetchImage, decode, generate, sleep };
}
const run = (deps: ResolverDeps, extra: Partial<Parameters<typeof resolveTarget>[1]> = {}, signal?: AbortSignal) =>
  resolveTarget(deps, { attrs: ATTRS, key: 'k1', query: Q, ...extra }, signal);

describe('library matching', () => {
  it('prefers exact task > pose > same shot type > same scene+style', () => {
    const list = [entry({ id: 'a' }), entry({ id: 'b', shotType: 'half' }), entry({ id: 'c', poseId: 'pose-x' }), entry({ id: 'd', taskId: 'cafe-01' })];
    expect(matchLibrary(list, Q, ['exact', 'pose', 'similar', 'scene-style'])?.entry.id).toBe('d');
    expect(matchLibrary(list.slice(0, 3), Q, ['exact', 'pose', 'similar', 'scene-style'])?.entry.id).toBe('c');
    expect(matchLibrary(list.slice(0, 2), Q, ['exact', 'pose', 'similar', 'scene-style'])).toMatchObject({ level: 'similar' });
    expect(matchLibrary(list.slice(0, 1), Q, ['exact', 'pose', 'similar', 'scene-style'])).toMatchObject({ level: 'scene-style' });
  });
  it('never matches a different scene or a different style, even for the same task or pose', () => {
    const list = [entry({ sceneId: 'beach', taskId: 'cafe-01', poseId: 'pose-x' }), entry({ styleId: 'japanese', taskId: 'cafe-01', poseId: 'pose-x' })];
    expect(matchLibrary(list, Q, ['exact', 'pose', 'similar', 'scene-style'])).toBeNull();
  });
  it('a scene+style-only photo is not a primary match', () => {
    expect(matchLibrary([entry()], Q, PRIMARY_LEVELS)).toBeNull();
  });
});

describe('isUsableImage', () => {
  it('accepts normal photos and rejects tiny or extreme shapes', () => {
    expect(isUsableImage(1024, 1536)).toBe(true);
    expect(isUsableImage(256, 256)).toBe(true);
    expect(isUsableImage(255, 1000)).toBe(false);
    expect(isUsableImage(1000, 255)).toBe(false);
    expect(isUsableImage(3000, 1000)).toBe(false);
    expect(isUsableImage(1000, 3000)).toBe(false);
    expect(isUsableImage(NaN, 500)).toBe(false);
  });
});

describe('resolveTarget', () => {
  it('uses a licensed photo made for the task, without any network call to the AI or consent', async () => {
    const m = make({ library: [entry({ taskId: 'cafe-01', file: 'cafe-01.jpg' })], hasGenerateConsent: () => false });
    const r = await run(m.deps);
    expect(r).toMatchObject({ status: 'ready', source: 'library', approximate: false, url: '/targets/cafe-01.jpg', description: '範例' });
    expect(m.generate).not.toHaveBeenCalled();
  });
  it('reports consent as the reason when nothing local exists and the user has not allowed generation', async () => {
    const m = make({ hasGenerateConsent: () => false });
    expect(await run(m.deps)).toEqual({ status: 'failed', reason: 'consent', fallbackAvailable: false });
    expect(m.generate).not.toHaveBeenCalled();
    expect(m.fetchImage).not.toHaveBeenCalled();
  });
  it('generates, verifies the image really decodes, caches it, and later serves it from the device', async () => {
    const m = make();
    const r = await run(m.deps);
    expect(r).toMatchObject({ status: 'ready', source: 'ai-generated', approximate: false, url: 'https://cdn/x.jpg' });
    expect(m.decode).toHaveBeenCalled();
    expect(m.store.has('k1')).toBe(true);

    const again = make({ hasGenerateConsent: () => false, cache: { get: async (k) => m.store.get(k), put: async () => {}, delete: async () => {} } });
    const r2 = await run(again.deps);
    expect(r2).toMatchObject({ status: 'ready', source: 'ai-generated' });
    expect(again.generate).not.toHaveBeenCalled();
    expect(again.fetchImage).not.toHaveBeenCalled();
  });
  it('keeps polling while the server is still generating, with a bounded wait between polls', async () => {
    const m = make();
    m.generate.mockResolvedValueOnce({ status: 'generating', retryAfterSec: 1 } as never).mockResolvedValueOnce({ status: 'generating', retryAfterSec: 99 } as never);
    const r = await run(m.deps);
    expect(r.status).toBe('ready');
    expect(m.generate).toHaveBeenCalledTimes(3);
    expect((m.sleep.mock.calls as unknown as number[][]).map((c) => c[0])).toEqual([2000, 15000]);
  });
  it('fails with "timeout" when the server never finishes', async () => {
    const m = make({ maxPolls: 3 });
    m.generate.mockResolvedValue({ status: 'generating', retryAfterSec: 5 } as never);
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'timeout' });
    expect(m.generate).toHaveBeenCalledTimes(3);
  });
  it.each([
    ['daily-cap', 'daily-cap'], ['busy', 'busy'], ['rate', 'busy'], ['refused', 'refused'], ['network', 'network'],
    ['timeout', 'timeout'], ['not-configured', 'not-configured'], ['unavailable', 'unavailable'], ['invalid-output', 'unavailable'],
  ] as const)('maps the AI error %s to the failure reason %s', async (kind, reason) => {
    const m = make();
    m.generate.mockRejectedValue(new AiError(kind));
    expect(await run(m.deps)).toEqual({ status: 'failed', reason, fallbackAvailable: false });
  });
  it('never reports ready for a downloaded image that is too small, and does not cache it', async () => {
    const m = make({}, { dim: { width: 100, height: 100 } });
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'invalid-image' });
    expect(m.store.size).toBe(0);
  });
  it('never reports ready for bytes that do not decode', async () => {
    const m = make();
    m.decode.mockRejectedValue(new Error('bad'));
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'invalid-image' });
    expect(m.store.size).toBe(0);
  });
  it('treats a download failure as a network failure', async () => {
    const m = make();
    m.fetchImage.mockRejectedValue(new Error('offline'));
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'network' });
  });
  it('after a generation failure, uses a licensed same-scene same-style photo and marks it approximate', async () => {
    const m = make({ library: [entry({ file: 'near.jpg', description: '同場景同風格' })] });
    m.generate.mockRejectedValue(new AiError('unavailable'));
    expect(await run(m.deps)).toMatchObject({ status: 'ready', source: 'library-fallback', approximate: true, url: '/targets/near.jpg', description: '同場景同風格' });
  });
  it('does NOT use a different scene or style as the fallback', async () => {
    const m = make({ library: [entry({ sceneId: 'beach' }), entry({ styleId: 'japanese' })] });
    m.generate.mockRejectedValue(new AiError('unavailable'));
    expect(await run(m.deps)).toEqual({ status: 'failed', reason: 'unavailable', fallbackAvailable: false });
  });
  it('does not silently use an approximate photo when generation is simply not allowed; it offers it instead', async () => {
    const m = make({ library: [entry()], hasGenerateConsent: () => false });
    const r = await run(m.deps);
    expect(r).toEqual({ status: 'failed', reason: 'consent', fallbackAvailable: true });
    const chosen = await run(m.deps, { fallbackOnly: true });
    expect(chosen).toMatchObject({ status: 'ready', source: 'library-fallback', approximate: true });
    expect(m.generate).not.toHaveBeenCalled();
  });
  it('a scene+style-only library photo does not replace generation when generation works', async () => {
    const m = make({ library: [entry()] });
    expect(await run(m.deps)).toMatchObject({ source: 'ai-generated' });
  });
  it('a broken library file is skipped (not reported ready) and the next source is tried', async () => {
    const m = make({ library: [entry({ taskId: 'cafe-01' })] });
    m.fetchImage.mockImplementation(async (url: string) => {
      if (url.startsWith('/targets/')) throw new Error('404');
      return { bytes: buf(), mime: 'image/jpeg' };
    });
    expect(await run(m.deps)).toMatchObject({ status: 'ready', source: 'ai-generated' });
  });
  it('drops a corrupt cached copy and regenerates', async () => {
    const m = make();
    m.store.set('k1', { key: 'k1', image: { bytes: buf(), mime: 'image/jpeg', width: 1, height: 1 }, url: 'u', source: 'ai-generated', savedAt: 1 });
    m.decode.mockRejectedValueOnce(new Error('corrupt'));
    const r = await run(m.deps);
    expect(r).toMatchObject({ status: 'ready', url: 'https://cdn/x.jpg' });
    expect(m.generate).toHaveBeenCalledTimes(1);
  });
  it('a library file that decodes to an unusable size is not reported ready', async () => {
    const m = make({ library: [entry({ taskId: 'cafe-01' })], hasGenerateConsent: () => false }, { dim: { width: 50, height: 50 } });
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'consent' });
  });
  it('removes a corrupt cached copy even when regeneration then fails', async () => {
    const m = make();
    m.store.set('k1', { key: 'k1', image: { bytes: buf(), mime: 'image/jpeg', width: 1, height: 1 }, url: 'u', source: 'ai-generated', savedAt: 1 });
    m.decode.mockRejectedValueOnce(new Error('corrupt'));
    m.generate.mockRejectedValue(new AiError('network'));
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'network' });
    expect(m.store.has('k1')).toBe(false);
  });
  it('propagates cancellation instead of turning it into a failure', async () => {
    const m = make();
    const abort = Object.assign(new Error('aborted'), { name: 'AbortError' });
    m.generate.mockRejectedValue(abort);
    await expect(run(m.deps)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('the person\'s own photo, device-only lookups and quota', () => {
  const mine = (taskKey = 'cafe.korean.cafe-01') => ({ key: taskKey, image: { bytes: buf(), mime: 'image/jpeg', width: 800, height: 1200 }, savedAt: 1 });
  const userStore = (initial?: ReturnType<typeof mine>) => {
    const m = new Map(initial ? [[initial.key, initial]] : []);
    return Object.assign({ get: vi.fn(async (k: string) => m.get(k)), delete: vi.fn(async (k: string) => void m.delete(k)) }, { m });
  };

  it('an imported photo wins over the licensed library, the saved AI copy and the server — with no consent and no network', async () => {
    const us = userStore(mine());
    const m = make({ library: [entry({ taskId: 'cafe-01' })], userTargets: us, hasGenerateConsent: () => false });
    m.store.set('k1', { key: 'k1', image: { bytes: buf(), mime: 'image/jpeg', width: 1, height: 1 }, url: 'https://old', source: 'ai-generated', savedAt: 1 });
    const r = await run(m.deps, { taskKey: 'cafe.korean.cafe-01' });
    expect(r).toMatchObject({ status: 'ready', source: 'user-imported', approximate: false });
    expect(m.fetchImage).not.toHaveBeenCalled();
    expect(m.generate).not.toHaveBeenCalled();
  });
  it('is looked up by TASK, so a photo imported for another task is never used', async () => {
    const us = userStore(mine('cafe.korean.cafe-02'));
    const m = make({ userTargets: us, hasGenerateConsent: () => false });
    expect(await run(m.deps, { taskKey: 'cafe.korean.cafe-01' })).toMatchObject({ status: 'failed', reason: 'consent' });
    expect(us.get).toHaveBeenCalledWith('cafe.korean.cafe-01');
  });
  it('without a task key the import is simply not consulted', async () => {
    const us = userStore(mine());
    const m = make({ userTargets: us, hasGenerateConsent: () => false });
    expect(await run(m.deps)).toMatchObject({ status: 'failed', reason: 'consent' });
    expect(us.get).not.toHaveBeenCalled();
  });
  it('an unusable or unreadable import is dropped and the next source is tried', async () => {
    const us = userStore(mine());
    const m = make({ userTargets: us, library: [entry({ taskId: 'cafe-01' })] }, { dim: { width: 100, height: 100 } });
    // the import decodes to 100x100 (too small) and so does the library file: nothing is "ready"
    const r = await run(m.deps, { taskKey: 'cafe.korean.cafe-01' });
    expect(r.status).not.toBe('ready');
    expect(us.delete).toHaveBeenCalledWith('cafe.korean.cafe-01');
    expect(us.m.size).toBe(0);

    const us2 = userStore(mine());
    const m2 = make({ userTargets: us2 });
    m2.decode.mockRejectedValueOnce(new Error('corrupt'));
    const r2 = await run(m2.deps, { taskKey: 'cafe.korean.cafe-01' });
    expect(r2.status).toBe('ready'); // fell through to generation
    expect(r2).toMatchObject({ source: 'ai-generated' });
    expect(us2.delete).toHaveBeenCalled();
  });
  it('a storage error while reading the import does not break the lookup', async () => {
    const us = { get: vi.fn(async () => { throw new Error('idb'); }), delete: vi.fn(async () => {}) };
    const m = make({ userTargets: us });
    expect(await run(m.deps, { taskKey: 'cafe.korean.cafe-01' })).toMatchObject({ status: 'ready', source: 'ai-generated' });
  });

  it('localOnly never asks for consent and never contacts the server; a miss is "not-generated"', async () => {
    const m = make({ hasGenerateConsent: () => true });
    expect(await run(m.deps, { localOnly: true })).toEqual({ status: 'failed', reason: 'not-generated', fallbackAvailable: false });
    expect(m.generate).not.toHaveBeenCalled();
    expect(m.fetchImage).not.toHaveBeenCalled();
  });
  it('localOnly still finds the library photo, the saved AI copy and the import', async () => {
    const lib = make({ library: [entry({ taskId: 'cafe-01' })] });
    expect(await run(lib.deps, { localOnly: true })).toMatchObject({ status: 'ready', source: 'library' });
    const cached = make();
    cached.store.set('k1', { key: 'k1', image: { bytes: buf(), mime: 'image/jpeg', width: 1, height: 1 }, url: 'https://old', source: 'ai-generated', savedAt: 1 });
    expect(await run(cached.deps, { localOnly: true })).toMatchObject({ status: 'ready', source: 'ai-generated' });
    expect(cached.generate).not.toHaveBeenCalled();
  });

  it('a used-up AI allowance is its own reason (not "unavailable")', async () => {
    const m = make({ generate: vi.fn(async () => { throw new AiError('quota'); }) });
    expect(await run(m.deps)).toEqual({ status: 'failed', reason: 'quota', fallbackAvailable: false });
  });
});
