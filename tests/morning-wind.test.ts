import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { morningPicture, type Picture } from '../src/core/pictures';
import type { Piece, Pieces } from '../src/render/cutout';
import { GARDEN, MorningWind, windArt } from '../src/render/morning-wind';
import LAYOUT from '../src/render/morning-wind.json';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: Key) => (env.hidden.has(key) ? undefined : { ...manifest[key], img: { key } }),
}));
/** The canvases that a garden keeps aside: first the painting without what moves in it, then the picture that is seen. */
interface Aside { readonly log: Log }
const asides: Aside[] = [];
vi.stubGlobal('document', {
  createElement: () => {
    const { ctx, log } = recorder();
    const canvas = { width: 0, height: 0, log, getContext: () => ctx };
    Object.assign(ctx, { canvas });
    asides.push(canvas);
    return canvas;
  },
});

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
  asides.length = 0;
});

const PIECES = LAYOUT.pieces as unknown as Pieces;
const TALL = LAYOUT.tall as unknown as Pieces;
const ROOTS = LAYOUT.roots as unknown as Readonly<Record<string, readonly [x: number, y: number]>>;
const BESIDE = LAYOUT.beside as Readonly<Record<string, readonly string[]>>;
const FRAME = { x: 0, y: 0, ...GARDEN };
const seconds = (from: number, to: number, step = 1 / 60): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const YARD = ['net', 'horn', 'lamp', 'barrier', 'gate'] as const;
/** Every garden that the nights can leave. */
const GARDENS: Readonly<Record<string, Picture>> = {
  'after the first night': morningPicture(1),
  'after the first night, all of the yard in it': morningPicture(1, { yard: YARD }),
  'with the strip alone': morningPicture(2),
  'with the mower left on the grass': morningPicture(2, { stopped: ['mower'] }),
  'after the migration, all of the yard in it': morningPicture(4, { stopped: ['mower'], yard: YARD }),
  'with the prints of the pack and the gate down': morningPicture(6, { stopped: ['mower'], yard: ['gate'], pack: true }),
  'with the lectern': morningPicture(7, { stopped: ['mower', 'mayor'], yard: ['barrier', 'gate'] }),
  'with one arm': morningPicture(5, { stopped: ['mower'], armless: true }),
};
const MOWN = GARDENS['with the mower left on the grass']!, WILD = GARDENS['after the first night']!;

/** What was last drawn in each part of the picture of a garden, by the box of that part. */
type Parts = ReadonlyMap<string, Log>;
/** A garden that is watched: what each second leaves of its picture, and which parts of it that second drew anew. */
function watched(picture: Picture, drops = false): { readonly at: (time: number) => Parts; readonly anew: string[] } {
  const wind = new MorningWind(picture, drops), parts = new Map<string, Log>(), anew: string[] = [];
  const at = (time: number): Parts => {
    const { ctx, log, depth } = recorder();
    expect(wind.draw(ctx, FRAME, time)).toBe(true);
    expect(depth(), 'the canvas is left as it was found').toBe(0);
    const [garden, ...more] = log.filter(([call]) => call === 'drawImage');
    expect(more, 'the garden is drawn as one picture').toEqual([]);
    anew.length = 0;
    let deep = 0, part: Log = [];
    for (const call of (garden![1] as Aside).log.splice(0)) {
      if (call[0] === 'save' && deep++ === 0) part = [];
      part.push(call);
      if (call[0] !== 'restore' || --deep > 0) continue;
      const box = part.find(([name]) => name === 'rect')!.slice(1).join(' ');
      parts.set(box, part);
      anew.push(box);
    }
    return parts;
  };
  return { at, anew };
}

type Point = readonly [x: number, y: number];
type Matrix = readonly [number, number, number, number, number, number];
const times = ([A, B, C, D, E, F]: Matrix, [a, b, c, d, e, f]: Matrix): Matrix =>
  [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
const MOVES: Readonly<Record<string, (...args: number[]) => Matrix>> = {
  translate: (x = 0, y = 0) => [1, 0, 0, 1, x, y],
  rotate: (turn = 0) => [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0],
  scale: (x = 1, y = 1) => [x, 0, 0, y, 0, 0],
  transform: (...given) => given as unknown as Matrix,
};
/** A piece that was drawn in a part of the picture, where its corners came out on the painting, and how much of it is seen. */
interface Laid { readonly name: string; readonly part: string; readonly corners: readonly Point[]; readonly alpha: number }

/** Which piece is at a place of a sheet. */
const named = new Map<string, string>();
function nameOf(sheet: string, x: number, y: number): string {
  const place = `${sheet} ${x} ${y}`;
  const name = named.get(place) ?? Object.entries(sheet === 'morning_wind' ? PIECES : TALL).find(([, [left, top]]) => x === left && y === top)![0];
  named.set(place, name);
  return name;
}

function laid(parts: Parts): Laid[] {
  const found: Laid[] = [];
  for (const [part, log] of parts) {
    let at: Matrix = [1, 0, 0, 1, 0, 0], alpha = 1;
    const saved: (readonly [Matrix, number])[] = [];
    for (const [call, ...args] of log) {
      if (call === 'save') saved.push([at, alpha]);
      else if (call === 'restore') [at, alpha] = saved.pop()!;
      else if (call === '=globalAlpha') alpha = args[0] as number;
      else if (MOVES[call]) at = times(at, MOVES[call](...(args as number[])));
      else if (call === 'drawImage' && args.length === 9 && 'key' in (args[0] as object)) {
        const [img, sx, sy, , , x, y, w, h] = args as [{ key: string }, ...number[]];
        const corner = (px: number, py: number): Point => [at[0] * px + at[2] * py + at[4], at[1] * px + at[3] * py + at[5]];
        found.push({ name: nameOf(img.key, sx!, sy!), part, alpha, corners: [corner(x!, y!), corner(x! + w!, y!), corner(x! + w!, y! + h!), corner(x!, y! + h!)] });
      }
    }
  }
  return found;
}
const painted = (name: string): readonly Point[] => {
  const [, , w, h, x, y] = (PIECES[name] ?? TALL[name])!;
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
};
const apart = (a: readonly Point[], b: readonly Point[]): number => Math.max(...a.map(([x, y], i) => Math.hypot(x - b[i]![0], y - b[i]![1])));
const isStem = (name: string): boolean => /^(tuft|mown|tall|fox|umbel)-/.test(name);
/** How far to the right the top of each tuft of grass has gone. */
function tips(parts: Parts): Map<string, number> {
  const highest = new Map<string, number>();
  for (const { name, corners } of laid(parts)) if (/^(tuft|mown|tall)-/.test(name)) highest.set(name.split('.')[0]!, corners[0]![0] - painted(name)[0]![0]);
  return highest;
}

describe('what was cut out of the garden', () => {
  it('lies inside its two sheets, and is warmed with the painting it is laid over', () => {
    expect(outside(PIECES, manifest.morning_wind)).toEqual([]);
    expect(outside(TALL, manifest.morning_wind_tall)).toEqual([]);
    for (const picture of Object.values(GARDENS)) {
      const needed = new Set(laid(watched(picture).at(3)).map(({ name }) => (name in TALL ? 'morning_wind_tall' : 'morning_wind')));
      expect(windArt(picture)).toEqual([...needed].sort());
    }
  });

  it.each([['the garden before the strip', 'mown', undefined], ['the garden after it', 'tall', 'morning_strip']] as const)('is %s again when it is laid back where it was', async (_, other, strip) => {
    const raw = (key: Key) => sharp(`public/assets/${manifest[key].file}`).ensureAlpha().raw().toBuffer();
    const lay = (to: Float32Array, art: Uint8Array, wide: number, [sx, sy, w, h, left, top]: Piece, touched?: Uint8Array): void => {
      for (let y = 0; y < Math.min(h, GARDEN.h - top); y++) for (let x = 0; x < Math.min(w, GARDEN.w - left); x++) {
        const from = ((sy + y) * wide + sx + x) * 4, at = ((top + y) * GARDEN.w + left + x) * 4, alpha = art[from + 3]! / 255;
        if (touched && alpha > 0) touched[at / 4] = 1;
        for (let c = 0; c < 3; c++) to[at + c] = to[at + c]! * (1 - alpha) + art[from + c]! * alpha;
      }
    };
    const [plate, art, tall] = await Promise.all([raw('plate_morning_base'), raw('morning_wind'), raw('morning_wind_tall')]);
    const painting = Float32Array.from(plate), touched = new Uint8Array(plate.length / 4);
    if (strip) {
      const { w, h, x, y } = manifest[strip];
      lay(painting, await raw(strip), w, [0, 0, w, h, x, y]);
    }
    const again = Float32Array.from(painting), pieces = [...Object.entries(PIECES), ...Object.entries(TALL)].filter(([name]) => !name.includes(other) && !/^(air|bank|gleam)/.test(name));
    for (const floor of [true, false]) for (const [name, piece] of pieces) {
      if (name.startsWith('floor-') === floor) lay(again, name in TALL ? tall : art, manifest[name in TALL ? 'morning_wind_tall' : 'morning_wind'].w, piece, touched);
    }
    let count = 0, sum = 0, far = 0;
    touched.forEach((is, i) => {
      if (!is) return;
      const off = Math.max(...[0, 1, 2].map((c) => Math.abs(again[i * 4 + c]! - painting[i * 4 + c]!)));
      count++;
      sum += off;
      if (off > 24) far++;
    });
    expect(count).toBeGreaterThan(80_000);
    // The packing of the pictures alone leaves 4 to 5; a piece one pixel aside is beyond 10.
    expect(sum / count).toBeLessThan(5.5);
    expect(far / count).toBeLessThan(.002);
  });
});

describe('a gust over the garden', () => {
  it('finds the painting at rest, and a second is always the same picture, whatever was seen before it', () => {
    for (const picture of Object.values(GARDENS)) {
      for (const { name, corners } of laid(watched(picture).at(0))) expect(apart(corners, painted(name)), name).toBeLessThan(1e-6);
      const long = watched(picture);
      for (const time of [3.2, 41.7]) {
        for (const before of [time - .03, time - .3, time + 5]) long.at(before);
        // The mist is on a canvas of its own garden.
        const drawing = (parts: Parts): string => JSON.stringify([...parts].map(([part, log]) => [part, log.filter(([, img]) => !(img as Aside | undefined)?.log)]));
        expect(drawing(long.at(time))).toBe(drawing(watched(picture).at(time)));
      }
    }
  });

  it('comes in by the gate, crosses the tall grass to the porch, and is gone', () => {
    const { at } = watched(MOWN), first = new Map<string, number>();
    let high = 0;
    for (const time of seconds(0, 9, .05)) for (const [name, gone] of tips(at(time))) {
      high = Math.max(high, gone);
      if (gone > 2 && !first.has(name)) first.set(name, time);
    }
    expect(high).toBeGreaterThan(10);
    const reached = (from: number, to: number): number[] => [...first].filter(([name]) => ROOTS[name]![0] >= from && ROOTS[name]![0] < to).map(([, time]) => time);
    const [by, middle, far] = [reached(390, 560), reached(640, 860), reached(960, 1150)].map((all) => all.reduce((sum, time) => sum + time, 0) / all.length) as [number, number, number];
    expect(middle - by).toBeGreaterThan(.8);
    expect(far - middle).toBeGreaterThan(.8);
    expect(Math.max(...[...tips(at(9.6)).values()].map(Math.abs))).toBeLessThan(high / 5);
  });

  it('is followed by weaker ones, and never by the same wait twice', () => {
    const { at } = watched(MOWN), peaks: { at: number; gone: number }[] = [];
    let [before, last] = [0, 0];
    for (const time of seconds(0, 80, .1)) {
      const gone = Math.max(...tips(at(time)).values());
      if (last > before && last > gone && last > 4 && time - (peaks.at(-1)?.at ?? -9) > 5) peaks.push({ at: time, gone: last });
      [before, last] = [last, gone];
    }
    expect(peaks.length).toBeGreaterThan(5);
    const waits = peaks.slice(1).map(({ at }, i) => at - peaks[i]!.at);
    expect(new Set(waits.map((wait) => wait.toFixed(0))).size).toBeGreaterThan(2);
    for (const { gone } of peaks.slice(1)) expect(gone).toBeLessThan(peaks[0]!.gone);
  });

  it('holds every stem by its foot, and lets nothing jump nor be cut at the edge of a part', () => {
    const wrong = new Set<string>();
    for (const picture of [MOWN, WILD]) {
      const { at } = watched(picture);
      let before = new Map<string, readonly Point[]>();
      for (const time of seconds(0, 18, 1 / 30)) {
        const pieces = laid(at(time)), now = new Map(pieces.map(({ name, part, corners }) => [`${name} in ${part}`, corners]));
        const boxes = [...new Set(pieces.map(({ part }) => part))].map((part) => ({ part, box: part.split(' ').map(Number) as [number, number, number, number] }));
        for (const { name, corners } of pieces) {
          const was = painted(name), xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
          if (isStem(name) && name.endsWith('.0') && apart(corners.slice(2), was.slice(2)) > .2) wrong.add(`${name} lets go of the ground`);
          if (name.startsWith('gleam')) continue;
          // Above this row and under that one, the painting is never seen.
          const [left, right, top, low] = [Math.min(...xs) + 1, Math.max(...xs) - 1, Math.max(77, Math.min(...ys)) + 1, Math.min(776, Math.max(...ys)) - 1];
          const across = boxes.filter(({ box: [x, y, w, h] }) => left < x + w && right > x && top < y + h && low > y);
          for (const { part } of across) if (!now.has(`${name} in ${part}`)) wrong.add(`${name} is not in ${part}`);
          const held = across.reduce((sum, { box: [x, y, w, h] }) => sum + (Math.min(right, x + w) - Math.max(left, x)) * (Math.min(low, y + h) - Math.max(top, y)), 0);
          if (held < .97 * (right - left) * (low - top)) wrong.add(`${name} leaves the parts that are drawn`);
        }
        for (const [name, corners] of now) if (apart(before.get(name) ?? corners, corners) > 4) wrong.add(`${name} jumps at ${time.toFixed(2)}`);
        before = now;
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it('turns light on the blades that it bends, and on nothing that is at rest', () => {
    const { at } = watched(MOWN), shine = (time: number): number => {
      let most = 0;
      for (const log of at(time).values()) log.forEach(([call, mode], i) => {
        if (call === '=globalCompositeOperation' && mode === 'lighter') most = Math.max(most, log[i + 1]![1] as number);
      });
      return most;
    };
    expect(shine(0)).toBe(0);
    expect(Math.max(...seconds(3, 5, .2).map(shine))).toBeGreaterThan(.1);
    expect(shine(9.9)).toBe(0);
  });

  it('drops for good on the morning whose report says so, while the mist goes on sliding in the valley', () => {
    const { at, anew } = watched(WILD, true);
    expect(Math.max(...seconds(2, 5, .1).flatMap((time) => [...tips(at(time)).values()]))).toBeGreaterThan(8);
    for (const { name, corners } of laid(at(15))) if (isStem(name)) expect(apart(corners, painted(name)), name).toBe(0);
    const drawn = seconds(15, 45).slice(1).map((time) => { at(time); return anew.map((part) => Number(part.split(' ')[1])); }).filter((tops) => tops.length > 0);
    expect(drawn.length).toBe(4 * 30);
    for (const top of drawn.flat()) expect(top).toBeLessThan(100);
  });

  it('is drawn twenty times a second at most, and not at all where everything is at rest', () => {
    const { at, anew } = watched(MOWN);
    const drawings = (from: number, to: number, grass = false): number => seconds(from, to).slice(1).filter((time) => { at(time); return anew.some((part) => !grass || Number(part.split(' ')[0]) > 300); }).length;
    at(0);
    expect(drawings(3, 4)).toBeGreaterThan(18);
    expect(drawings(4, 5)).toBeLessThanOrEqual(21);
    // The second gust has left, and the third is yet to come.
    at(23.5);
    expect(drawings(23.5, 25, true)).toBe(0);
  });
});

describe('the valley, the crow and the puddles', () => {
  it('has mist that always slides on, and the faster for a gust', () => {
    const { at } = watched(MOWN);
    at(0);
    const mist = asides.find(({ log }) => log.some(([call, mode]) => call === '=globalCompositeOperation' && mode === 'destination-in'))!;
    const bank = (): number => mist.log.splice(0).filter(([call, , x]) => call === 'drawImage' && typeof x === 'number').map(([, , x]) => x as number)[0]!;
    bank();
    const ways = [[9, 11], [3.5, 5.5]].map(([from, to]) => {
      const went = seconds(from!, to!, .25).map((time) => { at(time); return bank(); });
      went.slice(1).forEach((x, i) => expect(x).toBeGreaterThanOrEqual(went[i]!));
      return went.at(-1)! - went[0]!;
    });
    expect(ways[0]).toBeGreaterThan(8);
    expect(ways[1]).toBeGreaterThan(ways[0]! * 1.4);
  });

  it('has a crow that shakes its feathers once, after the first gust', () => {
    const { at } = watched(MOWN), larger = (time: number): number => {
      const [body] = laid(at(time)).filter(({ name }) => name === 'crow');
      const [[x, y], [nextX, nextY]] = body!.corners as [Point, Point];
      return Math.hypot(nextX - x, nextY - y) / PIECES.crow![2];
    };
    const shakes = seconds(0, 60, 1 / 24).filter((time) => larger(time) > 1.05);
    expect(shakes[0]).toBeGreaterThan(4);
    expect(shakes.at(-1)! - shakes[0]!).toBeLessThan(1);
  });

  it('has puddles that catch the light while a gust is over them', () => {
    const { at } = watched(MOWN), light = (time: number): number => Math.max(...laid(at(time)).filter(({ name }) => name.startsWith('gleam')).map(({ alpha }) => alpha));
    expect(light(0)).toBe(0);
    expect(Math.max(...seconds(2, 3.5, .25).map(light))).toBeGreaterThan(.5);
    expect(Math.max(...seconds(7.5, 9, .25).map(light))).toBeLessThan(.25);
  });
});

describe('what the nights have left in the garden', () => {
  it.each(Object.entries(GARDENS))('has nothing move over it %s', (_, picture) => {
    const { at } = watched(picture), still = new Set(picture.over.flatMap((layer) => BESIDE[layer] ?? []));
    for (const time of [0, 2.6, 4.1]) expect(laid(at(time)).map(({ name }) => name.replace(/\.\d+$|-\d$/, '')).filter((name) => still.has(name))).toEqual([]);
    // What stays still is laid once on the painting kept aside, over the strip and under what the night left.
    const order = asides[0]!.log.filter(([call]) => call === 'drawImage').map(([, img]) => (img as { key: string }).key);
    const things = picture.over.filter((name) => name !== 'morning_strip');
    expect(order.slice(order.length - things.length)).toEqual(things);
    if (picture.over.includes('morning_strip')) expect(order.slice(0, 2)).toEqual(['plate_morning_base', 'morning_strip']);
  });
});

describe('somebody who asked for less motion, or whose pictures have not come', () => {
  it('sees the painting itself', () => {
    for (const picture of Object.values(GARDENS)) {
      const { ctx, log } = recorder();
      env.calm = true;
      expect(new MorningWind(picture).draw(ctx, FRAME, 3)).toBe(false);
      env.calm = false;
      for (const missing of [picture.plate, ...picture.over, ...windArt(picture)]) {
        env.hidden.add(missing);
        expect(new MorningWind(picture).draw(ctx, FRAME, 3), missing).toBe(false);
        env.hidden.clear();
      }
      expect(log).toEqual([]);
    }
  });
});
