export const MODEL_URL = '/models/pose_landmarker_lite.task';
export const WASM_BASE = '/mediapipe/wasm';
/** Google's official host for the MediaPipe models. Used only when the person presses the download button. */
export const OFFICIAL_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';

export class PoseModelError extends Error {
  constructor(public kind: 'model-missing' | 'model-invalid' | 'runtime-failed') {
    super(kind);
    this.name = 'PoseModelError';
  }
}

/**
 * Checks bytes are really a model. A MediaPipe .task bundle is a zip archive ("PK\x03\x04") of a few MB.
 * This catches an HTML error page or a truncated file; it is not a signature check (Google publishes no hash for "latest").
 */
export function isPlausibleModel(bytes: Uint8Array): boolean {
  return bytes.length >= 500_000 && bytes.length <= 60_000_000 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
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
  if (!isPlausibleModel(bytes)) throw new PoseModelError('model-invalid');
  return bytes;
}

/** Where a downloaded copy is kept on the device. */
export interface ModelStore {
  get(): Promise<Uint8Array | null>;
  put(bytes: Uint8Array, sourceUrl: string): Promise<void>;
  clear(): Promise<void>;
}

/**
 * The model the app uses: the copy downloaded inside the app if there is a valid one, otherwise the file shipped with the app.
 * A stored copy that fails the plausibility check (corrupted storage) is deleted and ignored.
 */
export async function loadPoseModel(deps: { store: ModelStore; fetch?: typeof fetch; url?: string }): Promise<Uint8Array> {
  try {
    const stored = await deps.store.get();
    if (stored) {
      if (isPlausibleModel(stored)) return stored;
      await deps.store.clear().catch(() => {});
    }
  } catch {
    /* storage unavailable (private mode): fall through to the shipped file */
  }
  return fetchPoseModel(deps.fetch, deps.url);
}

/** Fetches the official model and keeps it on the device. Only called from the person's button press. */
export async function downloadPoseModel(deps: { store: ModelStore; fetch?: typeof fetch; url?: string }): Promise<void> {
  const url = deps.url ?? OFFICIAL_MODEL_URL;
  const bytes = await fetchPoseModel(deps.fetch, url);
  try {
    await deps.store.put(bytes, url);
  } catch {
    // Could not keep it (storage full or blocked): it would have to be downloaded again every time, so say so.
    throw new PoseModelError('model-missing');
  }
}
