import { describe, expect, it } from 'vitest';
import { PoseModelError, fetchPoseModel } from './model';

const zip = (n: number) => { const b = new Uint8Array(n); b.set([0x50, 0x4b, 0x03, 0x04]); return b; };
const resp = (body: BodyInit, init: ResponseInit = {}) => (async () => new Response(body, { status: 200, ...init })) as unknown as typeof fetch;
const kind = async (p: Promise<unknown>) => (await p.then(() => null, (e: PoseModelError) => e.kind));

describe('fetchPoseModel', () => {
  it('accepts a zip bundle of realistic size', async () => {
    const b = await fetchPoseModel(resp(zip(600_000), { headers: { 'content-type': 'application/octet-stream' } }));
    expect(b.length).toBe(600_000);
  });
  it('reports "missing" for a 404, a network failure, or an HTML page served in place of the file', async () => {
    expect(await kind(fetchPoseModel(resp('nope', { status: 404 })))).toBe('model-missing');
    expect(await kind(fetchPoseModel((async () => { throw new TypeError('offline'); }) as unknown as typeof fetch))).toBe('model-missing');
    expect(await kind(fetchPoseModel(resp('<html></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })))).toBe('model-missing');
  });
  it('reports "invalid" for a file that is too small or not a zip bundle', async () => {
    expect(await kind(fetchPoseModel(resp(zip(1000))))).toBe('model-invalid');
    expect(await kind(fetchPoseModel(resp(new Uint8Array(700_000))))).toBe('model-invalid');
  });
});

import { downloadPoseModel, isPlausibleModel, loadPoseModel, OFFICIAL_MODEL_URL, type ModelStore } from './model';

function memStore(initial: Uint8Array | null = null, failPut = false): ModelStore & { data: Uint8Array | null; source: string | null; cleared: number } {
  const s = {
    data: initial, source: null as string | null, cleared: 0,
    get: async () => s.data,
    put: async (b: Uint8Array, url: string) => { if (failPut) throw new Error('quota'); s.data = b; s.source = url; },
    clear: async () => { s.data = null; s.cleared++; },
  };
  return s;
}
const shipped = (b: Uint8Array | null) => (async (url: RequestInfo | URL) => (b && String(url).startsWith('/') ? new Response(b as unknown as BodyInit, { status: 200 }) : new Response('x', { status: 404 }))) as unknown as typeof fetch;

describe('isPlausibleModel', () => {
  it('needs a zip header and a realistic size', () => {
    expect(isPlausibleModel(zip(600_000))).toBe(true);
    expect(isPlausibleModel(zip(499_999))).toBe(false);
    expect(isPlausibleModel(zip(61_000_000))).toBe(false);
    expect(isPlausibleModel(new Uint8Array(700_000))).toBe(false);
  });
});

describe('loadPoseModel', () => {
  it('prefers the downloaded copy and does not touch the network', async () => {
    let calls = 0;
    const f = (async () => { calls++; return new Response('x'); }) as unknown as typeof fetch;
    const b = await loadPoseModel({ store: memStore(zip(600_000)), fetch: f });
    expect(b.length).toBe(600_000);
    expect(calls).toBe(0);
  });
  it('falls back to the shipped file when nothing is stored', async () => {
    expect((await loadPoseModel({ store: memStore(), fetch: shipped(zip(700_000)) })).length).toBe(700_000);
  });
  it('drops a corrupted stored copy and falls back', async () => {
    const st = memStore(new Uint8Array(900_000));
    expect((await loadPoseModel({ store: st, fetch: shipped(zip(700_000)) })).length).toBe(700_000);
    expect(st.cleared).toBe(1);
  });
  it('reports "missing" when there is neither', async () => {
    expect(await kind(loadPoseModel({ store: memStore(), fetch: shipped(null) }))).toBe('model-missing');
  });
  it('survives a broken storage layer', async () => {
    const broken: ModelStore = { get: async () => { throw new Error('idb'); }, put: async () => {}, clear: async () => {} };
    expect((await loadPoseModel({ store: broken, fetch: shipped(zip(700_000)) })).length).toBe(700_000);
  });
});

describe('downloadPoseModel', () => {
  const official = (b: Uint8Array | null, seen: string[] = []) => (async (url: RequestInfo | URL) => { seen.push(String(url)); return b ? new Response(b as unknown as BodyInit, { status: 200 }) : new Response('x', { status: 403 }); }) as unknown as typeof fetch;
  it('fetches from the official URL and stores the bytes with their source', async () => {
    const seen: string[] = [];
    const st = memStore();
    await downloadPoseModel({ store: st, fetch: official(zip(800_000), seen), sameOriginUrl: null });
    expect(seen).toEqual([OFFICIAL_MODEL_URL]);
    expect(OFFICIAL_MODEL_URL.startsWith('https://storage.googleapis.com/mediapipe-models/')).toBe(true);
    expect(st.data?.length).toBe(800_000);
    expect(st.source).toBe(OFFICIAL_MODEL_URL);
  });
  it('stores nothing when the download is not a model', async () => {
    const st = memStore();
    expect(await kind(downloadPoseModel({ store: st, fetch: official(new Uint8Array(900_000)), sameOriginUrl: null }))).toBe('model-invalid');
    expect(await kind(downloadPoseModel({ store: st, fetch: official(null), sameOriginUrl: null }))).toBe('model-missing');
    expect(st.data).toBeNull();
  });
  it('says so when it could not be kept', async () => {
    expect(await kind(downloadPoseModel({ store: memStore(null, true), fetch: official(zip(800_000)), sameOriginUrl: null }))).toBe('model-missing');
  });
  it('tries the app\'s own address first (no cross-origin problem) and only then Google directly', async () => {
    const seen: string[] = [];
    const st = memStore();
    const f = (async (url: RequestInfo | URL) => { seen.push(String(url)); return String(url).startsWith('/') ? new Response(zip(800_000) as unknown as BodyInit, { status: 200 }) : new Response('x', { status: 500 }); }) as unknown as typeof fetch;
    expect(await downloadPoseModel({ store: st, fetch: f })).toEqual({ from: 'same-origin' });
    expect(seen).toEqual(['/models/pose_landmarker_lite.task']);
    expect(st.source).toBe('/models/pose_landmarker_lite.task');
  });
  it('falls back to Google when the app\'s own address has no model (an HTML page, a 404)', async () => {
    const seen: string[] = [];
    const st = memStore();
    const f = (async (url: RequestInfo | URL) => {
      seen.push(String(url));
      if (String(url).startsWith('/')) return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response(zip(800_000) as unknown as BodyInit, { status: 200 });
    }) as unknown as typeof fetch;
    expect(await downloadPoseModel({ store: st, fetch: f })).toEqual({ from: 'official' });
    expect(seen).toEqual(['/models/pose_landmarker_lite.task', OFFICIAL_MODEL_URL]);
    expect(st.source).toBe(OFFICIAL_MODEL_URL);
  });
  it('reports a failure of both, storing nothing', async () => {
    const st = memStore();
    const f = (async () => { throw new TypeError('blocked by CORS'); }) as unknown as typeof fetch;
    expect(await kind(downloadPoseModel({ store: st, fetch: f }))).toBe('model-missing');
    expect(st.data).toBeNull();
  });
});

describe('loadPoseModel keeps the shipped file on the device', () => {
  it('copies it into the store after the first successful load, so a later visit needs no network', async () => {
    const st = memStore();
    await loadPoseModel({ store: st, fetch: shipped(zip(700_000)) });
    await new Promise((r) => setTimeout(r, 0));
    expect(st.data?.length).toBe(700_000);
    expect(st.source).toBe('/models/pose_landmarker_lite.task');
  });
  it('a store that cannot save does not break loading', async () => {
    expect((await loadPoseModel({ store: memStore(null, true), fetch: shipped(zip(700_000)) })).length).toBe(700_000);
  });
});
