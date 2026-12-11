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
