import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import gait from '../src/render/mower-gait.json' with { type: 'json' };

// The Mower's painted walk and charge, baked by tools/mower-walk.py into strips of 16 cels at twice the atlas
// size (art/cels/gait/mower_<walk|charge>_<view>.png), laid out eight cels to a row in the order
// src/render/infected.ts reads them: walk front, walk back, charge front, charge back.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { columns, cycleFrames, cellWidth, cellHeight, atlasScale } = gait;
const file = 'sprites/boss_mower_gait.webp';
const STRIPS = ['walk_front', 'walk_back', 'charge_front', 'charge_back'];

export async function buildMowerGait(outDir) {
  const sw = Math.round(cellWidth * atlasScale), sh = Math.round(cellHeight * atlasScale);
  const cels = [];
  for (const name of STRIPS) {
    const strip = join(ROOT, 'art/cels/gait', `mower_${name}.png`);
    const { width, height } = await sharp(strip).metadata();
    if (width !== 2 * sw * cycleFrames || height !== 2 * sh) {
      throw new Error(`${strip} is ${width}x${height}, not ${cycleFrames} cels of ${2 * sw}x${2 * sh}: run python tools/mower-walk.py`);
    }
    for (let i = 0; i < cycleFrames; i++) {
      cels.push(await sharp(strip).extract({ left: i * 2 * sw, top: 0, width: 2 * sw, height: 2 * sh })
        .resize(sw, sh, { kernel: 'lanczos3' }).png().toBuffer());
    }
  }
  const w = sw * columns, h = sh * Math.ceil(cels.length / columns);
  await sharp({ create: { width: w, height: h, channels: 4, background: '#00000000' } })
    .composite(cels.map((input, i) => ({ input, left: i % columns * sw, top: Math.floor(i / columns) * sh })))
    .webp({ quality: 91, alphaQuality: 100, effort: 6 }).toFile(join(outDir, file));
  return { file, w, h };
}
