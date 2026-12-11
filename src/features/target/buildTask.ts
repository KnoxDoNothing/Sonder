import type { Pose, Scene, StyleDef } from '@/types/content';
import type { PlannedTask } from '@/features/coach/plan';
import { buildInstructions } from '@/features/coach/instructions';
import { shotLabel } from '@/features/coach/labels';
import { targetAttrs, localTargetKey } from './attrs';
import type { LibraryQuery } from './library';
import type { ShootingTask, TargetState } from './types';

export const taskKey = (scene: Scene, style: StyleDef, taskId: string) => `${scene.id}.${style.id}.${taskId}`;

export function targetRequestFor(p: PlannedTask, scene: Scene, style: StyleDef) {
  const attrs = targetAttrs(p.pose, scene.id, style.id, p.task.shotType);
  const query: LibraryQuery = { taskId: p.task.id, poseId: p.pose.pose_id, sceneId: scene.id, styleId: style.id, shotType: p.task.shotType };
  return { attrs, query, key: localTargetKey(attrs) };
}

/** Plain, rule-based camera advice (not AI output). */
function cameraSettings(pose: Pose, scene: Scene): string[] {
  const tips = [pose.shot_type === 'closeup' ? '特寫：有 2x 鏡頭就用 2x，臉比較不會變形' : '用 1x 主鏡頭；全身照不要用超廣角，腿會變形'];
  tips.push('點一下她的臉對焦，再把亮度往下拉一點，避免臉過曝');
  if (scene.id === 'night') tips.push('光線暗時開啟夜間模式，手肘靠身體或靠穩物體');
  return tips;
}

/**
 * Builds the full shooting task. `imageGenerationStatus` is "ready" ONLY when the target state holds a decoded photo, so a
 * task can enter the formal shooting flow only with a real reference (see `isReady`).
 */
export function buildShootingTask(p: PlannedTask, scene: Scene, style: StyleDef, state: TargetState): ShootingTask {
  const steps = buildInstructions(p.pose, style, scene);
  const ready = state.status === 'ready' ? state : null;
  return {
    id: taskKey(scene, style, p.task.id),
    title: p.task.title,
    scene: scene.id,
    photoStyle: style.id,
    imageGenerationStatus: ready ? 'ready' : state.status === 'failed' ? 'failed' : 'generating',
    targetPhotoUrl: ready?.url ?? null,
    // The generated/library file is used for the thumbnail as well: no separate thumbnail file exists, and none is invented.
    targetPhotoThumbnailUrl: ready?.url ?? null,
    targetPhotoSource: ready?.source ?? null,
    targetPhotoDescription: ready?.description ?? '',
    poseReference: p.pose.reference_image,
    cameraPositionDiagram: { cameraPosition: p.pose.camera_position, shotType: p.task.shotType, bodyDirection: p.pose.body_direction, distance: p.pose.recommended_distance },
    compositionReference: style.composition,
    expectedResult: `${style.name}・${scene.name}・${shotLabel[p.task.shotType]}：${style.mood}`,
    wifeInstructions: steps.filter((s) => s.target === 'wife' || s.target === 'both').map((s) => s.instruction),
    husbandInstructions: steps.filter((s) => s.target === 'husband' || s.target === 'both').map((s) => s.instruction),
    cameraSettings: cameraSettings(p.pose, scene),
    lightingTips: style.lighting,
    compositionTips: style.composition,
    difficulty: p.pose.difficulty,
    aiConfidence: null,
  };
}
