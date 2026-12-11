import { describe, expect, it } from 'vitest';
import { diagnosePose, type DiagDeps } from './diagnose';
import type { ModelStore } from './model';

const zip = (n: number) => { const b = new Uint8Array(n); b.set([0x50, 0x4b, 0x03, 0x04]); return b; };
const store = (data: Uint8Array | null = null): ModelStore => ({ get: async () => data, put: async () => {}, clear: async () => {} });
const wasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
const mkFetch = (o: { model?: Uint8Array | null; wasm?: Uint8Array | 'html' | 'throw' }) =>
  (async (url: RequestInfo | URL) => {
    const u = String(url);
    if (u.endsWith('.wasm')) {
      if (o.wasm === 'throw') throw new TypeError('offline');
      if (o.wasm === 'html') return new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response((o.wasm ?? wasm) as unknown as BodyInit, { status: 200 });
    }
    return o.model ? new Response(o.model as unknown as BodyInit, { status: 200 }) : new Response('no', { status: 404 });
  }) as unknown as typeof fetch;
const okEngine = async () => ({ delegate: 'GPU' as const, startMs: 900, inferMs: 40, found: false });
const run = (d: Partial<DiagDeps>) => diagnosePose({ store: store(zip(700_000)), fetch: mkFetch({}), selfTest: okEngine, ...d });
const by = (steps: Awaited<ReturnType<typeof run>>) => Object.fromEntries(steps.map((s) => [s.id, s]));

describe('diagnosePose', () => {
  it('all good: three ok steps, with the delegate and timings', async () => {
    const s = by(await run({}));
    expect(s.model.status).toBe('ok');
    expect(s.wasm.status).toBe('ok');
    expect(s.engine.status).toBe('ok');
    expect(s.engine.detail).toContain('GPU');
    expect(s.engine.detail).toContain('40 ms');
    expect(s.engine.detail).toContain('沒偵測到人');
  });
  it('reports CPU fallback honestly, and flags a suspicious "person found" on a blank picture', async () => {
    const s = by(await run({ selfTest: async () => ({ delegate: 'CPU', startMs: 1, inferMs: 2, found: true }) }));
    expect(s.engine.detail).toContain('GPU 不能用');
    expect(s.engine.detail).toContain('可疑');
  });
  it('no model anywhere: model fails with advice, the engine is skipped (not guessed)', async () => {
    let started = false;
    const s = by(await run({ store: store(null), fetch: mkFetch({ model: null }), selfTest: async () => { started = true; return okEngine(); } }));
    expect(s.model.status).toBe('fail');
    expect(s.model.detail).toContain('下載姿勢模型');
    expect(s.engine.status).toBe('skipped');
    expect(started).toBe(false);
  });
  it('a model file that is not a model is "invalid", not "missing"', async () => {
    const s = by(await run({ store: store(null), fetch: mkFetch({ model: new Uint8Array(900_000) }) }));
    expect(s.model.status).toBe('fail');
    expect(s.model.detail).toContain('不是有效的模型');
  });
  it('model served with the app (nothing stored yet) is used and reported', async () => {
    const s = by(await run({ store: store(null), fetch: mkFetch({ model: zip(800_000) }) }));
    expect(s.model.status).toBe('ok');
    expect(s.model.detail).toContain('從本站取得');
  });
  it('a WASM address that returns a web page, or no network, fails that step and skips the engine', async () => {
    for (const w of ['html', 'throw'] as const) {
      const s = by(await run({ fetch: mkFetch({ wasm: w }) }));
      expect(s.wasm.status).toBe('fail');
      expect(s.engine.status).toBe('skipped');
    }
  });
  it('the engine failing is its own failure and names the device as the place it broke', async () => {
    const s = by(await run({ selfTest: async () => { throw new Error('boom'); } }));
    expect(s.model.status).toBe('ok');
    expect(s.wasm.status).toBe('ok');
    expect(s.engine.status).toBe('fail');
    expect(s.engine.detail).toContain('這支手機');
  });
  it('a broken storage layer does not stop the check', async () => {
    const broken: ModelStore = { get: async () => { throw new Error('idb'); }, put: async () => {}, clear: async () => {} };
    const s = by(await run({ store: broken, fetch: mkFetch({ model: zip(800_000) }) }));
    expect(s.model.status).toBe('ok');
  });
});
