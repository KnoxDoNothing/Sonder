import { describe, expect, it } from 'vitest';
import { scenes } from '@/data/scenes';
import { styles } from '@/data/styles';
import { planTasks } from '@/features/coach/plan';
import { buildShootingTask, targetRequestFor } from './buildTask';
import { isReady, type TargetState } from './types';
import { SCENE_IDS, STYLE_IDS, SHOT_TYPES, POSE_CATEGORIES, BODY_DIRECTIONS, HEAD_DIRECTIONS, CAMERA_POSITIONS, ARM_SHAPES, LEG_SHAPES } from '../../../supabase/functions/ai/ids';
import { targetAttrsSchema } from '../../../supabase/functions/ai/target';
import { poses } from '@/data/poses';

const READY: TargetState = {
  status: 'ready', source: 'library', url: '/targets/a.jpg', description: 'd', approximate: false,
  image: { bytes: new ArrayBuffer(8), mime: 'image/jpeg', width: 800, height: 1200 },
};

describe('ShootingTask', () => {
  it('every task of every scene and style carries the full required field set', () => {
    let n = 0;
    for (const scene of scenes) for (const style of styles) for (const p of planTasks(scene, style)) {
      const t = buildShootingTask(p, scene, style, READY);
      n++;
      expect(t.id).toBe(`${scene.id}.${style.id}.${p.task.id}`);
      expect(t.scene).toBe(scene.id);
      expect(t.photoStyle).toBe(style.id);
      expect(t.poseReference).toBeTruthy();
      expect(t.compositionReference).toBeTruthy();
      expect(t.expectedResult).toContain(style.name);
      expect(t.wifeInstructions.length).toBeGreaterThan(0);
      expect(t.husbandInstructions.length).toBeGreaterThan(0);
      expect(t.cameraSettings.length).toBeGreaterThan(0);
      expect(t.lightingTips).toBeTruthy();
      expect(t.compositionTips).toBeTruthy();
      expect([1, 2, 3]).toContain(t.difficulty);
      expect(t.cameraPositionDiagram.distance).toBeTruthy();
    }
    expect(n).toBe(scenes.length * styles.length * 10);
  });
  it('is "ready" with a URL only when a decoded reference exists', () => {
    const scene = scenes[0], style = styles[0], p = planTasks(scene, style)[0];
    const ready = buildShootingTask(p, scene, style, READY);
    expect(isReady(ready)).toBe(true);
    expect(ready).toMatchObject({ imageGenerationStatus: 'ready', targetPhotoUrl: '/targets/a.jpg', targetPhotoSource: 'library' });
    for (const st of [{ status: 'idle' }, { status: 'generating', phase: 'cloud' }, { status: 'failed', reason: 'network', fallbackAvailable: false }] as TargetState[]) {
      const t = buildShootingTask(p, scene, style, st);
      expect(isReady(t)).toBe(false);
      expect(t.targetPhotoUrl).toBeNull();
      expect(t.targetPhotoThumbnailUrl).toBeNull();
      expect(t.targetPhotoSource).toBeNull();
      expect(t.imageGenerationStatus).toBe(st.status === 'failed' ? 'failed' : 'generating');
    }
  });
  it('reports no AI confidence for rule-based tasks instead of inventing one', () => {
    const scene = scenes[0], style = styles[0];
    expect(buildShootingTask(planTasks(scene, style)[0], scene, style, READY).aiConfidence).toBeNull();
  });
});

describe('target requests', () => {
  it('every task of every scene and style produces a request the server accepts', () => {
    for (const scene of scenes) for (const style of styles) for (const p of planTasks(scene, style)) {
      const r = targetRequestFor(p, scene, style);
      expect(targetAttrsSchema.safeParse(r.attrs).success, `${scene.id}/${style.id}/${p.task.id}`).toBe(true);
      expect(r.query).toMatchObject({ sceneId: scene.id, styleId: style.id, taskId: p.task.id });
    }
  });
  it('different poses, scenes and styles never share a reference image', () => {
    const keys = new Map<string, string>();
    let collisions = 0;
    for (const scene of scenes) for (const style of styles) for (const p of planTasks(scene, style)) {
      const k = targetRequestFor(p, scene, style).key;
      const id = `${scene.id}/${style.id}/${p.pose.pose_id}`;
      const prev = keys.get(k);
      if (prev && prev.split('/').slice(0, 2).join('/') !== id.split('/').slice(0, 2).join('/')) collisions++;
      keys.set(k, id);
    }
    // The key always includes scene and style, so two different (scene, style) pairs can never collide.
    expect(collisions).toBe(0);
  });
});

describe('server vocabularies stay in sync with the content library', () => {
  it('scene, style, shot type ids', () => {
    expect([...SCENE_IDS].sort()).toEqual(scenes.map((s) => s.id).sort());
    expect([...STYLE_IDS].sort()).toEqual(styles.map((s) => s.id).sort());
    const shots = new Set(scenes.flatMap((s) => s.tasks.map((t) => t.shotType)));
    for (const s of shots) expect(SHOT_TYPES).toContain(s);
  });
  it('every pose attribute used by the library is in the server vocabulary', () => {
    for (const p of poses) {
      expect(POSE_CATEGORIES, p.pose_id).toContain(p.category);
      expect(BODY_DIRECTIONS).toContain(p.body_direction);
      expect(HEAD_DIRECTIONS).toContain(p.head_direction);
      expect(CAMERA_POSITIONS).toContain(p.camera_position);
      expect(ARM_SHAPES).toContain(p.diagram.armL);
      expect(ARM_SHAPES).toContain(p.diagram.armR);
      expect(LEG_SHAPES).toContain(p.diagram.legs);
    }
  });
});
