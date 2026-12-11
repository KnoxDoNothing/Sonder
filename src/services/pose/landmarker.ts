import type { Landmark } from './geometry';
import { PoseModelError, WASM_BASE, loadPoseModel } from './model';
import { poseModelStore } from './modelStore';

export interface VideoEngine {
  detect(video: HTMLVideoElement, timestampMs: number): Landmark[] | null;
  close(): void;
}

type Tasks = typeof import('@mediapipe/tasks-vision');
let tasksP: Promise<Tasks> | null = null;
let filesetP: Promise<Awaited<ReturnType<Tasks['FilesetResolver']['forVisionTasks']>>> | null = null;
let modelP: Promise<Uint8Array> | null = null;

/** MediaPipe is a large library: it is imported only when a screen really needs pose analysis. */
async function runtime() {
  try {
    tasksP ??= import('@mediapipe/tasks-vision');
    const tasks = await tasksP;
    filesetP ??= tasks.FilesetResolver.forVisionTasks(WASM_BASE);
    const fileset = await filesetP;
    modelP ??= loadPoseModel({ store: poseModelStore }).catch((e) => {
      modelP = null; // allow a later retry (e.g. the file was added)
      throw e;
    });
    return { tasks, fileset, model: await modelP };
  } catch (e) {
    tasksP = filesetP = null;
    if (e instanceof PoseModelError) throw e;
    throw new PoseModelError('runtime-failed');
  }
}

async function createWithDelegate(runningMode: 'VIDEO' | 'IMAGE') {
  const { tasks, fileset, model } = await runtime();
  const make = (delegate: 'GPU' | 'CPU') =>
    tasks.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode,
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  try {
    return { lm: await make('GPU'), delegate: 'GPU' as const };
  } catch {
    try {
      return { lm: await make('CPU'), delegate: 'CPU' as const }; // some iOS/WebGL setups cannot run the GPU delegate
    } catch {
      throw new PoseModelError('runtime-failed');
    }
  }
}

async function create(runningMode: 'VIDEO' | 'IMAGE') {
  return (await createWithDelegate(runningMode)).lm;
}

/**
 * Starts the real MediaPipe engine and runs one inference on a blank picture. Used by the diagnosis screen: it proves the model,
 * the WASM runtime and the delegate all work on THIS device. (A blank picture has no person, so "nothing found" is the right answer.)
 */
export async function selfTestEngine(): Promise<{ delegate: 'GPU' | 'CPU'; startMs: number; inferMs: number; found: boolean }> {
  const t0 = performance.now();
  const { lm, delegate } = await createWithDelegate('IMAGE');
  const t1 = performance.now();
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) { ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256); }
    const r = lm.detect(canvas);
    return { delegate, startMs: Math.round(t1 - t0), inferMs: Math.round(performance.now() - t1), found: !!r.landmarks?.[0] };
  } finally {
    lm.close();
  }
}

export async function createVideoEngine(): Promise<VideoEngine> {
  const lm = await create('VIDEO');
  return {
    detect(video, ts) {
      const r = lm.detectForVideo(video, ts);
      const pose = r.landmarks?.[0];
      return pose ? pose.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility })) : null;
    },
    close: () => lm.close(),
  };
}

/** One-off analysis of a still picture (the target photo). The engine is released right after, keeping memory low on iPhones. */
export async function analyzeStill(image: ImageBitmap): Promise<Landmark[] | null> {
  const lm = await create('IMAGE');
  try {
    const r = lm.detect(image);
    const pose = r.landmarks?.[0];
    return pose ? pose.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility })) : null;
  } finally {
    lm.close();
  }
}
