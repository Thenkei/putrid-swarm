// The stag that leads the herd across the road in the crossing scene stands 148 pixels tall on a
// full-screen plate. The gait atlas (tools/mob-gaits.mjs) holds its painted gallop at half the size
// of the cels, made for figures of 60 to 100 pixels on the night grid, and would be blown up past its
// own resolution there. This lays the 16 cels of art/cels/gait/deer_front.png out at their full size
// as public/assets/sprites/crossing_deer_gallop.webp, a grid of 4 by 4 cut to the room the gallop
// takes, and registers it in public/assets/manifest.json.
//
//   node tools/crossing-herd.mjs
//
// The cut keeps each cel's centre line and ground line where tools/gait-inbetween.py registered them,
// so `GALLOP` in src/scenes/crossing.ts can place every cel the same way. It prints where the hooves
// meet the ground on each cel, the strikes that scene times its thuds, dust and ripples on, and the
// body's travel from each grounded cel to the next (`PACE` there), which keeps a planted hoof in place.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SOURCE = new URL('../art/cels/gait/deer_front.png', import.meta.url);
const MANIFEST = new URL('../public/assets/manifest.json', import.meta.url);
const KEY = 'crossing_deer_gallop';
const FILE = `sprites/${KEY}.webp`;
const OUT = new URL(`../public/assets/${FILE}`, import.meta.url);

// The strip as tools/gait-inbetween.py writes it: 16 cels in cycle order, the figure registered on
// the cel's centre line and standing on a ground line 8 pixels above the bottom.
const FRAMES = 16;
const CEL = { w: 384, h: 304, ground: 296 };
// Mirrored in GALLOP (src/scenes/crossing.ts). The cut is symmetric about the centre line and keeps
// the 8 pixels under the ground line, so a cel's anchor is the same point before and after.
const CUT = { left: 40, top: 68, width: 304, height: 236 };
const COLUMNS = 4;
const OPAQUE = 160;

const fail = (message) => {
  console.error(`crossing-herd: ${message}`);
  process.exit(1);
};

const { data, info } = await sharp(fileURLToPath(SOURCE)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  .catch((error) => fail(`cannot read ${fileURLToPath(SOURCE)}: ${error.message}`));
if (info.width !== FRAMES * CEL.w || info.height !== CEL.h) {
  fail(`expected ${FRAMES} cels of ${CEL.w}x${CEL.h}, found a ${info.width}x${info.height} strip`);
}
const alpha = (cel, x, y) => data[(y * info.width + cel * CEL.w + x) * 4 + 3];

// Nothing painted may fall outside the cut, not even a faint antler tip: the cut would clip it.
for (let cel = 0; cel < FRAMES; cel++) {
  for (let y = 0; y < CEL.h; y++) for (let x = 0; x < CEL.w; x++) {
    const inside = x >= CUT.left && x < CUT.left + CUT.width && y >= CUT.top && y < CUT.top + CUT.height;
    if (!inside && alpha(cel, x, y) > 0) fail(`cel ${cel} paints at ${x},${y}, outside the cut ${JSON.stringify(CUT)}`);
  }
}

// The herd runs left to right across the plate. The front view of the deer is painted heading right
// (the game mirrors it: `reverseFrontPaint` in src/render/infected.ts), so it is kept as painted; a
// repaint facing the other way is mirrored here, about the centre line the cut is symmetric about.
let ahead = 0;
for (let cel = 0; cel < FRAMES; cel++) {
  let top = CEL.h;
  for (let y = 0; y < CEL.h && top === CEL.h; y++) for (let x = 0; x < CEL.w; x++) if (alpha(cel, x, y) >= OPAQUE) { top = y; break; }
  // The antlers and the head: the upper quarter of the standing figure.
  let sum = 0, count = 0;
  for (let y = top; y < top + (CEL.ground - top) / 4; y++) for (let x = 0; x < CEL.w; x++) {
    if (alpha(cel, x, y) >= OPAQUE) { sum += x; count++; }
  }
  if (count > 0) ahead += Math.sign(sum / count - CEL.w / 2);
}
const mirror = ahead < 0;
console.log(`crossing-herd: the head leads on the ${mirror ? 'left; mirroring the cels' : 'right; kept as painted'} (${Math.abs(ahead)}/${FRAMES} cels agree)`);

// Where each cel touches the ground: clusters of opaque pixels on the last rows above the ground
// line, as offsets from the centre line in pixels of the cel, already mirrored if the cel is.
for (let cel = 0; cel < FRAMES; cel++) {
  const xs = [];
  for (let x = 0; x < CEL.w; x++) {
    for (let y = CEL.ground - 8; y <= CEL.ground; y++) if (alpha(cel, x, y) >= OPAQUE) { xs.push(x); break; }
  }
  const hooves = [];
  for (const x of xs) {
    const last = hooves.at(-1);
    if (last && x - last[1] <= 6) last[1] = x;
    else hooves.push([x, x]);
  }
  const offsets = hooves.map(([a, b]) => Math.round(((a + b) / 2 - CEL.w / 2) * (mirror ? -1 : 1)));
  console.log(`  cel ${String(cel).padStart(2)}: ground contact at ${offsets.map((x) => (x > 0 ? '+' : '') + x).join(', ')}`);
}

// How far the body has to move from each cel the stag stands on to the next for the hoof it stands on
// to stay put: the shift that lines up most of the ground contacts of the two cels. The stag is on the
// ground from the last cel (its forefeet within two pixels of the road under the deer's lift) to the
// push-off on the seventh; in between, a foot moving forward across the painting counts as none, since
// the body should not step back. Where no contact lines up, one foot lifts as another lands.
const GROUNDED = [15, 0, 1, 2, 3, 4, 5, 6];
const contactMask = (cel) => Array.from({ length: CEL.w }, (_, x) => {
  for (let y = CEL.ground - 6; y <= CEL.ground; y++) if (alpha(cel, x, y) >= OPAQUE) return true;
  return false;
});
const pace = Array.from({ length: FRAMES }, () => "'leap'");
for (const cel of GROUNDED) {
  const from = contactMask(cel), to = contactMask((cel + 1) % FRAMES);
  let best = 0, shift = 0;
  for (let d = -20; d <= 20; d++) {
    let overlap = 0;
    for (let x = 0; x < CEL.w; x++) if (from[x] && to[x + d]) overlap++;
    if (overlap > best || (overlap === best && Math.abs(d) < Math.abs(shift))) { best = overlap; shift = d; }
  }
  const size = Math.min(from.filter(Boolean).length, to.filter(Boolean).length);
  pace[cel] = best > 0 && best >= size / 2 ? String(Math.max(0, mirror ? shift : -shift)) : 'null';
}
console.log(`crossing-herd: body travel per cel on the ground (PACE in src/scenes/crossing.ts): [${pace.join(', ')}]`);

const rows = Math.ceil(FRAMES / COLUMNS);
const cels = await Promise.all(Array.from({ length: FRAMES }, async (_, cel) => {
  let piece = sharp(fileURLToPath(SOURCE)).extract({ left: cel * CEL.w + CUT.left, top: CUT.top, width: CUT.width, height: CUT.height });
  if (mirror) piece = sharp(await piece.png().toBuffer()).flop();
  return { input: await piece.png().toBuffer(), left: (cel % COLUMNS) * CUT.width, top: Math.floor(cel / COLUMNS) * CUT.height };
}));
const width = COLUMNS * CUT.width, height = rows * CUT.height;
// Lossy colour with lossless-grade alpha: the hooves and antler tips are thin, and a soft alpha edge
// is what lets the downscaled cel sit on the plate without a halo.
await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(cels)
  .webp({ quality: 90, alphaQuality: 100, effort: 6, smartSubsample: true })
  .toFile(fileURLToPath(OUT))
  .catch((error) => fail(`cannot write ${fileURLToPath(OUT)}: ${error.message}`));
console.log(`crossing-herd: wrote ${FILE} (${width}x${height}, ${COLUMNS}x${rows} cels of ${CUT.width}x${CUT.height})`);

// Read the manifest only now: other tools rewrite it too, and this one should not undo them.
const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
manifest[KEY] = { file: FILE, w: width, h: height };
await writeFile(MANIFEST, JSON.stringify(manifest, null, 2));
console.log(`crossing-herd: registered ${KEY} in public/assets/manifest.json`);
