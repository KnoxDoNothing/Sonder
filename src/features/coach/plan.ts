import type { Pose, Scene, ShootingTaskTemplate, StyleDef } from '@/types/content';
import { poseById } from '@/data/poses';

export interface PlannedTask {
  task: ShootingTaskTemplate;
  pose: Pose;
  /** Number of the task's candidate poses that suit the chosen style. */
  styleMatches: number;
}

/** Orders a scene's tasks so those whose poses suit the style come first. Stable for ties. */
export function planTasks(scene: Scene, style: StyleDef): PlannedTask[] {
  const planned = scene.tasks.map((task, index) => {
    const candidates = task.poseIds.map((id) => poseById.get(id)).filter((p): p is Pose => !!p);
    const matching = candidates.filter((p) => p.suitable_styles.includes(style.id));
    const pose = matching[0] ?? candidates[0];
    return { task, pose, styleMatches: matching.length, index };
  });
  planned.sort((a, b) => (b.styleMatches > 0 ? 1 : 0) - (a.styleMatches > 0 ? 1 : 0) || a.index - b.index);
  return planned.map(({ task, pose, styleMatches }) => ({ task, pose, styleMatches }));
}
