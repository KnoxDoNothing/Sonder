import type { Difficulty, SceneId, ShotType, StyleId, CameraPosition, BodyDirection } from '@/types/content';

export type TargetSource = 'library' | 'library-fallback' | 'ai-generated' | 'user-imported';
export type ImageGenerationStatus = 'generating' | 'ready' | 'failed';

export type TargetFailure =
  | 'consent'        // user has not allowed fetching a reference photo
  | 'not-configured' // no server / no image generator
  | 'network'
  | 'busy'
  | 'daily-cap'
  | 'quota'          // the AI service's own (free) allowance is used up
  | 'not-generated'  // looked only on this device (library, own photo, saved copy): nothing there yet, nothing was requested
  | 'refused'
  | 'timeout'
  | 'unavailable'
  | 'invalid-image'; // downloaded something that is not a usable photo

export interface TargetImage {
  bytes: ArrayBuffer;
  mime: string;
  width: number;
  height: number;
}

export type TargetReady = { status: 'ready'; source: TargetSource; url: string; image: TargetImage; description: string; approximate: boolean };
/** A same-scene, same-style licensed photo exists and may be offered as an approximate stand-in. */
export type TargetFailed = { status: 'failed'; reason: TargetFailure; fallbackAvailable: boolean };
export type TargetOutcome = TargetReady | TargetFailed;

/** What the app knows about one task's reference photo. */
export type TargetState = { status: 'idle' } | { status: 'generating'; phase: 'library' | 'cloud' } | TargetOutcome;

export interface CameraPositionSpec {
  cameraPosition: CameraPosition;
  shotType: ShotType;
  bodyDirection: BodyDirection;
  distance: string;
}

/**
 * The shooting task shown to the couple. `targetPhotoUrl` is required for the formal shooting flow: it is null (and
 * `imageGenerationStatus` is not "ready") until a real, decodable reference photo exists.
 */
export interface ShootingTask {
  id: string;
  title: string;
  scene: SceneId;
  photoStyle: StyleId;
  imageGenerationStatus: ImageGenerationStatus;
  targetPhotoUrl: string | null;
  targetPhotoThumbnailUrl: string | null;
  targetPhotoSource: TargetSource | null;
  targetPhotoDescription: string;
  poseReference: string;
  cameraPositionDiagram: CameraPositionSpec;
  compositionReference: string;
  expectedResult: string;
  wifeInstructions: string[];
  husbandInstructions: string[];
  cameraSettings: string[];
  lightingTips: string;
  compositionTips: string;
  difficulty: Difficulty;
  /** Null: the instructions are rule-based, so there is no AI confidence to report. */
  aiConfidence: number | null;
}

export type ReadyShootingTask = ShootingTask & { imageGenerationStatus: 'ready'; targetPhotoUrl: string };

export const isReady = (t: ShootingTask): t is ReadyShootingTask => t.imageGenerationStatus === 'ready' && !!t.targetPhotoUrl;
