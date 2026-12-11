import { PoseModelError, downloadPoseModel } from './model';
import { poseModelStore } from './modelStore';

export type InstallResult = { ok: true; from: 'same-origin' | 'official' } | { ok: false; kind: PoseModelError['kind'] };

/**
 * Downloads Google's official pose model into this device's storage (about 6 MB, once). Only called from a button press.
 * Kept apart from the MediaPipe runtime so pressing the button does not also load the whole library.
 */
export async function installPoseModel(): Promise<InstallResult> {
  try {
    const { from } = await downloadPoseModel({ store: poseModelStore });
    return { ok: true, from };
  } catch (e) {
    return { ok: false, kind: e instanceof PoseModelError ? e.kind : 'model-missing' };
  }
}
