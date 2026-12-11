import type { LiveCommand } from './commands';

/** Brightness facts about one video frame (0–255 luma). All computed on the device from a tiny copy of the frame. */
export interface LightMetrics {
  /** Mean luma of the whole frame. */
  mean: number;
  /** Mean luma of the band where the person is (centred on `subjectX`), and of everything else. */
  subject: number;
  surround: number;
  /** Share of pixels that are nearly white. */
  blownFrac: number;
}

export const LIGHT_SAMPLE = { w: 32, h: 24 } as const;

/**
 * Measures an RGBA frame. `subjectX` (0–1) is where the person is, from the pose; null means "middle of the frame".
 * Rec. 601 luma. This is a plain brightness measure, not a judgement of the light: see `lightCommands`.
 */
export function measureLight(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, subjectX: number | null): LightMetrics | null {
  if (w < 4 || h < 4 || rgba.length < w * h * 4) return null;
  const cx = subjectX != null && Number.isFinite(subjectX) ? Math.min(0.8, Math.max(0.2, subjectX)) : 0.5;
  const lo = cx - 0.2;
  const hi = cx + 0.2;
  let sum = 0, sSum = 0, sN = 0, oSum = 0, oN = 0, blown = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      sum += l;
      if (l >= 245) blown++;
      const fx = (x + 0.5) / w;
      if (fx >= lo && fx <= hi) { sSum += l; sN++; } else { oSum += l; oN++; }
    }
  }
  const n = w * h;
  return { mean: sum / n, subject: sN ? sSum / sN : sum / n, surround: oN ? oSum / oN : sum / n, blownFrac: blown / n };
}

export const LIGHT_LIMITS = { dark: 55, backlitSurround: 140, backlitRatio: 0.6, blown: 0.3 } as const;

/**
 * Plain, honest brightness commands. They say what the picture looks like ("dark", "brighter behind her than on her"), which a
 * brightness measure can tell. They do not claim to know the direction of the light: that needs the AI environment analysis.
 */
export function lightCommands(m: LightMetrics | null): LiveCommand[] {
  if (!m) return [];
  const out: LiveCommand[] = [];
  if (m.mean < LIGHT_LIMITS.dark) {
    out.push({ id: 'light-dark', text: '畫面偏暗，換到亮一點的地方，或靠近窗邊', target: 'husband', priority: 6 });
  } else if (m.surround > LIGHT_LIMITS.backlitSurround && m.subject < m.surround * LIGHT_LIMITS.backlitRatio) {
    out.push({ id: 'light-back', text: '她比背景暗很多（像逆光），請她轉向光源或換個角度', target: 'husband', priority: 6 });
  }
  if (m.blownFrac > LIGHT_LIMITS.blown) out.push({ id: 'light-bright', text: '有一大片過亮，避開直射的強光或天空', target: 'husband', priority: 7 });
  return out;
}

/** Copies the current video frame into a tiny canvas and measures it. Returns null when the frame cannot be read. */
export function sampleVideoLight(video: HTMLVideoElement, canvas: HTMLCanvasElement, subjectX: number | null): LightMetrics | null {
  try {
    canvas.width = LIGHT_SAMPLE.w;
    canvas.height = LIGHT_SAMPLE.h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, LIGHT_SAMPLE.w, LIGHT_SAMPLE.h);
    const d = ctx.getImageData(0, 0, LIGHT_SAMPLE.w, LIGHT_SAMPLE.h);
    return measureLight(d.data, LIGHT_SAMPLE.w, LIGHT_SAMPLE.h, subjectX);
  } catch {
    return null;
  }
}
