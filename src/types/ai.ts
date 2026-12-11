import type { SceneId, ShotType, StyleId } from './content';

export type AiErrorKind =
  | 'not-configured' // this build or server has no AI set up
  | 'consent'        // the user has not agreed to this upload
  | 'network'
  | 'auth'
  | 'rate'           // too many requests
  | 'busy'           // provider rate-limited or overloaded
  | 'daily-cap'      // server-side spend guard
  | 'sign-in'        // the server only serves signed-in (Google) accounts
  | 'quota'          // the AI service's own (free) allowance is used up
  | 'refused'        // provider declined the request
  | 'timeout'
  | 'invalid-output' // model answered, but not in a usable shape
  | 'invalid-image'
  | 'unavailable'
  | 'server';

export class AiError extends Error {
  constructor(public kind: AiErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'AiError';
  }
}

export const aiErrorText: Record<AiErrorKind, string> = {
  'not-configured': 'AI 還沒有設定好（伺服器沒有 API 金鑰）。',
  consent: '還沒有同意上傳這張照片。',
  network: '連不上網路，請稍後再試。',
  auth: '雲端身分失效了，請到「隱私設定」重新啟用。',
  rate: '操作太頻繁，請稍等一下再試。',
  busy: 'AI 服務現在比較忙，請稍後再試。',
  'daily-cap': '今天的 AI 使用量已達上限，請明天再試。',
  'sign-in': '這個伺服器要求先用 Google 帳號登入才能使用 AI。請到「設定 → 帳號」登入。',
  quota: 'AI 服務的額度暫時用完了（免費額度通常每天重置）。請明天再試，或到「範例照片」自己匯入照片。',
  refused: 'AI 拒絕處理這個請求。',
  timeout: 'AI 花太久了，請再試一次。',
  'invalid-output': 'AI 這次的回答無法使用，請再試一次。',
  'invalid-image': '這張照片無法送出（格式或大小不符）。',
  unavailable: 'AI 服務暫時無法使用。',
  server: '出了點問題，請稍後再試。',
};

/** Which backend answered. "mock" means fixed demo text, NOT an analysis of the photo. */
export type AiProviderName = 'openai' | 'gemini' | 'cloudflare' | 'mock';

export interface AiStatus {
  /** Who answers vision questions ('none' when vision is not configured). */
  provider: AiProviderName | 'none';
  vision: boolean;
  imageGeneration: boolean;
  /** Who draws reference pictures. */
  imageProvider: AiProviderName | 'none';
  /** What the vision provider does with a photo, in the server's own words (shown in the confirm dialog). */
  visionNote: string | null;
  imageNote: string | null;
  /** The server refuses anonymous (guest) identities: a Google sign-in is needed first. */
  requiresSignIn: boolean;
}

export interface TargetAttrs {
  sceneId: SceneId;
  styleId: StyleId;
  shotType: ShotType;
  category: string;
  bodyDirection: string;
  headDirection: string;
  cameraPosition: string;
  armL: string;
  armR: string;
  legs: string;
  seated: boolean;
}

export type TargetGenResult = { status: 'ready'; url: string; cached: boolean } | { status: 'generating'; retryAfterSec: number };

export type Aspect = 'position' | 'size' | 'headroom' | 'angle' | 'cameraHeight' | 'pose' | 'lightDirection' | 'background' | 'colorTone' | 'tilt';
export interface AiDifference {
  aspect: Aspect;
  observation: string;
  command: string;
  target: 'husband' | 'wife' | 'both';
  severity: 1 | 2 | 3;
  confidence: number;
}

export interface LiveCompareResult {
  differences: AiDifference[];
  summary: string;
  confidence: number;
  lowConfidence: boolean;
}

export type Verdict = 'save' | 'retouch' | 'retake' | 'unclear';
export type RetouchKind = 'brightness' | 'contrast' | 'warmth' | 'crop' | 'straighten' | 'skin' | 'background';
export interface ResultCompareResult extends LiveCompareResult {
  matchLevel: 'close' | 'partial' | 'far' | 'unclear';
  verdict: Verdict;
  verdictReason: string;
  retouchSuggestions: { kind: RetouchKind; note: string }[];
  nextShotAdvice: string;
}

export interface EnvironmentResult {
  sceneGuess: SceneId | 'unclear';
  lightDirection: 'front' | 'left' | 'right' | 'back' | 'top' | 'diffuse' | 'unclear';
  lightQuality: 'soft' | 'harsh' | 'dim' | 'mixed' | 'unclear';
  clutter: 'clean' | 'moderate' | 'busy' | 'unclear';
  recommendedShotType: ShotType | 'unclear';
  backgroundNote: string;
  suggestions: string[];
  confidence: number;
  lowConfidence: boolean;
}

export interface JpegImage {
  /** Base64 of the JPEG/PNG/WebP bytes (no data: prefix). */
  data: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface CompareContext {
  sceneId: SceneId;
  styleId: StyleId;
  shotType: ShotType;
  targetIsGenerated: boolean;
}
