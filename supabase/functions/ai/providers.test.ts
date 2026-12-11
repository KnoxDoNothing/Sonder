import { describe, expect, it, vi } from 'vitest';
import { AiProviderError, createDemoProvider, type AiProvider } from './provider.ts';
import { composeProviders, createCloudflareImageProvider, createGeminiProvider, selectProviders } from './providers.ts';

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(1500).fill(9)]);
const JPEG_B64 = Buffer.from(jpegBytes).toString('base64');
const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(1500).fill(9)]).toString('base64');

type Init = RequestInit & { headers: Record<string, string> };
function fakeFetch(res: { status?: number; body?: unknown; headers?: Record<string, string>; raw?: string } | Error) {
  const calls: { url: string; init: Init; body: any }[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init as Init, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (res instanceof Error) throw res;
    return new Response(res.raw ?? JSON.stringify(res.body ?? {}), { status: res.status ?? 200, headers: { 'content-type': 'application/json', ...(res.headers ?? {}) } });
  }) as unknown as typeof fetch;
  return Object.assign(f, { calls });
}
const rejects = async (p: Promise<unknown>) => (await p.then(() => null, (e) => e)) as AiProviderError;

const visionCall = { system: 'SYS', user: 'USER', images: [{ mime: 'image/jpeg', base64: 'AAAA', detail: 'low' as const }], schemaName: 'x', jsonSchema: { type: 'object' }, timeoutMs: 5000 };
const gem = (f: typeof fetch, tier?: 'free' | 'paid') => createGeminiProvider({ apiKey: 'KEY123', fetch: f, tier });

describe('Gemini vision', () => {
  it('sends the key as a header (never in the URL), the schema, the system prompt and every image', async () => {
    const f = fakeFetch({ body: { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"a":1}' }] } }] } });
    expect(await gem(f).vision(visionCall)).toEqual({ a: 1 });
    const c = f.calls[0];
    expect(c.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(c.url).not.toContain('KEY123');
    expect(c.init.headers['x-goog-api-key']).toBe('KEY123');
    expect(c.body.systemInstruction.parts[0].text).toBe('SYS');
    expect(c.body.contents[0].parts).toEqual([{ text: 'USER' }, { inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } }]);
    expect(c.body.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: { type: 'object' }, maxOutputTokens: 1200 });
  });
  it('treats blocked, truncated, empty and non-JSON answers as failures, never as results', async () => {
    const run = async (body: unknown) => rejects(gem(fakeFetch({ body })).vision(visionCall));
    expect((await run({ promptFeedback: { blockReason: 'SAFETY' } })).kind).toBe('refused');
    expect((await run({ candidates: [{ finishReason: 'SAFETY' }] })).kind).toBe('refused');
    // cut off at the token limit but happening to parse: still not trustworthy
    const trunc = await run({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"a":1}' }] } }] });
    expect([trunc.kind, trunc.retryable]).toEqual(['bad_response', true]);
    expect((await run({ candidates: [] })).kind).toBe('bad_response');
    expect((await run({ candidates: [{ content: { parts: [{ text: '' }] } }] })).kind).toBe('bad_response');
    expect((await run({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] })).kind).toBe('bad_response');
  });
  it('maps HTTP errors by kind and never repeats upstream wording', async () => {
    const run = async (status: number, error: unknown, headers?: Record<string, string>) => rejects(gem(fakeFetch({ status, body: { error }, headers })).vision(visionCall));
    const q = await run(429, { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded ... limit: 0, model: x SECRET-WORDING' });
    expect([q.kind, q.retryable]).toEqual(['quota', false]);
    const r = await run(429, { status: 'RESOURCE_EXHAUSTED', message: 'Too many requests, limit: 15' }, { 'retry-after': '7' });
    expect([r.kind, r.retryable, r.retryAfterMs]).toEqual(['rate_limited', true, 7000]);
    expect((await run(400, { status: 'INVALID_ARGUMENT', message: 'API key not valid', details: [{ reason: 'API_KEY_INVALID' }] })).kind).toBe('auth');
    expect((await run(403, { message: 'denied' })).kind).toBe('auth');
    expect((await run(400, { message: 'bad schema' })).kind).toBe('bad_request');
    expect((await run(503, { message: 'overloaded' })).kind).toBe('overloaded');
    expect((await run(500, {})).message).toBe('overloaded'); // message = kind only
  });
  it('timeouts and network failures are retryable kinds', async () => {
    const t = await rejects(gem(fakeFetch(Object.assign(new Error('x'), { name: 'TimeoutError' }))).vision(visionCall));
    expect([t.kind, t.retryable]).toEqual(['timeout', true]);
    expect((await rejects(gem(fakeFetch(new Error('boom'))).vision(visionCall))).kind).toBe('network');
  });
  it('tells the user, truthfully, what the free and the paid tier do with their photo', () => {
    expect(gem(fakeFetch({}), 'free').visionNote).toContain('可能被用來改進 Google 產品');
    expect(gem(fakeFetch({}), undefined).visionNote).toContain('免費層');
    expect(gem(fakeFetch({}), 'paid').visionNote).toContain('不會用來改進 Google 產品');
  });
});

describe('Gemini image', () => {
  const ok = (part: unknown) => fakeFetch({ body: { candidates: [{ content: { parts: [{ text: 'here' }, part] } }] } });
  it('asks for an image only, 2:3, and returns the bytes with the type taken from the bytes themselves', async () => {
    const f = ok({ inlineData: { mimeType: 'image/png', data: JPEG_B64 } }); // claims PNG, bytes are JPEG
    const img = await gem(f).generateImage!({ prompt: 'P', timeoutMs: 1000 });
    expect(img.mime).toBe('image/jpeg');
    expect(img.bytes.length).toBe(jpegBytes.length);
    expect(f.calls[0].url).toContain('gemini-2.5-flash-image:generateContent');
    expect(f.calls[0].body.contents[0].parts[0].text).toBe('P');
    expect(f.calls[0].body.generationConfig).toEqual({ responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } });
  });
  it('accepts snake_case parts and PNG', async () => {
    const img = await gem(ok({ inline_data: { mime_type: 'image/png', data: PNG_B64 } })).generateImage!({ prompt: 'P', timeoutMs: 1000 });
    expect(img.mime).toBe('image/png');
  });
  it('rejects text-only answers, tiny payloads, non-image bytes and safety stops', async () => {
    const gen = (f: typeof fetch) => rejects(gem(f).generateImage!({ prompt: 'P', timeoutMs: 1000 }));
    expect((await gen(fakeFetch({ body: { candidates: [{ content: { parts: [{ text: 'sorry' }] } }] } }))).kind).toBe('bad_response');
    expect((await gen(ok({ inlineData: { data: 'AAAA' } }))).kind).toBe('bad_response');
    expect((await gen(ok({ inlineData: { data: Buffer.from(new Uint8Array(2000).fill(65)).toString('base64') } }))).kind).toBe('bad_response');
    expect((await gen(fakeFetch({ body: { candidates: [{ finishReason: 'IMAGE_SAFETY' }] } }))).kind).toBe('refused');
  });
  it('the free tier has no image quota: "limit: 0" is a non-retryable quota error', async () => {
    const e = await rejects(gem(fakeFetch({ status: 429, body: { error: { status: 'RESOURCE_EXHAUSTED', message: 'limit: 0, model: gemini-2.5-flash-image' } } })).generateImage!({ prompt: 'P', timeoutMs: 1000 }));
    expect([e.kind, e.retryable]).toEqual(['quota', false]);
  });
});

describe('Cloudflare image (free allowance)', () => {
  const cf = (f: typeof fetch, steps?: number) => createCloudflareImageProvider({ accountId: 'ACC1', apiToken: 'TOK', fetch: f, steps });
  const okBody = { success: true, errors: [], result: { image: JPEG_B64 } };
  it('calls the account-scoped FLUX schnell endpoint with a bearer token and returns the image', async () => {
    const f = fakeFetch({ body: okBody });
    const img = await cf(f).generateImage!({ prompt: 'P', timeoutMs: 1000 });
    expect(img.mime).toBe('image/jpeg');
    expect(f.calls[0].url).toBe('https://api.cloudflare.com/client/v4/accounts/ACC1/ai/run/@cf/black-forest-labs/flux-1-schnell');
    expect(f.calls[0].init.headers.authorization).toBe('Bearer TOK');
    expect(f.calls[0].body).toEqual({ prompt: 'P', steps: 4 });
  });
  it('keeps steps within 1..8 (cost grows with steps)', async () => {
    const f = fakeFetch({ body: okBody });
    await cf(f, 99).generateImage!({ prompt: 'P', timeoutMs: 1000 });
    await cf(f, 0).generateImage!({ prompt: 'P', timeoutMs: 1000 });
    expect([f.calls[0].body.steps, f.calls[1].body.steps]).toEqual([8, 1]);
  });
  it('maps the daily-allowance error (4006) to quota, auth errors to auth, rate limits to retryable', async () => {
    const run = async (status: number, errors: unknown[], headers?: Record<string, string>) => rejects(cf(fakeFetch({ status, body: { success: false, errors }, headers })).generateImage!({ prompt: 'P', timeoutMs: 1000 }));
    const q = await run(400, [{ code: 4006, message: 'daily free allocation SECRET' }]);
    expect([q.kind, q.retryable, q.message]).toEqual(['quota', false, 'quota']);
    expect((await run(401, [{ code: 10000 }])).kind).toBe('auth');
    const r = await run(429, [{ code: 1 }], { 'retry-after': '3' });
    expect([r.kind, r.retryable, r.retryAfterMs]).toEqual(['rate_limited', true, 3000]);
    expect((await run(500, [])).kind).toBe('overloaded');
    expect((await run(400, [{ code: 5 }])).kind).toBe('bad_request');
  });
  it('treats success:false on HTTP 200, an empty or non-image result as a failure', async () => {
    const gen = (body: unknown) => rejects(cf(fakeFetch({ body })).generateImage!({ prompt: 'P', timeoutMs: 1000 }));
    expect((await gen({ success: false, errors: [] })).kind).toBe('bad_request');
    expect((await gen({ success: true, result: {} })).kind).toBe('bad_response');
    expect((await gen({ success: true, result: { image: Buffer.from(new Uint8Array(2000).fill(1)).toString('base64') } })).kind).toBe('bad_response');
    expect((await rejects(cf(fakeFetch({ raw: '<html>' })).generateImage!({ prompt: 'P', timeoutMs: 1000 }))).kind).toBe('bad_response');
  });
  it('states that it never receives a photo', () => {
    expect(cf(fakeFetch({})).imageNote).toContain('不含任何個人照片');
  });
});

describe('composeProviders', () => {
  const vision: AiProvider = { name: 'openai', visionModel: 'v', imageModel: null, visionNote: 'VN', imageProviderName: 'openai', vision: async () => ({ ok: 1 }), generateImage: null };
  const image = { imageProviderName: 'cloudflare' as const, imageModel: 'flux', imageNote: 'IN', generateImage: async () => ({ bytes: jpegBytes, mime: 'image/jpeg' as const }) };
  it('nothing in, nothing out', () => expect(composeProviders(null, null)).toBeNull());
  it('combines vision from one service with images from another', async () => {
    const p = composeProviders(vision, image)!;
    expect([p.name, p.imageProviderName, p.imageModel, p.visionNote, p.imageNote, p.visionEnabled]).toEqual(['openai', 'cloudflare', 'flux', 'VN', 'IN', true]);
    expect(await p.vision({} as never)).toEqual({ ok: 1 });
    expect((await p.generateImage!({ prompt: 'x', timeoutMs: 1 })).mime).toBe('image/jpeg');
  });
  it('vision-only has no image generator', () => {
    const p = composeProviders(vision, null)!;
    expect(p.generateImage).toBeNull();
    expect(p.imageProviderName).toBeUndefined();
  });
  it('image-only disables vision, and a vision call fails closed', async () => {
    const p = composeProviders(null, image)!;
    expect(p.visionEnabled).toBe(false);
    expect((await rejects(p.vision({} as never))).kind).toBe('bad_request');
    expect(p.imageProviderName).toBe('cloudflare');
  });
});

describe('selectProviders (which service gets which job)', () => {
  const names = (env: Record<string, string>, extra = {}) => {
    const s = selectProviders(env, { demoProvider: createDemoProvider, ...extra });
    return { v: s.summary.vision, i: s.summary.image, cap: s.defaultDailyCap, w: s.warnings, p: s.provider };
  };
  it('nothing configured → no provider', () => expect(names({}).p).toBeNull());
  it('blank secrets count as missing', () => expect(names({ OPENAI_API_KEY: '  ', GEMINI_API_KEY: '' }).p).toBeNull());
  it('OpenAI alone does both jobs', () => expect(names({ OPENAI_API_KEY: 'k' })).toMatchObject({ v: 'openai', i: 'openai', cap: 150 }));
  it('Cloudflare is the FREE image source and wins over OpenAI for images; OpenAI keeps vision', () =>
    expect(names({ OPENAI_API_KEY: 'k', CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't' })).toMatchObject({ v: 'openai', i: 'cloudflare', cap: 80 }));
  it('Cloudflare needs BOTH its id and its token', () => expect(names({ CLOUDFLARE_ACCOUNT_ID: 'a' }).p).toBeNull());
  it('Cloudflare + a free Gemini key: Gemini does vision, Cloudflare draws', () =>
    expect(names({ GEMINI_API_KEY: 'g', CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't' })).toMatchObject({ v: 'gemini', i: 'cloudflare' }));
  it('a free Gemini key is never auto-chosen for images (its image quota is zero)', () => expect(names({ GEMINI_API_KEY: 'g' })).toMatchObject({ v: 'gemini', i: 'none' }));
  it('a paid Gemini key may draw images', () => expect(names({ GEMINI_API_KEY: 'g', GEMINI_TIER: 'paid' })).toMatchObject({ v: 'gemini', i: 'gemini' }));
  it('with both OpenAI and Gemini, photos go to OpenAI unless you say otherwise (free-tier Gemini may train on them)', () => {
    expect(names({ OPENAI_API_KEY: 'k', GEMINI_API_KEY: 'g' }).v).toBe('openai');
    expect(names({ OPENAI_API_KEY: 'k', GEMINI_API_KEY: 'g', AI_VISION_PROVIDER: 'gemini' }).v).toBe('gemini');
  });
  it('an explicit choice with a missing key is NOT silently replaced by another service', () => {
    const r = names({ OPENAI_API_KEY: 'k', AI_VISION_PROVIDER: 'gemini' });
    expect([r.v, r.i]).toEqual(['none', 'openai']);
    expect(r.w.join()).toContain('GEMINI_API_KEY is missing');
    const r2 = names({ OPENAI_API_KEY: 'k', AI_IMAGE_PROVIDER: 'cloudflare' });
    expect([r2.v, r2.i]).toEqual(['openai', 'none']);
    expect(r2.w.join()).toContain('CLOUDFLARE');
  });
  it('"none" switches a job off; unknown values are ignored with a warning', () => {
    expect(names({ OPENAI_API_KEY: 'k', AI_IMAGE_PROVIDER: 'none' })).toMatchObject({ v: 'openai', i: 'none' });
    expect(names({ OPENAI_API_KEY: 'k', AI_VISION_PROVIDER: 'none' }).v).toBe('none');
    const r = names({ OPENAI_API_KEY: 'k', AI_IMAGE_PROVIDER: 'dalle' });
    expect(r.i).toBe('openai');
    expect(r.w.join()).toContain('unknown AI_IMAGE_PROVIDER');
  });
  it('forcing free Gemini for images warns that it has no image quota', () => expect(names({ GEMINI_API_KEY: 'g', AI_IMAGE_PROVIDER: 'gemini' }).w.join()).toContain('no image-generation quota'));
  it('demo mode only fills in when nothing real is configured, and never draws', () => {
    const d = names({ AI_DEMO_MODE: 'true' });
    expect([d.v, d.i, d.p?.generateImage]).toEqual(['mock', 'none', null]);
    expect(names({ AI_DEMO_MODE: 'true', OPENAI_API_KEY: 'k' }).v).toBe('openai');
  });
  it('demo vision + Cloudflare images is a valid, honest combination', () => expect(names({ AI_DEMO_MODE: 'true', CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_API_TOKEN: 't' })).toMatchObject({ v: 'mock', i: 'cloudflare' }));
  it('model overrides reach the providers', () => {
    const p = selectProviders({ OPENAI_API_KEY: 'k', OPENAI_VISION_MODEL: 'gpt-x', OPENAI_IMAGE_MODEL: 'img-x' }).provider!;
    expect([p.visionModel, p.imageModel]).toEqual(['gpt-x', 'img-x']);
  });
  it('no summary or warning ever contains a key', () => {
    const s = selectProviders({ OPENAI_API_KEY: 'sk-SECRET1', GEMINI_API_KEY: 'AIzaSECRET2', CLOUDFLARE_ACCOUNT_ID: 'ACCSECRET3', CLOUDFLARE_API_TOKEN: 'TOKSECRET4', AI_VISION_PROVIDER: 'x' });
    expect(JSON.stringify({ s: s.summary, w: s.warnings })).not.toMatch(/SECRET/);
  });
});
