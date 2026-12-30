#!/usr/bin/env node
// The wagon's glass in the convoy's films: its two wipers, what they lie on, and the corner of the windscreen.
//
//   node tools/escape-cabin.mjs   # src/assets/escape-cabin.webp
//
// Nothing is painted here. The wipers are cut out of the cabin's own painting (art/raw/plate_drive_cabin.png) along
// their ink. What they covered is made of the same painting, a few pixels away: the bonnet's edge carried on along its
// own line, the road and the leaves around it. The corner is that painting with nothing in its glass, in the roof's shade.
//
// The sheet holds the corner, then a row with the left wiper and the right one, then a row with what each lies on.
// src/render/escape-film.ts lays them back on the painting's own pixels, and turns each wiper on its spindle.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Pixels of the painting. Keep in step with CORNER, WIPER and WIPERS in src/render/escape-film.ts. */
const CORNER = { x: 692, y: 190, w: 980, h: 551 };
/** The rows begin a little under the corner: scaled, a picture takes in what touches it on the sheet. */
const CELL = { w: 500, h: 76, top: 560 };
const LEFT = { x: 410, y: 619 }, RIGHT = { x: 1032, y: 619 };

const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v));
const mix = (a, b, t) => a.map((v, c) => v + (b[c] - v) * t);
/** The height of a line drawn through points, at x. */
const along = points => x => {
  const next = points.findIndex(([at]) => at >= x), i = next < 0 ? points.length - 1 : Math.max(1, next), [a, b] = [points[i - 1], points[i]];
  return a[1] + (b[1] - a[1]) * clamp((x - a[0]) / (b[0] - a[0]));
};

const { data, info } = await sharp(join(ROOT, 'art/raw/plate_drive_cabin.png')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const texel = (x, y) => { const at = (clamp(y, 0, info.height - 1) * info.width + clamp(x, 0, info.width - 1)) * 3; return [data[at], data[at + 1], data[at + 2]]; };
const cabin = (x, y) => {
  const a = Math.floor(x), b = Math.floor(y);
  return mix(mix(texel(a, b), texel(a + 1, b), x - a), mix(texel(a, b + 1), texel(a + 1, b + 1), x - a), y - b);
};

/** Polygons, less their holes, as a mask over one rectangle: `grow` fattens it and `soft` feathers it, in pixels. */
async function mask(at, { w, h }, outline, holes = [], grow = 0, soft = 0) {
  const path = points => `M${points.map(([x, y]) => `${x - at.x} ${y - at.y}`).join('L')}Z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%"/>`
    + `<path d="${path(outline)}${grow ? '' : holes.map(path).join('')}" fill="#fff" fill-rule="evenodd" stroke="#fff" stroke-width="${grow * 2}" stroke-linejoin="round"/></svg>`;
  let picture = sharp(Buffer.from(svg)).greyscale();
  if (soft) picture = picture.blur(soft);
  const got = await picture.raw().toBuffer({ resolveWithObject: true });
  return (x, y) => got.data[(y * got.info.width + x) * got.info.channels] / 255;
}

// Every point below is a pixel of the painting, 1672 by 941, read along the ink lines.
const WIPERS = [
  {
    at: LEFT,
    outline: [
      [418.8, 686.7], [418.7, 681.7], [420.8, 675.8], [425, 672.8], [430.8, 671.2], [437.5, 671.2], [443.3, 669.5], [449.5, 668],
      [449.8, 665], [450.8, 663.3], [455, 661.7], [470, 657.5], [486.7, 654.2], [500, 652.3], [530, 647.4], [550, 643.6], [566.7, 641.5], [582.8, 640.3],
      [585, 642], [600, 639], [621.7, 634], [641.7, 629.8], [660, 626.5], [675, 625], [690.8, 625], [693.3, 624], [700, 623.6], [715, 623.6], [718.3, 625.6], [720, 630.6],
      [738.3, 629.8], [740, 631.1], [776.7, 631.5], [801.7, 632.1], [815.8, 632.6], [818, 634.3], [843.3, 636.5], [868.3, 639], [893.3, 641], [901.7, 642], [905.8, 644.6], [907.5, 649.2], [906.4, 653], [904.2, 655.2],
      [885, 655.2], [860, 655.7], [826.7, 656], [801.7, 656.5], [760, 657.7], [726.7, 658.5], [693.3, 659.7], [660, 660.9], [633.3, 663.1], [608.3, 665.4], [583.3, 667.6], [574.2, 667.6], [572, 664.2], [571, 658.3], [573.3, 655],
      [570, 655.4], [550, 662.1], [530, 667.6], [523.3, 669.8], [516.7, 670.1], [506.7, 672.9], [486.7, 680.1], [466.7, 686.8], [456.7, 689.6], [453, 690.8], [450, 689.2], [448.3, 691.6], [445.8, 691.2], [445, 688.4], [433.3, 689.2], [423.3, 688.8],
    ],
    holes: [
      [[588, 650.8], [600, 648], [616.7, 644.2], [633.3, 640.5], [650, 638], [666.7, 636], [683.3, 635.5], [691, 636.2], [695, 637.4], [683.3, 638.3], [666.7, 640], [646.7, 643.2], [636.7, 644.2], [633.6, 646.8], [616.7, 647.8], [596.7, 650.3], [589, 652]],
      [[740, 648], [746.7, 645.3], [760, 643.7], [775, 643.7], [776.7, 645.3], [773.3, 647.2], [760, 648]],
      [[793.3, 647.2], [803.3, 645.3], [805.8, 645.8], [805, 647.2]],
    ],
    edge: along([[410, 657.5], [433, 655], [466.7, 653], [498, 652.5], [908, 650.8], [960, 651.3]]),
    /** The road just above, which has the same shade on it, then the road further right at its own height. */
    beyond: (x, y) => mix(cabin(x + 16, y - 30), cabin(x + 180, y), clamp((x - 732) / 14)),
  },
  {
    at: RIGHT,
    outline: [
      [1040, 678.3], [1039.5, 671.7], [1040.8, 667.5], [1045, 664.5], [1050, 663], [1060, 663], [1068.3, 660.3], [1070.5, 658.7],
      [1073, 656.2], [1077.5, 654.6], [1095, 653.1], [1120, 649.8], [1145, 646.5], [1160, 644], [1186.7, 641.1], [1206.7, 639.5], [1217.5, 639.1], [1219.2, 640.3], [1236.7, 637.3], [1253.3, 634], [1270, 631.5], [1286.7, 628.5], [1303.3, 626.5], [1320, 625.2],
      [1336.7, 626], [1338.3, 625.1], [1350, 624.8], [1358.3, 626], [1362.5, 629], [1364.2, 632.3], [1380, 633.1], [1400, 634.3], [1421.7, 636.5], [1440, 638.1], [1448.3, 638.6], [1450.3, 640.1], [1471.7, 643.1], [1496.7, 646.8], [1513.3, 649.3], [1521.7, 651.5], [1525.2, 655], [1525.2, 658.3], [1522.8, 660], [1521.9, 663.5],
      [1510, 663.5], [1488.3, 662.4], [1463.3, 661.2], [1438.3, 660.2], [1396.7, 659.7], [1355, 659.9], [1313.3, 660.5], [1280, 661.4], [1253.3, 662.7], [1226.7, 664.9], [1210, 665.2], [1207, 662.5], [1205, 658.3], [1206.3, 654.7],
      [1200.8, 654.3], [1186.7, 658.8], [1173.3, 661.8], [1166.7, 663.1], [1158.3, 663.9], [1150, 665.9], [1126.7, 670.9], [1110, 675.9], [1093.3, 680.9], [1080, 684.3], [1073.3, 684.8], [1070, 683.4], [1068.3, 687], [1065.8, 686.7], [1063.7, 681.8], [1053.3, 680.6], [1043.3, 680.1],
    ],
    holes: [
      [[1224, 650], [1236, 647], [1254, 642.4], [1270, 639.8], [1287, 637.6], [1303, 636], [1320, 635.2], [1335, 635], [1340, 636.8], [1320, 638.6], [1300, 640], [1281, 642.6], [1276.6, 644.6], [1275.5, 646.6], [1254, 648], [1230, 650]],
      [[1385, 647.6], [1404, 647], [1404, 648.6], [1385, 649]],
      [[1422, 648.2], [1435, 648], [1435, 649], [1422, 649.2]],
    ],
    edge: along([[1036, 652.8], [1061.7, 653.7], [1075, 654.7], [1176.7, 661.7], [1205, 663], [1253, 665.3], [1280, 666.5], [1320, 670], [1346.7, 672.8]]),
    /** The bare road further left, then the leaves and the grass above, then what lies under the end of the blade. */
    beyond: (x, y) => mix(mix(cabin(x - 125, y - 14), cabin(x - 18, y - 40), clamp((x - 1200) / 14)), cabin(x - 16, y + 27), clamp((x - 1456) / 10)),
  },
];
/** The bonnet between the two wipers, whose far edge is in sight. */
const OPEN = { x: 926, w: 88 };
const openEdge = WIPERS[0].edge;

/** Where the seal begins, under the bonnet. */
const seal = along([[410, 693], [500, 690.4], [600, 688.6], [690, 686.8], [1020, 685.6], [1100, 686.2], [1200, 687.6]]);
/** The inner edge of the seal, from the foot of the picture to its head: glass on this side of it. */
const GLASS = [
  [680, 686.6], [890, 686.4], [1020, 685.8], [1100, 686.4], [1200, 687.8], [1280, 690.6], [1340, 693.4], [1400, 695.4], [1440, 697], [1480, 699.3], [1498, 699.1], [1510, 695], [1516.7, 690], [1525.8, 680], [1534, 660], [1538.3, 640],
  [1546.3, 600], [1550.5, 580], [1555.8, 560], [1560, 540], [1564, 520], [1568.3, 500], [1572.2, 480], [1576.7, 460], [1580.3, 440], [1584.3, 420], [1589, 400], [1593.8, 380], [1598.2, 360], [1602.3, 340], [1607, 320], [1611.5, 300], [1616.3, 280], [1621.5, 260], [1626.5, 240], [1631, 220], [1634.7, 200], [1641, 172],
  [680, 172],
];

const width = CELL.w * 2, height = CELL.top + CELL.h * 2;
const sheet = Buffer.alloc(width * height * 4);
const put = (x, y, colour, alpha) => {
  const to = (y * width + x) * 4;
  for (let c = 0; c < 3; c++) sheet[to + c] = Math.round(clamp(colour[c], 0, 255));
  sheet[to + 3] = Math.round(clamp(alpha) * 255);
};
const glass = await mask(CORNER, CORNER, GLASS);
for (let y = 0; y < CORNER.h; y++) for (let x = 0; x < CORNER.w; x++) {
  const solid = 1 - glass(x, y);
  if (solid > 0) put(x, y, mix(texel(CORNER.x + x, CORNER.y + y), [9, 7, 10], .26), solid);
}
for (const [n, wiper] of WIPERS.entries()) {
  const { at } = wiper;
  const [cut, under] = await Promise.all([mask(at, CELL, wiper.outline, wiper.holes), mask(at, CELL, wiper.outline, [], 2.6, .8)]);
  for (let y = 0; y < CELL.h; y++) for (let x = 0; x < CELL.w; x++) {
    const X = at.x + x, Y = at.y + y, down = Y - wiper.edge(X);
    put(n * CELL.w + x, CELL.top + y, texel(X, Y), cut(x, y));
    // The bonnet runs there and back over the piece in sight, so that no mark on it comes twice at one distance.
    const run = Math.abs(((X - at.x) % (OPEN.w * 2)) - OPEN.w), from = OPEN.x + run;
    const colour = mix(wiper.beyond(X, Y), cabin(from, openEdge(from) + down), clamp(down + .5));
    put(n * CELL.w + x, CELL.top + CELL.h + y, colour, under(x, y) * clamp(seal(X) - Y));
  }
}
const { size } = await sharp(sheet, { raw: { width, height, channels: 4 } })
  .webp({ quality: 88, alphaQuality: 100, effort: 6 }).toFile(join(ROOT, 'src', 'assets', 'escape-cabin.webp'));
console.log(`escape-cabin: ${width}x${height}, ${(size / 1024).toFixed(1)} kB`);
