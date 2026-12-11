import { PoseModelError, WASM_BASE, isPlausibleModel, loadPoseModel, type ModelStore } from './model';

export interface DiagStep {
  id: 'model' | 'wasm' | 'engine';
  label: string;
  status: 'ok' | 'fail' | 'skipped';
  /** Plain-language result, including what to do when it failed. */
  detail: string;
}

export interface DiagDeps {
  store: ModelStore;
  fetch?: typeof fetch;
  /** Starts the real engine and runs one inference (see `selfTestEngine`). */
  selfTest: () => Promise<{ delegate: 'GPU' | 'CPU'; startMs: number; inferMs: number; found: boolean }>;
}

const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;

/**
 * Checks, one stage at a time, everything the on-device pose check needs, and says which stage broke:
 * 1. the model file is available (downloaded copy or the file served with the app) and is a model,
 * 2. the MediaPipe WASM runtime can be fetched,
 * 3. the engine starts and runs an inference on this device.
 * A later stage is skipped (not guessed) when an earlier one failed.
 */
export async function diagnosePose(deps: DiagDeps): Promise<DiagStep[]> {
  const f = deps.fetch ?? fetch;
  const steps: DiagStep[] = [];

  // 1. model
  let modelOk = false;
  try {
    const stored = await deps.store.get().catch(() => null);
    if (stored && isPlausibleModel(stored)) {
      steps.push({ id: 'model', label: '姿勢模型檔', status: 'ok', detail: `手機裡已有模型（${mb(stored.length)}）。` });
    } else {
      const bytes = await loadPoseModel({ store: deps.store, fetch: f });
      steps.push({ id: 'model', label: '姿勢模型檔', status: 'ok', detail: `從本站取得模型（${mb(bytes.length)}），已存到手機。` });
    }
    modelOk = true;
  } catch (e) {
    const kind = e instanceof PoseModelError ? e.kind : 'model-missing';
    steps.push({
      id: 'model',
      label: '姿勢模型檔',
      status: 'fail',
      detail: kind === 'model-invalid' ? '拿到的檔案不是有效的模型（可能是錯誤頁面或下載不完整）。請到相機按「下載姿勢模型」重新下載。' : '本站沒有模型檔，手機裡也沒有。請到相機按「下載姿勢模型」；若仍失敗，代表網路擋住 Google 的檔案伺服器。',
    });
  }

  // 2. wasm
  let wasmOk = false;
  try {
    const res = await f(`${WASM_BASE}/vision_wasm_internal.wasm`);
    const head = new Uint8Array(await res.arrayBuffer()).slice(0, 4);
    if (res.ok && head[0] === 0x00 && head[1] === 0x61 && head[2] === 0x73 && head[3] === 0x6d) {
      steps.push({ id: 'wasm', label: 'MediaPipe 執行檔（WASM）', status: 'ok', detail: '可以載入。' });
      wasmOk = true;
    } else {
      steps.push({ id: 'wasm', label: 'MediaPipe 執行檔（WASM）', status: 'fail', detail: `載入到的不是 WASM（HTTP ${res.status}）。部署時要包含 public/mediapipe（npm run prepare:mediapipe 會產生）。` });
    }
  } catch {
    steps.push({ id: 'wasm', label: 'MediaPipe 執行檔（WASM）', status: 'fail', detail: '連不上。請確認網路，以及部署時有包含 public/mediapipe。' });
  }

  // 3. engine
  if (!modelOk || !wasmOk) {
    steps.push({ id: 'engine', label: '啟動並跑一次推論', status: 'skipped', detail: '前面的步驟沒通過，所以沒有測試。' });
    return steps;
  }
  try {
    const r = await deps.selfTest();
    steps.push({
      id: 'engine',
      label: '啟動並跑一次推論',
      status: 'ok',
      detail: `成功（${r.delegate === 'GPU' ? 'GPU' : 'CPU，GPU 不能用'}；啟動 ${r.startMs} ms，推論 ${r.inferMs} ms）。測試圖是空白灰色，${r.found ? '卻偵測到人，結果可疑' : '沒偵測到人，這是正確的'}。真正的準確度要在相機前實測。`,
    });
  } catch {
    steps.push({ id: 'engine', label: '啟動並跑一次推論', status: 'fail', detail: 'MediaPipe 在這支手機上啟動失敗（GPU 和 CPU 都不行）。可能是模型檔損壞，請重新下載；仍失敗代表這個瀏覽器無法執行。' });
  }
  return steps;
}
