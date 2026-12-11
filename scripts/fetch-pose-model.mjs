// Downloads the OFFICIAL Google MediaPipe pose model into public/models. It is not committed (~6 MB, third-party
// licence). Non-fatal when offline: the app then reports "pose model not installed" and works without pose analysis.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task';
const dir = fileURLToPath(new URL('../public/models/', import.meta.url));
const dest = dir + 'pose_landmarker_lite.task';

if (existsSync(dest) && statSync(dest).size > 1_000_000) {
  console.log('[pose-model] already present, skipping');
  process.exit(0);
}
try {
  const res = await fetch(MODEL_URL, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1_000_000 || buf.length > 50_000_000) throw new Error(`unexpected size ${buf.length}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(dest, buf);
  console.log(`[pose-model] saved ${buf.length} bytes, sha256=${createHash('sha256').update(buf).digest('hex')}`);
} catch (e) {
  console.warn(`[pose-model] could not download (${e.message}). Pose analysis stays unavailable until public/models/pose_landmarker_lite.task exists.`);
}
