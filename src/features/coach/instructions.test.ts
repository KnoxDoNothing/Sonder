import { describe, it, expect } from 'vitest';
import { buildInstructions } from './instructions';
import { poses } from '@/data/poses';
import { scenes } from '@/data/scenes';
import { styles } from '@/data/styles';
import { instructionSchema } from '@/schemas/coach';

describe('buildInstructions', () => {
  it('produces schema-valid instructions for every pose × every style', () => {
    for (const pose of poses) {
      for (const style of styles) {
        const list = buildInstructions(pose, style, scenes[0]);
        expect(list.length).toBeGreaterThanOrEqual(5);
        for (const i of list) expect(instructionSchema.safeParse(i).success, `${pose.pose_id}/${style.id}`).toBe(true);
      }
    }
  });

  it('gives each instruction one target and unique ids', () => {
    const list = buildInstructions(poses[0], styles[0], scenes[0]);
    expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
    expect(list.every((i) => ['husband', 'wife', 'both'].includes(i.target))).toBe(true);
  });

  it('skips the facial-expression step for back-facing poses', () => {
    const back = poses.find((p) => p.body_direction === 'back')!;
    expect(buildInstructions(back, styles[0], scenes[0]).some((i) => i.id.endsWith('-wife-face'))).toBe(false);
  });

  it('rejects malformed instructions', () => {
    expect(instructionSchema.safeParse({ id: 'x', target: 'dog', title: 't', instruction: 'i', voiceText: 'v', priority: 1, waitForConfirmation: true }).success).toBe(false);
  });
});
