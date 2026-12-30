#!/usr/bin/env node
// The two leaves of the shutter Hugo pulls to on night 3, as they are seen from his study.
//
//   node tools/window-shutter.mjs   # src/render/window-shutter.webp
//
// Nothing is painted here: the boards are those of the shed's back wall (art/raw/plate_shed_wall.png), which already
// has daylight between them, and what holds them together (two battens and a brace, as on the shed's door in
// art/raw/shed_fg.png) is cut from the planks of art/raw/stack-planks.png. The two leaves lie side by side, flat and
// evenly lit: src/render/garden-scenery.ts stands them in the window, in its perspective and in the light of the lamp.
//
// Where the wall lets the day in between two boards the leaf is left open, so that the garden shows through it.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HEIGHT = 688;
/** The leaves in the sheet. Keep in step with LEAVES in src/render/garden-scenery.ts. */
const LEAVES = [{ left: 0, width: 640 }, { left: 640, width: 548 }];
const INK = [24, 16, 11];

const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const mix = (a, b, t) => a.map((v, c) => v + (b[c] - v) * t);
const light = ([r, g, b]) => .3 * r + .59 * g + .11 * b;

async function painting(name) {
  const { data, info } = await sharp(join(ROOT, 'art', 'raw', `${name}.png`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const texel = (x, y, c) => data[(clamp(y, 0, info.height - 1) * info.width + clamp(x, 0, info.width - 1)) * 3 + c];
  const at = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    return [0, 1, 2].map(c => (texel(i, j, c) * (1 - u) + texel(i + 1, j, c) * u) * (1 - v) + (texel(i, j + 1, c) * (1 - u) + texel(i + 1, j + 1, c) * u) * v);
  };
  /** The mean of a small box: what is shrunk keeps its brushwork without sparkling. */
  return (x, y, size = 1) => {
    if (size <= 1) return at(x, y);
    const n = Math.ceil(size), sum = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) at(x + ((i + .5) / n - .5) * size, y + ((j + .5) / n - .5) * size).forEach((v, c) => { sum[c] += v; });
    return sum.map(v => v / n / n);
  };
}
const [wall, planks] = await Promise.all([painting('plate_shed_wall'), painting('stack-planks')]);

// The boards of the wall, by the seams they lie between, and the height each leaf takes them from.
const BOARDS = [
  { from: 118, boards: [[300, 393], [393, 473], [473, 565], [565, 664], [664, 752], [752, 857]] },
  { from: 204, boards: [[857, 968], [968, 1104], [1104, 1208], [46, 137], [137, 213]] },
];
// The battens and the brace: which plank, from where along it, which way it runs, and where it lies on the leaf
// (the middle of its two ends). The hinges are on the outer side: the brace climbs from there to the edge that shuts.
const PLANKS = [[2, 156], [163, 309], [316, 449], [457, 587], [594, 718], [724, 850]];
const TIMBER = [
  [
    { plank: 3, start: 560, ends: [[70, 545], [560, 232]], thick: 58 },
    { plank: 4, start: 30, ends: [[0, 196], [606, 196]], thick: 72 },
    { plank: 1, start: 40, ends: [[0, 566], [606, 566]], thick: 72 },
  ],
  [
    { plank: 5, start: 700, ends: [[80, 232], [600, 564]], thick: 58 },
    { plank: 0, start: 760, ends: [[34, 196], [660, 196]], thick: 72 },
    { plank: 2, start: 640, ends: [[34, 566], [660, 566]], thick: 72 },
  ],
];
/** How the planks are taken down to the boards' own greys: they were painted in full sun. */
const aged = colour => { const grey = light(colour); return colour.map((v, c) => (grey + (v - grey) * .66) * [.86, .84, .86][c]); };

/** The point (x, y) in a timber's own axes: along it from its first end, across it from its middle, and how far outside its edge. */
function inTimber({ ends: [a, b], thick }, x, y) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  const along = (x - a[0]) * ux + (y - a[1]) * uy, across = (y - a[1]) * ux - (x - a[0]) * uy;
  // Sawn and worn: the edges are not drawn with a ruler.
  const worn = .5 * Math.sin(along * .023 + thick) + .45 * Math.sin(along * .071 + 2) + .3 * Math.sin(along * .19);
  return { along, across, out: Math.max(-along, along - length, Math.abs(across) - thick / 2 + worn) };
}

const sheet = Buffer.alloc((LEAVES[1].left + LEAVES[1].width) * HEIGHT * 4);
const stride = LEAVES[1].left + LEAVES[1].width;
for (const [n, leaf] of LEAVES.entries()) {
  const { boards, from } = BOARDS[n], timbers = TIMBER[n];
  const scale = leaf.width / boards.reduce((sum, [a, b]) => sum + b - a, 0);
  const shuts = n === 0 ? leaf.width : 0;
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < leaf.width; x++) {
    let across = (x + .5) / scale, board = 0;
    while (board < boards.length - 1 && across > boards[board][1] - boards[board][0]) across -= boards[board][1] - boards[board][0], board++;
    const [a, b] = boards[board], sx = a + across, sy = from + (y + .5) / scale;
    let colour = wall(sx, sy), alpha = 1;
    // Between two boards: the dark of the seam, and an opening where the wall has the day in it.
    const seam = Math.min(across, b - a - across);
    if (seam < 5) {
      const day = clamp((light(colour) - 150) / 70);
      if (seam < 2.6) alpha = 1 - day * clamp((2.6 - seam) / 1.4);
      colour = mix(colour, INK, day * clamp((5 - seam) / 2.4));
    }
    for (const timber of timbers) {
      // The lamp is low and in front: a timber's shade falls on the boards just over it and past its end.
      const shade = inTimber(timber, x - 3, y + 8);
      colour = colour.map(v => v * (1 - .5 * clamp((7 - shade.out) / 13)));
      const { along, across: over, out } = inTimber(timber, x, y);
      if (out > 1.4) continue;
      const [top, foot] = PLANKS[timber.plank], ratio = (foot - top) / timber.thick;
      let wood = aged(planks(timber.start + along * ratio, (top + foot) / 2 + over * ratio, ratio));
      // Rounded edges: the upper one catches the light, the lower one leaves it.
      const edge = clamp((out + 7) / 6);
      wood = mix(wood, over < 0 ? [196, 166, 122] : [58, 40, 28], .42 * edge * edge);
      wood = mix(INK, wood, clamp((-out - .4) / 1.6));
      colour = mix(colour, wood, clamp(1.4 - out));
      alpha = Math.max(alpha, clamp(1.4 - out));
    }
    // The outline of the leaf itself: the edge that shuts, and its foot.
    colour = mix(INK, colour, clamp((Math.min(Math.abs(x + .5 - shuts), HEIGHT - y - .5) - .8) / 1.8));
    const to = (y * stride + leaf.left + x) * 4;
    for (let c = 0; c < 3; c++) sheet[to + c] = Math.round(clamp(colour[c], 0, 255));
    sheet[to + 3] = Math.round(alpha * 255);
  }
}
const { size } = await sharp(sheet, { raw: { width: stride, height: HEIGHT, channels: 4 } })
  .webp({ quality: 82, alphaQuality: 90, effort: 6 }).toFile(join(ROOT, 'src', 'render', 'window-shutter.webp'));
console.log(`window-shutter: ${stride}x${HEIGHT}, ${(size / 1024).toFixed(1)} kB`);
