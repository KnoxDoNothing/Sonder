import { AiError, type AiStatus, type CompareContext, type EnvironmentResult, type JpegImage, type LiveCompareResult, type ResultCompareResult, type TargetAttrs, type TargetGenResult, type AiProviderName } from '@/types/ai';
import { CloudError, FunctionHttpError, type CloudApi } from '@/types/cloud';
import { environmentResponse, liveResponse, resultResponse, statusResponse, targetResponse } from '@/schemas/ai';

const CODE_TO_KIND: Record<string, AiError['kind']> = {
  ai_not_configured: 'not-configured',
  image_generation_unavailable: 'not-configured',
  rate_limited: 'rate',
  ai_busy: 'busy',
  daily_cap: 'daily-cap',
  ai_quota: 'quota',
  sign_in_required: 'sign-in',
  ai_refused: 'refused',
  ai_timeout: 'timeout',
  ai_invalid_output: 'invalid-output',
  invalid_image: 'invalid-image',
  too_large: 'invalid-image',
  ai_unavailable: 'unavailable',
};

export function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof FunctionHttpError) {
    if (CODE_TO_KIND[e.code] === 'sign-in') return new AiError('sign-in');
    if (e.status === 401 || e.status === 403) return new AiError('auth');
    return new AiError(CODE_TO_KIND[e.code] ?? 'server');
  }
  if (e instanceof CloudError) {
    if (e.kind === 'network') return new AiError('network');
    if (e.kind === 'auth') return new AiError('auth');
    if (e.kind === 'not-configured') return new AiError('not-configured');
    if (e.kind === 'rate') return new AiError('rate');
  }
  return new AiError('server');
}

export interface AiConsents {
  /** Standing permission to send a user's photo to the AI at all (Privacy settings). */
  aiUpload(): boolean;
  /** Permission to ask the server for a generic reference photo. Sends only closed-vocabulary attributes, no photo. */
  targetGeneration(): boolean;
}

/**
 * Client for the `ai` Edge Function. Consent is enforced HERE as well as in the UI: a screen bug cannot upload a photo,
 * because every photo-sending method needs the standing permission AND `userConfirmed: true` for this particular image.
 */
export class AiService {
  constructor(
    private cloud: CloudApi,
    private consents: AiConsents,
  ) {}

  get configured(): boolean {
    return this.cloud.configured;
  }

  private async call(path: string, body: unknown, timeoutMs: number, signal?: AbortSignal, method: 'GET' | 'POST' = 'POST', anonymous = false) {
    if (!this.cloud.configured) throw new AiError('not-configured');
    try {
      return await this.cloud.invoke(`ai${path}`, { method, ...(method === 'POST' ? { body } : {}), timeoutMs, signal, ...(anonymous ? { anonymous: true } : {}) });
    } catch (e) {
      throw toAiError(e);
    }
  }

  private parse<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, data: unknown): T {
    const r = schema.safeParse(data);
    if (!r.success) throw new AiError('invalid-output');
    return r.data;
  }

  /** Public and data-free: no identity is created and no consent is needed to ask which provider is configured. */
  async status(signal?: AbortSignal): Promise<AiStatus> {
    const r = await this.call('/status', undefined, 10_000, signal, 'GET', true);
    return this.parse(statusResponse, r.data);
  }

  /** Sends no photo: only the closed-vocabulary attributes of the pose. */
  async generateTarget(attrs: TargetAttrs, signal?: AbortSignal): Promise<TargetGenResult> {
    if (!this.consents.targetGeneration()) throw new AiError('consent');
    const r = await this.call('/target', { attrs }, 130_000, signal);
    return this.parse(targetResponse, r.data);
  }

  async analyzeEnvironment(args: { image: JpegImage; selectedSceneId?: string; userConfirmed: true }, signal?: AbortSignal): Promise<{ provider: AiProviderName; result: EnvironmentResult }> {
    this.requireUploadConsent(args.userConfirmed);
    const r = await this.call('/environment/analyze', { image: args.image, ...(args.selectedSceneId ? { selectedSceneId: args.selectedSceneId } : {}) }, 60_000, signal);
    const p = this.parse(environmentResponse, r.data);
    return { provider: p.provider, result: p.result as EnvironmentResult };
  }

  async compareLive(args: { target: JpegImage; actual: JpegImage; context: CompareContext; userConfirmed: true }, signal?: AbortSignal): Promise<{ provider: AiProviderName; result: LiveCompareResult }> {
    this.requireUploadConsent(args.userConfirmed);
    const r = await this.call('/compare', { mode: 'live', target: args.target, actual: args.actual, context: args.context }, 60_000, signal);
    const p = this.parse(liveResponse, r.data);
    return { provider: p.provider, result: p.result };
  }

  async compareResult(args: { target: JpegImage; actual: JpegImage; context: CompareContext; userConfirmed: true }, signal?: AbortSignal): Promise<{ provider: AiProviderName; result: ResultCompareResult }> {
    this.requireUploadConsent(args.userConfirmed);
    const r = await this.call('/compare', { mode: 'result', target: args.target, actual: args.actual, context: args.context }, 60_000, signal);
    const p = this.parse(resultResponse, r.data);
    return { provider: p.provider, result: p.result };
  }

  private requireUploadConsent(userConfirmed: unknown): void {
    if (userConfirmed !== true || !this.consents.aiUpload()) throw new AiError('consent');
  }
}
