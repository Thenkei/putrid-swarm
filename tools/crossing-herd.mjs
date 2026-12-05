// The stag that leads the herd across the road in the crossing scene stands 148 pixels tall on a
// full-screen plate. The gait atlas (tools/mob-gaits.mjs) holds its painted gallop at half the size
// of the cels, made for figures of 60 to 100 pixels on the night grid, and would be blown up past its
// own resolution there. This lays the 16 cels of art/cels/gait/deer_front.png out at their full size
// as public/assets/sprites/crossing_deer_gallop.webp, a grid of 4 by 4 cut to the room the gallop
// takes, and registers it in public/assets/manifest.json.
//
//   node tools/crossing-herd.mjs
//
// On the way it sweeps the legs the stag stands on back under its body. In the painted cycle a planted
// hoof hardly moves back across the painting from landing to lift-off (about 36 pixels over half a
// stride), so a body moving at an even pace drags it along the road, and a body holding still over it
// brakes at every landing. Each grounded cel's legs are sheared below the belly, so the hoof on the road
// goes from ahead of the shoulder or hip to behind it by as much as an even pace carries the body; the
// trunk, the head and the antlers stay as painted and registered. The cels in the air on either side
// ease the shear in and out.
//
// The cut keeps each cel's centre line and ground line where tools/gait-inbetween.py registered them,
// so `GALLOP` in src/scenes/crossing.ts can place every cel the same way. It prints where the hooves
// meet the ground on each cel (the strikes that scene times its thuds and dust on: `STRIKES`), and the
// body's travel from each grounded cel to the next that keeps a planted hoof in place (`PACE`).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import deer from '../src/render/mob-cycles/deer.json' with { type: 'json' };

const SOURCE = new URL('../art/cels/gait/deer_front.png', import.meta.url);
const MANIFEST = new URL('../public/assets/manifest.json', import.meta.url);
const KEY = 'crossing_deer_gallop';
const FILE = `sprites/${KEY}.webp`;
const OUT = new URL(`../public/assets/${FILE}`, import.meta.url);

// The strip as tools/gait-inbetween.py writes it: 16 cels in cycle order, the figure registered on
// the cel's centre line and standing on a ground line 8 pixels above the bottom, `INK` tall standing.
const FRAMES = 16;
const CEL = { w: 384, h: 304, ground: 296 };
const INK = 220;
// Mirrored in GALLOP (src/scenes/crossing.ts). The cut is symmetric about the centre line and keeps
// the 8 pixels under the ground line, so a cel's anchor is the same point before and after.
const CUT = { left: 40, top: 68, width: 304, height: 236 };
const COLUMNS = 4;
const OPAQUE = 160;
// The cels the stag stands on, each with the next (its lift in src/scenes/crossing.ts is under two
// pixels from the last cel to the seventh). A transition whose contacts match none of the next cel's
// is where one foot lifts as another lands, and splits the stance into the forefeet's and the hind feet's.
const GROUNDED = [15, 0, 1, 2, 3, 4, 5, 6];
// How far the body moves over one grounded cel, in pixels of the cel: 90 % of an even pace over the
// deer's stride on the night grid (the one the crossing rounds to whole bounds), so the leap goes about
// 10 % faster. A galloping animal gives a little speed to each landing, and every pixel taken off the
// stance is a pixel less of shear on the legs, which at a dead even pace stretch the reaching forelegs.
const EVEN = .9 * deer.stride * INK / FRAMES;

const fail = (message) => {
  console.error(`crossing-herd: ${message}`);
  process.exit(1);
};

const { data, info } = await sharp(fileURLToPath(SOURCE)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  .catch((error) => fail(`cannot read ${fileURLToPath(SOURCE)}: ${error.message}`));
if (info.width !== FRAMES * CEL.w || info.height !== CEL.h) {
  fail(`expected ${FRAMES} cels of ${CEL.w}x${CEL.h}, found a ${info.width}x${info.height} strip`);
}

// The herd runs left to right across the plate. The front view of the deer is painted heading right
// (the game mirrors it: `reverseFrontPaint` in src/render/infected.ts), so it is kept as painted; a
// repaint facing the other way is mirrored here, about the centre line the cut is symmetric about.
// Everything below works on cels heading right.
const painted = Array.from({ length: FRAMES }, (_, cel) => {
  const pixels = Buffer.alloc(CEL.w * CEL.h * 4);
  for (let y = 0; y < CEL.h; y++) data.copy(pixels, y * CEL.w * 4, (y * info.width + cel * CEL.w) * 4, (y * info.width + (cel + 1) * CEL.w) * 4);
  return pixels;
});
const alpha = (pixels, x, y) => (x < 0 || x >= CEL.w ? 0 : pixels[(y * CEL.w + x) * 4 + 3]);
let ahead = 0;
for (const pixels of painted) {
  let top = CEL.h;
  for (let y = 0; y < CEL.h && top === CEL.h; y++) for (let x = 0; x < CEL.w; x++) if (alpha(pixels, x, y) >= OPAQUE) { top = y; break; }
  // The antlers and the head: the upper quarter of the standing figure.
  let sum = 0, count = 0;
  for (let y = top; y < top + (CEL.ground - top) / 4; y++) for (let x = 0; x < CEL.w; x++) {
    if (alpha(pixels, x, y) >= OPAQUE) { sum += x; count++; }
  }
  if (count > 0) ahead += Math.sign(sum / count - CEL.w / 2);
}
const mirror = ahead < 0;
console.log(`crossing-herd: the head leads on the ${mirror ? 'left; mirroring the cels' : 'right; kept as painted'} (${Math.abs(ahead)}/${FRAMES} cels agree)`);
const cels = mirror ? painted.map((pixels) => {
  const flopped = Buffer.alloc(pixels.length);
  for (let y = 0; y < CEL.h; y++) for (let x = 0; x < CEL.w; x++) pixels.copy(flopped, (y * CEL.w + CEL.w - 1 - x) * 4, (y * CEL.w + x) * 4, (y * CEL.w + x + 1) * 4);
  return flopped;
}) : painted;

const contactMask = (pixels) => Array.from({ length: CEL.w }, (_, x) => {
  for (let y = CEL.ground - 6; y <= CEL.ground; y++) if (alpha(pixels, x, y) >= OPAQUE) return true;
  return false;
});
/** How far the contacts of one cel moved back in the next, within `window` pixels of `expected`, or
 * null when no shift lines up most of them (a different foot is down). */
function sweep(from, to, expected, window) {
  const a = contactMask(from), b = contactMask(to);
  let best = 0, shift = 0;
  for (let d = Math.round(-expected - window); d <= Math.round(-expected + window); d++) {
    let overlap = 0;
    for (let x = 0; x < CEL.w; x++) if (a[x] && b[x + d]) overlap++;
    if (overlap > best || (overlap === best && Math.abs(d + expected) < Math.abs(shift + expected))) { best = overlap; shift = d; }
  }
  const size = Math.min(a.filter(Boolean).length, b.filter(Boolean).length);
  return best > 0 && best >= size / 2 ? -shift : null;
}

// The painted stance: how far the planted hoof moves back from each grounded cel to the next.
const paintedSweep = new Map(GROUNDED.map((cel) => [cel, sweep(cels[cel], cels[(cel + 1) % FRAMES], 0, 15)]));
const runs = [[]];
for (const cel of GROUNDED) {
  if (paintedSweep.get(cel) === null) runs.push([]);
  else runs.at(-1).push(cel);
}
// The shear at the ground line for each cel, in pixels, positive back: within a run each transition adds
// what the painting lacks of an even pace, centred so the hoof lands as far ahead as it leaves behind,
// then the forefeet's run moved forward and the hind feet's back by `balance` / 2 each (below).
const correction = new Map();
function shearFor(balance) {
  const shear = new Array(FRAMES).fill(0);
  const stance = new Set();
  for (const [index, run] of runs.filter((r) => r.length > 0).entries()) {
    const steps = run.map((cel) => EVEN - paintedSweep.get(cel) + (correction.get(cel) ?? 0));
    let at = -steps.reduce((sum, step) => sum + step, 0) / 2 + (index === 0 ? -balance / 2 : balance / 2);
    shear[run[0]] = at;
    for (const [i, cel] of run.entries()) {
      at += steps[i];
      shear[(cel + 1) % FRAMES] = at;
      stance.add(cel).add((cel + 1) % FRAMES);
    }
  }
  // One cel in the air on each side carries half the shear, so the legs swing into and out of it.
  for (let cel = 0; cel < FRAMES; cel++) {
    if (stance.has(cel)) continue;
    const before = (cel + FRAMES - 1) % FRAMES, after = (cel + 1) % FRAMES;
    shear[cel] = ((stance.has(before) ? shear[before] : 0) + (stance.has(after) ? shear[after] : 0)) / 2;
  }
  return shear;
}

/** The belly: the lowest row as wide as 40 % of the widest, above which nothing is sheared. */
function belly(pixels) {
  const widths = Array.from({ length: CEL.h }, (_, y) => {
    let n = 0;
    for (let x = 0; x < CEL.w; x++) if (alpha(pixels, x, y) >= OPAQUE) n++;
    return n;
  });
  const widest = Math.max(...widths);
  for (let y = CEL.ground; y >= 0; y--) if (widths[y] >= .4 * widest) return y;
  return 0;
}

/** Shifts each row under the belly back in proportion to its depth, sampling with premultiplied alpha. */
function shearLegs(pixels, amount) {
  if (amount === 0) return pixels;
  const top = belly(pixels);
  const out = Buffer.alloc(pixels.length);
  for (let y = 0; y < CEL.h; y++) {
    const offset = amount * Math.max(0, Math.min(1, (y - top) / (CEL.ground - top)));
    for (let x = 0; x < CEL.w; x++) {
      const source = x + offset, left = Math.floor(source), t = source - left;
      const sample = [0, 0, 0, 0];
      for (const [sx, weight] of [[left, 1 - t], [left + 1, t]]) {
        if (sx < 0 || sx >= CEL.w || weight === 0) continue;
        const i = (y * CEL.w + sx) * 4, a = pixels[i + 3] * weight;
        sample[0] += pixels[i] * a; sample[1] += pixels[i + 1] * a; sample[2] += pixels[i + 2] * a; sample[3] += a;
      }
      const o = (y * CEL.w + x) * 4;
      if (sample[3] > 0) for (let c = 0; c < 3; c++) out[o + c] = Math.round(sample[c] / sample[3]);
      out[o + 3] = Math.round(sample[3]);
    }
  }
  return out;
}
// Where one foot lifts as another lands, the new contact should come down one even step behind the old
// one, so the blob on the road neither jumps forward nor slides back as the feet change over. The
// shift of the contacts across that change, against an even step, sets how far the two runs move apart.
// And the shear bends a leg a little short of its hoof, and the contacts of a gathered cel are several
// feet: what the swept cels actually measure is fed back until every step is within a pixel of even.
const changeover = GROUNDED.find((cel) => paintedSweep.get(cel) === null);
let balance = 0, shear = shearFor(0), swept = cels.map((pixels, cel) => shearLegs(pixels, shear[cel]));
for (let pass = 0; pass < 5; pass++) {
  let off = 0;
  const across = changeover === undefined ? null : sweep(swept[changeover], swept[(changeover + 1) % FRAMES], EVEN, 30);
  if (across !== null && Math.abs(across - EVEN) >= 1) { balance += EVEN - across; off++; }
  for (const cel of runs.flat()) {
    const measured = sweep(swept[cel], swept[(cel + 1) % FRAMES], EVEN, 15);
    if (measured === null || Math.abs(measured - EVEN) < 1) continue;
    correction.set(cel, (correction.get(cel) ?? 0) + EVEN - measured);
    off++;
  }
  if (off === 0) break;
  shear = shearFor(balance);
  swept = cels.map((pixels, cel) => shearLegs(pixels, shear[cel]));
}
console.log(`crossing-herd: legs sheared at the ground line by [${shear.map((s) => s.toFixed(1)).join(', ')}]`);

// Nothing painted may fall outside the cut, not even a faint antler tip: the cut would clip it.
for (const [cel, pixels] of swept.entries()) {
  for (let y = 0; y < CEL.h; y++) for (let x = 0; x < CEL.w; x++) {
    const inside = x >= CUT.left && x < CUT.left + CUT.width && y >= CUT.top && y < CUT.top + CUT.height;
    if (!inside && alpha(pixels, x, y) > 0) fail(`cel ${cel} paints at ${x},${y}, outside the cut ${JSON.stringify(CUT)}`);
  }
}

// Where each cel touches the ground: clusters of opaque pixels on the last rows above the ground
// line, as offsets from the centre line in pixels of the cel.
for (const [cel, pixels] of swept.entries()) {
  const hooves = [];
  for (let x = 0; x < CEL.w; x++) {
    let down = false;
    for (let y = CEL.ground - 8; y <= CEL.ground && !down; y++) down = alpha(pixels, x, y) >= OPAQUE;
    if (!down) continue;
    const last = hooves.at(-1);
    if (last && x - last[1] <= 6) last[1] = x;
    else hooves.push([x, x]);
  }
  const offsets = hooves.map(([a, b]) => Math.round((a + b) / 2 - CEL.w / 2));
  console.log(`  cel ${String(cel).padStart(2)}: ground contact at ${offsets.map((x) => (x > 0 ? '+' : '') + x).join(', ')}`);
}

// The body's travel that keeps the planted hoof in place on the swept cels, measured afresh.
const pace = Array.from({ length: FRAMES }, () => "'leap'");
for (const cel of GROUNDED) {
  const measured = sweep(swept[cel], swept[(cel + 1) % FRAMES], EVEN, 15);
  pace[cel] = measured === null ? 'null' : String(Math.max(0, measured));
}
console.log(`crossing-herd: body travel per grounded cel (PACE in src/scenes/crossing.ts, aiming at ${EVEN.toFixed(1)}): [${pace.join(', ')}]`);

const rows = Math.ceil(FRAMES / COLUMNS);
const width = COLUMNS * CUT.width, height = rows * CUT.height;
const layout = await Promise.all(swept.map(async (pixels, cel) => ({
  input: await sharp(pixels, { raw: { width: CEL.w, height: CEL.h, channels: 4 } }).extract(CUT).png().toBuffer(),
  left: (cel % COLUMNS) * CUT.width,
  top: Math.floor(cel / COLUMNS) * CUT.height,
})));
// Lossy colour with lossless-grade alpha: the hooves and antler tips are thin, and a soft alpha edge
// is what lets the downscaled cel sit on the plate without a halo.
await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(layout)
  .webp({ quality: 90, alphaQuality: 100, effort: 6, smartSubsample: true })
  .toFile(fileURLToPath(OUT))
  .catch((error) => fail(`cannot write ${fileURLToPath(OUT)}: ${error.message}`));
console.log(`crossing-herd: wrote ${FILE} (${width}x${height}, ${COLUMNS}x${rows} cels of ${CUT.width}x${CUT.height})`);

// Read the manifest only now: other tools rewrite it too, and this one should not undo them.
const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
manifest[KEY] = { file: FILE, w: width, h: height };
await writeFile(MANIFEST, JSON.stringify(manifest, null, 2));
console.log(`crossing-herd: registered ${KEY} in public/assets/manifest.json`);
