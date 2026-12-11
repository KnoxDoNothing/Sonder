import { z } from 'zod';
//import { z } from "npm:zod";
import { ARM_SHAPES, BODY_DIRECTIONS, CAMERA_POSITIONS, HEAD_DIRECTIONS, LEG_SHAPES, POSE_CATEGORIES, SCENE_IDS, SHOT_TYPES, STYLE_IDS } from './ids.ts';

/**
 * A target (reference) photo is described ONLY by closed vocabularies. The client cannot send free text into the image
 * prompt, so the endpoint cannot be used to generate arbitrary images, and identical attribute sets share one cached image.
 */
export const targetAttrsSchema = z
  .object({
    sceneId: z.enum(SCENE_IDS),
    styleId: z.enum(STYLE_IDS),
    shotType: z.enum(SHOT_TYPES),
    category: z.enum(POSE_CATEGORIES),
    bodyDirection: z.enum(BODY_DIRECTIONS),
    headDirection: z.enum(HEAD_DIRECTIONS),
    cameraPosition: z.enum(CAMERA_POSITIONS),
    armL: z.enum(ARM_SHAPES),
    armR: z.enum(ARM_SHAPES),
    legs: z.enum(LEG_SHAPES),
    seated: z.boolean(),
  })
  .strict();
export type TargetAttrs = z.infer<typeof targetAttrsSchema>;

export const TARGET_PROMPT_VERSION = 1;

/** Stable cache key. Bump TARGET_PROMPT_VERSION when prompts change so old images are not reused for new wording. */
export function targetKey(a: TargetAttrs): string {
  return [`v${TARGET_PROMPT_VERSION}`, a.sceneId, a.styleId, a.shotType, a.category, a.bodyDirection, a.headDirection, a.cameraPosition, a.armL, a.armR, a.legs, a.seated ? 's' : 'n'].join('.');
}
