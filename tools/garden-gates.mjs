#!/usr/bin/env node
// What opens on the garden cameras of night 3: the two wickets and the neighbour's own door, and what is behind them.
//
//   node tools/garden-gates.mjs   # src/render/garden-gates.webp
//
// Nothing is painted here. Each leaf is cut out of the camera's own painting (src/render/garden-cameras.webp) along its
// ink, the wickets picket by picket so that the garden and the man show between them. What the leaf hid is made of the
// same paintings: the wall and the grass under the apple tree for the wickets, and for his door a dark hall, which is
// the coats, the boots and the tiles of art/raw/epic-kitchen-night-empty.png with the light out.
//
// The sheet holds one row of cells: leaf and opening of the first camera, then of the second, then of the third.
// src/render/garden-gates.ts lays them back on the camera at the same pixels, and turns the leaf on its hinge.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** A cell of the sheet, in pixels of the camera's painting. Keep in step with CELL and GATES in src/render/garden-gates.ts. */
const CELL = { w: 88, h: 190 };
const ROWS = 394;

const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const mix = (a, b, t) => a.map((v, c) => v + (b[c] - v) * t);

async function painting(path) {
  const { data, info } = await sharp(join(ROOT, path)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const texel = (x, y, c) => data[(clamp(y, 0, info.height - 1) * info.width + clamp(x, 0, info.width - 1)) * 3 + c];
  /** The mean of a box of `size` pixels: what is shrunk keeps its brushwork without sparkling. */
  return (x, y, size = 1) => {
    const n = Math.max(1, Math.ceil(size)), sum = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const u = x + ((i + .5) / n - .5) * size, v = y + ((j + .5) / n - .5) * size;
      const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b;
      for (let c = 0; c < 3; c++) sum[c] += (texel(a, b, c) * (1 - s) + texel(a + 1, b, c) * s) * (1 - t) + (texel(a, b + 1, c) * (1 - s) + texel(a + 1, b + 1, c) * s) * t;
    }
    return sum.map(v => v / n / n);
  };
}

/** Polygons as a soft mask over one cell, feathered by `soft` pixels. */
async function mask(polygons, at, soft = 0) {
  const paths = polygons.map(points => `<path d="M${points.map(([x, y]) => `${x - at.x} ${y - at.y}`).join('L')}Z"/>`).join('');
  let picture = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${CELL.w}" height="${CELL.h}"><rect width="100%" height="100%"/><g fill="#fff">${paths}</g></svg>`)).greyscale();
  if (soft) picture = picture.blur(soft);
  const { data, info } = await picture.raw().toBuffer({ resolveWithObject: true });
  return (x, y) => data[(y * info.width + x) * info.channels] / 255;
}

const [camera, kitchen] = await Promise.all([painting('src/render/garden-cameras.webp'), painting('art/raw/epic-kitchen-night-empty.png')]);

// Every point below is a pixel of one camera's painting, 1080 by 394, read along the ink lines.
const GATES = [
  {
    cell: { x: 950, y: 186 },
    leaf: [
      [[960.1, 207.3], [966.8, 205.6], [968.9, 203.7], [970.6, 204.2], [970.8, 206.2], [968.2, 208.4], [967.6, 214], [967.6, 294.6], [966.4, 295.4], [960.9, 295.4], [960.2, 294.4]],
      [[967, 208.8], [996, 208], [1022.4, 207], [1024, 209], [1024, 212.6], [1022.6, 215.2], [1000, 215.6], [967, 216.6]],
      [[967, 279.6], [1021.8, 279.6], [1021.8, 287.6], [967, 287.8]],
      [[967.5, 216], [973.6, 216.4], [1017, 274.2], [1016.2, 280], [1012.6, 280], [967.5, 222]],
      [[973, 203], [978.6, 199.9], [979.9, 200.4], [980, 230], [980.1, 280], [980.6, 295], [975.2, 295], [974, 280], [973.6, 230]],
      [[982.8, 199.3], [990, 195.8], [991.2, 196.3], [991, 208], [989.6, 218], [989.4, 245], [989.9, 280], [990.4, 295], [984.6, 295], [983.8, 280], [983.4, 245], [982.8, 218]],
      [[993.6, 196.2], [1000, 193], [1002, 192.8], [1001.6, 208], [998.6, 217], [998.3, 232], [999, 248], [1000.8, 262], [1001, 280], [999.8, 295], [995, 295], [995, 280], [994.4, 262], [992, 245], [991.7, 217], [993.8, 208]],
      [[1004.2, 192.5], [1010.6, 190.5], [1012, 191.2], [1012, 207.5], [1008, 216], [1008, 250], [1007.6, 262], [1001.6, 250], [1001, 240], [1001.6, 216], [1004.6, 207.5]],
      [[1005, 287], [1011.4, 287], [1011.4, 295], [1005, 295]],
      [[1009.8, 215], [1014.3, 215], [1014.3, 266], [1009.8, 266]],
      [[1015.5, 190.9], [1021, 189.2], [1022.2, 189.6], [1022.2, 207], [1022, 216], [1021.6, 287], [1022, 295.4], [1016, 295.4], [1016.2, 287], [1016, 216], [1015.6, 207]],
    ],
    opening: [[958.6, 209], [968, 203.6], [979.5, 199.6], [991, 195.4], [1003, 192], [1013, 190], [1023.6, 188.8], [1024.4, 296.6], [958.8, 296.2]],
    /** The foot of the wall under the apple tree, its grass and the end of the hedge, brought across at their own height. */
    behind: (x, y) => camera(x - 618, y).map(v => v * .8),
  },
  {
    cell: { x: 950, y: 160 },
    leaf: [
      [[960, 188.6], [967, 186.6], [968.2, 187.6], [968.2, 283.5], [967, 284], [960.8, 284], [960.2, 282.5]],
      [[968.6, 185.2], [971.8, 185], [971.8, 191], [968.9, 191]],
      [[968.8, 190.6], [1000, 189.4], [1026, 188.4], [1031, 187.6], [1033.4, 188], [1035.6, 191], [1036, 193.6], [1034, 196.4], [1010, 197.2], [968.8, 199]],
      [[968.8, 266.2], [1026, 266.2], [1033.8, 265.8], [1033.8, 274.2], [968.8, 274.6]],
      [[969, 198.4], [976.5, 199], [1000, 226.2], [1034, 264.4], [1034, 267], [1024.3, 266.8], [969, 204.8]],
      [[975.4, 184.6], [982.6, 180.8], [984, 181.4], [984, 216], [984.2, 266], [984, 284], [975.6, 284], [975.4, 266], [975.2, 216], [975.4, 190]],
      [[987.4, 180], [995.8, 175.9], [997.2, 176.4], [997.2, 223], [997.3, 266], [997, 284], [987.8, 284], [987.8, 266], [987.4, 223]],
      [[1000.4, 175.8], [1008.6, 173], [1009.8, 173.6], [1009.8, 189], [1009.6, 266], [1009.2, 284], [1000.6, 284], [1001, 266], [1000.8, 239], [1000.6, 189]],
      [[1013, 172.9], [1021.4, 170.8], [1022.4, 171.6], [1022.4, 189], [1021.4, 198], [1021.2, 251], [1021, 266], [1022, 284], [1013.6, 284], [1013.2, 266], [1012.6, 246], [1012.8, 198], [1013, 189]],
      [[1026.9, 170.2], [1032.6, 168.9], [1034, 169.4], [1034, 189], [1033.6, 198], [1033.6, 274], [1033.4, 284.2], [1026.4, 284.2], [1026.6, 274], [1026.6, 198], [1026.9, 189]],
    ],
    opening: [[958.8, 190], [968, 185.6], [984, 180.6], [997.4, 175.6], [1010, 172.6], [1023, 170.4], [1035.4, 168.4], [1036, 284.8], [958.8, 284.8]],
    /** Its own wall, brought down behind the wicket, then the same grass seen the other way round. */
    behind: (x, y) => {
      const wall = camera(x - 286, ROWS + y - 28), grass = camera(1372 - x, y);
      const foot = 219 + 2.2 * Math.sin(x * .41) + 1.6 * Math.sin(x * 1.13);
      return mix(wall, grass, clamp((y - foot) / 3)).map(v => v * .8);
    },
  },
  {
    cell: { x: 984, y: 88 },
    leaf: [[[994.6, 98.6], [1053.6, 95.6], [1053.8, 274.8], [994.6, 271.4]]],
    opening: [[994.4, 98.4], [1053.8, 95.4], [1054, 274.8], [994.4, 271.4]],
    /** Behind his door the light is out: hat and coats, a basket, boots and the tiles, turned about to hang from the left. */
    behind: (x, y) => {
      const scale = 3.3, along = 1532 - (x - 994) * scale;
      // That kitchen has its own door on the other side, with company behind the glass: its frame goes on instead.
      const colour = kitchen(Math.max(along, 2736 - along), 789 - (274 - y) * scale, scale);
      const grey = .3 * colour[0] + .59 * colour[1] + .11 * colour[2];
      // What is left of the lantern comes in over the sill, and only as far as the tiles.
      const sill = clamp((y - 246) / 28) ** 1.5 * .3;
      return colour.map((v, c) => (grey + (v - grey) * .75) * ([.27, .28, .33][c] + sill * [1.1, .9, .6][c]));
    },
  },
];

const width = CELL.w * 2 * GATES.length;
const sheet = Buffer.alloc(width * CELL.h * 4);
const put = (x, y, colour, alpha) => {
  const to = (y * width + x) * 4;
  for (let c = 0; c < 3; c++) sheet[to + c] = Math.round(clamp(colour[c], 0, 255));
  sheet[to + 3] = Math.round(clamp(alpha) * 255);
};
for (const [n, gate] of GATES.entries()) {
  const { cell } = gate;
  const [leaf, opening] = await Promise.all([mask(gate.leaf, cell), mask([gate.opening], cell, .9)]);
  for (let y = 0; y < CELL.h; y++) for (let x = 0; x < CELL.w; x++) {
    const at = [cell.x + x, cell.y + y];
    put(n * 2 * CELL.w + x, y, camera(at[0], n * ROWS + at[1]), leaf(x, y));
    put((n * 2 + 1) * CELL.w + x, y, gate.behind(...at), opening(x, y));
  }
}
const { size } = await sharp(sheet, { raw: { width, height: CELL.h, channels: 4 } })
  .webp({ quality: 90, alphaQuality: 100, effort: 6 }).toFile(join(ROOT, 'src', 'render', 'garden-gates.webp'));
console.log(`garden-gates: ${width}x${CELL.h}, ${(size / 1024).toFixed(1)} kB`);
