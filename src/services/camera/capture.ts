import type { CapturedImage } from '@/types/photo';

export const MAX_CAPTURE_EDGE = 2560;
export const THUMB_EDGE = 480;

/** Scales (w,h) down so the longer edge is at most `max`. Never upscales. */
export function fitSize(w: number, h: number, max: number): { width: number; height: number } {
  const longest = Math.max(w, h);
  if (longest <= max) return { width: w, height: h };
  const k = max / longest;
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob returned null'))), type, quality);
  });
}

export class CaptureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CaptureError';
  }
}

/**
 * Grabs the current video frame via Canvas. The saved image is NOT mirrored,
 * even when the front-camera preview is (matches the iPhone Camera default).
 */
export async function captureFrame(video: HTMLVideoElement): Promise<CapturedImage> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (video.readyState < 2 || !vw || !vh) throw new CaptureError('video not ready');

  const { width, height } = fitSize(vw, vh, MAX_CAPTURE_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new CaptureError('2d context unavailable');
  ctx.drawImage(video, 0, 0, width, height);
  const full = await toBlob(canvas, 'image/jpeg', 0.92);

  const t = fitSize(width, height, THUMB_EDGE);
  const tc = document.createElement('canvas');
  tc.width = t.width;
  tc.height = t.height;
  tc.getContext('2d')!.drawImage(canvas, 0, 0, t.width, t.height);
  const thumb = await toBlob(tc, 'image/jpeg', 0.8);

  // Release canvas memory promptly (matters on iOS, which caps total canvas memory).
  canvas.width = canvas.height = tc.width = tc.height = 0;

  return {
    data: await full.arrayBuffer(),
    mime: full.type || 'image/jpeg',
    width,
    height,
    thumb: await thumb.arrayBuffer(),
    thumbMime: thumb.type || 'image/jpeg',
  };
}
