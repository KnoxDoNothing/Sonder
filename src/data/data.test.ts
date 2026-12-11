import { describe, it, expect } from 'vitest';
import { poses, poseById } from './poses';
import { scenes } from './scenes';
import { styles } from './styles';

const REQUIRED_POSE_FIELDS = [
  'pose_id', 'name', 'category', 'reference_image', 'description', 'difficulty',
  'body_direction', 'head_direction', 'hand_position', 'leg_position',
  'facial_expression', 'suitable_scenes', 'suitable_styles', 'camera_position',
  'recommended_distance', 'shot_type',
] as const;

describe('content libraries', () => {
  it('has at least 60 poses with unique ids covering all 8 categories', () => {
    expect(poses.length).toBeGreaterThanOrEqual(60);
    expect(new Set(poses.map((p) => p.pose_id)).size).toBe(poses.length);
    expect(new Set(poses.map((p) => p.category)).size).toBe(8);
  });

  it('every pose has all required fields filled in', () => {
    for (const p of poses) {
      for (const f of REQUIRED_POSE_FIELDS) {
        const v = p[f];
        expect(v, `${p.pose_id}.${f}`).toBeDefined();
        if (typeof v === 'string') expect(v.length, `${p.pose_id}.${f}`).toBeGreaterThan(0);
        if (Array.isArray(v)) expect(v.length, `${p.pose_id}.${f}`).toBeGreaterThan(0);
      }
    }
  });

  it('has 12 scenes with at least 10 tasks each, with unique task ids', () => {
    expect(scenes).toHaveLength(12);
    const ids = new Set<string>();
    for (const s of scenes) {
      expect(s.tasks.length, s.id).toBeGreaterThanOrEqual(10);
      for (const t of s.tasks) {
        expect(ids.has(t.id), t.id).toBe(false);
        ids.add(t.id);
      }
    }
  });

  it('every task references only existing poses', () => {
    for (const s of scenes) {
      for (const t of s.tasks) {
        expect(t.poseIds.length, t.id).toBeGreaterThan(0);
        for (const pid of t.poseIds) expect(poseById.has(pid), `${t.id} → ${pid}`).toBe(true);
      }
    }
  });

  it('has 10 styles with distinct coaching text', () => {
    expect(styles).toHaveLength(10);
    expect(new Set(styles.map((s) => s.husbandCoaching)).size).toBe(10);
    expect(new Set(styles.map((s) => s.lighting)).size).toBe(10);
  });
});
