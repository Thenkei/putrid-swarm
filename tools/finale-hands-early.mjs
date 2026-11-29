#!/usr/bin/env node
// Takes la Factrice out of the arms that reach into the picture at the desk, and nothing else.
//
//   node tools/finale-hands-early.mjs
//
// The third arm of art/raw/finale_hands.png wears her navy uniform, her envelope badge and a brass
// button, and a house can fall on a night when she is still on her round. The sheet is cut at its
// gaps and each arm trimmed to what the chroma key leaves, so nothing may move: cloth is repainted
// in place, and only where the key reads the picture as fully opaque.
// Writes art/raw/finale_hands_early.png; run tools/process-art.mjs --only finale_hands_early afterwards.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const RAW_DIR = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'art', 'raw');
const raw = (id) => join(RAW_DIR, `${id}.png`);

// All in pixels of the sheet as painted: a repainted sheet needs these read off it again.
const SHEET = { width: 1536, height: 1024 };
// The sleeve, from the edge of the cuff down: cloth, with skin showing in its tears.
const SLEEVE = [[1080, 672], [1134, 662], [1200, 622], [1228, 604], [1255, 594], [1315, 586], [1500, 586], [1500, 970], [1080, 970]];
// The envelope badge sewn on it, the margin that takes its inked outline with it, and how far away
// the bare cloth laid over it is taken from.
const BADGE = [[1258, 745], [1360, 733], [1393, 803], [1289, 816]];
const BADGE_GROW = 10;
const BADGE_FEATHER = 2.5;
const CLOTH_FROM = { dx: 8, dy: 102 };
// How far around a point the two cloths are compared where they meet: one inked stroke on the seam
// must not shade the whole patch.
const SEAM = 3;
// The button on the cuff, and the disc inside its rim where a crest is stamped.
const BUTTON = { x: 1180, y: 678, r: 25, face: 16 };
// Worn brown wool, and dull horn: multipliers of the luminance of what was navy and what was brass.
const BROWN = [1.3, 0.97, 0.66];
const HORN = [0.88, 0.7, 0.52];
// Rust flecks, stitching and skin are this much redder than blue; the navy is not.
const WARM = [25, 60];
// Above this the chroma key of tools/process-art.mjs starts to thin a pixel out.
const KEY_LOW = 46;

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const luminance = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const keyedOut = (r, g, b) => Math.min(r, b) - g > KEY_LOW;

const source = await sharp(raw('finale_hands')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = source.info;
if (width !== SHEET.width || height !== SHEET.height) throw new Error(`art/raw/finale_hands.png is ${width}x${height}: the sleeve, badge and button below were read off a ${SHEET.width}x${SHEET.height} sheet`);
const before = source.data;
const out = Buffer.from(before);

async function mask(polygon, grow = 0, feather = 0) {
  const points = polygon.map((p) => p.join(',')).join(' ');
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${points}" fill="white" stroke="white" stroke-width="${grow * 2}" stroke-linejoin="round"/></svg>`;
  const image = sharp(Buffer.from(svg)).greyscale();
  return (feather ? image.blur(feather) : image).raw().toBuffer();
}

/** Gaussian blur of one float plane of a `w`×`h` window. */
function blurred(plane, w, h, sigma) {
  const radius = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((a, b) => a + b, 0);
  const pass = (from, step, count, lines, lineStep) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      for (let i = 0; i < count; i++) {
        let sum = 0;
        for (let k = -radius; k <= radius; k++) sum += kernel[k + radius] * from[line * lineStep + Math.min(count - 1, Math.max(0, i + k)) * step];
        to[line * lineStep + i * step] = sum / total;
      }
    }
    return to;
  };
  return pass(pass(plane, 1, w, h, w), w, h, w, 1);
}

// ───────────────────────────── The badge ─────────────────────────────

// The cloth from further down the sleeve is laid over the badge with its folds and hatching, and
// shifted in light and colour by what separates the two places all around the badge (the difference
// is carried across the patch by relaxation, as in gradient-domain cloning), so no edge shows.
const badge = await mask(BADGE, BADGE_GROW);
const badgeEdge = await mask(BADGE, BADGE_GROW, BADGE_FEATHER);
const reach = BADGE_GROW + SEAM * 4;
const xs = BADGE.map((p) => p[0]);
const ys = BADGE.map((p) => p[1]);
const win = { x0: Math.min(...xs) - reach, y0: Math.min(...ys) - reach, x1: Math.max(...xs) + reach, y1: Math.max(...ys) + reach };
const w = win.x1 - win.x0;
const h = win.y1 - win.y0;
const onSleeve = (x, y) => !keyedOut(before[(y * width + x) * 3], before[(y * width + x) * 3 + 1], before[(y * width + x) * 3 + 2]);

const COVERED = 2;
const BESIDE = 1;
const kind = new Uint8Array(w * h);
const compared = new Float32Array(w * h);
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const [px, py] = [win.x0 + x, win.y0 + y];
    if (!onSleeve(px, py)) continue;
    const covered = badge[py * width + px] > 127;
    const clothThere = onSleeve(px + CLOTH_FROM.dx, py + CLOTH_FROM.dy) && badge[(py + CLOTH_FROM.dy) * width + px + CLOTH_FROM.dx] <= 127;
    if (covered && !clothThere) throw new Error(`the cloth for ${px},${py} is not cloth`);
    if (covered) kind[y * w + x] = COVERED;
    else if (clothThere) compared[y * w + x] = 1;
  }
}
const comparedAround = blurred(compared, w, h, SEAM);
for (let p = 0; p < kind.length; p++) if (compared[p]) kind[p] = BESIDE;

const shifts = [0, 1, 2].map((c) => {
  const gap = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((win.y0 + y) * width + win.x0 + x) * 3 + c;
      if (compared[y * w + x]) gap[y * w + x] = before[i] - before[i + (CLOTH_FROM.dy * width + CLOTH_FROM.dx) * 3];
    }
  }
  const shift = blurred(gap, w, h, SEAM).map((v, p) => (kind[p] === BESIDE ? v / comparedAround[p] : 0));
  // Successive over-relaxation of Laplace's equation over the covered pixels; the window's rim is never covered.
  for (let pass = 0; pass < 800; pass++) {
    for (let p = w; p < kind.length - w; p++) {
      if (kind[p] !== COVERED) continue;
      let sum = 0;
      let count = 0;
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (!kind[q]) continue;
        sum += shift[q];
        count++;
      }
      if (count) shift[p] += 1.9 * (sum / count - shift[p]);
    }
  }
  return shift;
});

for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const p = y * w + x;
    const i = ((win.y0 + y) * width + win.x0 + x) * 3;
    const m = badgeEdge[(win.y0 + y) * width + win.x0 + x] / 255;
    if (!m || !kind[p]) continue;
    const there = i + (CLOTH_FROM.dy * width + CLOTH_FROM.dx) * 3;
    const cloth = shifts.map((shift, c) => Math.round(Math.min(255, Math.max(0, before[i + c] + (before[there + c] + shift[p] - before[i + c]) * m))));
    // The badge reaches the edge of the sleeve: nothing there may become a colour the key thins out.
    if (keyedOut(cloth[0], cloth[1], cloth[2])) continue;
    for (let c = 0; c < 3; c++) out[i + c] = cloth[c];
  }
}

// ───────────────────────────── The cloth and the button ─────────────────────────────

const sleeve = await mask(SLEEVE);
// The face of the button without its crest: the same metal, out of focus.
const face = { x0: BUTTON.x - BUTTON.r * 2, y0: BUTTON.y - BUTTON.r * 2, size: BUTTON.r * 4 };
const faceLight = new Float32Array(face.size * face.size);
for (let y = 0; y < face.size; y++) {
  for (let x = 0; x < face.size; x++) {
    const i = ((face.y0 + y) * width + face.x0 + x) * 3;
    faceLight[y * face.size + x] = luminance(before[i], before[i + 1], before[i + 2]);
  }
}
const plainFace = blurred(faceLight, face.size, face.size, 5);
let recoloured = 0;
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const p = y * width + x;
    if (!sleeve[p]) continue;
    const i = p * 3;
    if (keyedOut(before[i], before[i + 1], before[i + 2])) continue;
    const [r, g, b] = [out[i], out[i + 1], out[i + 2]];
    const fromCentre = Math.hypot(x - BUTTON.x, y - BUTTON.y);
    const button = 1 - smooth(BUTTON.r - 2, BUTTON.r, fromCentre);
    const stamped = 1 - smooth(BUTTON.face - 3, BUTTON.face, fromCentre);
    // Brass keeps its rim and loses its crest and its shine.
    const metal = button ? luminance(r, g, b) + (plainFace[(y - face.y0) * face.size + x - face.x0] - luminance(r, g, b)) * stamped : 0;
    const dull = 255 * Math.pow(metal / 255, 1.25);
    const navy = (1 - smooth(WARM[0], WARM[1], r - b)) * (1 - button);
    const wool = 255 * Math.pow(luminance(r, g, b) / 255, 0.9);
    const next = [r, g, b].map((v, c) => Math.round(Math.min(255, v + (wool * BROWN[c] - v) * navy + (dull * HORN[c] - v) * button)));
    // Never a colour the key would thin out: the cut of the arm must stay the one of the original sheet.
    if (keyedOut(next[0], next[1], next[2])) continue;
    out[i] = next[0];
    out[i + 1] = next[1];
    out[i + 2] = next[2];
    recoloured++;
  }
}

// What the key thins out or removes is the painting's, to the value; what it keeps whole is still kept whole.
for (let i = 0; i < out.length; i += 3) {
  const thinned = keyedOut(before[i], before[i + 1], before[i + 2]);
  const same = out[i] === before[i] && out[i + 1] === before[i + 1] && out[i + 2] === before[i + 2];
  if (thinned ? !same : keyedOut(out[i], out[i + 1], out[i + 2])) throw new Error('the repaint changed what the chroma key cuts');
}

await sharp(out, { raw: { width, height, channels: 3 } }).png().toFile(raw('finale_hands_early'));
console.log(`✓ finale_hands_early: ${recoloured} of ${width * height} pixels repainted, the cut of the three arms untouched`);
