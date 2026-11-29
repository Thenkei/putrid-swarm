#!/usr/bin/env node
// Keys the two painted sheets of the man across the street and bakes every pose into one cel
// with his boots on one row and his body on one column, so that swapping poses never moves him.
//
//   node tools/neighbour-cels.mjs
//
// Reads  art/raw/epic_neighbour_walk.png (3x2) and art/raw/garden_neighbour_gestures.png (3x1), on magenta.
// Writes src/render/epic-neighbour.webp, src/render/garden-neighbour-gestures.webp and the measured half of
//        src/render/neighbour-cels.json, which garden-feed.ts and garden-scenery.ts draw from.
//
// A painted sheet never holds one size or one place from pose to pose, so nothing is trusted:
// - size   the three walking poses are brought to one height; the poses painted together around them
//          (the crouches, the gestures) take one factor, the one that brings his bonnet and the boot he
//          stands on, the two things on him that keep their shape, to their size in the walk;
// - feet   the lowest painted row of every pose goes on the `feet` row;
// - column a pose he holds still stands with the middle of its boots on the `anchor` column; a pose he
//          walks in carries its bonnet a fixed lead ahead of that column, so his head never slides;
// - colour the gestures were painted a little yellower: each cloth is brought to its tone in the walk;
// - cloth  a retouch repaints what it was told to keep: the trousers of both sheets are held to the slate they
//          were before the cook's jacket, mean and spread, by one straight line per Lab channel.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'src/render/neighbour-cels.json');
const registration = JSON.parse(readFileSync(DATA, 'utf8'));
const { cel: CEL, anchor: ANCHOR, feet: FEET, stand: STAND } = registration;

// `moving` poses are drawn while he advances, the others while he holds still. `flat` poses stand on a
// whole boot seen from the side, which can be measured; a `stride` is one of the two long steps.
const SHEETS = [
  { id: 'walk', raw: 'epic_neighbour_walk', out: 'src/render/epic-neighbour.webp', cols: 3, rows: 2,
    poses: [{ name: 'stride', moving: true, stride: true }, { name: 'passing', moving: true, flat: true }, { name: 'stride back', moving: true, stride: true },
      { name: 'settle', flat: true }, { name: 'kneel' }, { name: 'listen', flat: true }] },
  { id: 'gestures', raw: 'garden_neighbour_gestures', out: 'src/render/garden-neighbour-gestures.webp', cols: 3, rows: 1,
    poses: [{ name: 'look', flat: true }, { name: 'salute', flat: true }, { name: 'lift', moving: true, flat: true }] },
];

// ───────────────────────────── Keying and cutting, as tools/process-art.mjs does ─────────────────────────────

const KEY_LOW = 46;
const KEY_HIGH = 120;
const SOLID = 40;

async function keyed(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.from(data);
  for (let i = 0; i < out.length; i += 4) {
    const m = Math.min(out[i], out[i + 2]) - out[i + 1];
    if (m <= KEY_LOW) continue;
    out[i + 3] = Math.round((m >= KEY_HIGH ? 0 : 1 - (m - KEY_LOW) / (KEY_HIGH - KEY_LOW)) * 255);
    out[i] = Math.max(0, Math.round(out[i] - m * 0.85));
    out[i + 2] = Math.max(0, Math.round(out[i + 2] - m * 0.85));
  }
  return { data: out, width: info.width, height: info.height };
}

/** Middle of the widest empty run of rows or columns around an expected grid line. */
function cut(img, axis, expected) {
  const length = axis === 'x' ? img.width : img.height;
  const other = axis === 'x' ? img.height : img.width;
  const window = Math.round(length * 0.12);
  let best = null;
  let start = -1;
  for (let i = expected - window; i <= expected + window + 1; i++) {
    let empty = i <= expected + window;
    for (let j = 0; empty && j < other; j++) {
      if (img.data[((axis === 'x' ? j * img.width + i : i * img.width + j)) * 4 + 3] > SOLID) empty = false;
    }
    if (empty && start < 0) start = i;
    if (!empty && start >= 0) {
      if (!best || i - start > best.width) best = { middle: Math.round((start + i - 1) / 2), width: i - start };
      start = -1;
    }
  }
  if (!best) throw new Error(`no empty gap near ${axis}=${expected}: the poses touch`);
  return best.middle;
}

/** Indices of each 8-connected group of a mask, the largest first. */
function groups(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  const found = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const part = [start];
    seen[start] = 1;
    for (let i = 0; i < part.length; i++) {
      const x = part[i] % width;
      const y = (part[i] - x) / width;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (mask[next] && !seen[next]) { seen[next] = 1; part.push(next); }
        }
      }
    }
    found.push(part);
  }
  return found.sort((a, b) => b.length - a.length);
}

const largest = (mask, width, height) => groups(mask, width, height)[0] ?? [];

/** One pose alone on a transparent ground, trimmed to its figure: stray specks and a neighbour's boot are dropped. */
function figure(img, x0, y0, x1, y1) {
  const w = x1 - x0;
  const h = y1 - y0;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = img.data[((y0 + y) * img.width + x0 + x) * 4 + 3] > SOLID ? 1 : 0;
  const body = largest(mask, w, h);
  const keep = new Uint8Array(w * h);
  // Two pixels of antialiased fringe belong to him too.
  for (const p of body) {
    const x = p % w;
    const y = (p - x) / w;
    for (let ny = Math.max(0, y - 2); ny <= Math.min(h - 1, y + 2); ny++) keep.fill(1, ny * w + Math.max(0, x - 2), ny * w + Math.min(w, x + 3));
  }
  let left = w, right = 0, top = h, bottom = 0;
  for (const p of body) {
    const x = p % w;
    const y = (p - x) / w;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const width = right - left + 1;
  const height = bottom - top + 1;
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y + top) * w + x + left;
      if (keep[from]) img.data.copy(data, (y * width + x) * 4, ((y0 + y + top) * img.width + x0 + x + left) * 4, ((y0 + y + top) * img.width + x0 + x + left) * 4 + 4);
    }
  }
  return { data, width, height };
}

// ───────────────────────────── Measuring ─────────────────────────────

const solid = (pose, x, y) => pose.data[(y * pose.width + x) * 4 + 3] > SOLID;

/** The knitted bonnet: the largest patch of brick red. The neckerchief is smaller and lower. */
function bonnet(pose) {
  const mask = new Uint8Array(pose.width * pose.height);
  for (let p = 0; p < mask.length; p++) {
    const [r, g, b, a] = pose.data.subarray(p * 4, p * 4 + 4);
    const chroma = r - Math.min(g, b);
    // Red within sixteen degrees of hue, neither a dark fold nor a lit knuckle.
    mask[p] = a > 250 && r > 51 && r < 204 && chroma > r * 0.4 && Math.abs(g - b) < chroma * 0.27 ? 1 : 0;
  }
  const patch = largest(mask, pose.width, pose.height);
  let sum = 0;
  let right = 0;
  for (const p of patch) { sum += p % pose.width; right = Math.max(right, p % pose.width); }
  return { size: Math.sqrt(patch.length), x: sum / patch.length + 0.5, right };
}

/** Middle of what he puts on the ground: both boots, and a hand between them when he kneels. */
function groundMiddle(pose, band, ground = pose.height) {
  let left = pose.width;
  let right = 0;
  for (let y = ground - band; y < ground; y++) {
    for (let x = 0; x < pose.width; x++) if (solid(pose, x, y)) { left = Math.min(left, x); right = Math.max(right, x); }
  }
  return (left + right + 1) / 2;
}

/** Length of the boot he stands on: the foremost unbroken run of paint along the ground. */
function plantedBoot(pose, band) {
  const painted = new Uint8Array(pose.width);
  for (let y = pose.height - band; y < pose.height; y++) for (let x = 0; x < pose.width; x++) if (solid(pose, x, y)) painted[x] = 1;
  let toe = pose.width - 1;
  while (toe > 0 && !painted[toe]) toe--;
  let heel = toe;
  for (let x = toe, gap = 0; x >= 0 && gap <= 3; x--) {
    if (painted[x]) { heel = x; gap = 0; } else gap++;
  }
  return toe - heel + 1;
}

function top(pose, from = 0, to = pose.width) {
  for (let y = 0; y < pose.height; y++) for (let x = from; x < to; x++) if (solid(pose, x, y)) return y;
  return pose.height;
}

/** Where the cloth rests on the raised hand: the highest painted point in front of his bonnet. */
function palm(pose, ahead) {
  const y0 = top(pose, ahead);
  let sum = 0;
  let count = 0;
  for (let y = y0; y < y0 + 6; y++) for (let x = ahead; x < pose.width; x++) if (solid(pose, x, y)) { sum += x; count++; }
  return [Math.round(sum / count), y0 + 2];
}

/**
 * The highest row from which one column of clear air runs down to the ground between his two legs,
 * and that column: the game swings each leg about this row to make him step.
 */
function legSplit(pose) {
  let lo = 0;
  let hi = pose.width;
  let row = FEET;
  for (let y = FEET - 1; y > 0; y--) {
    // The gap between the legs on this row: the widest clear run with paint on both sides, inside the gap so far.
    let best = null;
    let start = -1;
    let seen = false;
    for (let x = 0; x < pose.width; x++) {
      const paint = solid(pose, x, y);
      if (paint) {
        if (seen && start >= 0) {
          const from = Math.max(start, lo), to = Math.min(x, hi);
          if (to - from > 0 && (!best || to - from > best[1] - best[0])) best = [from, to];
        }
        seen = true;
        start = -1;
      } else if (start < 0) start = x;
    }
    if (!best || best[1] - best[0] < 6) break;
    [lo, hi] = best;
    row = y;
  }
  if (row > FEET - 40) throw new Error('the legs of the lifting pose are not apart: no clear column between them');
  return [Math.round((lo + hi) / 2), row + 2];
}

// ───────────────────────────── Colour ─────────────────────────────

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const labF = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const labInverse = (t) => (t > 0.206893 ? t ** 3 : (t - 16 / 116) / 7.787);

function toLab(r, g, b) {
  const [lr, lg, lb] = [toLinear(r / 255), toLinear(g / 255), toLinear(b / 255)];
  const x = labF((0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.9505);
  const y = labF(0.2126 * lr + 0.7152 * lg + 0.0722 * lb);
  const z = labF((0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function fromLab(l, a, b) {
  const fy = (l + 16) / 116;
  const x = labInverse(fy + a / 500) * 0.9505;
  const y = labInverse(fy);
  const z = labInverse(fy - b / 200) * 1.089;
  return [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.204 * y + 1.057 * z]
    .map((v) => Math.round(255 * Math.max(0, Math.min(1, fromLinear(v)))));
}

// What he is made of, as rough colours: every pixel is counted with the nearest one.
const CLOTHS = [[214, 194, 170], [70, 60, 62], [100, 70, 56], [180, 135, 106], [106, 54, 51], [140, 132, 128]].map((c) => toLab(...c));
const SPREAD = 9;

const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/** Mean colour of each cloth over the opaque paint of some poses. */
function palette(poses) {
  const sums = CLOTHS.map(() => [0, 0, 0, 0]);
  for (const pose of poses) {
    for (let i = 0; i < pose.data.length; i += 4) {
      if (pose.data[i + 3] < 255) continue;
      const lab = toLab(pose.data[i], pose.data[i + 1], pose.data[i + 2]);
      let nearest = 0;
      for (let k = 1; k < CLOTHS.length; k++) if (distance(lab, CLOTHS[k]) < distance(lab, CLOTHS[nearest])) nearest = k;
      for (let c = 0; c < 3; c++) sums[nearest][c] += lab[c];
      sums[nearest][3]++;
    }
  }
  return sums.map(([l, a, b, n]) => [l / n, a / n, b / n]);
}

/** Repaints `poses` so that each cloth takes its mean colour in `like`; between two cloths the corrections blend. */
function matchTones(poses, like) {
  const from = palette(poses);
  const shifts = palette(like).map((to, k) => [0, 1, 2].map((c) => to[c] - from[k][c]));
  for (const pose of poses) {
    for (let i = 0; i < pose.data.length; i += 4) {
      if (!pose.data[i + 3]) continue;
      const lab = toLab(pose.data[i], pose.data[i + 1], pose.data[i + 2]);
      const nearness = from.map((mean) => distance(lab, mean));
      const closest = Math.min(...nearness);
      const weights = nearness.map((d) => Math.exp(-(d - closest) / SPREAD));
      const total = weights.reduce((sum, w) => sum + w, 0);
      const [r, g, b] = fromLab(...lab.map((v, c) => v + shifts.reduce((sum, shift, k) => sum + shift[c] * weights[k], 0) / total));
      pose.data[i] = r; pose.data[i + 1] = g; pose.data[i + 2] = b;
    }
  }
}

// ───────────────────────────── His trousers ─────────────────────────────

// With the cook's jacket the trousers came back purple on one sheet, pale and hard-hatched on the other. Both are
// held to what they were in the cels of the long coat: mean and spread of each Lab channel over the cloth of the
// walk, measured once on the sheet that shipped then.
const TROUSERS = { mean: [21.8, 2.5, -3.5], spread: [7.1, 1.5, 2.9] };

// Telling their cloth from the rest of him. Lengths are sheet pixels, colours Lab.
const PALE = 45; // Paint this light is jacket or skin when it holds a solid patch: the lit hatching of the trousers is thin.
const RUDDY = 9; // Pale paint this red (a*) is skin.
const SHADE = 0.33; // Every cloth yellows as it catches the light, by this much b* per L*: taken out before judging warmth.
const WARM = 2; // Warmer than this is leather, skin or wool,
const DULL = 0; // and from here on, when it touches the jacket, one of its folds in shadow.
const SPECK = 2; // The widest speck, or gap, that is not a thing of its own.
const SEAM = 4; // Half the width under which paint is a line running off the trousers, not their cloth.
const PIECE = 0.02; // A piece of the jacket is at least this share of its largest piece,
const PART = 0.1; // a boot, a hand or a leg this share of the largest.

/** A mask with its set cells grown by `reach` pixels in every direction, or worn back by as much when it is negative. */
function grown(mask, width, height, reach) {
  const set = reach > 0 ? 1 : 0;
  let from = mask;
  // Along the rows, then along the columns.
  for (const [step, length, lines] of [[1, width, height], [width, height, width]]) {
    const to = Uint8Array.from(from);
    for (let line = 0; line < lines; line++) {
      const start = step === 1 ? line * width : line;
      for (let i = 0; i < length; i++) {
        if (from[start + i * step] !== set) continue;
        for (let j = Math.max(0, i - Math.abs(reach)); j <= Math.min(length - 1, i + Math.abs(reach)); j++) to[start + j * step] = set;
      }
    }
    from = to;
  }
  return from;
}

/**
 * The cloth of his trousers in one pose, as a mask: the paint below the hem of the jacket that is neither jacket,
 * leather nor skin, without the thin dark lines that run off it along a boot or an arm.
 */
function trousers(pose) {
  const { width, height } = pose;
  const [painted, light, pale, warm, dull] = Array.from({ length: 5 }, () => new Uint8Array(width * height));
  for (let p = 0; p < painted.length; p++) {
    if (!pose.data[p * 4 + 3]) continue;
    const [l, a, b] = toLab(pose.data[p * 4], pose.data[p * 4 + 1], pose.data[p * 4 + 2]);
    const warmth = b - SHADE * (l - 20);
    painted[p] = 1;
    light[p] = l >= PALE ? 1 : 0;
    pale[p] = l >= PALE && a < RUDDY ? 1 : 0;
    warm[p] = warmth > WARM ? 1 : 0;
    dull[p] = warmth > DULL ? 1 : 0;
  }
  const open = (mask, reach) => grown(grown(mask, width, height, -reach), width, height, reach);
  const close = (mask, reach) => grown(grown(mask, width, height, reach), width, height, -reach);
  const drawn = (list) => { const mask = new Uint8Array(painted.length); for (const group of list) for (const p of group) mask[p] = 1; return mask; };
  /** The groups of a mask that are at least `share` of its largest, drawn back as a mask. */
  const pieces = (mask, share) => { const all = groups(mask, width, height); return drawn(all.filter((group) => group.length >= all[0].length * share)); };

  const jacket = pieces(open(pale, SPECK), PIECE);
  const lit = grown(pieces(open(light, SPECK), PIECE), width, height, SPECK);
  const hide = pieces(close(open(warm, 1), SPECK), PART);
  const beside = grown(jacket, width, height, SPECK);
  const folds = drawn(groups(close(open(dull, 1), SPECK), width, height).filter((group) => group.some((p) => beside[p])));
  const free = new Uint8Array(painted.length);
  for (let x = 0; x < width; x++) {
    // The jacket hangs over the trousers: nothing of them shows above its lowest cloth in a column.
    let hem = height - 1;
    while (hem >= 0 && !jacket[hem * width + x]) hem--;
    for (let y = hem + 1; y < height; y++) {
      const p = y * width + x;
      free[p] = painted[p] && !hide[p] && !folds[p] && !(light[p] && lit[p]) ? 1 : 0;
    }
  }
  const legs = grown(pieces(grown(free, width, height, -SEAM), PART), width, height, SEAM);
  const cloth = free.map((is, p) => is && legs[p]);
  if (cloth.reduce((sum, is) => sum + is, 0) < painted.length * 0.08) throw new Error(`${pose.name}: no trousers found below the jacket`);
  return cloth;
}

/** Paint or a mask of a pose at the size the bake gives it in its cel. */
const inCel = (pose, data, channels) => sharp(data, { raw: { width: pose.width, height: pose.height, channels } })
  .resize(Math.round(pose.width * pose.scale), Math.round(pose.height * pose.scale), { kernel: 'lanczos3', fit: 'fill' });

/** Mean and spread of each Lab channel over the trousers of some poses, as their cels show them. */
async function trouserTone(poses) {
  const sums = [0, 0, 0];
  const squares = [0, 0, 0];
  let total = 0;
  for (const pose of poses) {
    const paint = await inCel(pose, pose.data, 4).raw().toBuffer();
    for (let p = 0; p < pose.clothInCel.length; p++) {
      if (!pose.clothInCel[p] || paint[p * 4 + 3] < 255) continue;
      const lab = toLab(paint[p * 4], paint[p * 4 + 1], paint[p * 4 + 2]);
      const share = pose.clothInCel[p] / 255;
      total += share;
      for (let c = 0; c < 3; c++) { sums[c] += share * lab[c]; squares[c] += share * lab[c] ** 2; }
    }
  }
  const mean = sums.map((sum) => sum / total);
  return { mean, spread: squares.map((sum, c) => Math.sqrt(sum / total - mean[c] ** 2)) };
}

/** Repaints the trousers of a sheet to the tone of `TROUSERS`, and returns their tone before and after. */
async function holdTrousers(poses) {
  for (const pose of poses) {
    pose.cloth = trousers(pose);
    pose.clothInCel = await inCel(pose, Buffer.from(pose.cloth.map((is) => is * 255)), 1).toColourspace('b-w').raw().toBuffer();
    pose.asPainted = new Float32Array(pose.cloth.length * 3);
    for (let p = 0; p < pose.cloth.length; p++) if (pose.cloth[p]) pose.asPainted.set(toLab(pose.data[p * 4], pose.data[p * 4 + 1], pose.data[p * 4 + 2]), p * 3);
  }
  const before = await trouserTone(poses);
  // One line per channel, always drawn from the paint as it came, so that shading and hatching keep their place.
  // The cels are smaller than the sheet and average the hatching: a second and a third pass aim the line again.
  let gain = [1, 1, 1];
  let lift = [0, 0, 0];
  let tone = before;
  for (let pass = 0; pass < 3; pass++) {
    const stretch = TROUSERS.spread.map((spread, c) => spread / tone.spread[c]);
    lift = lift.map((v, c) => TROUSERS.mean[c] + (v - tone.mean[c]) * stretch[c]);
    gain = gain.map((v, c) => v * stretch[c]);
    for (const pose of poses) {
      for (let p = 0; p < pose.cloth.length; p++) {
        if (!pose.cloth[p]) continue;
        const [r, g, b] = fromLab(...[0, 1, 2].map((c) => pose.asPainted[p * 3 + c] * gain[c] + lift[c]));
        pose.data[p * 4] = r; pose.data[p * 4 + 1] = g; pose.data[p * 4 + 2] = b;
      }
    }
    tone = await trouserTone(poses);
  }
  return { before, after: tone };
}

// ───────────────────────────── Baking ─────────────────────────────

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const sheets = [];
for (const sheet of SHEETS) {
  const img = await keyed(join(ROOT, 'art/raw', `${sheet.raw}.png`));
  const xs = [0, ...Array.from({ length: sheet.cols - 1 }, (_, c) => cut(img, 'x', Math.round(img.width * (c + 1) / sheet.cols))), img.width];
  const ys = [0, ...Array.from({ length: sheet.rows - 1 }, (_, r) => cut(img, 'y', Math.round(img.height * (r + 1) / sheet.rows))), img.height];
  const poses = sheet.poses.map((pose, i) => ({ ...pose, ...figure(img, xs[i % sheet.cols], ys[Math.floor(i / sheet.cols)], xs[i % sheet.cols + 1], ys[Math.floor(i / sheet.cols) + 1]) }));
  sheets.push({ ...sheet, poses });
}
const [walk, gestures] = sheets;
// Measured on the paint as it came: the tone match below moves the darkest reds.
for (const pose of sheets.flatMap((sheet) => sheet.poses)) pose.bonnet = bonnet(pose);
// Soft borders between cloths leave a little of the difference: a second and a third pass take it out.
for (let pass = 0; pass < 3; pass++) matchTones(gestures.poses, walk.poses);
const walking = walk.poses.filter((pose) => pose.moving);
for (const pose of walking) pose.scale = STAND / pose.height;
const band = Math.round(mean(walking.map((pose) => pose.height)) * 0.04);
/** His size in poses painted together: the bonnet and the planted boot, taken at their middle value. */
const size = (poses) => Math.sqrt(
  median(poses.map((pose) => pose.bonnet.size * (pose.scale ?? 1))) * median(poses.filter((pose) => pose.flat).map((pose) => plantedBoot(pose, band) * (pose.scale ?? 1))),
);
const walkSize = size(walking);
for (const sheet of sheets) {
  const others = sheet.poses.filter((pose) => !walking.includes(pose));
  const factor = walkSize / size(others);
  for (const pose of others) pose.scale = factor;
}
const cloths = [];
for (const sheet of sheets) cloths.push({ id: sheet.id, ...await holdTrousers(sheet.poses) });
// How far ahead of the middle of his stride he carries his head, in cel pixels.
const lead = mean(walking.filter((pose) => pose.stride).map((pose) => (pose.bonnet.x - groundMiddle(pose, Math.round(band * 1.5))) * pose.scale));

const clear = { r: 0, g: 0, b: 0, alpha: 0 };
const report = [];
for (const sheet of sheets) {
  const cels = [];
  for (const [i, pose] of sheet.poses.entries()) {
    const column = pose.moving ? pose.bonnet.x - lead / pose.scale : groundMiddle(pose, Math.round(band * 1.5));
    const width = Math.round(pose.width * pose.scale);
    const height = Math.round(pose.height * pose.scale);
    const left = Math.round(ANCHOR - column * pose.scale);
    if (left < 0 || left + width > CEL || height > FEET) throw new Error(`${sheet.id} ${pose.name} does not fit its ${CEL}-pixel cel around the anchor`);
    const input = await inCel(pose, pose.data, 4).png().toBuffer();
    const baked = await sharp({ create: { width: CEL, height: CEL, channels: 4, background: clear } })
      .composite([{ input, left, top: FEET - height }]).raw().toBuffer();
    pose.baked = { data: baked, width: CEL, height: CEL };
    cels.push({ input: await sharp(baked, { raw: { width: CEL, height: CEL, channels: 4 } }).png().toBuffer(), left: (i % sheet.cols) * CEL, top: Math.floor(i / sheet.cols) * CEL });
    report.push(`${sheet.id.padEnd(8)} ${pose.name.padEnd(11)} x${pose.scale.toFixed(4)}  top ${String(top(pose.baked)).padStart(3)}  bonnet ${(pose.bonnet.size * pose.scale).toFixed(1)} at ${(bonnet(pose.baked).x - ANCHOR).toFixed(1).padStart(5)}`
      + `  boot ${pose.flat ? (plantedBoot(pose, band) * pose.scale).toFixed(1) : '   -'}  ground middle ${(groundMiddle(pose.baked, 14, FEET) - ANCHOR).toFixed(1).padStart(5)}`);
  }
  await sharp({ create: { width: sheet.cols * CEL, height: sheet.rows * CEL, channels: 4, background: clear } })
    .composite(cels).webp({ quality: 90, alphaQuality: 95, effort: 5 }).toFile(join(ROOT, sheet.out));
}

const lift = gestures.poses[2].baked;
registration.walk = { tops: walk.poses.map((pose) => top(pose.baked)) };
registration.gestures = { tops: gestures.poses.map((pose) => top(pose.baked)), palm: palm(lift, bonnet(lift).right + 6), split: legSplit(lift) };
writeFileSync(DATA, `${JSON.stringify(registration, null, 2)}\n`);

console.log(report.join('\n'));
const toneText = (tone) => `Lab ${tone.mean.map((v) => v.toFixed(1)).join(' ')} ± ${tone.spread.map((v) => v.toFixed(1)).join(' ')}`;
for (const cloth of cloths) console.log(`${cloth.id.padEnd(8)} trousers    ${toneText(cloth.before)}  →  ${toneText(cloth.after)}`);
console.log(`head lead ${lead.toFixed(1)} px, palm ${registration.gestures.palm}, leg split ${registration.gestures.split}`);
console.log(`✓ ${SHEETS.map((sheet) => sheet.out).join(', ')} and src/render/neighbour-cels.json`);
