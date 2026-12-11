// Copies the MediaPipe Tasks Vision WASM runtime from node_modules into public/mediapipe/wasm so the app serves it
// itself (no third-party CDN at runtime; cacheable by the service worker). Safe to run repeatedly.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url));
const dest = fileURLToPath(new URL('../public/mediapipe/wasm/', import.meta.url));
if (!existsSync(src)) {
  console.warn('[mediapipe] @mediapipe/tasks-vision is not installed; run npm install. Skipping.');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log(`[mediapipe] copied ${readdirSync(dest).length} runtime files to public/mediapipe/wasm`);
