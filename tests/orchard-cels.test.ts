import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import layout from '../src/render/orchard-cels.json';
import { FIGHT_PIECES, FIGHT_SPRITE, PAINTED, drawDrops, drawRabbitFight, fighting, jerks, wrenched } from '../src/render/orchard-fight';
import { outside, recorder, type Log } from './canvas';

// The orchard's painted cels (tools/orchard-cels.py): what the scene relies on when it picks a cel.

type Entry = { sprite: string; columns: number; frames: number; cellW: number; cellH: number };
const SETS = layout as unknown as Record<string, Entry>;
const listing = manifest as unknown as Record<string, { file: string; w: number; h: number }>;

const rgba = async (file: string, size?: { width: number; height: number }) => {
  const image = sharp(`public/assets/${file}`).ensureAlpha();
  const resized = size ? image.resize(size.width, size.height, { fit: 'fill' }) : image;
  return resized.raw().toBuffer({ resolveWithObject: true });
};

/** One cel of a set, as RGBA bytes. */
const cel = async (set: string, frame: number) => {
  const entry = SETS[set]!;
  const { data, info } = await rgba(listing[entry.sprite]!.file);
  const left = (frame % entry.columns) * entry.cellW;
  const top = Math.floor(frame / entry.columns) * entry.cellH;
  const out = new Uint8Array(entry.cellW * entry.cellH * 4);
  for (let y = 0; y < entry.cellH; y++) out.set(data.subarray(((top + y) * info.width + left) * 4, ((top + y) * info.width + left + entry.cellW) * 4), y * entry.cellW * 4);
  return out;
};

/** Mean colour difference over the pixels both pictures paint. */
const meanDiff = (a: Uint8Array, b: Uint8Array) => {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3]! < 200 || b[i + 3]! < 200) continue;
    sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
    n++;
  }
  return { diff: sum / 3 / Math.max(1, n), n };
};

const luma = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b;

/** How warm the light fur of a rabbit cel is (red over green), and how much of the animal is salmon skin. */
const coat = (pixels: Uint8Array) => {
  let warmth = 0;
  let fur = 0;
  let salmon = 0;
  let n = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3]! <= 200) continue;
    const [r, g, b] = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    n++;
    if (luma(r, g, b) > 185) {
      warmth += r - g;
      fur++;
    }
    if (r > 120 && r > 1.45 * g && b > 0.35 * r) salmon++;
  }
  return { warmth: warmth / fur, salmon: salmon / n };
};

describe('the orchard cels', () => {
  it('lays every set out in the atlas the layout describes', () => {
    for (const [name, entry] of Object.entries(SETS)) {
      const art = listing[entry.sprite];
      expect(art, name).toBeDefined();
      expect(art!.w, name).toBe(entry.columns * entry.cellW);
      expect(art!.h, name).toBe(Math.ceil(entry.frames / entry.columns) * entry.cellH);
    }
  });

  it('pulls the knot from the very bitten arm the scene shows before it', async () => {
    for (const [set, frame, older] of [['tie', 0, 'orchard_arm_bitten']] as const) {
      const entry = SETS[set]!;
      const painted = await cel(set, frame);
      const { data } = await rgba(listing[older]!.file, { width: entry.cellW, height: entry.cellH });
      const { diff, n } = meanDiff(painted, data);
      expect(n, set).toBeGreaterThan(entry.cellW * entry.cellH * 0.3);
      // Resampling alone leaves about 8 here; another painting of the same arm (the tied one) is near 37.
      expect(diff, set).toBeLessThan(15);
    }
  });

  it('splits the guard arm into an arm without the rabbit and the rabbit alone, which together are the older painting', async () => {
    const entry = SETS.guard!;
    const [arm, rabbit] = await Promise.all([cel('guard', 0), cel('guard', 1)]);
    const { data: older } = await rgba(listing.orchard_arm_guard!.file, { width: entry.cellW, height: entry.cellH });
    // Laid one over the other as the scene draws them while the rabbit hangs on: the older painting, the rabbit in
    // another coat (below) but as light and as dark at every point.
    const together = new Uint8Array(arm.length);
    const beside = new Uint8Array(arm.length);
    let rabbitPixels = 0;
    let bareUnderRabbit = 0;
    let shade = 0;
    for (let i = 0; i < arm.length; i += 4) {
      const ra = rabbit[i + 3]! / 255;
      const aa = arm[i + 3]! / 255;
      const out = ra + aa * (1 - ra);
      for (let c = 0; c < 3; c++) together[i + c] = out > 0 ? (rabbit[i + c]! * ra + arm[i + c]! * aa * (1 - ra)) / out : 0;
      together[i + 3] = out * 255;
      if (rabbit[i + 3]! < 10) beside.set(together.subarray(i, i + 4), i);
      if (rabbit[i + 3]! > 200) {
        rabbitPixels++;
        shade += Math.abs(luma(together[i]!, together[i + 1]!, together[i + 2]!) - luma(older[i]!, older[i + 1]!, older[i + 2]!));
        if (arm[i + 3]! < 60) bareUnderRabbit++;
      }
    }
    expect(meanDiff(beside, older).diff).toBeLessThan(6);
    // Resampling alone leaves about 6 here; the same drawing four pixels aside is near 38.
    expect(shade / rabbitPixels).toBeLessThan(12);
    // Torn off, it leaves no rabbit behind: most of where it was is empty on the arm layer.
    expect(rabbitPixels).toBeGreaterThan(20000);
    expect(bareUnderRabbit / rabbitPixels).toBeGreaterThan(0.6);
  });

  it('gives the rabbit on the arm, and falling off it, the coat of the one that turned round', async () => {
    const turned = coat(await cel('turn', 5));
    for (const [set, frame] of [['guard', 1], ['tumble', 0], ['tumble', 1], ['tumble', 2], ['tumble', 3], ['tumble', 4], ['tumble', 5]] as const) {
      const worn = coat(await cel(set, frame));
      // In the colours it was painted in, its fur is 4 to 8 redder, and its salmon ears and pads are up to a ninth of it.
      expect(Math.abs(worn.warmth - turned.warmth), `${set} ${frame}`).toBeLessThan(3.5);
      expect(worn.salmon, `${set} ${frame}`).toBeLessThan(0.035);
    }
  });
});

describe('the rabbit fighting on the arm', () => {
  const sheet = { img: {} as CanvasImageSource };
  const FRAME = 1 / 60;
  /** It hangs there for as long as the infection takes to reach his shoulder, if he does nothing. */
  const WHOLE = 38;
  const drawn = (t: number, tugs: readonly number[] = []): Log => {
    const canvas = recorder();
    drawRabbitFight(canvas.ctx, sheet, fighting(t, tugs));
    drawDrops(canvas.ctx, t, tugs);
    expect(canvas.depth(), `at ${t}`).toBe(0);
    return canvas.log;
  };
  const times = (from: number, to: number, every = FRAME): number[] => Array.from({ length: Math.round((to - from) / every) }, (_, i) => from + i * every);

  /** Where a point of the cel is now, by the square of its body that it is painted on. */
  const pointOf = (log: Log, [x, y]: readonly [number, number]): readonly [number, number] => {
    const [sx, sy, , , left, top] = FIGHT_PIECES.trunk!;
    const at = log.findIndex(([name, , u, v, w, h]) => name === 'drawImage'
      && (u as number) <= sx + x - left && (u as number) + (w as number) > sx + x - left && (v as number) <= sy + y - top && (v as number) + (h as number) > sy + y - top);
    const [, a, b, c, d, e, f] = log[at - 1] as [string, ...number[]] as [string, number, number, number, number, number, number];
    const [, , u, v] = log[at] as [string, unknown, number, number];
    const [px, py] = [sx + x - left - u, sy + y - top - v];
    return [a * px + c * py + e, b * px + d * py + f];
  };

  it('is, laid down as it was painted, the animal that hung there before', async () => {
    const art = listing[FIGHT_SPRITE]!;
    expect(outside(FIGHT_PIECES, art)).toEqual([]);
    const { cellW, cellH } = SETS.guard!;
    const [painted, { data }] = await Promise.all([cel('guard', 1), rgba(art.file)]);
    const laid = new Uint8Array(cellW * cellH * 4);
    for (const [name, [sx, sy, w, h, left, top]] of Object.entries(FIGHT_PIECES)) {
      if (name.startsWith('eye') || name === 'unbitten') continue;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const from = ((sy + y) * art.w + sx + x) * 4;
        const to = ((top + y) * cellW + left + x) * 4;
        const alpha = data[from + 3]! / 255;
        for (let c = 0; c < 3; c++) laid[to + c] = data[from + c]! * alpha + laid[to + c]! * (1 - alpha);
        laid[to + 3] = (alpha + laid[to + 3]! / 255 * (1 - alpha)) * 255;
      }
    }
    const { diff, n } = meanDiff(laid, painted);
    expect(n).toBeGreaterThan(50000);
    expect(diff).toBeLessThan(3);
    expect(drawn(0).length).toBeGreaterThan(0);
    const still = recorder();
    drawRabbitFight(still.ctx, sheet, PAINTED);
    for (const point of [[251, 296], [120, 230], [60, 330]] as const) expect(Math.hypot(...pointOf(still.log, point).map((v, i) => v - point[i]!))).toBeLessThan(.01);
  });

  it('keeps its teeth in the sleeve, whatever the rest of it does', () => {
    let rump = 0;
    for (const t of times(0, WHOLE, .05)) {
      const tugs = times(1, 3, .17).filter(at => at <= t);
      const pose = fighting(t, tugs);
      const log = drawn(t, tugs);
      const [x, y] = pointOf(log, [251, 296]);
      expect(Math.hypot(x - 251, y - 296), `at ${t}`).toBeLessThan(3);
      expect(Math.abs(pose.head), `at ${t}`).toBeLessThanOrEqual(5);
      const [tail, low] = pointOf(log, [60, 330]);
      rump = Math.max(rump, Math.hypot(tail - 60, low - 330));
    }
    expect(rump).toBeGreaterThan(30);
  });

  it('fights in bursts, with a stillness after each, and no two of them alike', () => {
    const back = times(0, 33).map(t => fighting(t, []).back);
    // A stillness: a fifth of a second in which its back hardly turns. It comes to one every second or so.
    const moves = back.slice(1).map((now, i) => Math.abs(now - back[i]!) > .12);
    const stills = moves.flatMap((_, i) => (i > 0 && moves[i - 1] && moves.slice(i, i + 12).every(one => !one) ? [i * FRAME] : []));
    expect(stills.length).toBeGreaterThan(20);
    for (const [i, at] of stills.slice(1).entries()) expect(at - stills[i]!, `after ${stills[i]} s`).toBeLessThan(2);
    // And it never goes through the same seconds again: whatever it is laid over of itself, it is elsewhere.
    for (let shift = 30; shift < 720; shift += 6) {
      const apart = back.slice(24, 1200).map((now, i) => Math.abs(now - back[i + 24 + shift]!));
      expect(apart.reduce((x, y) => x + y) / apart.length, `${shift} pictures later`).toBeGreaterThan(1.2);
    }
  });

  it('is drawn out by each pull of the arm and comes back, and hangs lower the harder he pulls', () => {
    // In the stillness after its first burst.
    const still = times(1, 2).find(t => times(t - .05, t + .15).every(at => Math.abs(fighting(at, []).pull) < .3))!;
    const out = (since: number): number => fighting(still + since, [still]).pull - fighting(still + since, []).pull;
    const furthest = Math.max(...times(0, .15).map(out));
    expect(furthest).toBeGreaterThan(10);
    expect(furthest).toBeLessThan(15);
    expect(Math.abs(out(.3))).toBeLessThan(4);
    const low = (pulls: number): number => fighting(still + .15, Array.from({ length: pulls }, (_, i) => still - i * .15)).rump;
    expect(low(5)).toBeLessThan(low(1) - 3);
    // His arm is where it was painted until its teeth are in it, goes with the pull, and comes back to its place.
    expect(wrenched(-.05, [])).toEqual({ x: 0, y: 0, turn: 0 });
    expect(wrenched(still + .05, [still]).x).toBeGreaterThan(15);
    expect(Math.abs(wrenched(still + .45, [still]).x - wrenched(still + .45, []).x)).toBeLessThan(4);
  });

  it('hangs on a sleeve that was whole until then: no blood where the tear was painted, and the same cloth round it', async () => {
    const art = listing[FIGHT_SPRITE]!, [sx, sy, w, h, left, top] = FIGHT_PIECES.unbitten!;
    const [torn, { data }] = await Promise.all([cel('guard', 0), rgba(art.file)]);
    // Brighter than the brown of the folds.
    const bleeds = (r: number, g: number): boolean => r > 130 && r > 2.4 * g;
    let before = 0, after = 0, rim = 0, apart = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const from = ((sy + y) * art.w + sx + x) * 4, to = ((top + y) * SETS.guard!.cellW + left + x) * 4, cover = data[from + 3]! / 255;
      if (torn[to + 3]! < 200) continue;
      const [was, now] = [[0, 1, 2].map(c => torn[to + c]!), [0, 1, 2].map(c => data[from + c]! * cover + torn[to + c]! * (1 - cover))] as [number[], number[]];
      before += +bleeds(was[0]!, was[1]!);
      after += +bleeds(now[0]!, now[1]!);
      if (cover > .02 && cover < .2) { rim++; apart += was.reduce((sum, one, c) => sum + Math.abs(one - now[c]!), 0) / 3; }
    }
    expect(before).toBeGreaterThan(2000);
    expect(after / before).toBeLessThan(.005);
    expect(apart / rim).toBeLessThan(6);
  });

  it('narrows its eye with the effort, shuts it as it shakes, and looks again with each stillness', () => {
    const eye = (t: number, tugs: readonly number[] = []): string => {
      const over = drawn(t, tugs).flatMap(([name, , x, y]) => (name === 'drawImage' ? [`${x},${y}`] : []));
      return ['eyeNarrowed', 'eyeShut'].find(lid => over.includes(`${FIGHT_PIECES[lid]![0]},${FIGHT_PIECES[lid]![1]}`)) ?? 'open';
    };
    const seen = times(0, 12).map(t => eye(t));
    const share = (lid: string): number => seen.filter(one => one === lid).length / seen.length;
    for (const lid of ['open', 'eyeNarrowed', 'eyeShut']) expect(share(lid), lid).toBeGreaterThan(.12);
    expect(share('open')).toBeGreaterThan(.4);
    // It never goes from open to shut without the one between, which is what makes it a lid that comes down.
    expect(seen.some((lid, i) => i > 0 && lid === 'eyeShut' && seen[i - 1] === 'open')).toBe(false);
    const still = times(1, 2).find(t => times(t - .1, t + .3).every(at => eye(at) === 'open'))!;
    expect(eye(still + .08, [still])).toBe('eyeNarrowed');
    // Pulled at again and again, it does not blink.
    const series = [0, .22, .44, .66].map(late => still + late);
    for (const t of times(still + .08, still + .9)) expect(eye(t, series), `at ${t - still}`).not.toBe('open');
  });

  it('lets the drops that are in the air fall as they were falling when he pulls again', () => {
    const drops = (t: number, tugs: readonly number[]): string[] => {
      const { ctx, log } = recorder();
      drawDrops(ctx, t, tugs);
      return log.flatMap(([name, x, y]) => (name === 'translate' ? [`${x},${y}`] : []));
    };
    const jerk = times(1, 5).find(t => jerks(t) > jerks(t - FRAME))!, t = jerk + .2;
    const falling = drops(t, []), pulled = drops(t, [t - .05]);
    expect(falling.length).toBeGreaterThan(5);
    expect(pulled.length).toBeGreaterThan(falling.length);
    for (const drop of falling) expect(pulled).toContain(drop);
  });

  it('is the same picture at the same second, and holds over the whole infection', () => {
    for (const t of times(0, WHOLE, .31)) expect(drawn(t, [1, 1.2, 1.4])).toEqual(drawn(t, [1, 1.2, 1.4]));
    expect(jerks(0)).toBe(0);
    for (const t of times(0, WHOLE - 1, .5)) expect(jerks(t + 1)).toBeGreaterThanOrEqual(jerks(t));
    expect(jerks(WHOLE) - jerks(WHOLE - 2)).toBeGreaterThan(0);
  });
});
