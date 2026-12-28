#!/usr/bin/env node
// Puts the cook's jacket of the retouch on the man at the wicket, turns his bonnet brick red, and nothing else.
//
//   node tools/neighbour-wicket-patch.mjs
//
// The painting of his garden seen from the window (src/assets/epic-neighbour.webp) is examined point by point and
// cropped for the notebook, so everything in it must stay where it is. The retouch was painted on an enlarged piece
// of it (art/raw/epic_neighbour_wicket.png, 480x320 pixels of the painting taken at 440,215), and an image edit
// repaints the whole piece a little. So only his coat, his collar and his sleeves are taken from it, through a
// soft mask, and laid on the painting as it was (art/raw/epic_neighbour_wicket_base.png).
//
// His bonnet was painted brown here and is brick red everywhere else. It is too small to repaint (26 pixels wide),
// so it is recoloured in place: every pixel keeps its lightness, hence the knit's shading, and only its colour moves.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raw = (id) => join(ROOT, 'art', 'raw', `${id}.png`);

// The piece that was retouched, in pixels of the 1280x540 painting.
const PIECE = { left: 440, top: 215, width: 480, height: 320 };
// Around the old coat and the jacket that replaces it, in pixels of that piece: the hood behind his head, the
// collar under his chin, both sleeves down to the wrists, and the coat tail over his hips. His face, his bonnet,
// his hands, his legs and the gate stay out of it.
const OUTLINE = [[236, 50], [250, 43], [262, 49], [262, 68], [268, 77], [281, 84], [288, 93], [297, 90], [303, 100], [297, 125], [285, 133],
  [283, 141], [276, 153], [263, 157], [259, 166], [259, 197], [249, 202], [238, 201], [196, 188], [177, 161], [179, 130], [195, 100], [211, 76], [227, 56]];
const FEATHER = 2.5;
// How far around the outline the two pictures are compared, and how far a slipped retouch is looked for.
const RING = 40;
const SEARCH = 4;

// His bonnet, in pixels of the painting: the knitted dome and its brim, down to the shadow line over his brow.
const BONNET = [[715.2, 254.3], [721.7, 254.3], [723.1, 255.6], [724, 258.2], [725.2, 259.7], [726.6, 261], [726.6, 263], [727, 264.5],
  [727, 268.8], [701, 268.8], [701, 264.2], [702, 263.5], [703.5, 262.5], [705, 261.5], [705.6, 260.5], [707, 259.5], [707.8, 258.5],
  [709, 257.5], [711, 256.5], [714, 255.5]];
const BONNET_FEATHER = 0.5;
// The red the knit is given, as a CIELAB hue and a chroma per unit of lightness. On his crossing sheets the bonnet
// measures 25 degrees and 0.86; here it is turned 2 degrees toward the rust of the scarf under his chin, since against
// the green of the garden anything cooler reads raspberry. The lightness is left as painted: it is already the
// sheet's dimmed as his jacket and his skin are in this dusk (about three quarters).
const BRICK = { hue: 27, chroma: 0.9 };
// Under the feathered edge, anything lighter than the knit is his brow or a leaf: it fades out between these.
const KNIT_LIGHTNESS = [34, 44];

const WHITE = [0.95047, 1, 1.08883];
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
const labF = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const labG = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));

/** An sRGB pixel as CIELAB (D65): lightness apart from colour, which is what lets the knit keep its shading. */
function toLab(r, g, b) {
  const [R, G, B] = [toLinear(r / 255), toLinear(g / 255), toLinear(b / 255)];
  const fx = labF((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / WHITE[0]);
  const fy = labF(0.2126729 * R + 0.7151522 * G + 0.072175 * B);
  const fz = labF((0.0193339 * R + 0.119192 * G + 0.9503041 * B) / WHITE[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function fromLab(L, a, b) {
  const fy = (L + 16) / 116;
  const [X, Y, Z] = [labG(fy + a / 500) * WHITE[0], labG(fy), labG(fy - b / 200) * WHITE[2]];
  return [toSrgb(3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z), toSrgb(-0.969266 * X + 1.8760108 * Y + 0.041556 * Z), toSrgb(0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z)];
}

const base = await sharp(raw('epic_neighbour_wicket_base')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = base.info;
const piece = await sharp(raw('epic_neighbour_wicket')).removeAlpha().resize(PIECE.width, PIECE.height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
const svg = `<svg width="${PIECE.width}" height="${PIECE.height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${OUTLINE.map((p) => p.join(',')).join(' ')}" fill="white"/></svg>`;
const mask = await sharp(Buffer.from(svg)).greyscale().blur(FEATHER).raw().toBuffer();

const xs = OUTLINE.map((p) => p[0]);
const ys = OUTLINE.map((p) => p[1]);
const around = {
  x0: Math.max(SEARCH, Math.min(...xs) - RING), y0: Math.max(SEARCH, Math.min(...ys) - RING),
  x1: Math.min(PIECE.width - SEARCH, Math.max(...xs) + RING), y1: Math.min(PIECE.height - SEARCH, Math.max(...ys) + RING),
};

/** Mean difference between the painting and the retouch around the patch, with the retouch slid by (dx, dy). */
function mismatch(dx, dy) {
  let sum = 0;
  let count = 0;
  for (let y = around.y0; y < around.y1; y++) {
    for (let x = around.x0; x < around.x1; x++) {
      if (mask[y * PIECE.width + x]) continue;
      const a = ((y + PIECE.top) * width + x + PIECE.left) * 3;
      const b = ((y + dy) * PIECE.width + x + dx) * 3;
      sum += Math.abs(base.data[a + 1] - piece[b + 1]);
      count++;
    }
  }
  return sum / count;
}

// A retouch that slid would cut his wrists and his neck from his sleeves and his collar: refuse it.
let best = { dx: 0, dy: 0, value: mismatch(0, 0) };
for (let dy = -SEARCH; dy <= SEARCH; dy++) {
  for (let dx = -SEARCH; dx <= SEARCH; dx++) {
    const value = mismatch(dx, dy);
    if (value < best.value) best = { dx, dy, value };
  }
}
if (best.dx || best.dy) {
  console.error(`The retouch sits ${best.dx},${best.dy} px off the painting around the man. Paint it again; src/assets/epic-neighbour.webp is unchanged.`);
  process.exit(1);
}

const out = Buffer.from(base.data);
let touched = 0;
for (let y = 0; y < PIECE.height; y++) {
  for (let x = 0; x < PIECE.width; x++) {
    const m = mask[y * PIECE.width + x] / 255;
    if (!m) continue;
    touched++;
    const to = ((y + PIECE.top) * width + x + PIECE.left) * 3;
    const from = (y * PIECE.width + x) * 3;
    for (let c = 0; c < 3; c++) out[to + c] = Math.round(base.data[to + c] + (piece[from + c] - base.data[to + c]) * m);
  }
}

const bonnetSvg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><polygon points="${BONNET.map((p) => p.join(',')).join(' ')}" fill="white"/></svg>`;
const bonnet = await sharp(Buffer.from(bonnetSvg)).greyscale().blur(BONNET_FEATHER).raw().toBuffer();
const knit = [];
// The brown it is painted in is read where the mask is whole: the feathered edge is half garden.
const brown = { L: 0, a: 0, b: 0 };
for (let i = 0; i < width * height; i++) {
  if (!bonnet[i]) continue;
  const [L, a, b] = toLab(out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
  const t = Math.min(1, Math.max(0, (L - KNIT_LIGHTNESS[0]) / (KNIT_LIGHTNESS[1] - KNIT_LIGHTNESS[0])));
  const m = (bonnet[i] / 255) * (1 - t * t * (3 - 2 * t));
  if (!m) continue;
  knit.push({ i, m, L, a, b });
  if (m < 1) continue;
  brown.L += L;
  brown.a += a;
  brown.b += b;
}
// Each pixel moves by the gap between the brown it is painted in and the brick red, in proportion to its lightness:
// what set it apart from its neighbours, the hatching and the lit side of the brim, stays as it was.
const shift = {
  a: BRICK.chroma * Math.cos(BRICK.hue * Math.PI / 180) - brown.a / brown.L,
  b: BRICK.chroma * Math.sin(BRICK.hue * Math.PI / 180) - brown.b / brown.L,
};
for (const { i, m, L, a, b } of knit) {
  const red = fromLab(L, a + shift.a * L, b + shift.b * L);
  for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(out[i * 3 + c] + (red[c] - out[i * 3 + c]) * m);
}

await sharp(out, { raw: { width, height, channels: 3 } }).webp({ quality: 90, effort: 5 }).toFile(join(ROOT, 'src/assets/epic-neighbour.webp'));
console.log(`✓ src/assets/epic-neighbour.webp: ${touched} of ${width * height} pixels taken from the retouch, in register (${best.value.toFixed(1)} mean difference around the patch)`);
console.log(`  his bonnet: ${knit.length} pixels turned from brown (a ${(brown.a / brown.L).toFixed(2)}, b ${(brown.b / brown.L).toFixed(2)} of lightness) to brick red (hue ${BRICK.hue}, chroma ${BRICK.chroma} of lightness)`);
