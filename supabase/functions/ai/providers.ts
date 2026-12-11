// More providers, and the rules that pick them. Pure (no Deno APIs): unit-tested in Node.
//
//  Vision (environment + compare):   openai | gemini
//  Image generation (target photos): cloudflare (FREE 10,000 neurons/day) | gemini (PAID tier only) | openai (paid)
//
// Why they are chosen separately: the Gemini API FREE tier has no image-generation quota (calls answer "limit: 0") and Google
// may use free-tier content to improve its products, which is wrong for a person's photos. Cloudflare's free allowance is real
// but covers only reference pictures, which are generic and contain no user data.
import { AiProviderError, b64ToBytes, createOpenAiProvider, type AiProvider, type GeneratedImage, type ImageCall, type ProviderName, type VisionCall } from './provider.ts';

type Fetch = typeof fetch;

async function send(doFetch: Fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<Response> {
  try {
    return await doFetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'TimeoutError' || name === 'AbortError') throw new AiProviderError('timeout', true);
    throw new AiProviderError('network', true);
  }
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    throw new AiProviderError('bad_response', true, res.status);
  }
}

function retryAfter(res: Response): number | undefined {
  const ra = Number(res.headers.get('retry-after'));
  return Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : undefined;
}

function sniffMime(b: Uint8Array): GeneratedImage['mime'] | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  return null;
}

function toImage(b64: unknown): GeneratedImage {
  if (typeof b64 !== 'string' || b64.length < 1000) throw new AiProviderError('bad_response', true);
  let bytes: Uint8Array;
  try {
    bytes = b64ToBytes(b64);
  } catch {
    throw new AiProviderError('bad_response', true);
  }
  const mime = sniffMime(bytes); // trust the bytes, not what the service claims
  if (!mime) throw new AiProviderError('bad_response', true);
  return { bytes, mime };
}

// ── Gemini ───────────────────────────────────────────────────────────────────────────────

export interface GeminiOptions {
  apiKey: string;
  /** 'free' (default) or 'paid'. Only changes what we TELL the user and whether images are auto-selected; Google decides the real tier. */
  tier?: 'free' | 'paid';
  visionModel?: string;
  imageModel?: string;
  baseUrl?: string;
  fetch?: Fetch;
}

const GEMINI_FREE_NOTE = '圖片會送到 Google Gemini API（免費層）。依 Google 的條款，免費層的內容可能被用來改進 Google 產品，也可能有人工審閱。請不要送你不想讓別人看到的照片。';
const GEMINI_PAID_NOTE = '圖片會送到 Google Gemini API（付費層）。依 Google 的條款，付費層的內容不會用來改進 Google 產品。我們的伺服器不儲存、不記錄圖片。';

type GeminiPart = { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
interface GeminiResponse {
  candidates?: { finishReason?: string; content?: { parts?: GeminiPart[] } }[];
  promptFeedback?: { blockReason?: string };
}

async function mapGeminiError(res: Response): Promise<AiProviderError> {
  let status = '';
  let reason = '';
  let message = '';
  try {
    const j = (await res.json()) as { error?: { status?: string; message?: string; details?: { reason?: string }[] } };
    status = j.error?.status ?? '';
    message = j.error?.message ?? '';
    reason = j.error?.details?.find((d) => d.reason)?.reason ?? '';
  } catch {
    /* not JSON */
  }
  const s = res.status;
  if (reason === 'API_KEY_INVALID' || s === 401 || s === 403) return new AiProviderError('auth', false, s);
  // "limit: 0" = this model has no quota on this tier at all (e.g. image generation on the free tier). Retrying is pointless.
  if (s === 429) return /limit:\s*0\b/.test(message) ? new AiProviderError('quota', false, s) : new AiProviderError('rate_limited', true, s, retryAfter(res));
  if (status === 'RESOURCE_EXHAUSTED') return new AiProviderError('quota', false, s);
  if (s === 400 || s === 404 || s === 413) return new AiProviderError('bad_request', false, s);
  if (s >= 500) return new AiProviderError('overloaded', true, s, retryAfter(res));
  return new AiProviderError('bad_request', false, s);
}

export function createGeminiProvider(opts: GeminiOptions): AiProvider {
  const base = (opts.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const doFetch = opts.fetch ?? fetch;
  const visionModel = opts.visionModel ?? 'gemini-2.5-flash';
  const imageModel = opts.imageModel ?? 'gemini-2.5-flash-image';
  const tier = opts.tier ?? 'free';
  const headers = { 'x-goog-api-key': opts.apiKey };

  async function generate(model: string, body: unknown, timeoutMs: number): Promise<GeminiResponse> {
    const res = await send(doFetch, `${base}/models/${encodeURIComponent(model)}:generateContent`, headers, body, timeoutMs);
    if (!res.ok) throw await mapGeminiError(res);
    return (await readJson(res)) as GeminiResponse;
  }

  return {
    name: 'gemini',
    imageProviderName: 'gemini',
    visionModel,
    imageModel,
    visionNote: tier === 'paid' ? GEMINI_PAID_NOTE : GEMINI_FREE_NOTE,
    imageNote: '只送出由姿勢代號組成的文字提示，不含任何個人照片。',

    async vision(call: VisionCall) {
      const parts: unknown[] = [{ text: call.user }];
      for (const img of call.images) parts.push({ inlineData: { mimeType: img.mime, data: img.base64 } });
      const data = await generate(
        visionModel,
        {
          systemInstruction: { parts: [{ text: call.system }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', responseJsonSchema: call.jsonSchema, maxOutputTokens: 1200, temperature: 0.2 },
        },
        call.timeoutMs,
      );
      if (data.promptFeedback?.blockReason) throw new AiProviderError('refused', false);
      const cand = data.candidates?.[0];
      if (!cand) throw new AiProviderError('bad_response', true);
      if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT' || cand.finishReason === 'BLOCKLIST') throw new AiProviderError('refused', false);
      if (cand.finishReason === 'MAX_TOKENS') throw new AiProviderError('bad_response', true);
      const text = (cand.content?.parts ?? []).map((p) => p.text ?? '').join('');
      if (!text) throw new AiProviderError('bad_response', true);
      try {
        return JSON.parse(text);
      } catch {
        throw new AiProviderError('bad_response', true);
      }
    },

    async generateImage(call: ImageCall) {
      const data = await generate(
        imageModel,
        { contents: [{ parts: [{ text: call.prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } } },
        call.timeoutMs,
      );
      if (data.promptFeedback?.blockReason) throw new AiProviderError('refused', false);
      const cand = data.candidates?.[0];
      if (cand?.finishReason === 'IMAGE_SAFETY' || cand?.finishReason === 'SAFETY' || cand?.finishReason === 'PROHIBITED_CONTENT') throw new AiProviderError('refused', false);
      const part = (cand?.content?.parts ?? []).find((p) => p.inlineData?.data || p.inline_data?.data);
      return toImage(part?.inlineData?.data ?? part?.inline_data?.data);
    },
  };
}

// ── Cloudflare Workers AI (image generation only) ────────────────────────────────────────

export interface CloudflareOptions {
  accountId: string;
  apiToken: string;
  model?: string;
  steps?: number;
  baseUrl?: string;
  fetch?: Fetch;
}

/**
 * FLUX.1 [schnell] on Workers AI. The free plan includes 10,000 neurons per day (Cloudflare's own pricing page); one picture
 * costs a few tens of neurons, so roughly a hundred pictures a day. The output size is chosen by Cloudflare (the model page lists
 * no width/height input), so reference pictures from here may be square: the app shows them contained, never cropped.
 */
export function createCloudflareImageProvider(opts: CloudflareOptions): Pick<AiProvider, 'imageModel' | 'imageNote' | 'generateImage'> & { imageProviderName: ProviderName } {
  const base = (opts.baseUrl ?? 'https://api.cloudflare.com/client/v4').replace(/\/+$/, '');
  const doFetch = opts.fetch ?? fetch;
  const model = opts.model ?? '@cf/black-forest-labs/flux-1-schnell';
  const steps = Math.max(1, Math.min(8, opts.steps ?? 4));

  return {
    imageProviderName: 'cloudflare',
    imageModel: model,
    imageNote: '只送出由姿勢代號組成的文字提示，不含任何個人照片（依 Cloudflare 文件，Workers AI 不保留資料）。',
    async generateImage(call: ImageCall) {
      const res = await send(
        doFetch,
        `${base}/accounts/${encodeURIComponent(opts.accountId)}/ai/run/${model}`,
        { authorization: `Bearer ${opts.apiToken}` },
        { prompt: call.prompt, steps },
        call.timeoutMs,
      );
      type CfBody = { success?: boolean; errors?: { code?: number }[]; result?: { image?: string } };
      const json: CfBody | null = await res.json().then((j) => j as CfBody, () => null);
      if (!res.ok || json?.success === false) {
        const s = res.status;
        const codes = (json?.errors ?? []).map((e) => e.code);
        if (s === 401 || s === 403 || codes.includes(10000)) throw new AiProviderError('auth', false, s);
        if (codes.includes(4006)) throw new AiProviderError('quota', false, s); // daily free allocation used up
        if (s === 429) throw new AiProviderError('rate_limited', true, s, retryAfter(res));
        if (s >= 500) throw new AiProviderError('overloaded', true, s, retryAfter(res));
        throw new AiProviderError('bad_request', false, s);
      }
      return toImage(json?.result?.image);
    },
  };
}

// ── composition + selection ──────────────────────────────────────────────────────────────

type ImagePart = Pick<AiProvider, 'imageModel' | 'imageNote' | 'generateImage'> & { imageProviderName?: ProviderName };

/** Vision from one service and image generation from another. Either side may be absent. */
export function composeProviders(vision: AiProvider | null, image: ImagePart | null): AiProvider | null {
  if (!vision && !image) return null;
  // Images come ONLY from the image part: a vision service is never used to draw "by default" (e.g. a free Gemini key has no
  // image quota, and "image: none" must really mean none).
  const imgSrc = image;
  return {
    name: vision?.name ?? (image?.imageProviderName ?? 'mock'),
    visionModel: vision?.visionModel ?? 'none',
    visionEnabled: !!vision,
    visionNote: vision?.visionNote,
    imageProviderName: imgSrc?.generateImage ? (imgSrc.imageProviderName ?? 'mock') : undefined,
    imageModel: imgSrc?.imageModel ?? null,
    imageNote: imgSrc?.imageNote,
    vision: vision ? (c) => vision.vision(c) : async () => { throw new AiProviderError('bad_request', false); },
    generateImage: imgSrc?.generateImage ? (c) => imgSrc.generateImage!(c) : null,
  };
}

export type Env = Record<string, string | undefined>;

export interface Selection {
  provider: AiProvider | null;
  /** Names that were chosen, for the start-up log line (never any key material). */
  summary: { vision: ProviderName | 'none'; image: ProviderName | 'none' };
  /** Suggested default for the daily image cap: the free Cloudflare allowance is small. */
  defaultDailyCap: number;
  warnings: string[];
}

const has = (v: string | undefined): v is string => !!v && v.trim().length > 0;

/**
 * Reads the function secrets and builds the providers.
 *   AI_VISION_PROVIDER = openai | gemini | none     (default: openai if its key exists, otherwise gemini)
 *   AI_IMAGE_PROVIDER  = cloudflare | gemini | openai | none
 *                        (default: cloudflare if configured, else gemini only when GEMINI_TIER=paid, else openai)
 *   GEMINI_TIER        = free (default) | paid
 * An explicit choice whose key is missing is NOT silently replaced by another service: it yields no provider for that job and
 * a warning, so a typo never sends photos somewhere unexpected.
 */
export function selectProviders(env: Env, opts: { fetch?: Fetch; demoProvider?: () => AiProvider } = {}): Selection {
  const warnings: string[] = [];
  const tier = env.GEMINI_TIER === 'paid' ? 'paid' : 'free';
  const f = opts.fetch;

  const openai = has(env.OPENAI_API_KEY) ? (): AiProvider => openAiWithImageNote(env, f) : null;
  const gemini = has(env.GEMINI_API_KEY)
    ? () => createGeminiProvider({ apiKey: env.GEMINI_API_KEY!, tier, visionModel: env.GEMINI_VISION_MODEL || undefined, imageModel: env.GEMINI_IMAGE_MODEL || undefined, fetch: f })
    : null;
  const cloudflare = has(env.CLOUDFLARE_ACCOUNT_ID) && has(env.CLOUDFLARE_API_TOKEN)
    ? () => createCloudflareImageProvider({ accountId: env.CLOUDFLARE_ACCOUNT_ID!, apiToken: env.CLOUDFLARE_API_TOKEN!, model: env.CLOUDFLARE_IMAGE_MODEL || undefined, fetch: f })
    : null;

  // vision
  const wantVision = env.AI_VISION_PROVIDER?.trim().toLowerCase();
  let vision: AiProvider | null = null;
  if (wantVision === 'none') vision = null;
  else if (wantVision === 'openai') { vision = openai?.() ?? null; if (!vision) warnings.push('AI_VISION_PROVIDER=openai but OPENAI_API_KEY is missing'); }
  else if (wantVision === 'gemini') { vision = gemini?.() ?? null; if (!vision) warnings.push('AI_VISION_PROVIDER=gemini but GEMINI_API_KEY is missing'); }
  else {
    if (wantVision) warnings.push(`unknown AI_VISION_PROVIDER "${wantVision}" ignored`);
    vision = openai?.() ?? gemini?.() ?? null;
  }
  if (!vision && env.AI_DEMO_MODE === 'true' && !wantVision && opts.demoProvider) vision = opts.demoProvider();

  // image
  const wantImage = env.AI_IMAGE_PROVIDER?.trim().toLowerCase();
  let image: ImagePart | null = null;
  if (wantImage === 'none') image = null;
  else if (wantImage === 'cloudflare') { image = cloudflare?.() ?? null; if (!image) warnings.push('AI_IMAGE_PROVIDER=cloudflare but CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN is missing'); }
  else if (wantImage === 'gemini') { image = gemini?.() ?? null; if (!image) warnings.push('AI_IMAGE_PROVIDER=gemini but GEMINI_API_KEY is missing'); else if (tier === 'free') warnings.push('Gemini free tier has no image-generation quota; set GEMINI_TIER=paid once billing is enabled'); }
  else if (wantImage === 'openai') { image = openai?.() ?? null; if (!image) warnings.push('AI_IMAGE_PROVIDER=openai but OPENAI_API_KEY is missing'); }
  else {
    if (wantImage) warnings.push(`unknown AI_IMAGE_PROVIDER "${wantImage}" ignored`);
    image = cloudflare?.() ?? (tier === 'paid' ? gemini?.() : null) ?? openai?.() ?? null;
  }

  const provider = composeProviders(vision, image);
  return {
    provider,
    summary: { vision: vision?.name ?? 'none', image: provider?.imageProviderName ?? 'none' },
    defaultDailyCap: image?.imageProviderName === 'cloudflare' ? 80 : 150,
    warnings,
  };
}

function openAiWithImageNote(env: Env, f?: Fetch): AiProvider {
  const p = createOpenAiProvider({ apiKey: env.OPENAI_API_KEY!, visionModel: env.OPENAI_VISION_MODEL || undefined, imageModel: env.OPENAI_IMAGE_MODEL || undefined, fetch: f });
  return { ...p, imageProviderName: 'openai', imageNote: '只送出由姿勢代號組成的文字提示，不含任何個人照片。' };
}
