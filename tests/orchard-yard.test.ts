import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import manifest from '../public/assets/manifest.json';
import { PLACES } from '../src/core/orchard';
import type { Piece, Pieces } from '../src/render/cutout';
import { OPENING, barePlate, drawNearBough, drawNearGrass, drawStop, drawYard, forgetYard, overheard, rabbitAt, ripeAt } from '../src/render/orchard-yard';
import LAYOUT from '../src/render/orchard-yard.json';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: Key) => (env.hidden.has(key) ? undefined : { ...manifest[key], img: { key } }),
}));
// The pictures the scene keeps aside: a painting without what moves in it, the mist, the bough in two parts.
vi.stubGlobal('document', {
  createElement: () => {
    const { ctx, log } = recorder();
    return { width: 0, height: 0, dataset: {}, log, getContext: () => ctx };
  },
});

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
});

const YARD = LAYOUT.yard as unknown as Pieces;
const STOPS = LAYOUT.stops as unknown as Pieces;
const FRAME = 1 / 60;
const seconds = (from: number, to: number, step = FRAME): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

function drawn(draw: (ctx: CanvasRenderingContext2D) => void): Log {
  const { ctx, log, depth } = recorder();
  draw(ctx);
  expect(depth(), 'the canvas is left as it was found').toBe(0);
  return log;
}
const yardAt = (t: number, acts = OPENING): Log => drawn(ctx => drawYard(ctx, t, acts));
const stopAt = (stop: (typeof PLACES)[number], t: number, strength = 1): Log => drawn(ctx => drawStop(ctx, stop, t, strength));

type Point = readonly [x: number, y: number];
type Matrix = readonly [number, number, number, number, number, number];
const times = ([A, B, C, D, E, F]: Matrix, [a, b, c, d, e, f]: Matrix): Matrix =>
  [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
const STEPS: Readonly<Record<string, (...args: number[]) => Matrix>> = {
  translate: (x = 0, y = 0) => [1, 0, 0, 1, x, y],
  rotate: (turn = 0) => [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0],
  scale: (x = 1, y = 1) => [x, 0, 0, y, 0, 0],
  transform: (...given) => given as unknown as Matrix,
};

/** Where the corners of each picture came out, in the order they were drawn: the log of a canvas, played again. */
function laid(log: Log): { from: Point; corners: [Point, Point, Point, Point] }[] {
  let at: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: Matrix[] = [], pictures: ReturnType<typeof laid> = [];
  for (const [name, ...args] of log) {
    if (name === 'save') saved.push(at);
    else if (name === 'restore') at = saved.pop()!;
    else if (STEPS[name]) at = times(at, STEPS[name](...(args as number[])));
    else if (name === 'drawImage') {
      const [, sx, sy, , , x, y, w, h] = args as number[];
      const corner = (px: number, py: number): Point => [at[0] * px + at[2] * py + at[4], at[1] * px + at[3] * py + at[5]];
      pictures.push({ from: [sx!, sy!], corners: [corner(x!, y!), corner(x! + w!, y!), corner(x! + w!, y! + h!), corner(x!, y! + h!)] });
    }
  }
  return pictures;
}

/** The corners of every piece of a sheet that is in a picture, by its name. */
function found(log: Log, sheet: Pieces): Map<string, readonly Point[]> {
  const names = new Map(Object.entries(sheet).map(([name, [x, y]]) => [`${x} ${y}`, name]));
  return new Map(laid(log).flatMap(({ from, corners }) => {
    const name = names.get(from.join(' '));
    return name ? [[name, corners] as const] : [];
  }));
}
const apart = (a: readonly Point[], b: readonly Point[]): number => Math.max(...a.map(([x, y], i) => Math.hypot(x - b[i]![0], y - b[i]![1])));
const painted = ([, , w, h, left, top, fine = 1]: Piece): Point[] => [[left, top], [left + w / fine, top], [left + w / fine, top + h / fine], [left, top + h / fine]];

describe('what was cut out of the orchard', () => {
  it('lies inside its two sheets', () => {
    expect(outside(YARD, manifest.orchard_yard)).toEqual([]);
    expect(outside(STOPS, manifest.orchard_stops)).toEqual([]);
  });

  // What only shows once it has come off, and what is kept at half its size.
  const ASLEEP = /^(loose|ripe|windfall|shadow|shade|air|bank)/;
  it.each([
    ['plate_orchard', 'orchard_yard', YARD, ''],
    ['plate_orchard_pole', 'orchard_stops', STOPS, 'pole-'],
    ['plate_orchard_tree', 'orchard_stops', STOPS, 'tree-'],
    ['plate_orchard_fence', 'orchard_stops', STOPS, 'fence-'],
  ] as const)('is %s again when it is laid back where it was', async (plate, sheet, all, start) => {
    const raw = (key: Key) => sharp(`public/assets/${manifest[key].file}`).ensureAlpha().raw().toBuffer();
    const [painting, art] = await Promise.all([raw(plate), raw(sheet)]);
    const again = Float32Array.from(painting), touched = new Uint8Array(painting.length / 4);
    const wide = manifest[plate].w, sheetWide = manifest[sheet].w;
    for (const [name, [sx, sy, w, h, left, top]] of Object.entries(all)) {
      if (!name.startsWith(start) || ASLEEP.test(name)) continue;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const from = ((sy + y) * sheetWide + sx + x) * 4, to = ((top + y) * wide + left + x) * 4, alpha = art[from + 3]! / 255;
        if (alpha === 0) continue;
        touched[to / 4] = 1;
        for (let c = 0; c < 3; c++) again[to + c] = again[to + c]! * (1 - alpha) + art[from + c]! * alpha;
      }
    }
    let count = 0, sum = 0, far = 0;
    touched.forEach((is, i) => {
      if (!is) return;
      const off = Math.max(...[0, 1, 2].map(c => Math.abs(again[i * 4 + c]! - painting[i * 4 + c]!)));
      count++;
      sum += off;
      if (off > 24) far++;
    });
    expect(count).toBeGreaterThan(20_000);
    // The packing of the pictures alone leaves 3 to 4; a piece one pixel aside is beyond 12.
    expect(sum / count).toBeLessThan(5);
    expect(far / count).toBeLessThan(.005);
  });
});

describe('the yard in the wind', () => {
  it('is the same picture at the same second, whatever was drawn in between', () => {
    for (const t of [0, 3.2, 6, 41.7]) {
      const seen = laid(yardAt(t));
      yardAt(t + 5);
      expect(laid(yardAt(t))).toEqual(seen);
    }
  });

  it('has a place for every piece in every second, in the wide view and in both clues', () => {
    for (const acts of [OPENING, overheard(12)]) for (const t of seconds(0, 90, .1)) expect(laid(yardAt(t, acts)).length).toBeGreaterThan(50);
  });

  it('never lets anything jump between two frames but what falls or flies', () => {
    // An ear that snaps round and a twig that is struck go faster than what the wind moves.
    const most = (name: string): number => (/^(ear|perch)/.test(name) ? 3 : 1.5);
    const jumps = new Set<string>();
    let before = found(yardAt(0), YARD);
    for (const t of seconds(FRAME, 34)) {
      const now = found(yardAt(t), YARD);
      for (const [name, corners] of now) {
        const was = before.get(name);
        if (was && !/^(loose|ripe)/.test(name) && apart(was, corners) > most(name)) jumps.add(`${name} at ${t.toFixed(2)}`);
      }
      before = now;
    }
    expect([...jumps]).toEqual([]);
  });

  it('moves with the gusts, each thing at its own moment', () => {
    const peaks = new Map<string, { far: number; at: number }>();
    for (const t of seconds(0, 10, .05)) for (const [name, corners] of found(yardAt(t), YARD)) {
      const far = apart(corners, painted(YARD[name]!));
      if (far > (peaks.get(name)?.far ?? 0)) peaks.set(name, { far, at: t });
    }
    const peak = (name: string) => peaks.get(name)!;
    const blades = [...peaks.keys()].filter(name => /^(left|right)-.*\.0$/.test(name));
    expect(blades.length).toBeGreaterThan(20);
    for (const name of blades) expect(peak(name).far, name).toBeGreaterThan(1);
    // The wind comes from the old tree: it is at the lantern's side a while later.
    expect(peak('right-d.0').at).toBeGreaterThan(peak('left-h.0').at);
    expect(new Set(blades.map(name => peak(name).at.toFixed(1))).size).toBeGreaterThan(8);
  });
});

describe('an apple that comes off', () => {
  const path = seconds(0, 4).map(since => ripeAt(since));

  it('falls faster and faster, hops, and ends up lying still', () => {
    const lands = path.findIndex(({ y }, i) => i > 0 && y < path[i - 1]!.y);
    const steps = path.slice(1, lands).map(({ y }, i) => y - path[i]!.y);
    for (let i = 1; i < steps.length - 1; i++) expect(steps[i]!).toBeGreaterThan(steps[i - 1]!);
    expect(Math.min(...path.slice(lands).map(({ y }) => y))).toBeLessThan(path[lands - 1]!.y - 5);
    const [late, last] = [path.at(-90)!, path.at(-1)!];
    expect([late.x, late.y]).toEqual([last.x, last.y]);
    expect(Math.abs(late.turn - last.turn)).toBeLessThan(.2);
  });

  it('leaves the twig from where it hung, and is not on it any more', () => {
    const hung = found(yardAt(OPENING.falls - FRAME), YARD), off = found(yardAt(OPENING.falls), YARD);
    expect(off.has('apple-b')).toBe(false);
    const middle = (corners: readonly Point[]): Point => [(corners[0]![0] + corners[2]![0]) / 2, (corners[0]![1] + corners[2]![1]) / 2];
    // The soft rim of the one that hangs makes its box a little larger, not its middle.
    expect(apart([middle(hung.get('apple-b')!)], [middle(off.get('ripe')!)])).toBeLessThan(1.5);
  });
});

describe('the rabbit at the foot of the pole', () => {
  it('hears an apple after it has fallen, turns one ear, and only then goes back to the cable', () => {
    const clue = overheard(30);
    for (const [falls, acts] of [[OPENING.falls, OPENING], [clue.drops!, clue]] as const) {
      expect(acts.hears - falls).toBeGreaterThan(.55);
      expect(rabbitAt(acts.hears - .2, acts).right).toBe(0);
      expect(rabbitAt(acts.hears + .3, acts)).toEqual({ left: 0, right: 1, down: 0 });
      expect(rabbitAt(acts.gnaws + .6, acts).down).toBe(1);
    }
  });

  it('turns an ear every five to seven seconds after that, now one, now the other, never both together', () => {
    const turned: { at: number; ear: 'left' | 'right' }[] = [];
    let last = -9;
    for (const t of seconds(OPENING.gnaws + 2.5, 180)) {
      const { left, right } = rabbitAt(t, OPENING);
      expect(Math.min(left, right)).toBeLessThan(.3);
      if (Math.max(left, right) < .5) continue;
      if (t - last > 2.5) turned.push({ at: t, ear: left > right ? 'left' : 'right' });
      last = t;
    }
    const waits = turned.slice(1).map(({ at }, i) => at - turned[i]!.at);
    expect(Math.min(...waits)).toBeGreaterThan(4.9);
    expect(Math.max(...waits)).toBeLessThan(7.1);
    expect(new Set(waits.map(wait => wait.toFixed(1))).size).toBeGreaterThan(8);
    for (const ear of ['left', 'right'] as const) expect(turned.filter(turn => turn.ear === ear).length).toBeGreaterThan(5);
  });
});

describe('the three stops', () => {
  it('are their paintings before the wind has risen, and never move far from them', () => {
    for (const stop of PLACES) {
      for (const [name, corners] of found(stopAt(stop, 4.2, 0), STOPS)) expect(apart(corners, painted(STOPS[name]!)), name).toBeLessThan(1e-6);
      const far = seconds(0, 34, .1).map(t => Math.max(...[...found(stopAt(stop, t), STOPS)].map(([name, corners]) => apart(corners, painted(STOPS[name]!)))));
      expect(Math.max(...far), stop).toBeGreaterThan(3);
      expect(Math.max(...far), stop).toBeLessThan(20);
    }
  });

  it('keeps everything still around the rabbit by the pole: its own ear is the cue to clap', () => {
    const near = new Set<string>();
    for (const t of seconds(0, 34, .05)) for (const [name, corners] of found(stopAt('pole', t), STOPS)) {
      if (corners.some(([x]) => x > 330 && x < 1000)) near.add(name);
    }
    expect([...near]).toEqual([]);
  });
});

describe('the paintings kept without what moves in them', () => {
  it('are made once for as long as one is there, and let go with the orchard', () => {
    const kept = [undefined, ...PLACES].map(stop => barePlate(stop));
    expect(new Set(kept).size).toBe(4);
    [undefined, ...PLACES].forEach((stop, i) => expect(barePlate(stop)).toBe(kept[i]));
    forgetYard();
    expect(barePlate()).not.toBe(kept[0]);
  });
});

describe('close to the lens', () => {
  it('bends the tall grass from a foot that stays, and without tearing it', () => {
    for (const key of ['orchard_fg_grass_a', 'orchard_fg_grass_b'] as const) for (const t of seconds(0, 34, .1)) {
      const bands = laid(drawn(ctx => drawNearGrass(ctx, key, 640, 800, 590, t))).map(({ corners }) => corners);
      const wide = manifest[key].w * 590 / manifest[key].h;
      expect(bands[0]![3][0]).toBeCloseTo(640 - wide / 2, 0);
      bands.slice(1).forEach((band, i) => {
        // The foot of a band is a pixel lower than the top of the one below: they overlap by that much.
        expect(Math.abs(band[3][0] - bands[i]![0][0])).toBeLessThan(1);
        expect(band[3][1]).toBeGreaterThan(bands[i]![0][1]);
      });
    }
  });
});

describe('somebody who asked for less motion, or whose pictures have not come', () => {
  const everything = (t: number): Log => drawn(ctx => {
    drawYard(ctx, t);
    for (const stop of PLACES) drawStop(ctx, stop, t, 1);
  });
  const near = (t: number): unknown[] => laid(drawn(ctx => {
    drawNearGrass(ctx, 'orchard_fg_grass_a', 96, 800, 590, t);
    drawNearBough(ctx, 1072, -34, 268, t);
  }));

  it('sees the paintings as they are', () => {
    env.calm = true;
    expect(everything(5)).toEqual([]);
    for (const stop of [undefined, ...PLACES]) expect(barePlate(stop)).toBeUndefined();
    expect(near(5)).toHaveLength(2);
    expect(near(5)).toEqual(near(9));
  });

  it('sees them too when only a sheet is missing', () => {
    env.hidden.add('orchard_yard').add('orchard_stops');
    expect(everything(5)).toEqual([]);
    for (const stop of [undefined, ...PLACES]) expect(barePlate(stop)).toBeUndefined();
  });
});
