import { useCallback, useEffect, useMemo } from 'react';
import type { PlannedTask } from '@/features/coach/plan';
import type { Scene, StyleDef } from '@/types/content';
import { buildShootingTask, targetRequestFor } from '@/features/target/buildTask';
import type { ShootingTask, TargetState } from '@/features/target/types';
import { useObjectUrl } from '@/hooks/useObjectUrl';
import { useTargetStore } from '@/stores/targetStore';

const IDLE: TargetState = { status: 'idle' };

/**
 * Looks up (and, with permission, generates) the reference photo for one task when the screen opens.
 * Returns the ShootingTask (ready only with a decoded photo) plus actions for retry.
 */
export function useTargetTask(planned: PlannedTask | undefined, scene: Scene | undefined, style: StyleDef | undefined) {
  const req = useMemo(() => (planned && scene && style ? targetRequestFor(planned, scene, style) : null), [planned, scene, style]);
  const stateKey = planned && scene && style ? `${scene.id}.${style.id}.${planned.task.id}` : '';
  const state: TargetState = useTargetStore((s) => (stateKey ? s.states[stateKey] : undefined)) ?? IDLE;
  const load = useTargetStore((s) => s.load);

  useEffect(() => {
    if (!req || !stateKey) return;
    void load(stateKey, { attrs: req.attrs, key: req.key, query: req.query });
  }, [req, stateKey, load]);

  const task: ShootingTask | null = useMemo(() => (planned && scene && style ? buildShootingTask(planned, scene, style, state) : null), [planned, scene, style, state]);
  const ready = state.status === 'ready' ? state : null;
  const blobUrl = useObjectUrl(ready?.image.bytes, ready?.image.mime ?? 'image/jpeg');

  const retry = useCallback(() => {
    if (req && stateKey) void load(stateKey, { attrs: req.attrs, key: req.key, query: req.query });
  }, [req, stateKey, load]);
  const useApproximate = useCallback(() => {
    if (req && stateKey) void load(stateKey, { attrs: req.attrs, key: req.key, query: req.query, fallbackOnly: true });
  }, [req, stateKey, load]);

  return { task, state, ready, imageUrl: blobUrl, retry, useApproximate };
}
