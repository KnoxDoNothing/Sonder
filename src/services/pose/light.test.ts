import { describe, expect, it } from 'vitest';
import { LIGHT_SAMPLE, lightCommands, measureLight } from './light';

const { w, h } = LIGHT_SAMPLE;
/** An RGBA frame where luma(x) is given per column (gray). */
const frame = (col: (fx: number, fy: number) => number) => {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = col((x + 0.5) / w, (y + 0.5) / h); const i = (y * w + x) * 4; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; }
  return a;
};
const ids = (m: ReturnType<typeof measureLight>) => lightCommands(m).map((c) => c.id);

describe('measureLight', () => {
  it('measures a flat gray frame exactly', () => {
    const m = measureLight(frame(() => 128), w, h, null)!;
    expect(m.mean).toBeCloseTo(128, 0);
    expect(m.subject).toBeCloseTo(128, 0);
    expect(m.surround).toBeCloseTo(128, 0);
    expect(m.blownFrac).toBe(0);
  });
  it('uses Rec. 601 luma (pure green is much brighter than pure blue)', () => {
    const g = new Uint8ClampedArray(w * h * 4); const b = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { g[i * 4 + 1] = 255; b[i * 4 + 2] = 255; }
    expect(measureLight(g, w, h, null)!.mean).toBeCloseTo(0.587 * 255, 0);
    expect(measureLight(b, w, h, null)!.mean).toBeCloseTo(0.114 * 255, 0);
  });
  it('splits the subject band from the surround around subjectX', () => {
    const f = frame((fx) => (Math.abs(fx - 0.7) <= 0.2 ? 30 : 200));
    const onSubject = measureLight(f, w, h, 0.7)!;
    expect(onSubject.subject).toBeLessThan(40);
    expect(onSubject.surround).toBeGreaterThan(190);
    const centred = measureLight(f, w, h, null)!; // band at the middle sees mostly the bright part
    expect(centred.subject).toBeGreaterThan(centred.surround - 80);
  });
  it('counts nearly-white pixels', () => {
    expect(measureLight(frame((fx) => (fx < 0.5 ? 255 : 50)), w, h, null)!.blownFrac).toBeCloseTo(0.5, 1);
  });
  it('refuses unusable input', () => {
    expect(measureLight(new Uint8ClampedArray(10), w, h, null)).toBeNull();
    expect(measureLight(new Uint8ClampedArray(4), 1, 1, null)).toBeNull();
  });
  it('ignores a non-finite subjectX', () => {
    expect(measureLight(frame(() => 100), w, h, Number.NaN)!.subject).toBeCloseTo(100, 0);
  });
});

describe('lightCommands', () => {
  it('says nothing for a normally lit frame or no measurement', () => {
    expect(ids(measureLight(frame(() => 130), w, h, null))).toEqual([]);
    expect(lightCommands(null)).toEqual([]);
  });
  it('flags a dark frame', () => expect(ids(measureLight(frame(() => 30), w, h, null))).toEqual(['light-dark']));
  it('flags a subject much darker than a bright surround (backlight-like)', () => {
    expect(ids(measureLight(frame((fx) => (Math.abs(fx - 0.5) <= 0.2 ? 60 : 210)), w, h, 0.5))).toEqual(['light-back']);
  });
  it('does not call a uniformly bright scene backlit, nor a dim scene with a dim surround', () => {
    expect(ids(measureLight(frame(() => 200), w, h, 0.5))).toEqual([]);
    expect(ids(measureLight(frame((fx) => (Math.abs(fx - 0.5) <= 0.2 ? 70 : 110)), w, h, 0.5))).toEqual([]); // surround < 140
  });
  it('flags a large blown-out area, together with other findings', () => {
    expect(ids(measureLight(frame((fx) => (fx < 0.4 ? 255 : 120)), w, h, 0.2))).toEqual(['light-bright']);
    expect(ids(measureLight(frame((fx) => (fx < 0.4 ? 255 : 30)), w, h, null))).toContain('light-bright');
  });
  it('its commands are for the husband and rank below framing commands', () => {
    for (const c of lightCommands(measureLight(frame(() => 20), w, h, null))) { expect(c.target).toBe('husband'); expect(c.priority).toBeGreaterThanOrEqual(6); }
  });
  it('makes no claim about the direction of the light', () => {
    for (const m of [measureLight(frame(() => 20), w, h, null), measureLight(frame((fx) => (Math.abs(fx - 0.5) <= 0.2 ? 60 : 210)), w, h, 0.5)])
      for (const c of lightCommands(m)) expect(c.text).not.toMatch(/左|右|方向/);
  });
});
