import { z } from 'zod';

/** Defensive parsing of what the AI function returns, so an unexpected shape becomes an error, never a crashed screen. */
const diff = z.object({
  aspect: z.enum(['position', 'size', 'headroom', 'angle', 'cameraHeight', 'pose', 'lightDirection', 'background', 'colorTone', 'tilt']),
  observation: z.string(),
  command: z.string(),
  target: z.enum(['husband', 'wife', 'both']),
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  confidence: z.number(),
});
const base = { differences: z.array(diff), summary: z.string(), confidence: z.number(), lowConfidence: z.boolean() };
const provider = z.enum(['openai', 'mock']);

export const liveResponse = z.object({ provider, mode: z.literal('live'), result: z.object(base) });
export const resultResponse = z.object({
  provider,
  mode: z.literal('result'),
  result: z.object({
    ...base,
    matchLevel: z.enum(['close', 'partial', 'far', 'unclear']),
    verdict: z.enum(['save', 'retouch', 'retake', 'unclear']),
    verdictReason: z.string(),
    retouchSuggestions: z.array(z.object({ kind: z.enum(['brightness', 'contrast', 'warmth', 'crop', 'straighten', 'skin', 'background']), note: z.string() })),
    nextShotAdvice: z.string(),
  }),
});
export const environmentResponse = z.object({
  provider,
  result: z.object({
    sceneGuess: z.string(),
    lightDirection: z.enum(['front', 'left', 'right', 'back', 'top', 'diffuse', 'unclear']),
    lightQuality: z.enum(['soft', 'harsh', 'dim', 'mixed', 'unclear']),
    clutter: z.enum(['clean', 'moderate', 'busy', 'unclear']),
    recommendedShotType: z.string(),
    backgroundNote: z.string(),
    suggestions: z.array(z.string()),
    confidence: z.number(),
    lowConfidence: z.boolean(),
  }),
});
export const targetResponse = z.union([
  z.object({ status: z.literal('ready'), url: z.string().url(), cached: z.boolean() }),
  z.object({ status: z.literal('generating'), retryAfterSec: z.number() }),
]);
export const statusResponse = z.object({ provider: z.enum(['openai', 'mock', 'none']), vision: z.boolean(), imageGeneration: z.boolean() });
