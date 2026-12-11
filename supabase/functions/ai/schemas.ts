//import { z } from 'zod';
import { z } from "npm:zod";
import { SCENE_IDS, SHOT_TYPES, STYLE_IDS } from './ids.ts';

const b64 = z.string().min(100).max(2_200_000).regex(/^[A-Za-z0-9+/]+={0,2}$/);
const mime = z.enum(['image/jpeg', 'image/png', 'image/webp']);
const imageField = z.object({ data: b64, mime }).strict();

// ── requests (strict: unknown fields such as a nickname or free-text notes are rejected, not ignored) ──
export const environmentRequestSchema = z.object({ image: imageField, selectedSceneId: z.enum(SCENE_IDS).optional() }).strict();

export const compareRequestSchema = z
  .object({
    mode: z.enum(['live', 'result']),
    target: imageField,
    actual: imageField,
    context: z
      .object({
        sceneId: z.enum(SCENE_IDS),
        styleId: z.enum(STYLE_IDS),
        shotType: z.enum(SHOT_TYPES),
        /** True when the reference is an AI-generated picture: details like hands/background are then less reliable. */
        targetIsGenerated: z.boolean(),
      })
      .strict(),
  })
  .strict();

export const targetRequestSchema = z.object({ attrs: z.unknown() }).strict();

// ── model outputs (every field required: OpenAI strict structured outputs do not allow optional keys) ──
export const LIGHT_DIRECTIONS = ['front', 'left', 'right', 'back', 'top', 'diffuse', 'unclear'] as const;

export const environmentModelSchema = z.object({
  sceneGuess: z.enum([...SCENE_IDS, 'unclear']),
  lightDirection: z.enum(LIGHT_DIRECTIONS),
  lightQuality: z.enum(['soft', 'harsh', 'dim', 'mixed', 'unclear']),
  clutter: z.enum(['clean', 'moderate', 'busy', 'unclear']),
  recommendedShotType: z.enum([...SHOT_TYPES, 'unclear']),
  backgroundNote: z.string(),
  suggestions: z.array(z.string()),
  confidence: z.number(),
});
export type EnvironmentModel = z.infer<typeof environmentModelSchema>;

export const ASPECTS = ['position', 'size', 'headroom', 'angle', 'cameraHeight', 'pose', 'lightDirection', 'background', 'colorTone', 'tilt'] as const;

const differenceSchema = z.object({
  aspect: z.enum(ASPECTS),
  observation: z.string(),
  command: z.string(),
  target: z.enum(['husband', 'wife', 'both']),
  severity: z.number().int(),
  confidence: z.number(),
});
export type DifferenceModel = z.infer<typeof differenceSchema>;

export const RETOUCH_KINDS = ['brightness', 'contrast', 'warmth', 'crop', 'straighten', 'skin', 'background'] as const;

export const liveCompareModelSchema = z.object({ differences: z.array(differenceSchema), summary: z.string(), confidence: z.number() });
export const resultCompareModelSchema = z.object({
  differences: z.array(differenceSchema),
  summary: z.string(),
  matchLevel: z.enum(['close', 'partial', 'far', 'unclear']),
  verdict: z.enum(['save', 'retouch', 'retake', 'unclear']),
  verdictReason: z.string(),
  retouchSuggestions: z.array(z.object({ kind: z.enum(RETOUCH_KINDS), note: z.string() })),
  nextShotAdvice: z.string(),
  confidence: z.number(),
});
export type LiveCompareModel = z.infer<typeof liveCompareModelSchema>;
export type ResultCompareModel = z.infer<typeof resultCompareModelSchema>;

const STRIP = new Set(['$schema', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'pattern', 'format', 'minItems', 'maxItems', 'default', 'multipleOf', 'title', 'description', 'examples']);

/**
 * JSON Schema for OpenAI strict structured outputs: every object closed (additionalProperties:false) with all keys
 * required, and keywords strict mode does not accept removed. Ranges are enforced afterwards by our own code, not by the model.
 */
export function toStrictSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { target: 'draft-7', io: 'output' }) as Record<string, unknown>;
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) if (!STRIP.has(k)) out[k] = walk(v);
      if (out.type === 'object' && out.properties) {
        out.additionalProperties = false;
        out.required = Object.keys(out.properties as object);
      }
      return out;
    }
    return node;
  };
  return walk(raw) as Record<string, unknown>;
}
