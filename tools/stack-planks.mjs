#!/usr/bin/env node
// Cuts the six painted boards of the pile puzzle into equal rows.
//
//   node tools/stack-planks.mjs   # src/assets/stack-planks.webp
//
// Six boards, one under another. src/scenes/stack-board.css shows one row of the
// sheet per plank and cuts it to the plank's length, so a row is as long as the longest plank a pile can hold.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WOOD = join(ROOT, 'art', 'raw', 'stack-planks.png');
const OUT = join(ROOT, 'src', 'assets', 'stack-planks.webp');

// Horizontal seams in the painting. Keep the dark bevel, but no sliver of the next board.
const EDGES = [0, 161, 313, 453, 592, 723, 853];
// One row of the sheet: thirteen times as long as it is wide, as in stack-board.css.
const ROW = { width: 1014, height: 78 };

const { width } = await sharp(WOOD).metadata();
const rows = await Promise.all(EDGES.slice(1).map((bottom, i) =>
  sharp(WOOD).extract({ left: 0, top: EDGES[i] + 1, width, height: bottom - EDGES[i] - 2 })
    .resize({ ...ROW, fit: 'fill', kernel: 'lanczos3' }).toBuffer()));

const sheet = await sharp({ create: { width: ROW.width, height: ROW.height * rows.length, channels: 3, background: '#000' } })
  .composite(rows.map((input, i) => ({ input, left: 0, top: i * ROW.height })))
  .webp({ quality: 82, effort: 6 })
  .toFile(OUT);
console.log(`${OUT}: ${sheet.width}x${sheet.height}, ${Math.round(sheet.size / 1024)} kB`);
