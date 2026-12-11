/** Pure maths for the enlarge viewer (kept apart from React so it can be tested). */
export interface Xform { scale: number; x: number; y: number }
export const MIN_SCALE = 1;
export const MAX_SCALE = 5;

export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number.isFinite(s) ? s : 1));

/** Keeps the picture from being dragged out of view: at scale s the content may move by (s-1)/2 of the box size each way. */
export function clampXform(t: Xform, box: { w: number; h: number }): Xform {
  const scale = clampScale(t.scale);
  const mx = ((scale - 1) * box.w) / 2;
  const my = ((scale - 1) * box.h) / 2;
  // `|| 0` turns -0 into 0
  return { scale, x: Math.min(mx, Math.max(-mx, t.x)) || 0, y: Math.min(my, Math.max(-my, t.y)) || 0 };
}

/** Zoom by `factor` keeping the point under `focus` (relative to the box centre) fixed. */
export function zoomAt(t: Xform, factor: number, focus: { x: number; y: number }, box: { w: number; h: number }): Xform {
  const scale = clampScale(t.scale * factor);
  const k = scale / t.scale;
  return clampXform({ scale, x: focus.x - (focus.x - t.x) * k, y: focus.y - (focus.y - t.y) * k }, box);
}

export const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
