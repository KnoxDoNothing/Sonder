import type { JpegImage } from '@/types/ai';

export function bytesToBase64(bytes: ArrayBuffer): string {
  const u8 = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

export interface Downscaled {
  image: JpegImage;
  bytes: ArrayBuffer;
  width: number;
  height: number;
}

/**
 * Re-encodes a picture as a JPEG whose longest side is at most `maxEdge`, shrinking quality until it fits `maxBytes`.
 * `mirror` flips it horizontally so the AI sees what the user sees on a mirrored front-camera preview.
 * Re-encoding through a canvas also drops EXIF (GPS location, device info): only pixels are sent.
 */
export async function downscaleToJpeg(source: Blob, opts: { maxEdge: number; maxBytes: number; mirror?: boolean }): Promise<Downscaled> {
  const bmp = await createImageBitmap(source);
  try {
    const k = Math.min(1, opts.maxEdge / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k));
    const h = Math.max(1, Math.round(bmp.height * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    if (opts.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    for (const q of [0.8, 0.7, 0.6, 0.5, 0.4]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', q));
      if (blob && blob.size <= opts.maxBytes) {
        const bytes = await blob.arrayBuffer();
        return { image: { data: bytesToBase64(bytes), mime: 'image/jpeg' }, bytes, width: w, height: h };
      }
    }
    throw new Error('image too large');
  } finally {
    bmp.close();
  }
}
