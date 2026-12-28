#!/usr/bin/env node
// Cuts the patch of grass that takes la Maire's lectern and megaphone out of the seventh dawn.
//
//   node tools/finale-dawn-patch.mjs
//
// plate_victory and plate_finale_dawn both have her lectern on its side and her megaphone in the
// grass: true when she was stopped on the last night, false when she is still standing in the
// garden. art/raw/plate_victory_cleared.png is plate_victory edited once (codex, the invocation of
// tools/gen-art.mjs) with those two things removed and nothing else touched. Only the grass under
// them is kept: a feathered patch, laid over either plate at the same place, so the plates
// themselves are never repainted.
// Writes src/assets/finale-dawn-cleared.webp, and finale-dawn-cleared-victory.webp for plate_victory alone;
// their place on the plate is PATCH in src/render/finale-dawn.ts.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

// The brief art/raw/plate_victory_cleared.png was made with, the picture to edit being art/raw/plate_victory.png.
// Kept here because that picture has no entry in tools/art-manifest.mjs: nothing ships of it but this patch.
export const CLEARED_BRIEF =
  'Edit the attached illustration. Reproduce it EXACTLY — same composition and framing, the same cottage, car, fences, vegetable beds, mown strip, crow, sunrise light, line work and colours, every object in the same position and at the same size, the same canvas size — with only this change: ' +
  'remove the toppled wooden lectern with its red rosette and ribbon, and remove the megaphone lying in the grass beside it, both in the lower right of the garden. Paint in their place the same long grass as around them, in the same golden morning light, with no shadow left behind. ' +
  'Keep the scattered blank leaflets, the leather mail satchel, the police cap, the riot shield, the push reel lawn mower and everything else exactly where they are. No people. No text.';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The size the plates ship at: every number below is read off the plate at that size.
const PLATE = { width: 1280, height: 853 };
/** The box the patch is cut to. Keep in step with PATCH in src/render/finale-dawn.ts. */
const BOX = { left: 792, top: 436, width: 352, height: 200 };
// Around the megaphone, then round the lectern: kept clear of the two villagers standing beside it in plate_finale_dawn.
const OUTLINE = [[812, 560], [898, 552], [914, 556], [958, 496], [1068, 458], [1102, 472], [1102, 566], [1004, 610], [938, 612], [898, 620], [812, 620]];
// plate_victory alone: the inked right edge of the lectern's post runs to x 1106, where the villager of
// plate_finale_dawn already stands; this wider outline covers it, and is laid only while that painting shows.
const OUTLINE_VICTORY = OUTLINE.map(([x, y]) => [x === 1102 ? 1114 : x, y]);
const GROW = 6;
const FEATHER = 5;
// The edit came back a shade lighter round the lectern, and the plate keeps its cast shadow beyond the outline:
// the patch takes on the plate's light along its border (blurred at these radii), or its straight right side shows.
const MATCH = { near: 10, far: 40, weight: 0.05 };

const cleared = await sharp(join(ROOT, 'art', 'raw', 'plate_victory_cleared.png')).resize(PLATE.width, PLATE.height, { fit: 'fill' }).removeAlpha().raw().toBuffer();
const plate = await sharp(join(ROOT, 'art', 'raw', 'plate_victory.png')).resize(PLATE.width, PLATE.height, { fit: 'fill' }).removeAlpha().raw().toBuffer();
async function maskOf(outline) {
  const svg = `<svg width="${PLATE.width}" height="${PLATE.height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${outline.map((p) => p.join(',')).join(' ')}" fill="white" stroke="white" stroke-width="${GROW * 2}" stroke-linejoin="round"/></svg>`;
  // One channel, one byte a pixel: the rendered SVG comes with an alpha of its own otherwise.
  const mask = await sharp(Buffer.from(svg)).flatten({ background: '#000' }).extractChannel(0).blur(FEATHER).raw().toBuffer();
  if (mask.length !== PLATE.width * PLATE.height) throw new Error(`the mask is ${mask.length} bytes for a ${PLATE.width}×${PLATE.height} plate`);
  return mask;
}
const mask = await maskOf(OUTLINE);

/** A normalised Gaussian blur of one float channel, zero beyond the edges. */
function gauss(src, width, height, sigma) {
  const r = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((a, b) => a + b, 0);
  const pass = (from, dx, dy) => {
    const to = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) {
          const sx = x + i * dx;
          const sy = y + i * dy;
          if (sx >= 0 && sx < width && sy >= 0 && sy < height) sum += from[sy * width + sx] * kernel[i + r];
        }
        to[y * width + x] = sum / total;
      }
    }
    return to;
  };
  return pass(pass(src, 1, 0), 0, 1);
}

// How much lighter or darker the plate is than the edit, measured only where the plate shows (outside the
// feathered outline) and carried inwards: from the nearest border at first, from the whole ring deep inside.
const WIN = { left: BOX.left - 60, top: BOX.top - 60, width: BOX.width + 120, height: BOX.height + 120 };
const shows = new Float32Array(WIN.width * WIN.height);
for (let y = 0; y < WIN.height; y++) for (let x = 0; x < WIN.width; x++) shows[y * WIN.width + x] = mask[(WIN.top + y) * PLATE.width + WIN.left + x] < 4 ? 1 : 0;
const [showsNear, showsFar] = [gauss(shows, WIN.width, WIN.height, MATCH.near), gauss(shows, WIN.width, WIN.height, MATCH.far)];
const shift = [0, 1, 2].map((c) => {
  const diff = shows.map((s, i) => {
    const from = ((WIN.top + Math.floor(i / WIN.width)) * PLATE.width + WIN.left + (i % WIN.width)) * 3 + c;
    return s * (plate[from] - cleared[from]);
  });
  const [near, far] = [gauss(diff, WIN.width, WIN.height, MATCH.near), gauss(diff, WIN.width, WIN.height, MATCH.far)];
  return near.map((n, i) => (n + MATCH.weight * far[i]) / (showsNear[i] + MATCH.weight * showsFar[i] || 1));
});

/** The edit, lit like the plate, cut to `alpha` and written to src/assets/<name>.webp. */
async function writePatch(name, alpha) {
  const patch = Buffer.alloc(BOX.width * BOX.height * 4);
  for (let y = 0; y < BOX.height; y++) {
    for (let x = 0; x < BOX.width; x++) {
      const from = (BOX.top + y) * PLATE.width + BOX.left + x;
      const at = (BOX.top - WIN.top + y) * WIN.width + BOX.left - WIN.left + x;
      const to = (y * BOX.width + x) * 4;
      for (let c = 0; c < 3; c++) patch[to + c] = Math.max(0, Math.min(255, Math.round(cleared[from * 3 + c] + shift[c][at])));
      patch[to + 3] = alpha[from];
    }
  }
  // Nothing of the patch may reach the edge of its box: it would show as a straight line on the plate.
  for (let x = 0; x < BOX.width; x++) for (const y of [0, BOX.height - 1]) if (patch[(y * BOX.width + x) * 4 + 3] > 8) throw new Error('the outline reaches the edge of the box: widen BOX');
  for (let y = 0; y < BOX.height; y++) for (const x of [0, BOX.width - 1]) if (patch[(y * BOX.width + x) * 4 + 3] > 8) throw new Error('the outline reaches the edge of the box: widen BOX');
  const out = join(ROOT, 'src', 'assets', `${name}.webp`);
  await sharp(patch, { raw: { width: BOX.width, height: BOX.height, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toFile(out);
  console.log(`✓ ${out} (${BOX.width}×${BOX.height} at ${BOX.left},${BOX.top} of the ${PLATE.width}×${PLATE.height} plate)`);
}

await writePatch('finale-dawn-cleared', mask);
await writePatch('finale-dawn-cleared-victory', await maskOf(OUTLINE_VICTORY));
