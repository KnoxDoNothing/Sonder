import { useCallback, useEffect, useMemo } from 'react';
import type { PlannedTask } from '@/features/coach/plan';
import type { Scene, StyleDef } from '@/types/content';
import { buildShootingTask, targetRequestFor } from '@/features/target/buildTask';
import type { ShootingTask, TargetState } from '@/features/target/types';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { useTargetStore } from '@/stores/targetStore';

const IDLE: TargetState = { status: 'idle' };
const GENERATING: TargetState = { status: 'generating', phase: 'library' };

/**
 * Looks up (and, with permission, generates) the reference photo for one task when the screen opens.
 * Returns the ShootingTask (ready only with a decoded photo) plus actions for retry.
 */
export function useTargetTask(planned: PlannedTask | undefined, scene: Scene | undefined, style: StyleDef | undefined) {
  const req = useMemo(() => (planned && scene && style ? targetRequestFor(planned, scene, style) : null), [planned, scene, style]);
  const stateKey = planned && scene && style ? `${scene.id}.${style.id}.${planned.task.id}` : '';
  const stored: TargetState = useTargetStore((s) => (stateKey ? s.states[stateKey] : undefined)) ?? IDLE;
  // "Not generated yet" is what the sample-photo page leaves behind after a device-only look; here the lookup is about to run.
  const state: TargetState = stored.status === 'failed' && stored.reason === 'not-generated' ? GENERATING : stored;
  const load = useTargetStore((s) => s.load);

  useEffect(() => {
    if (!req || !stateKey) return;
    void load(stateKey, { attrs: req.attrs, key: req.key, query: req.query, taskKey: stateKey });
  }, [req, stateKey, load]);

  const task: ShootingTask | null = useMemo(() => (planned && scene && style ? buildShootingTask(planned, scene, style, state) : null), [planned, scene, style, state]);
  const ready = state.status === 'ready' ? state : null;
  const blobUrl = useObjectUrl(ready?.image.bytes, ready?.image.mime ?? 'image/jpeg');

  const retry = useCallback(() => {
    if (req && stateKey) void load(stateKey, { attrs: req.attrs, key: req.key, query: req.query, taskKey: stateKey });
  }, [req, stateKey, load]);
  const useApproximate = useCallback(() => {
    if (req && stateKey) void load(stateKey, { attrs: req.attrs, key: req.key, query: req.query, taskKey: stateKey, fallbackOnly: true });
  }, [req, stateKey, load]);

  return { task, state, ready, imageUrl: blobUrl, retry, useApproximate };
}
