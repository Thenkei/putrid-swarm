#!/usr/bin/env node
// Hugo's arms and the crossbow for the doorstep view, from one painted picture on magenta.
//
//   node tools/crossbow-arms.mjs
//
// art/raw/crossbow_arms_one_arm.png is the one-armed picture: his right hand on the grip, the knotted
// empty sleeve at the lower left. The two-armed picture is the same one with that sleeve taken out:
// his left hand is on the door or the shutter, out of the frame (« une main sur la porte »). The
// image tool refused three times to paint the left arm on the crossbow, so it is not painted.
// Both are keyed, cut to the same rectangle and saved under src/assets, where the sortie draws them;
// the bolt's tip sits at the same place on both (TIP in src/render/crossbow-sight.ts).

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'art/raw/crossbow_arms_one_arm.png');
/** The arms and the crossbow on the 1536×1024 raw, the bolt's tip at (768, 520). */
const CUT = { left: 230, top: 470, width: 1076, height: 554 };
/** The knotted sleeve, on the raw: everything left of the stock and below the hand. */
const SLEEVE = { x1: 600, y0: 840 };
const WIDTH = 640;

/** Magenta becomes transparent; its tint is taken off the edges it bled into. */
function key(data, info, dropSleeve) {
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      const o = (y * info.width + x) * 4;
      let r = data[i], g = data[i + 1], b = data[i + 2];
      const magenta = Math.min(r, b) - g;
      let alpha = magenta > 150 ? 0 : magenta > 60 ? 1 - (magenta - 60) / 90 : 1;
      if (magenta > 0) {
        r = Math.max(0, r - magenta * 0.85);
        b = Math.max(0, b - magenta * 0.85);
      }
      if (dropSleeve && x + CUT.left < SLEEVE.x1 && y + CUT.top > SLEEVE.y0) alpha = 0;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

async function bake(dropSleeve, file) {
  const { data, info } = await sharp(RAW).extract(CUT).raw().toBuffer({ resolveWithObject: true });
  const keyed = key(data, info, dropSleeve);
  await sharp(keyed, { raw: { width: info.width, height: info.height, channels: 4 } })
    .resize({ width: WIDTH })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(join(ROOT, file));
  const meta = await sharp(join(ROOT, file)).metadata();
  console.log(file, `${meta.width}×${meta.height}`);
}

await bake(false, 'src/assets/crossbow-arms-one.webp');
await bake(true, 'src/assets/crossbow-arms.webp');
