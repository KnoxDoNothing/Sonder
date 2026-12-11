// Usage: npm run validate:targets
// Checks src/data/targets/manifest.ts against the files in public/targets/. Exit code 1 when anything is wrong.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { libraryManifest } from '../src/data/targets/manifest';
import { scenes } from '../src/data/scenes';
import { styles } from '../src/data/styles';
import { poses } from '../src/data/poses';
import { validateManifest } from '../src/features/target/validateManifest';
import { imageSize } from './imageSize';

const dir = new URL('../public/targets/', import.meta.url);

const issues = validateManifest(libraryManifest, {
  tasksByScene: new Map(scenes.map((s) => [s.id, new Set(s.tasks.map((t) => t.id))])),
  styleIds: new Set(styles.map((s) => s.id)),
  poseIds: new Set(poses.map((p) => p.pose_id)),
  inspect(file) {
    const url = new URL(file, dir);
    if (!existsSync(url)) return null;
    const bytes = readFileSync(url);
    const dim = imageSize(bytes);
    return dim ? { ...dim, bytes: statSync(url).size } : null;
  },
});

if (!libraryManifest.length) console.log('Library is empty: no licensed photos are registered, so every target photo comes from AI generation.');
else console.log(`${libraryManifest.length} library entr${libraryManifest.length === 1 ? 'y' : 'ies'} checked.`);
for (const i of issues) console.error(`✗ ${i.entry}: ${i.message}`);
if (issues.length) {
  console.error(`${issues.length} problem(s).`);
  process.exit(1);
}
console.log('OK');
