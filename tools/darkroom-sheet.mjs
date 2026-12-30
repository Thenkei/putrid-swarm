#!/usr/bin/env node
// The sheet of photographic paper, taken out of the painting where it lies in its tray and laid flat.
//
//   node tools/darkroom-sheet.mjs   # src/assets/darkroom-sheet.webp
//
// The night of the print starts on src/assets/darkroom-paper.webp, then holds the same sheet over the empty tray
// (src/scenes/garage-print.css). It has the painted grain, and the red of the lamp on its left.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PAINTING = join(ROOT, 'src', 'assets', 'darkroom-paper.webp');
const OUT = join(ROOT, 'src', 'assets', 'darkroom-sheet.webp');
const FLAT = { width: 480, height: 200 };
// Its corners in the painting, down to the water line and just inside its edges: nothing of the tray comes with it.
const TOP = [[466, 317], [823, 304]], FOOT = [[448, 387], [858, 392]];

const { data, info } = await sharp(PAINTING).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const texel = (x, y, c) => data[(y * info.width + x) * 3 + c];
const between = (a, b, t) => a + (b - a) * t;
const sheet = Buffer.alloc(FLAT.width * FLAT.height * 3);
for (let j = 0; j < FLAT.height; j++) for (let i = 0; i < FLAT.width; i++) {
  const u = i / (FLAT.width - 1), v = j / (FLAT.height - 1);
  const [x, y] = [0, 1].map(axis => between(between(TOP[0][axis], TOP[1][axis], u), between(FOOT[0][axis], FOOT[1][axis], u), v));
  const left = Math.floor(x), top = Math.floor(y);
  for (let c = 0; c < 3; c++) {
    sheet[(j * FLAT.width + i) * 3 + c] = Math.round(between(
      between(texel(left, top, c), texel(left + 1, top, c), x - left),
      between(texel(left, top + 1, c), texel(left + 1, top + 1, c), x - left), y - top));
  }
}
const { size } = await sharp(sheet, { raw: { ...FLAT, channels: 3 } }).webp({ quality: 86, effort: 6 }).toFile(OUT);
console.log(`${OUT}: ${FLAT.width}x${FLAT.height}, ${(size / 1024).toFixed(1)} kB`);
