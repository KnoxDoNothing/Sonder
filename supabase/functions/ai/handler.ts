//import { z } from 'zod';
import { z } from "npm:zod";
import { CORS, createRateLimiter, fail, json } from '../_shared/http.ts';
import { AiProviderError, type AiProvider, type VisionImage } from './provider.ts';
import { compareRequestSchema, environmentModelSchema, environmentRequestSchema, liveCompareModelSchema, resultCompareModelSchema, targetRequestSchema, toStrictSchema, type DifferenceModel, type EnvironmentModel, type LiveCompareModel, type ResultCompareModel } from './schemas.ts';
import { ENVIRONMENT_SYSTEM, LIVE_SYSTEM, RESULT_SYSTEM, compareUser, environmentUser } from './prompts.ts';
import { targetAttrsSchema, targetKey } from './target.ts';
import { buildTargetPrompt } from './targetPrompt.ts';

/**
 * Pure request handler for the "ai" Edge Function (no Deno or Supabase imports). All I/O goes through `AiDeps`.
 *
 *   GET  /ai/status               which provider is active (so the UI can label "mock" output)
 *   POST /ai/environment/analyze  one still of the scene → light direction, background, suggestions
 *   POST /ai/compare              target photo + current still ("live") or finished photo ("result") → differences / verdict
 *   POST /ai/target               generate (or fetch the cached) reference photo for a closed set of pose/scene/style attributes
 *
 * Privacy: images are processed in memory and forwarded to the model; they are never stored, and logs contain no
 * image, prompt, or model output. Nothing here is reachable without a valid sign-in.
 */

export const MAX_IMAGE_BYTES = 1_500_000;
const BODY_LIMIT = { environment: 2_400_000, compare: 4_200_000, target: 4_096 } as const;
const MIN_DIFF_CONFIDENCE = 0.4;
const LOW_CONFIDENCE = 0.5;
const TOTAL_BUDGET_MS = 55_000;
const GENERATE_TIMEOUT_MS = 110_000;
const STALE_CLAIM_MS = 4 * 60_000;

export interface TargetStore {
  /** Atomically takes the right to generate `key`. 'ready': already exists. 'in_progress': someone else is generating it. */
  claim(key: string, sceneId: string, styleId: string, now: number): Promise<'claimed' | 'ready' | 'in_progress'>;
  /** Claims in the last 24 h (spend guard). */
  countClaimsSince(since: number): Promise<number>;
  putImage(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  markReady(key: string, path: string, model: string): Promise<void>;
  markFailed(key: string, kind: string): Promise<void>;
  publicUrl(path: string): string;
}

export interface AiDeps {
  now(): number;
  authenticate(authorizationHeader: string | null): Promise<{ userId: string; /** An anonymous (guest) identity, not a Google or other account. */ anonymous?: boolean } | null>;
  /** When true, anonymous identities are refused (403 `sign_in_required`). Anyone can mint anonymous identities for free, so this is the abuse control for a public deployment. */
  requireSignedIn?: boolean;
  /** Null when no API key is configured: AI routes then answer 503 `ai_not_configured` instead of pretending. */
  provider: AiProvider | null;
  targets: TargetStore | null;
  sleep?(ms: number): Promise<void>;
  /** Content-free operational log. Never pass images, prompts or model output. */
  log?(event: { route: string; outcome: string; ms?: number; attempts?: number; provider?: string }): void;
  limits?: { visionPerMin?: number; targetPerHour?: number; targetDaily?: number };
}

// ── pure policy helpers (exported for tests) ─────────────────────────────────────────────

/** Removes URLs, control characters and surplus whitespace, then caps the length. Model text is never trusted as markup. */
export function cleanText(s: unknown, max: number): string {
  if (typeof s !== 'string') return '';
  const t = s
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(t).slice(0, max).join('');
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
const round2 = (n: number) => Math.round(n * 100) / 100;

export type Difference = Omit<DifferenceModel, 'severity' | 'confidence'> & { severity: 1 | 2 | 3; confidence: number };

export function cleanDifferences(list: DifferenceModel[], max: number): Difference[] {
  return list
    .map((d) => ({
      aspect: d.aspect,
      observation: cleanText(d.observation, 100),
      command: cleanText(d.command, 30),
      target: d.target,
      severity: clamp(Math.round(d.severity), 1, 3) as 1 | 2 | 3,
      confidence: round2(clamp(d.confidence, 0, 1)),
    }))
    // Low-confidence differences are dropped, not shown: a wrong instruction is worse than no instruction.
    .filter((d) => d.command && d.observation && d.confidence >= MIN_DIFF_CONFIDENCE)
    .sort((a, b) => b.severity - a.severity || b.confidence - a.confidence)
    .slice(0, max);
}

/** Overall confidence is computed here, never taken from the model alone: the lower of its own estimate and the mean of the differences it reported. */
export function overallConfidence(modelConfidence: number, kept: Difference[]): number {
  const own = clamp(modelConfidence, 0, 1);
  if (!kept.length) return round2(own);
  const mean = kept.reduce((s, d) => s + d.confidence, 0) / kept.length;
  return round2(Math.min(own, mean));
}

export function finalizeLive(m: LiveCompareModel) {
  const differences = cleanDifferences(m.differences, 2);
  const confidence = overallConfidence(m.confidence, differences);
  return { differences, summary: cleanText(m.summary, 80), confidence, lowConfidence: confidence < LOW_CONFIDENCE };
}

export function finalizeResult(m: ResultCompareModel) {
  const differences = cleanDifferences(m.differences, 3);
  const confidence = overallConfidence(m.confidence, differences);
  const lowConfidence = confidence < LOW_CONFIDENCE;
  const seen = new Set<string>();
  const retouchSuggestions = m.retouchSuggestions
    .map((r) => ({ kind: r.kind, note: cleanText(r.note, 50) }))
    .filter((r) => r.note && !seen.has(r.kind) && (seen.add(r.kind), true))
    .slice(0, 4);
  return {
    differences,
    summary: cleanText(m.summary, 80),
    matchLevel: lowConfidence ? ('unclear' as const) : m.matchLevel,
    // With weak evidence the app says "can't tell" instead of advising to keep or delete the photo.
    verdict: lowConfidence ? ('unclear' as const) : m.verdict,
    verdictReason: cleanText(m.verdictReason, 100),
    retouchSuggestions,
    nextShotAdvice: cleanText(m.nextShotAdvice, 80),
    confidence,
    lowConfidence,
  };
}

export function finalizeEnvironment(m: EnvironmentModel) {
  const confidence = round2(clamp(m.confidence, 0, 1));
  const lowConfidence = confidence < LOW_CONFIDENCE;
  // Below 0.3 the model's guesses are discarded entirely.
  const unclear = confidence < 0.3;
  return {
    sceneGuess: unclear ? ('unclear' as const) : m.sceneGuess,
    lightDirection: unclear ? ('unclear' as const) : m.lightDirection,
    lightQuality: unclear ? ('unclear' as const) : m.lightQuality,
    clutter: unclear ? ('unclear' as const) : m.clutter,
    recommendedShotType: unclear ? ('unclear' as const) : m.recommendedShotType,
    backgroundNote: unclear ? '' : cleanText(m.backgroundNote, 120),
    suggestions: unclear ? [] : m.suggestions.map((s) => cleanText(s, 60)).filter(Boolean).slice(0, 3),
    confidence,
    lowConfidence,
  };
}

const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
};

/** Decodes base64 and checks size and that the bytes really are the declared image type. Returns null when invalid. */
export function validateImage(b64: string, mime: string): Uint8Array | null {
  if (b64.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8) return null;
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    return null;
  }
  if (bin.length < 100 || bin.length > MAX_IMAGE_BYTES) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return MAGIC[mime]?.(bytes) ? bytes : null;
}

// ── handler ─────────────────────────────────────────────────────────────────────────────

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createAiHandler(deps: AiDeps) {
  const sleep = deps.sleep ?? defaultSleep;
  const visionLimiter = createRateLimiter(deps.limits?.visionPerMin ?? 12, 60_000);
  const targetLimiter = createRateLimiter(deps.limits?.targetPerHour ?? 40, 3_600_000);
  const dailyCap = deps.limits?.targetDaily ?? 150;

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const started = deps.now();
    const route = new URL(req.url).pathname.replace(/\/+$/, '').replace(/^.*?\/ai(?=\/|$)/, '') || '/';
    const done = (outcome: string, attempts?: number) => deps.log?.({ route, outcome, ms: deps.now() - started, attempts, provider: deps.provider?.name });

    // Public on purpose: it says only WHICH services are configured (so the consent dialog can describe where a photo would go).
    // It carries no user data, so it must not require, or create, an identity.
    if (req.method === 'GET' && route === '/status') {
      const pr = deps.provider;
      return json(200, {
        provider: pr?.visionEnabled === false ? 'none' : pr?.name ?? 'none',
        vision: !!pr && pr.visionEnabled !== false,
        imageGeneration: !!(pr?.generateImage && deps.targets),
        imageProvider: pr?.generateImage && deps.targets ? pr.imageProviderName ?? pr.name : 'none',
        visionNote: pr && pr.visionEnabled !== false ? pr.visionNote ?? null : null,
        imageNote: pr?.generateImage && deps.targets ? pr.imageNote ?? null : null,
        requiresSignIn: deps.requireSignedIn === true,
      });
    }

    const auth = await deps.authenticate(req.headers.get('authorization')).catch(() => null);
    if (!auth) return fail(401, 'unauthenticated', 'Sign-in required.');
    if (deps.requireSignedIn && auth.anonymous !== false) return fail(403, 'sign_in_required', 'Sign in with a Google account to use AI.');

    try {
      if (req.method !== 'POST') return fail(404, 'not_found', 'Unknown route.');
      if (route !== '/environment/analyze' && route !== '/compare' && route !== '/target') return fail(404, 'not_found', 'Unknown route.');

      const isTarget = route === '/target';
      const rl = (isTarget ? targetLimiter : visionLimiter)(auth.userId, deps.now());
      if (!rl.ok) return fail(429, 'rate_limited', 'Too many requests.', { 'retry-after': String(rl.retryAfterSec) });
      if (!deps.provider) return fail(503, 'ai_not_configured', 'AI is not configured on this server.');
      if (!isTarget && deps.provider.visionEnabled === false) return fail(503, 'ai_not_configured', 'AI is not configured on this server.');

      const limit = route === '/environment/analyze' ? BODY_LIMIT.environment : isTarget ? BODY_LIMIT.target : BODY_LIMIT.compare;
      const body = await readJson(req, limit);

      let res: Response;
      if (route === '/environment/analyze') res = await environment(deps.provider, body);
      else if (route === '/compare') res = await compare(deps.provider, body);
      else res = await target(deps.provider, body);
      done(res.ok ? 'ok' : `http_${res.status}`);
      return res;
    } catch (e) {
      if (e instanceof HttpError) {
        done(`http_${e.status}`);
        return fail(e.status, e.code, e.message);
      }
      done('internal');
      return fail(500, 'internal', 'Something went wrong. Please try again.');
    }
  };

  async function readJson(req: Request, limit: number): Promise<unknown> {
    if (Number(req.headers.get('content-length') ?? 0) > limit) throw new HttpError(413, 'too_large', 'Request body too large.');
    const text = await req.text();
    if (text.length > limit) throw new HttpError(413, 'too_large', 'Request body too large.');
    try {
      return JSON.parse(text);
    } catch {
      throw new HttpError(400, 'bad_json', 'Body must be JSON.');
    }
  }

  function image(field: { data: string; mime: string }, detail: VisionImage['detail']): VisionImage {
    if (!validateImage(field.data, field.mime)) throw new HttpError(400, 'invalid_image', 'The image is missing, too large, or not a valid photo.');
    return { mime: field.mime, base64: field.data, detail };
  }

  /**
   * Calls the vision model and validates the output against `schema`. Provider failures are retried with backoff inside
   * a total time budget; an output that fails validation gets ONE corrective retry that names the field but never echoes
   * what the model produced.
   */
  async function generateValidated<S extends z.ZodType>(
    provider: AiProvider,
    base: { system: string; user: (note?: string) => string; images: VisionImage[]; schemaName: string; schema: S },
  ): Promise<z.infer<S>> {
    const jsonSchema = toStrictSchema(base.schema);
    const deadline = deps.now() + TOTAL_BUDGET_MS;
    let note: string | undefined;
    for (let round = 0; round < 2; round++) {
      let raw: unknown;
      for (let a = 0; ; a++) {
        try {
          raw = await provider.vision({ system: base.system, user: base.user(note), images: base.images, schemaName: base.schemaName, jsonSchema, timeoutMs: 20_000 });
          break;
        } catch (e) {
          const pe = e instanceof AiProviderError ? e : new AiProviderError('network', true);
          const wait = pe.retryAfterMs ?? 600 * 2 ** a;
          if (!pe.retryable || a >= 2 || deps.now() + wait > deadline) throw providerToHttp(pe);
          await sleep(wait);
        }
      }
      const parsed = base.schema.safeParse(raw);
      if (parsed.success) return parsed.data;
      const field = String(parsed.error.issues[0]?.path?.[0] ?? 'output');
      note = `上一次的輸出不符合結構（欄位：${field.replace(/[^A-Za-z0-9_]/g, '')}）。請嚴格依結構重新輸出。`;
    }
    throw new HttpError(502, 'ai_invalid_output', 'The AI returned an unusable answer. Please try again.');
  }

  async function environment(provider: AiProvider, body: unknown): Promise<Response> {
    const p = environmentRequestSchema.safeParse(body);
    if (!p.success) throw new HttpError(400, 'invalid_body', 'Invalid request.');
    const img = image(p.data.image, 'low');
    const model = await generateValidated(provider, {
      system: ENVIRONMENT_SYSTEM,
      user: (n) => environmentUser(p.data.selectedSceneId, n),
      images: [img],
      schemaName: 'environment',
      schema: environmentModelSchema,
    });
    return json(200, { provider: provider.name, result: finalizeEnvironment(model) });
  }

  async function compare(provider: AiProvider, body: unknown): Promise<Response> {
    const p = compareRequestSchema.safeParse(body);
    if (!p.success) throw new HttpError(400, 'invalid_body', 'Invalid request.');
    const { mode, target: t, actual, context } = p.data;
    const images = [image(t, 'low'), image(actual, mode === 'result' ? 'high' : 'low')];
    if (mode === 'live') {
      const model = await generateValidated(provider, { system: LIVE_SYSTEM, user: (n) => compareUser(context, n), images, schemaName: 'live_compare', schema: liveCompareModelSchema });
      return json(200, { provider: provider.name, mode, result: finalizeLive(model) });
    }
    const model = await generateValidated(provider, { system: RESULT_SYSTEM, user: (n) => compareUser(context, n), images, schemaName: 'result_compare', schema: resultCompareModelSchema });
    return json(200, { provider: provider.name, mode, result: finalizeResult(model) });
  }

  async function target(provider: AiProvider, body: unknown): Promise<Response> {
    const p = targetRequestSchema.safeParse(body);
    const attrs = p.success ? targetAttrsSchema.safeParse(p.data.attrs) : null;
    if (!attrs?.success) throw new HttpError(400, 'invalid_body', 'Invalid request.');
    const store = deps.targets;
    if (!store || !provider.generateImage) return fail(503, 'image_generation_unavailable', 'Image generation is not available on this server.');

    const key = targetKey(attrs.data);
    const path = `${key}.jpg`;
    const now = deps.now();

    // A cached image costs nothing, so it is served before the spend guard is consulted.
    const existing = await store.claim(key, attrs.data.sceneId, attrs.data.styleId, now).catch(() => null);
    if (existing === 'ready') return json(200, { status: 'ready', key, url: store.publicUrl(path), source: 'ai-generated', cached: true });
    if (existing === 'in_progress') return json(202, { status: 'generating', key, retryAfterSec: 5 });
    if (existing !== 'claimed') throw new HttpError(500, 'internal', 'Something went wrong. Please try again.');

    // From here on THIS request owns the claim: every exit must mark the row ready or failed.
    try {
      if ((await store.countClaimsSince(now - 86_400_000)) > dailyCap) {
        await store.markFailed(key, 'daily_cap');
        return fail(429, 'daily_cap', 'The daily image generation limit has been reached. Try again tomorrow.');
      }
      const img = await provider.generateImage({ prompt: buildTargetPrompt(attrs.data), timeoutMs: GENERATE_TIMEOUT_MS });
      if (img.bytes.length < 5_000 || img.bytes.length > 6_000_000 || !MAGIC[img.mime]?.(img.bytes)) throw new AiProviderError('bad_response', true);
      await store.putImage(path, img.bytes, img.mime);
      await store.markReady(key, path, provider.imageModel ?? 'unknown');
      return json(200, { status: 'ready', key, url: store.publicUrl(path), source: 'ai-generated', cached: false });
    } catch (e) {
      const kind = e instanceof AiProviderError ? e.kind : e instanceof HttpError ? e.code : 'internal';
      await store.markFailed(key, kind).catch(() => {});
      if (e instanceof AiProviderError) throw providerToHttp(e);
      throw e;
    }
  }
}

export { STALE_CLAIM_MS };

/** Provider failures are never passed through: the client learns only "unavailable", "busy", or "refused". */
function providerToHttp(e: AiProviderError): HttpError {
  if (e.kind === 'quota') return new HttpError(429, 'ai_quota', 'The AI service quota is used up for now.');
  if (e.kind === 'rate_limited') return new HttpError(429, 'ai_busy', 'The AI service is busy. Please try again shortly.');
  if (e.kind === 'refused') return new HttpError(422, 'ai_refused', 'The AI declined this request.');
  if (e.kind === 'timeout') return new HttpError(504, 'ai_timeout', 'The AI took too long. Please try again.');
  if (e.kind === 'bad_response') return new HttpError(502, 'ai_invalid_output', 'The AI returned an unusable answer. Please try again.');
  return new HttpError(502, 'ai_unavailable', 'The AI service is unavailable right now.');
}
