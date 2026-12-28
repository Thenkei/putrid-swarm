// The two river approaches and the reverse view of the yard share the rear
// parking illustration. All landmarks below refer to its 869 × 700 cutout.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const width = 869, height = 700;
const hero = fileURLToPath(new URL('../art/cels/hero/halt_up.png', import.meta.url));

function mask(path) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <path d="${path}" fill="white" fill-rule="evenodd"/>
  </svg>`;
  return sharp(Buffer.from(svg)).extractChannel('alpha').raw().toBuffer();
}

// Keep the black rubber, chrome, handle and quarter-light out of the paint.
// Tint the actual scratches and dents so the wear remains in the same light.
async function replacementDoor(data) {
  const enamel = await mask(`
    M576 211 L637 179 Q646 173 651 177 L713 236 L713 253 Q709 262 727 266
    L733 282 L654 327 Q650 322 645 325 L627 335 Q624 337 627 343 L619 347
    L616 329 L609 321 Z
    M584 218 Q581 207 592 204 L635 183 Q644 180 653 190 L706 244
    Q714 253 701 259 L619 311 Q612 316 607 306 Z
    M621 356 L629 351 Q633 355 637 353 L652 343 Q656 341 656 335
    L736 289 Q737 337 727 392 L615 465 Q624 412 621 356 Z`);
  for (let p = 0; p < enamel.length; p++) {
    if (!enamel[p]) continue;
    const i = p * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const amount = enamel[p] / 255 * Math.max(0, Math.min(1, (g - b) / 47, (248 - g) / 28));
    data[i] -= amount * .19 * r;
    data[i + 1] += amount * (.17 * r - .93 * g + .18 * b);
    data[i + 2] += amount * (.13 * r - .48 * b);
  }
}

// Reverse only the lettering within the sloping black plate, before the
// ferry view is flipped. Its border and the highlight stay on the original.
function plate(data) {
  const copy = Buffer.from(data);
  for (let x = 115; x <= 217; x++) {
    const opposite = 332 - x;
    const top = 478 + .286 * (x - 115);
    for (let y = Math.ceil(top); y < top + 29; y++) {
      const sample = y + .286 * (opposite - x);
      const j = (Math.floor(sample) * width + opposite) * 4;
      const fraction = sample - Math.floor(sample);
      for (let k = 0; k < 3; k++) {
        data[(y * width + x) * 4 + k] = Math.round(copy[j + k] * (1 - fraction) + copy[j + width * 4 + k] * fraction);
      }
    }
  }
}

async function seated(source, ferry) {
  const data = await sharp(source).ensureAlpha().raw().toBuffer();
  if (ferry) {
    await replacementDoor(data);
    plate(data);
  }
  // Hugo sits on the far side on the return. The passenger's headrest
  // hides his shoulder. On the ferry we see him through the driver's door.
  const pane = await mask(ferry
    ? 'M590 218 Q587 211 596 208 L635 190 Q641 187 644 196 L675 266 L617 301 Q614 303 613 298 Z'
    : 'M486 269 Q485 263 489 261 L560 226 Q564 224 566 232 L591 315 L581 320 Q579 308 556 306 Q566 298 562 280 Q560 270 521 262 Q502 258 501 295 L493 296 Z');
  const [left, top, size] = ferry ? [521, 186, 168] : [469, 210, 128];
  const { data: pose, info } = await sharp(hero)
    .extract({ left: 218, top: 44, width: 238, height: 224 })
    .resize(size).raw().toBuffer({ resolveWithObject: true });
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const p = (top + y) * width + left + x;
    const i = (y * info.width + x) * 4;
    const opacity = (ferry ? .79 : .61) * (pane[p] / 255) * (pose[i + 3] / 255);
    for (let k = 0; k < 3; k++) {
      const j = 4 * p + k;
      data[j] += opacity * (pose[i + k] - data[j]);
    }
  }
  const car = sharp(data, { raw: { width, height, channels: 4 } });
  return ferry ? car.flop() : car;
}

export async function bakeRear(renders) {
  const source = join(renders, 'rear-source.png');
  const size = await sharp(source).metadata();
  if (size.width !== width || size.height !== height) throw Error('Rear wagon cutout has changed. Check window and lamp positions.');
  for (const name of ['rear', 'return', 'ferry']) {
    const car = name === 'rear' ? sharp(source) : await seated(source, name === 'ferry');
    await car.resize(442)
      .extend({ top: 3, bottom: 4, left: 19, right: 19, background: '#00000000' })
      .png().toFile(join(renders, name + '.png'));
  }
}
