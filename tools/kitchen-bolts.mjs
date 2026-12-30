#!/usr/bin/env node
// The front door seen from the kitchen, close enough to push its two bolts, and the brass of those bolts.
//
//   node tools/kitchen-bolts.mjs   # src/assets/bolts-{door,rail,bar,strap,keeper,keep}.webp
//
// Everything is cut from one painting, the lock as it is seen from the porch (src/assets/epic-stove-door.webp). The
// door is that painting turned over, so that the frame is on the right as it is from inside, and taken down to the
// greys of the kitchen's door. The brass comes from the lock: the plate of the bolt is the plate of the lock lying on
// its side, its bar the straight part of the lever, its knob the round end of it.
//
// Sizes are in pixels of the door's picture (860 wide); src/scenes/kitchen-bolts.css lays the pieces on it in percent
// of the same picture. The brass is baked at twice that size: the door stays soft on a large screen, the hardware
// that moves over it does not.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const asset = (name) => join(ROOT, 'src', 'assets', `${name}.webp`);
const PAINTING = asset('epic-stove-door');
const DOOR = { width: 860, height: 363 };
const SCALE = 2;
const INK = [22, 15, 10];

const { data, info } = await sharp(PAINTING).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const texel = (x, y, c) => data[(clamp(y, 0, info.height - 1) * info.width + clamp(x, 0, info.width - 1)) * 3 + c];
function sample(x, y, c) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  return (texel(i, j, c) * (1 - u) + texel(i + 1, j, c) * u) * (1 - v) + (texel(i, j + 1, c) * (1 - u) + texel(i + 1, j + 1, c) * u) * v;
}
/** The mean colour of a small box of the painting: what is shrunk keeps its brushwork without sparkling. */
function patch(x, y, w, h) {
  const nx = Math.max(1, Math.ceil(w)), ny = Math.max(1, Math.ceil(h));
  return [0, 1, 2].map(c => {
    let sum = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) sum += sample(x + ((i + .5) / nx - .5) * w, y + ((j + .5) / ny - .5) * h, c);
    return sum / nx / ny;
  });
}
/** The porch lamp is a strong one. Indoors the same brass is duller. */
function indoors([r, g, b], light) {
  const grey = .3 * r + .59 * g + .11 * b, keep = .72;
  return [(grey + (r - grey) * keep) * light * 1.02, (grey + (g - grey) * keep) * light, (grey + (b - grey) * keep) * light * .98];
}

class Piece {
  constructor(width, height) {
    this.width = width * SCALE;
    this.height = height * SCALE;
    this.pixels = new Float32Array(this.width * this.height * 4);
  }

  /** Fills a shape with paint, inside a thin outline of ink. `edge` is a signed distance in pixels, negative inside. */
  paint(edge, colour) {
    for (let j = 0; j < this.height; j++) for (let i = 0; i < this.width; i++) {
      const x = i + .5, y = j + .5, d = edge(x, y);
      if (d > 1.6) continue;
      this.lay(i, j, INK, clamp(1.6 - d));
      if (d < 0) this.lay(i, j, colour(x, y), clamp(-d / 1.1));
    }
  }

  lay(i, j, colour, alpha) {
    const at = (j * this.width + i) * 4, below = this.pixels[at + 3] * (1 - alpha), total = alpha + below;
    if (!total) return;
    for (let c = 0; c < 3; c++) this.pixels[at + c] = (colour[c] * alpha + this.pixels[at + c] * below) / total;
    this.pixels[at + 3] = total;
  }

  async save(name) {
    const bytes = Buffer.from(this.pixels.map((v, i) => clamp(Math.round(i % 4 === 3 ? v * 255 : v), 0, 255)));
    const { size } = await sharp(bytes, { raw: { width: this.width, height: this.height, channels: 4 } })
      .webp({ quality: 88, alphaQuality: 95, effort: 6 }).toFile(asset(name));
    console.log(`${name}: ${this.width}x${this.height}, ${(size / 1024).toFixed(1)} kB`);
  }
}

const boxEdge = (x0, y0, w, h, round) => (x, y) => {
  const qx = Math.abs(x - x0 - w / 2) - w / 2 + round, qy = Math.abs(y - y0 - h / 2) - h / 2 + round;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round;
};
const ovalEdge = (cx, cy, rx, ry) => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);

// The two long sides of the lock's plate, clear of the keyhole between them: the lit one, then the one in the shade.
const LIT = [527, 580], SHADED = [625, 678], PLATE = [160, 362];
/** A plate lying on its side: `from` and `to` say which part of the painted one its length is taken from. */
function plate(piece, x0, y0, w, h, { round = 7, light = 1, from = 0, to = 1 } = {}) {
  piece.paint(boxEdge(x0, y0, w, h, round), (x, y) => {
    const v = clamp((y - y0) / h) * 2, along = PLATE[0] + (from + (x - x0) / w * (to - from)) * (PLATE[1] - PLATE[0]);
    const side = ([a, b], t) => patch(a + t * (b - a), along, 1.8, .8);
    // Where the two sides meet, each goes on into the other: turned back on itself, never into the keyhole.
    const shaded = clamp((v - .7) / .6), lit = side(LIT, v < 1 ? v : 2 - v), dark = side(SHADED, Math.abs(v - 1));
    return indoors(lit.map((c, i) => c + (dark[i] - c) * shaded), light);
  });
}
const screw = (piece, cx, cy, r) => piece.paint(ovalEdge(cx, cy, r, r), (x, y) =>
  indoors(patch(601.5 + (x - cx) * 17.5 / r, 384.5 + (y - cy) * 17.5 / r, 17.5 / r, 17.5 / r), .86));

// The outlines of the lever along its straight part. The bar follows them, so that they come out parallel.
const ABOVE = [[330, 49], [347, 49], [413, 52.6], [463, 56.6], [520, 60]], BELOW = [[330, 144.6], [347, 141.6], [413, 128.3], [463, 122.6], [520, 122.3]];
function outline(points, x) {
  const next = Math.max(1, points.findIndex(point => point[0] >= x)), [a, b] = [points[next - 1], points[next]];
  return a[1] + (b[1] - a[1]) * clamp((x - a[0]) / (b[0] - a[0]));
}
function bar(piece, x0, y0, w, h) {
  piece.paint(boxEdge(x0, y0, w, h, h * .32), (x, y) => {
    // Longer than what is painted: along it, then back.
    const run = clamp((x - x0) / w) * 2, at = 330 + (run < 1 ? run : 2 - run) * 190;
    const top = outline(ABOVE, at) + 2, deep = outline(BELOW, at) - 2 - top;
    return indoors(patch(at, top + clamp((y - y0) / h) * deep, 1, deep / h), 1.08);
  });
}
const knob = (piece, cx, cy, rx, ry) => piece.paint(ovalEdge(cx, cy, rx, ry), (x, y) =>
  indoors(patch(243 + (x - cx) / rx * 49, 102 + (y - cy) / ry * 50, 50 / rx, 50 / ry), 1));

const px = SCALE;
const rail = new Piece(316, 60);
plate(rail, 2 * px, 2 * px, 307 * px, 54 * px, { light: .74 });
for (const [x, y] of [[12, 13], [12, 47], [302, 13], [302, 47]]) screw(rail, x * px, y * px, 4.6 * px);
const shaft = new Piece(262, 60);
bar(shaft, 2 * px, 19 * px, 254 * px, 22 * px);
knob(shaft, 92 * px, 28 * px, 12 * px, 19 * px);
const strap = new Piece(34, 60);
plate(strap, 2 * px, 9 * px, 28 * px, 42 * px, { round: 6, from: .1, to: .3 });
const keeper = new Piece(92, 74);
plate(keeper, 2 * px, 2 * px, 87 * px, 70 * px, { light: .74, from: .2, to: .75 });
for (const [x, y] of [[13, 13], [13, 61], [79, 13], [79, 61]]) screw(keeper, x * px, y * px, 4.6 * px);
const keep = new Piece(54, 46);
plate(keep, 2 * px, 2 * px, 50 * px, 42 * px, { from: .45, to: .85 });
await Promise.all([rail.save('bolts-rail'), shaft.save('bolts-bar'), strap.save('bolts-strap'), keeper.save('bolts-keeper'), keep.save('bolts-keep')]);

// The lamp is over the stove, at the far end of the room: the light goes out towards the hinges and the floor.
const shade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${DOOR.width}" height="${DOOR.height}"><defs>
  <linearGradient id="hinges"><stop offset="0" stop-color="#0c0806" stop-opacity=".74"/><stop offset=".36" stop-color="#0c0806" stop-opacity=".26"/><stop offset=".6" stop-color="#0c0806" stop-opacity="0"/></linearGradient>
  <linearGradient id="floor" x2="0" y2="1"><stop offset="0" stop-color="#0c0806" stop-opacity=".2"/><stop offset=".3" stop-color="#0c0806" stop-opacity="0"/><stop offset=".64" stop-color="#0c0806" stop-opacity="0"/><stop offset="1" stop-color="#0c0806" stop-opacity=".66"/></linearGradient>
  </defs><rect width="100%" height="100%" fill="url(#hinges)"/><rect width="100%" height="100%" fill="url(#floor)"/></svg>`);
const turned = await sharp(PAINTING).extract({ left: 0, top: 164, ...DOOR }).flop()
  .modulate({ saturation: .5, brightness: .92 }).linear([1.06, 1, .9], [0, 0, 0]).toBuffer();
const { size } = await sharp(turned).composite([{ input: shade }]).webp({ quality: 84, effort: 6 }).toFile(asset('bolts-door'));
console.log(`bolts-door: ${DOOR.width}x${DOOR.height}, ${(size / 1024).toFixed(1)} kB`);
