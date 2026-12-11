import { describe, it, expect } from 'vitest';
import { planTasks } from './plan';
import { scenes } from '@/data/scenes';
import { styles } from '@/data/styles';

describe('planTasks', () => {
  it('keeps every task and attaches a real pose', () => {
    for (const scene of scenes) for (const style of styles) {
      const plan = planTasks(scene, style);
      expect(plan).toHaveLength(scene.tasks.length);
      expect(plan.every((p) => !!p.pose)).toBe(true);
    }
  });

  it('puts style-matching tasks before non-matching ones', () => {
    for (const scene of scenes) for (const style of styles) {
      const flags = planTasks(scene, style).map((p) => p.styleMatches > 0);
      const firstMiss = flags.indexOf(false);
      if (firstMiss !== -1) expect(flags.slice(firstMiss).some(Boolean), `${scene.id}/${style.id}`).toBe(false);
    }
  });

  it('prefers a pose that suits the style when one exists', () => {
    const cafe = scenes.find((s) => s.id === 'cafe')!;
    const plan = planTasks(cafe, styles.find((s) => s.id === 'korean')!);
    for (const p of plan) if (p.styleMatches > 0) expect(p.pose.suitable_styles).toContain('korean');
  });
});
