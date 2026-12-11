import { describe, expect, it } from 'vitest';
import { MemoryCloudApi } from '@/services/cloud/memoryApi';
import { AiError, type CompareContext, type JpegImage, type TargetAttrs } from '@/types/ai';
import { CloudError, FunctionHttpError } from '@/types/cloud';
import { AiService, toAiError } from './service';

const IMG: JpegImage = { data: 'QUJD'.repeat(40), mime: 'image/jpeg' };
const CTX: CompareContext = { sceneId: 'cafe', styleId: 'korean', shotType: 'half', targetIsGenerated: true };
const ATTRS: TargetAttrs = { sceneId: 'cafe', styleId: 'korean', shotType: 'half', category: 'sitting', bodyDirection: 'front', headDirection: 'camera', cameraPosition: 'eyeLevel', armL: 'down', armR: 'down', legs: 'straight', seated: false };
const diff = { aspect: 'position', observation: 'o', command: 'c', target: 'wife', severity: 2, confidence: 0.8 };

function make(consents = { aiUpload: true, targetGeneration: true }) {
  const api = new MemoryCloudApi();
  const svc = new AiService(api, { aiUpload: () => consents.aiUpload, targetGeneration: () => consents.targetGeneration });
  const on = (path: string, data: unknown, status = 200) => api.functions.set(path, () => ({ status, data }));
  return { api, svc, on, consents };
}

describe('consent is enforced in the service, not only in the UI', () => {
  it('sends no photo without the standing permission, even when the call is confirmed', async () => {
    const { api, svc, on } = make({ aiUpload: false, targetGeneration: true });
    on('ai/compare', {});
    await expect(svc.compareLive({ target: IMG, actual: IMG, context: CTX, userConfirmed: true })).rejects.toMatchObject({ kind: 'consent' });
    await expect(svc.analyzeEnvironment({ image: IMG, userConfirmed: true })).rejects.toMatchObject({ kind: 'consent' });
    await expect(svc.compareResult({ target: IMG, actual: IMG, context: CTX, userConfirmed: true })).rejects.toMatchObject({ kind: 'consent' });
    expect(api.calls.filter((c) => c.startsWith('invoke'))).toEqual([]);
    expect(api.userId).toBeNull(); // not even an anonymous identity was created
  });
  it('sends no photo without per-image confirmation, even with the standing permission', async () => {
    const { api, svc, on } = make();
    on('ai/compare', {});
    await expect(svc.compareLive({ target: IMG, actual: IMG, context: CTX, userConfirmed: false as unknown as true })).rejects.toMatchObject({ kind: 'consent' });
    await expect(svc.compareLive({ target: IMG, actual: IMG, context: CTX } as never)).rejects.toMatchObject({ kind: 'consent' });
    expect(api.calls.filter((c) => c.startsWith('invoke'))).toEqual([]);
  });
  it('asking for a reference photo needs its own permission and never contacts the server without it', async () => {
    const { api, svc, on } = make({ aiUpload: true, targetGeneration: false });
    on('ai/target', { status: 'ready', url: 'https://x/y.jpg', cached: false });
    await expect(svc.generateTarget(ATTRS)).rejects.toMatchObject({ kind: 'consent' });
    expect(api.calls).toEqual([]);
  });
  it('withdrawing consent takes effect immediately', async () => {
    const { svc, on, consents } = make();
    on('ai/target', { status: 'ready', url: 'https://x/y.jpg', cached: false });
    await expect(svc.generateTarget(ATTRS)).resolves.toMatchObject({ status: 'ready' });
    consents.targetGeneration = false;
    await expect(svc.generateTarget(ATTRS)).rejects.toMatchObject({ kind: 'consent' });
  });
  it('the target request carries only the closed attributes (no photo, no free text)', async () => {
    const { api, svc } = make();
    let sent: unknown;
    api.functions.set('ai/target', (o) => { sent = o.body; return { status: 200, data: { status: 'generating', retryAfterSec: 5 } }; });
    await svc.generateTarget(ATTRS);
    expect(sent).toEqual({ attrs: ATTRS });
  });
});

describe('responses', () => {
  it('parses a live comparison and keeps the provider label', async () => {
    const { svc, on } = make();
    on('ai/compare', { provider: 'mock', mode: 'live', result: { differences: [diff], summary: 's', confidence: 0.7, lowConfidence: false } });
    const r = await svc.compareLive({ target: IMG, actual: IMG, context: CTX, userConfirmed: true });
    expect(r.provider).toBe('mock');
    expect(r.result.differences[0].command).toBe('c');
  });
  it('sends mode "live" and "result" to the right schema', async () => {
    const { api, svc } = make();
    const modes: unknown[] = [];
    api.functions.set('ai/compare', (o) => {
      const mode = (o.body as { mode: string }).mode;
      modes.push(mode);
      return { status: 200, data: mode === 'live'
        ? { provider: 'openai', mode, result: { differences: [], summary: '', confidence: 0.9, lowConfidence: false } }
        : { provider: 'openai', mode, result: { differences: [], summary: '', confidence: 0.9, lowConfidence: false, matchLevel: 'close', verdict: 'save', verdictReason: 'r', retouchSuggestions: [], nextShotAdvice: 'n' } } };
    });
    await svc.compareLive({ target: IMG, actual: IMG, context: CTX, userConfirmed: true });
    const r = await svc.compareResult({ target: IMG, actual: IMG, context: CTX, userConfirmed: true });
    expect(modes).toEqual(['live', 'result']);
    expect(r.result.verdict).toBe('save');
  });
  it('turns an unexpected response shape into an error instead of crashing the screen', async () => {
    const { svc, on } = make();
    on('ai/compare', { provider: 'openai', mode: 'live', result: { oops: true } });
    await expect(svc.compareLive({ target: IMG, actual: IMG, context: CTX, userConfirmed: true })).rejects.toMatchObject({ kind: 'invalid-output' });
  });
  it('rejects a verdict the app does not know', async () => {
    const { svc, on } = make();
    on('ai/compare', { provider: 'openai', mode: 'result', result: { differences: [], summary: '', confidence: 1, lowConfidence: false, matchLevel: 'close', verdict: 'DELETE_EVERYTHING', verdictReason: '', retouchSuggestions: [], nextShotAdvice: '' } });
    await expect(svc.compareResult({ target: IMG, actual: IMG, context: CTX, userConfirmed: true })).rejects.toMatchObject({ kind: 'invalid-output' });
  });
  it('reads the server status', async () => {
    const { svc, on } = make();
    const body = { provider: 'openai', vision: true, imageGeneration: true, imageProvider: 'cloudflare', visionNote: 'note v', imageNote: 'note i', requiresSignIn: true };
    on('ai/status', body);
    expect(await svc.status()).toEqual(body);
    on('ai/status', { provider: 'none', vision: false, imageGeneration: false, imageProvider: 'none', visionNote: null, imageNote: null, requiresSignIn: false });
    expect((await svc.status()).imageProvider).toBe('none');
  });
  it('accepts an answer from a server that predates the notes and the separate image provider', async () => {
    const { svc, on } = make();
    on('ai/status', { provider: 'openai', vision: true, imageGeneration: true });
    expect(await svc.status()).toEqual({ provider: 'openai', vision: true, imageGeneration: true, imageProvider: 'openai', visionNote: null, imageNote: null, requiresSignIn: false });
    on('ai/status', { provider: 'openai', vision: true, imageGeneration: false });
    expect((await svc.status()).imageProvider).toBe('none');
  });
  it('rejects a status answer with an unknown provider', async () => {
    const { svc, on } = make();
    on('ai/status', { provider: 'skynet', vision: true, imageGeneration: true });
    await expect(svc.status()).rejects.toMatchObject({ kind: 'invalid-output' });
  });
});

describe('error mapping', () => {
  it('a 403 sign_in_required is its own kind, not a generic auth failure', () => {
    expect(toAiError(new FunctionHttpError(403, 'sign_in_required')).kind).toBe('sign-in');
    expect(toAiError(new FunctionHttpError(403, 'whatever')).kind).toBe('auth');
  });
  it.each([
    [new FunctionHttpError(503, 'ai_not_configured'), 'not-configured'],
    [new FunctionHttpError(503, 'image_generation_unavailable'), 'not-configured'],
    [new FunctionHttpError(429, 'rate_limited'), 'rate'],
    [new FunctionHttpError(429, 'ai_busy'), 'busy'],
    [new FunctionHttpError(429, 'daily_cap'), 'daily-cap'],
    [new FunctionHttpError(422, 'ai_refused'), 'refused'],
    [new FunctionHttpError(504, 'ai_timeout'), 'timeout'],
    [new FunctionHttpError(502, 'ai_invalid_output'), 'invalid-output'],
    [new FunctionHttpError(400, 'invalid_image'), 'invalid-image'],
    [new FunctionHttpError(413, 'too_large'), 'invalid-image'],
    [new FunctionHttpError(502, 'ai_unavailable'), 'unavailable'],
    [new FunctionHttpError(401, 'unauthenticated'), 'auth'],
    [new FunctionHttpError(500, 'internal'), 'server'],
    [new CloudError('network'), 'network'],
    [new CloudError('auth'), 'auth'],
    [new CloudError('not-configured'), 'not-configured'],
    [new Error('???'), 'server'],
  ] as const)('%s → %s', (err, kind) => {
    expect(toAiError(err).kind).toBe(kind);
  });
  it('passes AiError through unchanged', () => {
    const e = new AiError('refused');
    expect(toAiError(e)).toBe(e);
  });
  it('reports not-configured when the build has no Supabase, without any network attempt', async () => {
    const { api, svc } = make();
    api.configured = false;
    await expect(svc.generateTarget(ATTRS)).rejects.toMatchObject({ kind: 'not-configured' });
    expect(api.calls).toEqual([]);
  });
  it('surfaces a function failure from the cloud API as an AiError', async () => {
    const { api, svc } = make();
    api.functions.set('ai/target', () => { throw new FunctionHttpError(429, 'daily_cap'); });
    await expect(svc.generateTarget(ATTRS)).rejects.toMatchObject({ kind: 'daily-cap' });
  });
});
