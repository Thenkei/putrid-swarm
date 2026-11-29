#!/usr/bin/env node
// Stands the rack of sealed parcels on the police station floor: one small picture laid over the plate, and nothing else.
//
//   node tools/police-rack-patch.mjs --piece   # art/raw/police_rack_crop.png, the picture given to the retouch
//   node tools/police-rack-patch.mjs           # src/assets/police-rack.webp and src/assets/police-rack-close.webp
//
// The retouch (art/raw/police_rack.png) is painted on an enlarged piece of the plate, and an image edit repaints the whole
// piece a little. So only the rack is taken from it, through a soft mask, as a picture with transparency that the
// location scene lays over the plate at the plate's own scale (.police-rack in src/scenes/seal-rack.css). The same
// rack, cut from the retouch at its full size, is the close-up the four seals are read and broken on.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raw = (id) => join(ROOT, 'art', 'raw', `${id}.png`);
const PLATE = join(ROOT, 'public', 'assets', 'plates', 'plate_loc_police.webp');
const OUT = join(ROOT, 'src', 'assets', 'police-rack.webp');
const CLOSE = join(ROOT, 'src', 'assets', 'police-rack-close.webp');

// The stage the plate is drawn on, covering it: 16:9, so the plate loses the same strip above and below.
const STAGE = { width: 1280, height: 720 };
// The piece that was retouched, in pixels of the 1280x853 plate: the floor between the barrier trolley and the front counter.
const PIECE = { left: 330, top: 340, width: 420, height: 280 };

if (process.argv.includes('--piece')) {
  const source = await sharp(raw('plate_loc_police')).metadata();
  const k = source.width / 1280;
  await sharp(raw('plate_loc_police'))
    .extract({ left: Math.round(PIECE.left * k), top: Math.round(PIECE.top * k), width: Math.round(PIECE.width * k), height: Math.round(PIECE.height * k) })
    .resize(1536, 1024, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toFile(raw('police_rack_crop'));
  console.log(`✓ police_rack_crop: ${PIECE.width}x${PIECE.height} of the plate at ${PIECE.left},${PIECE.top}, enlarged to 1536x1024`);
  process.exit(0);
}

// The rack, its four parcels and the shadow of its base, in pixels of the piece.
const OUTLINE = [[150, 92], [170, 71], [249, 75], [263, 99], [265, 199], [252, 203], [149, 179]];
const FEATHER = 1.5;
// The picture that is shipped, in pixels of the plate. Its edges are fully transparent.
const RECT = { left: 476, top: 408, width: 122, height: 138 };
// The close-up, in pixels of the retouch at its own size: the rack with a little floor round it.
const CLOSE_RECT = { left: 520, top: 240, width: 460, height: 520 };
// How far around the outline the two pictures are compared, and how far a slipped retouch is looked for.
const RING = 30;
const SEARCH = 3;

const piece = await sharp(raw('police_rack')).removeAlpha().resize(PIECE.width, PIECE.height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
const mask = await sharp(Buffer.from(`<svg width="${PIECE.width}" height="${PIECE.height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${OUTLINE.map((p) => p.join(',')).join(' ')}" fill="white"/></svg>`))
  .greyscale().blur(FEATHER).raw().toBuffer();

const xs = OUTLINE.map((p) => p[0]);
const ys = OUTLINE.map((p) => p[1]);
const around = {
  x0: Math.max(SEARCH, Math.min(...xs) - RING), y0: Math.max(SEARCH, Math.min(...ys) - RING),
  x1: Math.min(PIECE.width - SEARCH, Math.max(...xs) + RING), y1: Math.min(PIECE.height - SEARCH, Math.max(...ys) + RING),
};

/** Mean difference between the plate and the retouch around the rack, with the retouch slid by (dx, dy). */
function mismatch(plate, width, dx, dy) {
  let sum = 0;
  let count = 0;
  for (let y = around.y0; y < around.y1; y++) {
    for (let x = around.x0; x < around.x1; x++) {
      if (mask[y * PIECE.width + x]) continue;
      const a = ((y + PIECE.top) * width + x + PIECE.left) * 3;
      const b = ((y + dy) * PIECE.width + x + dx) * 3;
      sum += Math.abs(plate[a + 1] - piece[b + 1]);
      count++;
    }
  }
  return sum / count;
}

// A retouch that slid would break the floor joints at the rim of the rack: refuse it.
const plate = await sharp(PLATE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let best = { dx: 0, dy: 0, value: mismatch(plate.data, plate.info.width, 0, 0) };
for (let dy = -SEARCH; dy <= SEARCH; dy++) {
  for (let dx = -SEARCH; dx <= SEARCH; dx++) {
    const value = mismatch(plate.data, plate.info.width, dx, dy);
    if (value < best.value) best = { dx, dy, value };
  }
}
if (best.dx || best.dy) {
  console.error(`The retouch sits ${best.dx},${best.dy} px off the plate around the rack. Paint it again; ${OUT} is unchanged.`);
  process.exit(1);
}

const out = Buffer.alloc(RECT.width * RECT.height * 4);
let touched = 0;
for (let y = 0; y < PIECE.height; y++) {
  for (let x = 0; x < PIECE.width; x++) {
    const m = mask[y * PIECE.width + x];
    if (!m) continue;
    const rx = x + PIECE.left - RECT.left;
    const ry = y + PIECE.top - RECT.top;
    if (rx < 1 || ry < 1 || rx >= RECT.width - 1 || ry >= RECT.height - 1) {
      console.error(`The mask reaches the edge of the shipped picture at ${x + PIECE.left},${y + PIECE.top}: widen RECT.`);
      process.exit(1);
    }
    touched++;
    const to = (ry * RECT.width + rx) * 4;
    const from = (y * PIECE.width + x) * 3;
    out[to] = piece[from];
    out[to + 1] = piece[from + 1];
    out[to + 2] = piece[from + 2];
    out[to + 3] = m;
  }
}
await sharp(out, { raw: { width: RECT.width, height: RECT.height, channels: 4 } }).webp({ lossless: true, effort: 6 }).toFile(OUT);
await sharp(raw('police_rack')).removeAlpha().extract(CLOSE_RECT).webp({ quality: 88 }).toFile(CLOSE);

const percent = (value) => `${Number((value * 100).toFixed(5))}%`;
const lost = (853 - STAGE.height) / 2;
console.log(`✓ police-rack: ${touched} pixels of the retouch, in register (mean difference around the rack: ${best.value.toFixed(1)})`);
console.log(`  plate rectangle (${RECT.left},${RECT.top})–(${RECT.left + RECT.width},${RECT.top + RECT.height})`);
console.log(`  left: ${percent(RECT.left / STAGE.width)}; top: ${percent((RECT.top - lost) / STAGE.height)}; width: ${percent(RECT.width / STAGE.width)}; height: ${percent(RECT.height / STAGE.height)};`);
console.log(`✓ police-rack-close: ${CLOSE_RECT.width}x${CLOSE_RECT.height} of the retouch at ${CLOSE_RECT.left},${CLOSE_RECT.top}`);
