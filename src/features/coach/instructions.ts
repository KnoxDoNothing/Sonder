import type { Pose, Scene, StyleDef } from '@/types/content';
import { instructionListSchema, type Instruction } from '@/schemas/coach';
import { bodyLabel, cameraLabel, headLabel, shotLabel } from './labels';

/**
 * Rule-based coaching built from the pose and style libraries.
 * This is NOT AI output: it never reads the live camera or a photo.
 * Phase 4 replaces/extends it with environment- and photo-aware instructions.
 */
export function buildInstructions(pose: Pose, style: StyleDef, scene: Scene): Instruction[] {
  const isBack = pose.body_direction === 'back';
  const list: Instruction[] = [
    {
      id: `${pose.pose_id}-wife-body`,
      target: 'wife',
      title: '先站好方向',
      instruction: `${bodyLabel[pose.body_direction]}，${headLabel[pose.head_direction]}。`,
      voiceText: `老婆，${bodyLabel[pose.body_direction]}，${headLabel[pose.head_direction]}。`,
      priority: 1,
      waitForConfirmation: true,
    },
    {
      id: `${pose.pose_id}-wife-limbs`,
      target: 'wife',
      title: '手和腳',
      instruction: `手：${pose.hand_position}。腳：${pose.leg_position}。`,
      voiceText: `手的部分，${pose.hand_position}。腳的部分，${pose.leg_position}。`,
      priority: 2,
      waitForConfirmation: true,
    },
  ];

  if (!isBack) {
    list.push({
      id: `${pose.pose_id}-wife-face`,
      target: 'wife',
      title: '表情',
      instruction: `${pose.facial_expression}。${style.wifeCoaching}`,
      voiceText: `表情請${pose.facial_expression}。`,
      priority: 3,
      waitForConfirmation: true,
    });
  }

  list.push(
    {
      id: `${pose.pose_id}-husband-camera`,
      target: 'husband',
      title: '手機位置',
      instruction: `${cameraLabel[pose.camera_position]}，距離約 ${pose.recommended_distance}，拍${shotLabel[pose.shot_type]}。`,
      voiceText: `老公，${cameraLabel[pose.camera_position]}，距離大約 ${pose.recommended_distance}。`,
      priority: 2,
      waitForConfirmation: true,
    },
    {
      id: `${pose.pose_id}-husband-style`,
      target: 'husband',
      title: `${style.name}的拍法`,
      instruction: style.husbandCoaching,
      voiceText: style.husbandCoaching,
      priority: 3,
      waitForConfirmation: true,
    },
    {
      id: `${pose.pose_id}-both-go`,
      target: 'both',
      title: '準備拍攝',
      instruction: `在${scene.name}拍這張「${pose.name}」。都準備好了就按下一步。`,
      voiceText: '都準備好了嗎？準備好就開始拍。',
      priority: 1,
      waitForConfirmation: true,
    },
  );

  return instructionListSchema.parse(list);
}
