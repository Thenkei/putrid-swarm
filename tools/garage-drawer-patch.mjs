#!/usr/bin/env node
// Shuts the workbench drawer of the garage: one small picture laid over the plate. A second one, cut out of the plate
// itself, is the drawer that slides out from under the bench when it is pulled.
//
//   node tools/garage-drawer-patch.mjs --piece   # art/raw/garage_drawer_crop.png, the picture given to the retouch
//   node tools/garage-drawer-patch.mjs           # src/assets/garage-drawer-closed.webp and garage-drawer-open.webp
//
// The garage plate is painted with the drawer half open, spanners inside and a rag over its front. The retouch
// (art/raw/garage_drawer_closed.png) was painted on an enlarged piece of the concept, and an image edit repaints the
// whole piece a little. So only the drawer is taken from it, through a soft mask, as a picture with transparency that
// the scene lays over the plate at the plate's own scale (.garage-drawer-closed in src/scenes/garage-keys.css).
// It is laid over the one-armed twin too, so it is checked against both.
//
// The retouch also repainted the cabinet door under the drawer, lighter and cleaner. Where the open drawer and its
// rag hid that door, the retouch is all there is; below them it fades out into the door of the plate, so that the
// foot of the cabinet does not change when the drawer is pulled open.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raw = (id) => join(ROOT, 'art', 'raw', `${id}.png`);
const plateFile = (id) => join(ROOT, 'public', 'assets', 'plates', `${id}.webp`);
const CONCEPT = join(ROOT, 'art', 'concepts', '15-neighbor-garage-interior.png');
const OUT = join(ROOT, 'src', 'assets', 'garage-drawer-closed.webp');
const OPEN = join(ROOT, 'src', 'assets', 'garage-drawer-open.webp');

// The stage the plate is drawn on, covering it: 16:9, so the plate loses the same strip above and below.
const STAGE = { width: 1280, height: 720 };
// The piece that was retouched, in pixels of the 1280x853 plate: the bench corner, the cabinets, Hugo's legs.
const PIECE = { left: 150, top: 300, width: 360, height: 240 };
// The picture that is shipped, in pixels of the plate. Its edges are fully transparent.
const RECT = { left: 234, top: 364, width: 110, height: 132 };
// Everything that has to go, in pixels of the piece: the open drawer up to the lip of the bench, its rag, the pull of
// the door half seen under the rag, and with them the room the closed front takes at the right end of the cabinet.
const OUTLINE = [[90, 116.5], [100, 107], [146, 80.5], [168, 70], [175, 72], [189, 94], [189, 124], [176, 130], [148, 144.5], [148, 169],
  [124, 169], [124, 151], [108, 141], [90, 121]];
const FEATHER = 1.5;
// The face of the cabinet under the drawer, door and uprights, and over how many pixels the retouch fades out down it.
const CABINET = [[108, 118], [176, 88], [176, 181], [116, 213], [108, 213]];
const FADE = 24;
// The drawer as the plate has it, pulled out with its rag, in pixels of the plate: its picture, and its outline up to the
// lip of the bench. The rag's end and the outer left side, half behind the brick post, go with it.
const PULLED = { left: 236, top: 370, width: 102, height: 92 };
const DRAWER = [[244.5, 411.5], [262, 401], [280, 391], [297, 382], [301.5, 383.5], [309, 387.5], [317, 391.5], [328, 396.3], [333.5, 394.8],
  [336.3, 396.5], [336.3, 419.2], [314, 431.5], [293.5, 443.8], [293.2, 454], [289.5, 455.3], [286.5, 456.5], [283.5, 459], [279.5, 458],
  [278.5, 451.5], [272, 449.5], [266, 447], [265.5, 430], [256, 426.5], [247, 422], [244.5, 417]];
// How far around the outline the two pictures are compared, and how far a slipped retouch is looked for.
const RING = 30;
const SEARCH = 3;

if (process.argv.includes('--piece')) {
  const concept = await sharp(CONCEPT).metadata();
  const k = concept.width / 1280;
  await sharp(CONCEPT)
    .extract({ left: Math.round(PIECE.left * k), top: Math.round(PIECE.top * k), width: Math.round(PIECE.width * k), height: Math.round(PIECE.height * k) })
    .resize(1536, 1024, { fit: 'fill', kernel: 'lanczos3' })
    .png()
    .toFile(raw('garage_drawer_crop'));
  console.log(`✓ garage_drawer_crop: ${PIECE.width}x${PIECE.height} of the plate at ${PIECE.left},${PIECE.top}, enlarged to 1536x1024`);
  process.exit(0);
}

const piece = await sharp(raw('garage_drawer_closed')).removeAlpha().resize(PIECE.width, PIECE.height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
const soft = (outline) =>
  sharp(Buffer.from(`<svg width="${PIECE.width}" height="${PIECE.height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${outline.map((p) => p.join(',')).join(' ')}" fill="white"/></svg>`))
    .greyscale().blur(FEATHER).raw().toBuffer();
const mask = await soft(OUTLINE);
const cabinet = await soft(CABINET);
// Down each column of the cabinet, from the last row that has to go: whole there, nothing FADE rows lower.
for (let x = 0; x < PIECE.width; x++) {
  let last = -1;
  for (let y = 0; y < PIECE.height; y++) if (mask[y * PIECE.width + x] === 255) last = y;
  if (last < 0) continue;
  for (let y = last + 1; y < Math.min(PIECE.height, last + FADE); y++) {
    const i = y * PIECE.width + x;
    const t = 1 - (y - last) / FADE;
    mask[i] = Math.max(mask[i], Math.round(cabinet[i] * t * t * (3 - 2 * t)));
  }
}

const xs = OUTLINE.map((p) => p[0]);
const ys = OUTLINE.map((p) => p[1]);
const around = {
  x0: Math.max(SEARCH, Math.min(...xs) - RING), y0: Math.max(SEARCH, Math.min(...ys) - RING),
  x1: Math.min(PIECE.width - SEARCH, Math.max(...xs) + RING), y1: Math.min(PIECE.height - SEARCH, Math.max(...ys) + RING),
};

/** Mean difference between a plate and the retouch around the patch, with the retouch slid by (dx, dy). */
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

// A retouch that slid would break the bench edge and the cabinet's uprights at the rim of the patch: refuse it.
const report = [];
for (const id of ['plate_loc_garage', 'plate_loc_garage_one_arm']) {
  const plate = await sharp(plateFile(id)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let best = { dx: 0, dy: 0, value: mismatch(plate.data, plate.info.width, 0, 0) };
  for (let dy = -SEARCH; dy <= SEARCH; dy++) {
    for (let dx = -SEARCH; dx <= SEARCH; dx++) {
      const value = mismatch(plate.data, plate.info.width, dx, dy);
      if (value < best.value) best = { dx, dy, value };
    }
  }
  if (best.dx || best.dy) {
    console.error(`The retouch sits ${best.dx},${best.dy} px off ${id} around the drawer. Paint it again; ${OUT} is unchanged.`);
    process.exit(1);
  }
  report.push(`${id} ${best.value.toFixed(1)}`);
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

const size = { width: PULLED.width, height: PULLED.height };
const cut = await sharp(Buffer.from(`<svg width="${size.width}" height="${size.height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${
  DRAWER.map(([x, y]) => `${x - PULLED.left},${y - PULLED.top}`).join(' ')}" fill="white"/></svg>`)).extractChannel('alpha').raw().toBuffer();
const painted = await sharp(plateFile('plate_loc_garage')).removeAlpha().extract(PULLED).raw().toBuffer();
await sharp(painted, { raw: { ...size, channels: 3 } }).joinChannel(cut, { raw: { ...size, channels: 1 } }).webp({ lossless: true, effort: 6 }).toFile(OPEN);

const percent = (value) => `${Number((value * 100).toFixed(5))}%`;
const lost = (853 - STAGE.height) / 2;
const place = (name, rect) => {
  console.log(`  ${name}: plate rectangle (${rect.left},${rect.top})–(${rect.left + rect.width},${rect.top + rect.height})`);
  console.log(`  left: ${percent(rect.left / STAGE.width)}; top: ${percent((rect.top - lost) / STAGE.height)}; width: ${percent(rect.width / STAGE.width)}; height: ${percent(rect.height / STAGE.height)};`);
};
console.log(`✓ garage-drawer-closed: ${touched} pixels of the retouch, in register (mean difference around the patch: ${report.join(', ')})`);
place('garage-drawer-closed', RECT);
place('garage-drawer-open', PULLED);
