import type { Pose, SceneId, ShootingTaskTemplate, StyleId } from '@/types/content';
import type { TargetAttrs } from '@/types/ai';
import { targetKey } from '../../../supabase/functions/ai/target';

/** The closed-vocabulary description of a reference photo. This (and nothing free-form) is what the server may be asked to draw. */
export function targetAttrs(pose: Pose, sceneId: SceneId, styleId: StyleId, shotType: ShootingTaskTemplate['shotType']): TargetAttrs {
  const d = pose.diagram;
  return {
    sceneId,
    styleId,
    shotType,
    category: pose.category,
    bodyDirection: pose.body_direction,
    headDirection: pose.head_direction,
    cameraPosition: pose.camera_position,
    armL: d.armL,
    armR: d.armR,
    legs: d.legs,
    seated: !!d.seated,
  };
}

/** Same key the server uses, so the on-device copy of a generated image is found without asking the server. */
export const localTargetKey = (a: TargetAttrs): string => targetKey(a as Parameters<typeof targetKey>[0]);
