import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/icons/icon.svg', import.meta.url));
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]]) {
  await sharp(svg).resize(size, size).png().toFile(new URL(`../public/icons/${name}.png`, import.meta.url).pathname);
}
console.log('icons ok');
