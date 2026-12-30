#!/usr/bin/env node
// The night outside the relay's window.
//
//   node tools/relay-window.mjs [--sheet <file.png>]    # src/render/relay-window-night.webp
//
// The set of « La dernière veille » (src/render/epic-relay-rack.webp) was painted with an evening behind the bench: a pink
// sky over the farm, where the scene opens past three in the morning. Only the panes are taken from the painting. Its
// trees, its farm and its streaks of cloud keep their drawing, and are given the night the other pictures have: a deep
// blue sky, the streaks paler than it under the moon, the trees black against them, the farm and its field barely lit.
// The frame, the sill and everything on the bench stay the painting: they are lit by the lamp.
//
// The picture is laid over the corner of the rack it comes from (src/scenes/last-watch.css).

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RACK = join(ROOT, 'src', 'render', 'epic-relay-rack.webp');
const OUT = join(ROOT, 'src', 'render', 'relay-window-night.webp');
/** The corner of the rack (1600 x 734) the picture covers, in the rack's own pixels. */
const AREA = { left: 1440, top: 0, width: 160, height: 240 };
/** The glass of the four panes. The lower left one stops at the top of the set and at its handle. */
const PANES = [
  [[1447.6, -4], [1504, -4], [1504, 23.6], [1447.6, 24.4]],
  [[1520.6, -4], [1604, -4], [1604, 21.4], [1520.6, 23]],
  [[1447.4, 43], [1504, 42], [1504, 122], [1500, 116], [1494, 108], [1485, 101], [1478, 98], [1473, 92.5], [1464, 88], [1447.4, 86]],
  [[1520.8, 40.6], [1604, 39], [1604, 231.6], [1520.8, 231.6]],
];
/** What stands under the sky on the right: the farm, its trees' feet, the field and the fence. */
const LAND = [[1516, 143], [1527, 131], [1540, 112], [1547, 104], [1574, 105], [1576, 101], [1582, 101], [1586, 106], [1604, 107], [1604, 240], [1516, 240]];

const NIGHT = { deep: [18, 29, 53], cloud: [60, 79, 113], black: [8, 12, 23], shade: [7, 11, 20], moonlit: [66, 82, 108] };

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Outlines in the rack's pixels as a soft mask of the area, 0 to 1. */
async function mask(outlines, feather) {
  const polygons = outlines.map((o) => `<polygon points="${o.map(([x, y]) => `${x - AREA.left},${y - AREA.top}`).join(' ')}" fill="white"/>`).join('');
  const svg = `<svg width="${AREA.width}" height="${AREA.height}" xmlns="http://www.w3.org/2000/svg">${polygons}</svg>`;
  const data = await sharp(Buffer.from(svg)).greyscale().blur(feather).raw().toBuffer();
  return (i) => data[i] / 255;
}

const evening = await sharp(RACK).removeAlpha().extract(AREA).raw().toBuffer();
const glass = await mask(PANES, .6), land = await mask([LAND], .8);
const lightAt = (x, y) => { const i = (y * AREA.width + x) * 3; return (evening[i] * .3 + evening[i + 1] * .59 + evening[i + 2] * .11) / 255; };
/**
 * The light of the sky behind a branch or a trunk: the brightest the row has within reach of it, evened out over the rows
 * beside it. The streaks run along the rows, so they come through whole.
 */
const REACH = 24;
const behind = (() => {
  const rows = new Float32Array(AREA.width * AREA.height);
  for (let y = 0; y < AREA.height; y++) for (let x = 0; x < AREA.width; x++) {
    let best = 0;
    for (let u = Math.max(0, x - REACH); u <= Math.min(AREA.width - 1, x + REACH); u++) if (glass(y * AREA.width + u) > .9) best = Math.max(best, lightAt(u, y));
    rows[y * AREA.width + x] = best;
  }
  return (x, y) => {
    let sum = 0, weight = 0;
    for (let v = -3; v <= 3; v++) for (let u = -8; u <= 8; u++) {
      if (x + u < 0 || x + u >= AREA.width || y + v < 0 || y + v >= AREA.height) continue;
      const light = rows[(y + v) * AREA.width + x + u], w = light ** 4 * Math.exp(-(v * v) / 5 - (u * u) / 40);
      sum += light * w; weight += w;
    }
    return weight ? sum / weight : 0;
  };
})();
const BRANCH = .24;
const night = Buffer.alloc(AREA.width * AREA.height * 4);
for (let y = 0; y < AREA.height; y++) {
  for (let x = 0; x < AREA.width; x++) {
    const i = y * AREA.width + x, light = lightAt(x, y), open = behind(x, y);
    // The streaks were darker than the glow behind them. Under the moon it is the other way round, more so low in the sky.
    const streak = (1 - smoothstep(.42, .7, open)) * (.34 + .56 * smoothstep(0, 80, y)) * (1 - smoothstep(96, 112, y));
    const sky = mix(NIGHT.black, mix(NIGHT.deep, NIGHT.cloud, streak), smoothstep(.12, .8, (light - BRANCH) / Math.max(.08, open - BRANCH)));
    const ground = mix(NIGHT.shade, NIGHT.moonlit, .8 * smoothstep(.1, .52, light));
    // The glow seen between the roof and its chimney is still the sky.
    const glow = smoothstep(16, 60, evening[i * 3] - evening[i * 3 + 2]);
    mix(sky, ground, land(i) * (1 - glow)).forEach((v, c) => { night[i * 4 + c] = Math.round(v); });
    night[i * 4 + 3] = Math.round(255 * glass(i));
  }
}
const layer = await sharp(night, { raw: { width: AREA.width, height: AREA.height, channels: 4 } }).png().toBuffer();
const info = await sharp(layer).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(OUT);
console.log(`src/render/relay-window-night.webp ${info.width}x${info.height}, ${(info.size / 1024).toFixed(1)} KB`);
const sheet = process.argv.indexOf('--sheet');
if (sheet > 0) await sharp(RACK).composite([{ input: layer, left: AREA.left, top: AREA.top }]).png().toFile(process.argv[sheet + 1]);
