#!/usr/bin/env node
// Puts the bow saw of the retouched orchard into the first pass of the wide shot, and nothing else.
//
//   node tools/orchard-saw-patch.mjs
//
// An image edit repaints the whole picture a little, and the wide shot must stay where the walk-in
// and the cross-fade to the pole expect it. So only the tool against the trunk is taken from
// art/raw/plate_orchard_saw.png, through a soft mask, and laid on art/raw/plate_orchard_base.png.
// Writes art/raw/plate_orchard.png; run tools/process-art.mjs --only plate_orchard afterwards.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const RAW_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'art', 'raw');
const raw = (id) => join(RAW_DIR, `${id}.png`);

// Around the lopper of the first pass and the saw that replaces it, in pixels of the 1536x1024 picture.
const OUTLINE = [[122, 446], [238, 446], [246, 500], [234, 714], [96, 726], [84, 690], [90, 560], [106, 470]];
const FEATHER = 5;
// How far around the outline the two pictures are compared, and how far a slipped retouch is looked for.
const RING = 48;
const SEARCH = 4;

const base = await sharp(raw('plate_orchard_base')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = base.info;
const edit = await sharp(raw('plate_orchard_saw')).removeAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer();
const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${OUTLINE.map((p) => p.join(',')).join(' ')}" fill="white"/></svg>`;
const mask = await sharp(Buffer.from(svg)).greyscale().blur(FEATHER).raw().toBuffer();

const xs = OUTLINE.map((p) => p[0]);
const ys = OUTLINE.map((p) => p[1]);
const window = {
  x0: Math.max(SEARCH, Math.min(...xs) - RING), y0: Math.max(SEARCH, Math.min(...ys) - RING),
  x1: Math.min(width - SEARCH, Math.max(...xs) + RING), y1: Math.min(height - SEARCH, Math.max(...ys) + RING),
};

/** Mean difference between the two pictures around the patch, with the retouch slid by (dx, dy). */
function mismatch(dx, dy) {
  let sum = 0;
  let count = 0;
  for (let y = window.y0; y < window.y1; y++) {
    for (let x = window.x0; x < window.x1; x++) {
      if (mask[y * width + x]) continue;
      const a = (y * width + x) * 3;
      const b = ((y + dy) * width + x + dx) * 3;
      sum += Math.abs(base.data[a + 1] - edit[b + 1]);
      count++;
    }
  }
  return sum / count;
}

// A retouch that slid would leave the saw beside its own shadow on the bark: refuse it.
let best = { dx: 0, dy: 0, value: mismatch(0, 0) };
for (let dy = -SEARCH; dy <= SEARCH; dy++) {
  for (let dx = -SEARCH; dx <= SEARCH; dx++) {
    const value = mismatch(dx, dy);
    if (value < best.value) best = { dx, dy, value };
  }
}
if (best.dx || best.dy) {
  console.error(`The retouch sits ${best.dx},${best.dy} px off the first pass around the tree. Paint it again; art/raw/plate_orchard.png is unchanged.`);
  process.exit(1);
}

const out = Buffer.from(base.data);
let touched = 0;
for (let i = 0; i < mask.length; i++) {
  const m = mask[i] / 255;
  if (!m) continue;
  touched++;
  for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(base.data[i * 3 + c] + (edit[i * 3 + c] - base.data[i * 3 + c]) * m);
}
await sharp(out, { raw: { width, height, channels: 3 } }).png().toFile(raw('plate_orchard'));
console.log(`✓ plate_orchard: ${touched} of ${width * height} pixels taken from the retouch, in register (${best.value.toFixed(1)} mean difference around the patch)`);
