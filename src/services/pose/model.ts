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
  const bytes = await fetchPoseModel(deps.fetch, deps.url);
  // Keep a copy on the device: later visits (and offline use) then never depend on the network or on how the host serves the file.
  void deps.store.put(bytes, deps.url ?? MODEL_URL).catch(() => {});
  return bytes;
}

/**
 * Fetches the model and keeps it on the device. Only called from the person's button press.
 * Tries the app's own address first (a deployment can serve or proxy the file there, which has no cross-origin problem at all),
 * then Google's official address directly (needs Google to allow cross-origin reads, which its model host is expected to do).
 */
export async function downloadPoseModel(deps: { store: ModelStore; fetch?: typeof fetch; url?: string; sameOriginUrl?: string | null }): Promise<{ from: 'same-origin' | 'official' }> {
  const url = deps.url ?? OFFICIAL_MODEL_URL;
  const own = deps.sameOriginUrl === undefined ? MODEL_URL : deps.sameOriginUrl;
  let bytes: Uint8Array | null = null;
  let from: 'same-origin' | 'official' = 'same-origin';
  if (own) bytes = await fetchPoseModel(deps.fetch, own).catch(() => null);
  if (!bytes) {
    from = 'official';
    bytes = await fetchPoseModel(deps.fetch, url);
  }
  try {
    await deps.store.put(bytes, from === 'official' ? url : own ?? url);
  } catch {
    // Could not keep it (storage full or blocked): it would have to be downloaded again every time, so say so.
    throw new PoseModelError('model-missing');
  }
  return { from };
}
