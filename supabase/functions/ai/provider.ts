// Provider adapter. Only this file knows the OpenAI wire format; the handler talks to `AiProvider`.
// The API key is passed in by index.ts from an Edge Function secret and never appears in logs, errors or responses.

export type ProviderErrorKind = 'timeout' | 'network' | 'rate_limited' | 'quota' | 'overloaded' | 'auth' | 'bad_request' | 'bad_response' | 'refused';

export class AiProviderError extends Error {
  constructor(
    public kind: ProviderErrorKind,
    public retryable: boolean,
    public status?: number,
    public retryAfterMs?: number,
  ) {
    super(kind); // deliberately no upstream message: it can echo prompts or key fragments
    this.name = 'AiProviderError';
  }
}

export interface VisionImage {
  mime: string;
  base64: string;
  /** 'low' = coarse composition level (cheap, matches "compare the idea, not the pixels"); 'high' = detail. */
  detail: 'low' | 'high';
}
export interface VisionCall {
  system: string;
  user: string;
  images: VisionImage[];
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  timeoutMs: number;
}
export interface ImageCall {
  prompt: string;
  timeoutMs: number;
}
export interface GeneratedImage {
  bytes: Uint8Array;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

export type ProviderName = 'openai' | 'gemini' | 'cloudflare' | 'mock';

export interface AiProvider {
  /** Who answers vision questions. "mock" is the clearly-labelled test double / demo mode. Reported to the client. */
  readonly name: ProviderName;
  readonly visionModel: string;
  readonly imageModel: string | null;
  /** False when only image generation is configured: the vision routes then answer "not configured". Undefined = enabled. */
  readonly visionEnabled?: boolean;
  /** Who draws reference pictures, when that is a different service from the vision one. */
  readonly imageProviderName?: ProviderName;
  /** Plain-language statement of what the vision provider does with a photo; shown in the confirm dialog. */
  readonly visionNote?: string;
  /** Same for image generation (which only ever receives attribute-derived text). */
  readonly imageNote?: string;
  vision(call: VisionCall): Promise<unknown>;
  /** Null when this provider cannot generate images (the mock never fakes a photo). */
  generateImage: ((call: ImageCall) => Promise<GeneratedImage>) | null;
}

export interface OpenAiOptions {
  apiKey: string;
  visionModel?: string;
  imageModel?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function createOpenAiProvider(opts: OpenAiOptions): AiProvider {
  const base = (opts.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const doFetch = opts.fetch ?? fetch;
  const visionModel = opts.visionModel ?? 'gpt-4o';
  const imageModel = opts.imageModel ?? 'gpt-image-1';

  async function post(path: string, body: unknown, timeoutMs: number): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === 'TimeoutError' || name === 'AbortError') throw new AiProviderError('timeout', true);
      throw new AiProviderError('network', true);
    }
    if (!res.ok) throw await mapHttpError(res);
    try {
      return await res.json();
    } catch {
      throw new AiProviderError('bad_response', true, res.status);
    }
  }

  return {
    name: 'openai',
    visionModel,
    imageModel,
    visionNote: '圖片會送到 OpenAI API 處理（依 OpenAI 的 API 條款）。我們的伺服器不儲存、不記錄圖片。',

    async vision(call) {
      const content: unknown[] = [{ type: 'text', text: call.user }];
      for (const img of call.images) {
        content.push({ type: 'image_url', image_url: { url: `data:${img.mime};base64,${img.base64}`, detail: img.detail } });
      }
      const data = (await post(
        '/chat/completions',
        {
          model: visionModel,
          messages: [
            { role: 'system', content: call.system },
            { role: 'user', content },
          ],
          response_format: { type: 'json_schema', json_schema: { name: call.schemaName, strict: true, schema: call.jsonSchema } },
          max_completion_tokens: 1200,
        },
        call.timeoutMs,
      )) as { choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[] };

      const choice = data.choices?.[0];
      if (!choice?.message) throw new AiProviderError('bad_response', true);
      if (choice.message.refusal) throw new AiProviderError('refused', false);
      if (choice.finish_reason === 'content_filter') throw new AiProviderError('refused', false);
      if (choice.finish_reason === 'length' || typeof choice.message.content !== 'string') throw new AiProviderError('bad_response', true);
      try {
        return JSON.parse(choice.message.content);
      } catch {
        throw new AiProviderError('bad_response', true);
      }
    },

    async generateImage(call) {
      const data = (await post(
        '/images/generations',
        { model: imageModel, prompt: call.prompt, size: '1024x1536', quality: 'medium', n: 1, output_format: 'jpeg', output_compression: 85, moderation: 'auto' },
        call.timeoutMs,
      )) as { data?: { b64_json?: string }[] };
      const b64 = data.data?.[0]?.b64_json;
      if (typeof b64 !== 'string' || b64.length < 1000) throw new AiProviderError('bad_response', true);
      try {
        return { bytes: b64ToBytes(b64), mime: 'image/jpeg' };
      } catch {
        throw new AiProviderError('bad_response', true);
      }
    },
  };
}

async function mapHttpError(res: Response): Promise<AiProviderError> {
  const ra = Number(res.headers.get('retry-after'));
  const retryAfterMs = Number.isFinite(ra) && ra > 0 ? Math.min(ra, 30) * 1000 : undefined;
  let code = '';
  try {
    code = String(((await res.json()) as { error?: { code?: string; type?: string } })?.error?.code ?? '');
  } catch {
    /* not JSON */
  }
  const s = res.status;
  if (s === 429) return code === 'insufficient_quota' ? new AiProviderError('quota', false, s) : new AiProviderError('rate_limited', true, s, retryAfterMs);
  if (s === 401 || s === 403) return new AiProviderError('auth', false, s);
  if (code === 'content_policy_violation' || code === 'moderation_blocked') return new AiProviderError('refused', false, s);
  if (s === 400 || s === 404 || s === 413 || s === 422) return new AiProviderError('bad_request', false, s);
  if (s >= 500) return new AiProviderError('overloaded', true, s, retryAfterMs);
  return new AiProviderError('bad_request', false, s);
}

/** Test double and explicit "mock mode". Always reports provider "mock" so the UI can label its output as simulated. */
export function createMockProvider(outputs: unknown[]): AiProvider & { calls: VisionCall[] } {
  const calls: VisionCall[] = [];
  let i = 0;
  return {
    name: 'mock',
    visionModel: 'mock',
    imageModel: null,
    calls,
    async vision(call) {
      calls.push(call);
      const out = outputs[Math.min(i++, outputs.length - 1)];
      if (out instanceof Error) throw out;
      return out;
    },
    generateImage: null,
  };
}

const DEMO_DIFF = { aspect: 'position', observation: '[模擬] 這不是真的 AI 分析', command: '[模擬] 往畫面左邊半步', target: 'wife', severity: 2, confidence: 0.6 } as const;

/**
 * Demo mode (AI_DEMO_MODE=true, only used when no OPENAI_API_KEY exists). Returns FIXED, clearly marked sample answers so the
 * screens can be tried without a key. It never looks at the image, reports provider "mock", and cannot generate images.
 */
export function createDemoProvider(): AiProvider {
  return {
    name: 'mock',
    visionModel: 'demo',
    imageModel: null,
    generateImage: null,
    async vision(call) {
      if (call.schemaName === 'environment') {
        return { sceneGuess: 'unclear', lightDirection: 'unclear', lightQuality: 'unclear', clutter: 'unclear', recommendedShotType: 'unclear', backgroundNote: '[模擬] 沒有真的分析這張照片', suggestions: ['[模擬] 這是示範資料'], confidence: 0.6 };
      }
      if (call.schemaName === 'live_compare') return { differences: [DEMO_DIFF], summary: '[模擬] 示範結果，不是真的 AI', confidence: 0.6 };
      return {
        differences: [DEMO_DIFF], summary: '[模擬] 示範結果，不是真的 AI', matchLevel: 'unclear', verdict: 'unclear', verdictReason: '[模擬] 沒有真的分析照片',
        retouchSuggestions: [{ kind: 'brightness', note: '[模擬] 示範建議' }], nextShotAdvice: '[模擬] 示範建議', confidence: 0.6,
      };
    },
  };
}
