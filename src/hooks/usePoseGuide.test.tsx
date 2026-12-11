import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LM, type Landmark } from '@/services/pose/geometry';
import { PoseModelError } from '@/services/pose/model';
import type { LightMetrics } from '@/services/pose/light';

const state = vi.hoisted(() => ({
  lms: null as unknown,
  light: null as unknown,
  created: 0,
  closed: 0,
  failWith: null as unknown,
  lightArgs: [] as (number | null)[],
}));

vi.mock('@/services/pose/landmarker', () => ({
  createVideoEngine: async () => {
    if (state.failWith) throw state.failWith;
    state.created++;
    return { detect: () => state.lms, close: () => { state.closed++; } };
  },
  analyzeStill: async () => null,
}));
vi.mock('@/services/pose/light', async (orig) => ({ ...(await orig<typeof import('@/services/pose/light')>()), sampleVideoLight: (_v: unknown, _c: unknown, x: number | null) => { state.lightArgs.push(x); return state.light; } }));

import { usePoseGuide } from './usePoseGuide';

/** A standing person, head near the top and feet near the bottom, centred at cx. */
function person(cx = 0.5): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: 0 }));
  const set = (i: number, x: number, y: number) => { lm[i] = { x, y, visibility: 1 }; };
  set(LM.nose, cx, 0.1);
  set(LM.leftShoulder, cx - 0.12, 0.2); set(LM.rightShoulder, cx + 0.12, 0.2);
  set(LM.leftHip, cx - 0.08, 0.5); set(LM.rightHip, cx + 0.08, 0.5);
  set(LM.leftKnee, cx - 0.08, 0.72); set(LM.rightKnee, cx + 0.08, 0.72);
  set(LM.leftAnkle, cx - 0.08, 0.92); set(LM.rightAnkle, cx + 0.08, 0.92);
  return lm;
}
const lightOk: LightMetrics = { mean: 130, subject: 130, surround: 130, blownFrac: 0 };
const lightDark: LightMetrics = { mean: 30, subject: 30, surround: 30, blownFrac: 0 };

const video = { readyState: 4, paused: false, videoWidth: 480, videoHeight: 640 } as unknown as HTMLVideoElement;
const videoRef = { current: video };
const ids = (r: { current: { commands: { id: string }[] } }) => r.current.commands.map((c) => c.id);

async function run(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
const mount = (enabled = true, mirrored = false) =>
  renderHook((p: { enabled: boolean }) => usePoseGuide({ videoRef, enabled: p.enabled, shotType: 'full', mirrored, target: null, rollDeg: null }), { initialProps: { enabled } });

describe('usePoseGuide', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(state, { lms: person(), light: lightOk, created: 0, closed: 0, failWith: null, lightArgs: [] });
  });
  afterEach(() => vi.useRealTimers());

  it('does nothing while disabled', async () => {
    const { result } = mount(false);
    await run(2000);
    expect(result.current.status).toBe('off');
    expect(state.created).toBe(0);
  });

  it('a person in place: no commands, then "ready" only after being steady for 1.5 s', async () => {
    const { result } = mount();
    await run(300);
    expect(result.current.status).toBe('ready');
    await run(1000);
    expect(result.current.ready).toBe(false); // frames are clean but not for long enough yet
    await run(1500);
    expect(ids(result)).toEqual([]);
    expect(result.current.ready).toBe(true);
  });

  it('a person off to the side gets a position command and is never "ready"', async () => {
    state.lms = person(0.8);
    const { result } = mount();
    await run(3000);
    expect(ids(result)).toContain('move-left');
    expect(result.current.ready).toBe(false);
  });

  it('ready drops as soon as the person leaves the frame, and the missing-person command replaces everything', async () => {
    const { result } = mount();
    await run(3000);
    expect(result.current.ready).toBe(true);
    state.lms = null;
    await run(1500);
    expect(result.current.ready).toBe(false);
    expect(ids(result)).toEqual(['no-person']);
  });

  it('a dark picture adds a brightness command but does not block "ready"', async () => {
    state.light = lightDark;
    const { result } = mount();
    await run(3500);
    expect(ids(result)).toEqual(['light-dark']);
    expect(result.current.ready).toBe(true);
  });

  it('no brightness advice when nobody is in the picture', async () => {
    state.lms = null;
    state.light = lightDark;
    const { result } = mount();
    await run(2500);
    expect(ids(result)).toEqual(['no-person']);
  });

  it('samples brightness around where the person really is in the raw video, mirrored preview or not', async () => {
    state.lms = person(0.7);
    const plain = mount(true, false);
    await run(500);
    expect(state.lightArgs.at(-1)).toBeCloseTo(0.7, 1);
    plain.unmount();
    state.lightArgs = [];
    const mirror = mount(true, true);
    await run(500);
    expect(state.lightArgs.at(-1)).toBeCloseTo(0.7, 1); // the pose is measured in display coords (0.3 here) but the video is sampled raw
    mirror.unmount();
  });

  it('a missing model is reported, and reload() tries again', async () => {
    state.failWith = new PoseModelError('model-missing');
    const { result } = mount();
    await run(500);
    expect(result.current.status).toBe('unavailable');
    expect(result.current.reason).toBe('model-missing');
    state.failWith = null;
    act(() => result.current.reload());
    await run(500);
    expect(result.current.status).toBe('ready');
    expect(result.current.reason).toBeNull();
  });

  it('an unexpected failure is "runtime-failed", not "model-missing"', async () => {
    state.failWith = new Error('wasm');
    const { result } = mount();
    await run(500);
    expect(result.current.reason).toBe('runtime-failed');
  });

  it('stops the engine and clears everything when disabled again', async () => {
    const { result, rerender } = mount();
    await run(3000);
    expect(result.current.ready).toBe(true);
    rerender({ enabled: false });
    await run(100);
    expect(state.closed).toBe(1);
    expect(result.current.ready).toBe(false);
    expect(result.current.commands).toEqual([]);
    expect(result.current.status).toBe('off');
  });
});
