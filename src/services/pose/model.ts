export const MODEL_URL = '/models/pose_landmarker_lite.task';
export const WASM_BASE = '/mediapipe/wasm';

export class PoseModelError extends Error {
  constructor(public kind: 'model-missing' | 'model-invalid' | 'runtime-failed') {
    super(kind);
    this.name = 'PoseModelError';
  }
}

/**
 * Downloads the model bytes and checks they are really a model. A static host that answers a missing file with the app's
 * index.html (status 200) must not be mistaken for a model.
 */
export async function fetchPoseModel(fetchFn: typeof fetch = fetch, url = MODEL_URL): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetchFn(url);
  } catch {
    throw new PoseModelError('model-missing');
  }
  if (!res.ok) throw new PoseModelError('model-missing');
  if ((res.headers.get('content-type') ?? '').includes('text/html')) throw new PoseModelError('model-missing');
  const bytes = new Uint8Array(await res.arrayBuffer());
  // A MediaPipe .task bundle is a zip archive ("PK\x03\x04") of a few MB.
  if (bytes.length < 500_000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) throw new PoseModelError('model-invalid');
  return bytes;
}
