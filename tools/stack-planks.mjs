#!/usr/bin/env node
// Cuts the planks of the pile puzzle out of the painted wall of the shed: the same wood, laid flat.
//
//   node tools/stack-planks.mjs   # src/assets/stack-planks.webp
//
// Six boards of the wall, one under another, each turned on its side. src/scenes/stack-board.css shows one row of the
// sheet per plank and cuts it to the plank's length, so a row is as long as the longest plank a pile can hold.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WALL = join(ROOT, 'art', 'raw', 'plate_shed_wall.png');
const OUT = join(ROOT, 'src', 'assets', 'stack-planks.webp');

// Left and right edges of each board in pixels of the painting, inside the light that shines between them.
const BOARDS = [[305, 386], [476, 558], [570, 658], [756, 848], [859, 960], [398, 466]];
// Under the beam at the top of the wall, above the pots at its foot. The grain runs along the board and takes the stretch.
const TOP = 128;
const BOTTOM = 880;
// One row of the sheet: thirteen times as long as it is wide, as in stack-board.css.
const ROW = { width: 676, height: 52 };

// In two passes: sharp turns a picture before it cuts it, whatever the order they are asked in.
const rows = await Promise.all(BOARDS.map(async ([left, right]) => {
  const board = await sharp(WALL).extract({ left, top: TOP, width: right - left, height: BOTTOM - TOP }).toBuffer();
  return sharp(board).rotate(90).resize({ ...ROW, fit: 'fill', kernel: 'lanczos3' }).toBuffer();
}));

const sheet = await sharp({ create: { width: ROW.width, height: ROW.height * rows.length, channels: 3, background: '#000' } })
  .composite(rows.map((input, i) => ({ input, left: 0, top: i * ROW.height })))
  .webp({ quality: 82, effort: 6 })
  .toFile(OUT);
console.log(`${OUT}: ${sheet.width}x${sheet.height}, ${Math.round(sheet.size / 1024)} kB`);
