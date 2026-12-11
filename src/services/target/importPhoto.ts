import { checkDecoded, checkPickedFile, type ImportProblem } from '@/features/target/importFile';
import { downscaleToJpeg } from '@/services/ai/image';
import { decodeImage, userTargetStore } from './browser';

/**
 * Stores a photo the person picked as the reference for ONE task. The photo is re-encoded as a JPEG (longest side 1536 px),
 * which also removes its EXIF data (location, device), and is kept only on this device.
 */
export async function importPhoto(taskKey: string, file: File): Promise<{ ok: true } | { ok: false; problem: ImportProblem }> {
  const early = checkPickedFile(file);
  if (early) return { ok: false, problem: early };
  try {
    const raw = await file.arrayBuffer();
    const dim = await decodeImage(raw, file.type);
    const shape = checkDecoded(dim.width, dim.height);
    if (shape) return { ok: false, problem: shape };
    const small = await downscaleToJpeg(file, { maxEdge: 1536, maxBytes: 1_500_000 });
    await userTargetStore.put({ key: taskKey, image: { bytes: small.bytes, mime: 'image/jpeg', width: small.width, height: small.height }, savedAt: Date.now() });
    return { ok: true };
  } catch {
    return { ok: false, problem: 'decode' };
  }
}
