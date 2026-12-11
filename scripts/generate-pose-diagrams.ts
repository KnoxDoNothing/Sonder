import { mkdirSync, writeFileSync } from 'node:fs';
import { poses } from '../src/data/poses';
import { poseSvg } from '../src/utils/poseSvg';

const dir = new URL('../public/images/poses/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const p of poses) writeFileSync(new URL(`${p.pose_id}.svg`, dir), poseSvg(p.diagram));
console.log(`Wrote ${poses.length} pose diagrams`);
