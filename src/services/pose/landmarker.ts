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

async function create(runningMode: 'VIDEO' | 'IMAGE') {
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
    return await make('GPU');
  } catch {
    try {
      return await make('CPU'); // some iOS/WebGL setups cannot run the GPU delegate
    } catch {
      throw new PoseModelError('runtime-failed');
    }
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
