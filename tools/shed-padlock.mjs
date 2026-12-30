#!/usr/bin/env node
// The padlock on the baker's post once it has given: hung by one leg of its shackle, the other out of its hole.
//
//   node tools/shed-padlock.mjs   # src/render/shed-padlock.webp
//
// The post is painted with the padlock shut (art/raw/plate_shed_post.png). Two pieces are cut from that painting and
// lie one above the other in the sheet: the place of the lock's body without it, to be laid over the plate, and the
// body alone, which the scene swings on the leg it still holds (drawOpenLock in src/scenes/shed.ts). Shut, the two
// together are the plate as it is painted, so nothing jumps as the key turns.
//
// What the body hid is made of what is round it: the painting turned over at the edge it is seen past, and the lower
// turn of the chain, taken one pair of links to the left. The free leg of the shackle is carried on by its own steel.
//
// Points are in pixels of the raw painting (1536 wide); the plate is 1280 wide.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLATE = 1280 / 1536;
/** The place of the body, on whole pixels of the plate: x 695, y 245, 160 × 140 there. Keep in step with LOCK in shed.ts. */
const PLACE = { left: 834, top: 294, width: 192, height: 168 };
/** The body's own picture, at the painting's size. */
const BODY = { left: 840, top: 300, width: 170, height: 152 };
const OUTLINE = [[848.4, 344.6], [860.6, 331.4], [972.4, 310.6], [975.8, 313.4], [1001.6, 408], [989.6, 421.6], [878.4, 444.6], [874.6, 440]];
const TOP = [OUTLINE[1], OUTLINE[2]], RIGHT = [OUTLINE[3], OUTLINE[4]], FOOT = [OUTLINE[5], OUTLINE[6]];
/** The two legs just above the body: the middle of each, the way it runs, how much of it is bare above that, and how far it is carried on. */
const HEEL = { at: [866.8, 323], along: [.34, .94], half: 12.2, bare: 12, reach: 20 }, TOE = { at: [949, 303], along: [.31, .95], half: 12.2, bare: 30, reach: 30 };
/** The line of ink round the body, and the shade right against it: all of it goes with the body. */
const RIM = 3.4;
const INK = [24, 13, 7], GAP = [27, 16, 9];

const { data, info } = await sharp(join(ROOT, 'art', 'raw', 'plate_shed_post.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const smooth = (t) => { const c = clamp(t); return c * c * (3 - 2 * c); };
const mix = (a, b, t) => a.map((v, c) => v + (b[c] - v) * t);
const texel = (x, y, c) => data[(clamp(y, 0, info.height - 1) * info.width + clamp(x, 0, info.width - 1)) * 3 + c];
function painting(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  return [0, 1, 2].map(c => (texel(i, j, c) * (1 - u) + texel(i + 1, j, c) * u) * (1 - v) + (texel(i, j + 1, c) * (1 - u) + texel(i + 1, j + 1, c) * u) * v);
}

/** How far a point is outside the body (negative inside). */
function outside(x, y) {
  let far = Infinity, inside = false;
  for (const [i, a] of OUTLINE.entries()) {
    const b = OUTLINE[(i + 1) % OUTLINE.length], dx = b[0] - a[0], dy = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy));
    far = Math.min(far, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    if ((a[1] > y) !== (b[1] > y) && x < (dx * (y - a[1])) / dy + a[0]) inside = !inside;
  }
  return inside ? -far : far;
}
/** How deep a point is behind one edge of the body, its ink included, and the point as far on the other side. */
function past([a, b], x, y) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / length, ny = (b[0] - a[0]) / length;
  const depth = (x - a[0]) * nx + (y - a[1]) * ny + RIM;
  return { depth, over: [x - 2 * depth * nx, y - 2 * depth * ny] };
}
/** The lower turn of the chain, from one pair of links to the left. It climbs to the right as it goes round the post, into its shade. */
function chain(x, y) {
  const climb = 8 - 20 * (x - 834) / 166, v = y - climb;
  const links = painting(x - 150, v).map(c => c * (.74 - .24 * clamp((x - 860) / 120)));
  return mix(GAP, links, smooth((v - 329) / 6));
}
/** A leg of the shackle carried on to where the body held it: its own steel turned over, and a rounded end. */
function leg({ at, along, half, bare, reach }, x, y) {
  const s = (x - at[0]) * along[0] + (y - at[1]) * along[1], t = (y - at[1]) * along[0] - (x - at[0]) * along[1];
  const corner = Math.max(0, s - (reach - 6)), side = half - Math.abs(t) - (6 - Math.sqrt(Math.max(0, 36 - corner * corner)));
  const edge = Math.min(side, reach - s);
  if (s < 0 || edge < -.8) return null;
  const back = bare - Math.abs(bare - s), steel = painting(at[0] - along[0] * back - along[1] * t, at[1] - along[1] * back + along[0] * t);
  // It takes over from the painted leg within three pixels: nothing shows where the body used to begin.
  return { colour: mix(INK, steel, smooth(edge / 2.2)), alpha: clamp(edge + .8) * clamp(s / 3) };
}

function render({ left, top, width, height }, at) {
  const pixels = Buffer.alloc(width * height * 4);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const [r, g, b, alpha] = at(left + i, top + j);
    pixels.set([r, g, b, alpha * 255].map(v => Math.round(clamp(v, 0, 255))), (j * width + i) * 4);
  }
  return sharp(pixels, { raw: { width, height, channels: 4 } });
}
const place = render(PLACE, (x, y) => {
  const covered = clamp((RIM + 2 - outside(x, y)) / 2), legs = [leg(HEEL, x, y), leg(TOE, x, y)].filter(Boolean);
  if (covered === 0) return legs.length ? [...legs[0].colour, legs[0].alpha] : [0, 0, 0, 0];
  const right = past(RIGHT, x, y), foot = past(FOOT, x, y), above = past(TOP, x, y);
  // Nearest the right edge and the foot, the painting goes on under the body as it is just past it.
  let colour = mix(painting(...right.over), painting(...foot.over), smooth(.5 + (right.depth - foot.depth) / 14));
  colour = mix(colour, chain(x, y), smooth((Math.min(right.depth, foot.depth) - 22) / 12));
  // It hung in front of the links: they keep some of its shade.
  colour = colour.map(c => c * (1 - .3 * smooth(Math.min(right.depth, foot.depth, above.depth) / 12)));
  for (const steel of legs) colour = mix(colour, steel.colour, steel.alpha);
  return [...colour, Math.max(covered, ...legs.map(steel => steel.alpha))];
});
const body = render(BODY, (x, y) => [...painting(x, y), clamp(.5 - outside(x, y))]);

const patch = { width: Math.round(PLACE.width * PLATE), height: Math.round(PLACE.height * PLATE) };
const sheet = { width: Math.max(patch.width, BODY.width), height: patch.height + BODY.height };
const { size } = await sharp({ create: { ...sheet, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite([
    { input: await place.resize(patch.width, patch.height, { kernel: 'lanczos3' }).png().toBuffer(), left: 0, top: 0 },
    { input: await body.png().toBuffer(), left: 0, top: patch.height },
  ])
  .webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(join(ROOT, 'src', 'render', 'shed-padlock.webp'));
console.log(`shed-padlock: ${sheet.width}x${sheet.height}, ${(size / 1024).toFixed(1)} kB`);
