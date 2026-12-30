// The committee's painting, mended as it is processed (tools/process-art.mjs), at the size it was painted:
//
// - her clipboard was painted bare, and the game drew a flat sheet on it. A sheet of the project's own painted paper
//   (art/raw/paper-delivery-slip.png) goes under the clip and behind her fingers. The strokes she counts with stay
//   live, on that sheet (src/scenes/meeting-gestures.ts);
// - her armband was one flat yellow: it gets the creases, the shade and the ink of the sleeve it goes round;
// - three white strokes were painted for good beside the tin, which only rattles when she shakes it. The apron's own
//   cloth covers them, and the game draws them when they are heard.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const PAPER = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'art/raw/paper-delivery-slip.png');
const INK = '#1c1612';

/** Points along a smooth line through all of `points` ([x, y, width]). */
function smooth(points) {
  const at = i => points[Math.max(0, Math.min(points.length - 1, i))];
  const out = [];
  for (let i = 0; i < points.length - 1; i++) for (let u = 0; u < 1; u += 1 / 8) {
    out.push(points[0].map((_, k) => {
      const [a, b, c, d] = [at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k]];
      return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3);
    }));
  }
  return [...out, points.at(-1)];
}

/** A stroke of the brush, as wide at every point as that point says. */
function stroke(points) {
  const line = smooth(points);
  const edge = side => line.map(([x, y, w], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)], [bx, by] = line[Math.min(line.length - 1, i + 1)], long = Math.hypot(bx - ax, by - ay) || 1;
    return `${(x - side * (by - ay) / long * w / 2).toFixed(1)} ${(y + side * (bx - ax) / long * w / 2).toFixed(1)}`;
  });
  return `M${[...edge(1), ...edge(-1).reverse()].join('L')}Z`;
}

const outline = points => 'M' + points.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L') + 'Z';

// The plane of the board: along its top, then down its side.
const on = (u, v) => [347 + .978 * u - .208 * v, 580 + .208 * u + .978 * v];
const pen = (points, width) => stroke(points.map(([u, v, w = 1]) => [...on(u, v), w * width]));

// What is seen of the sheet, round from its top left corner: under the clip, down to her thumb, along her hand, and to the corner that curls.
const CORNER = [on(22, 128), on(8.6, 114)];
const SHEET = [on(9, 9), on(20, 8.7), on(32, 9), [377, 600], [377.4, 604.6], [400, 610], [425, 616], [449.4, 621.8], [453, 619], [453.4, 612.2],
  on(120, 8.8), on(129, 9.2), on(128.8, 30), on(129.4, 52), on(129, 80), [452, 687.6], [446, 689.6], [437, 694.4], [428, 696.4], [423.4, 698], [417, 704.4],
  [411, 712.4], [406, 719.4], [403, 723], on(60, 127.4), ...CORNER];
const BAND = [[244, 622], [254, 616], [264, 612.6], [275, 611], [287, 611], [300, 613.6], [312, 618.6], [322, 625.4], [332.4, 634], [330, 641], [326, 656],
  [322, 675], [320.4, 690], [312, 684], [300, 678], [290, 674.6], [278, 672.8], [266, 673], [254, 675.6], [242, 680], [231, 686.4], [233, 675], [238, 657], [242, 640]];

/** The three strokes, and the pale patch the first one ends, under the clean cloth nearest to each of their pixels. */
function withoutRattle({ data, info }) {
  const at = (x, y) => (y * info.width + x) * info.channels;
  const old = Buffer.from(data), light = i => .3 * old[i] + .59 * old[i + 1] + .11 * old[i + 2], rust = i => old[i] - old[i + 2] > 46;
  const hidden = new Set();
  for (let y = 700; y < 758; y++) for (let x = 606; x < 642; x++) {
    const patch = x < 616 && y > 715 && y < 738;
    if (light(at(x, y)) < (patch ? 88 : 128) || rust(at(x, y)) && !patch) continue;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (u * u + v * v < 11 && x + u > 605) hidden.add(at(x + u, y + v));
  }
  const STEPS = [[10, 3], [-9, 4], [11, -5], [-10, -6], [19, 6], [24, -9], [31, 2], [38, 11], [44, -7]];
  for (const i of hidden) {
    const x = i / info.channels % info.width, y = Math.floor(i / info.channels / info.width);
    const from = STEPS.map(([u, v]) => at(x + u, y + v)).find(j => !hidden.has(j) && light(j) > 66 && light(j) < 128 && !rust(j));
    if (from === undefined) throw new Error('no clean cloth beside the tin');
    for (let c = 0; c < 3; c++) data[i + c] = old[from + c];
  }
}

/** The whole painting again, still on its magenta. */
export async function committeeBoard(source) {
  const painting = await sharp(source).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  withoutRattle(painting);
  const { width, height } = painting.info;
  const layer = (body, defs = '') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${defs}
    <filter id="s1" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="1"/></filter>
    <filter id="s2" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2"/></filter>
    <filter id="s4" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="4"/></filter>
    <clipPath id="sheet"><path d="${outline(SHEET)}"/></clipPath><clipPath id="band"><path d="${outline(BAND)}"/></clipPath></defs>${body}</svg>`);

  // The paper lies as the board does.
  const flat = await sharp(PAPER).extract({ left: 180, top: 240, width: 760, height: 700 }).resize(210, 193).toBuffer();
  const turned = await sharp(flat).affine([[.978, -.208], [.208, .978]], { background: '#00000000' }).png().toBuffer();
  const sheet = await sharp({ create: { width, height, channels: 4, background: '#00000000' } })
    .composite([{ input: turned, left: 300, top: 566 }, { input: layer(`<path d="${outline(SHEET)}"/>`), blend: 'dest-in' }]).png().toBuffer();

  return sharp(painting.data, { raw: painting.info }).composite([
    // What the sheet throws on the board, then the sheet.
    { input: layer(`<path d="${outline(SHEET)}" transform="translate(2 4)" fill="#5c3312" opacity=".62" filter="url(#s2)"/>`), blend: 'multiply' },
    { input: sheet },
    { input: layer(`<g clip-path="url(#sheet)">
        <path d="${stroke([[374, 605, 9], [400, 611, 10], [428, 618, 10], [455, 623, 7]])}" fill="#7a4d22" opacity=".66" filter="url(#s1)"/>
        <path d="${stroke([[396, 730, 13], [411, 708, 13], [429, 693, 12], [452, 683, 9], [462, 676, 5]])}" fill="#96683a" opacity=".6" filter="url(#s2)"/>
        <path d="${outline([on(9, 128), on(9, 96), on(16, 104), on(30, 128)])}" fill="#a87438" opacity=".5" filter="url(#s4)"/>
      </g>`), blend: 'multiply' },
    { input: layer(`<g fill="${INK}">
        <path d="${outline([CORNER[0], CORNER[1], on(18.6, 116.8)])}" fill="#fbe7b9"/>
        <path d="${pen([[21.6, 128, 1.4], [18.4, 117.4, 1.8], [8.8, 114, 1.2]], 1)}"/>
        <path d="${pen([[9, 9, 1.2], [21, 8.6, 1.9], [33, 9.2, 1.4]], 1)}"/>
        <path d="${pen([[108.6, 9.2, 1.2], [118, 8.8, 1.9], [129, 9.4, 1.5]], 1)}"/>
        <path d="${pen([[129, 9, 1.2], [128.7, 30, 2.2], [129.5, 54, 1.7], [129, 79, 2.2]], 1)}"/>
        <path d="${pen([[9, 9.4, 1.4], [8.6, 44, 2.1], [9.3, 82, 1.5], [8.7, 114, 2.2]], 1)}"/>
        <path d="${pen([[21, 128, 1.8], [44, 127.6, 2.4], [66, 127.4, 1.7], [83, 127.2, 2.2]], 1)}"/>
      </g>
      <g fill="#3a2a26" opacity=".85">
        <path d="${pen([[16, 33.6, 1], [18.6, 23, 2], [21, 33, 1.3], [24.4, 28.4, 1.8], [26, 33.4, 1.2], [30, 28.6, 1.8], [32, 33.6, 1.2], [36, 29, 1.6], [38.6, 33.6, 1.2], [42.6, 25, 1.9], [44.6, 33.6, 1.2], [50, 31.6, .6]], 1)}"/>
        <path d="${pen([[57, 33.4, .9], [59, 24.4, 1.9], [61.6, 33.4, 1.2], [65.4, 28.8, 1.7], [68, 33.6, 1.2], [72, 29.4, 1.6], [74.6, 33.8, 1.1], [80, 32.6, 1.3], [92, 33.6, .5]], 1)}"/>
      </g>
      <g fill="#8a5c33" opacity=".7">
        <path d="${pen([[16, 41, .8], [50, 40.6, 1.3], [88, 41.2, 1], [121, 40.8, .7]], 1)}"/>
        <path d="${pen([[16, 97, .8], [44, 97.4, 1.2], [70, 96.8, 1], [92, 97, .6]], 1)}"/>
      </g>`) },
    // The armband.
    { input: layer(`<g clip-path="url(#band)"><rect x="220" y="600" width="120" height="100" fill="#f6e7c4"/>
        <rect x="220" y="600" width="120" height="100" fill="url(#round)"/>
        <g fill="#9a6a1c" filter="url(#s2)" opacity=".62">
          <path d="${stroke([[258, 612, 9], [254, 630, 7], [257, 648, 2]])}"/><path d="${stroke([[299, 611, 6], [294, 630, 9], [298, 652, 8], [304, 676, 3]])}"/>
          <path d="${stroke([[272, 676, 10], [276, 660, 7], [272, 644, 2]])}"/>
        </g></g>`, `<linearGradient id="round" x1="0" x2="1" y2=".12"><stop offset=".08" stop-color="#8d6420" stop-opacity=".62"/>
          <stop offset=".3" stop-color="#8d6420" stop-opacity="0"/><stop offset=".62" stop-color="#6d4a18" stop-opacity="0"/><stop offset=".93" stop-color="#4b3212" stop-opacity=".7"/></linearGradient>`), blend: 'multiply' },
    { input: layer(`<g clip-path="url(#band)" fill="${INK}">
        <path d="${stroke([[262, 611, 2.4], [257.6, 622, 1.8], [257, 634, 1.1], [259, 643, .4]])}"/><path d="${stroke([[251, 616, .5], [248, 626, 1.4], [246.6, 636, .5]])}"/>
        <path d="${stroke([[302, 612, 2.2], [297.4, 624, 2], [296.6, 638, 1.5], [299, 652, .5]])}"/><path d="${stroke([[307, 677, 2.4], [303, 668, 1.6], [301.6, 660, .5]])}"/>
        <path d="${stroke([[279, 674, 2.4], [281.6, 664, 1.6], [280, 654, 1], [277, 647, .4]])}"/><path d="${stroke([[286, 612, 1.6], [284.6, 618, .5]])}"/>
        <path d="${stroke([[246, 678, 1.8], [249, 670, 1.2], [248.4, 663, .4]])}"/><path d="${stroke([[291, 641, .4], [294, 634, 1.2], [295.6, 627, .5]])}"/>
      </g>`) },
  ]).png().toBuffer();
}
