import { describe, expect, it } from 'vitest';
import { MAX_SCALE, clampScale, clampXform, distance, zoomAt } from './zoom';

const box = { w: 400, h: 600 };
describe('zoom maths', () => {
  it('clamps scale to 1..5 and ignores NaN', () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(99)).toBe(MAX_SCALE);
    expect(clampScale(NaN)).toBe(1);
  });
  it('does not allow panning at scale 1, and limits panning when zoomed', () => {
    expect(clampXform({ scale: 1, x: 50, y: -50 }, box)).toEqual({ scale: 1, x: 0, y: 0 });
    expect(clampXform({ scale: 3, x: 9999, y: -9999 }, box)).toEqual({ scale: 3, x: 400, y: -600 });
  });
  it('zooms around the touched point, keeping it under the finger', () => {
    const focus = { x: 100, y: 50 };
    const t = zoomAt({ scale: 1, x: 0, y: 0 }, 2, focus, box);
    expect(t.scale).toBe(2);
    // The content point that was under `focus` at scale 1 (p = focus) must still be under it: x + scale * p === focus.
    expect(t.x + t.scale * focus.x).toBeCloseTo(focus.x);
    expect(t.y + t.scale * focus.y).toBeCloseTo(focus.y);
    expect(t.x).toBeCloseTo(-100);
    expect(t.y).toBeCloseTo(-50);
  });
  it('zooming out to 1 recentres the picture', () => {
    const z = zoomAt({ scale: 3, x: 300, y: 200 }, 0.01, { x: 0, y: 0 }, box);
    expect(z).toEqual({ scale: 1, x: 0, y: 0 });
  });
  it('never exceeds the maximum scale', () => {
    expect(zoomAt({ scale: 4, x: 0, y: 0 }, 10, { x: 0, y: 0 }, box).scale).toBe(MAX_SCALE);
  });
  it('measures distance between two touches', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
