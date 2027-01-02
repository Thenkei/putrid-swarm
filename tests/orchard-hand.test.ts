import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { startOrchard, type Orchard } from '../src/core/orchard';
import type { App } from '../src/engine/app';
import type { Pivot } from '../src/render/cutout';
import { FIGHT_PIECES, FIGHT_SPRITE } from '../src/render/orchard-fight';
import { HAND_PIECES, HAND_SPRITE, drawHand, onHand, unruly, type Hand } from '../src/render/orchard-hand';
import { drawArmInfection } from '../src/render/orchard-infection';
import { OrchardScene } from '../src/scenes/orchard';
import { outside, recorder, type Log } from './canvas';

// Hugo's bitten hand, which stops obeying him (tools/orchard-hand.py), and how the scene shows it.

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/app', () => ({ STAGE_W: 1280, STAGE_H: 720 }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: keyof typeof manifest) => (!env.hidden.has(key) && manifest[key] ? { ...manifest[key], img: { key } } : undefined),
  warmArt: () => Promise.resolve(),
}));
vi.mock('../src/engine/audio', () => ({ audio: {} }));
vi.mock('../src/engine/dom', () => ({ el: () => ({}) }));
vi.mock('../src/engine/voice', () => ({ hush() {}, say() {} }));
vi.mock('../src/scenes/flow', () => ({}));
beforeEach(() => {
  env.calm = false;
  env.hidden.clear();
});

const sheet = { img: { key: HAND_SPRITE } as unknown as CanvasImageSource };
const listing = manifest as unknown as Record<string, { file: string; w: number; h: number }>;
const FINGERS = ['index', 'middle', 'ring', 'little', 'thumb'] as const;
type Finger = typeof FINGERS[number];
const PAINTED: Hand = { index: 0, middle: 0, ring: 0, little: 0, thumb: 0 };
/** Where each finger grows out of the hand, and its end, on the arm as it was painted. */
const ROOTS: Readonly<Record<Finger, Pivot>> = { index: [129, 76], middle: [98, 76], ring: [78, 80], little: [59, 103], thumb: [174, 126] };
const ENDS: Readonly<Record<Finger, Pivot>> = { index: [160, 11], middle: [116, 27], ring: [82, 52], little: [63, 78], thumb: [195, 68] };
/** From the bite until it is at his shoulder, if he does nothing. */
const WHOLE = 38;
const FRAME = 1 / 60;
const times = (from: number, to: number, every = FRAME): number[] => Array.from({ length: Math.round((to - from) / every) }, (_, i) => from + i * every);
const infected = (t: number): number => Math.min(1, t / WHOLE);
const drawn = (hand: Hand, tied = false): Log => {
  const { ctx, log, depth } = recorder();
  drawHand(ctx, sheet, tied, hand);
  expect(depth()).toBe(0);
  return log;
};

describe('the hand that stops obeying', () => {
  it.each(['bitten', 'tied'])('is, its fingers laid back where they were, the %s arm', async arm => {
    const art = listing[HAND_SPRITE]!, painted = listing[`orchard_arm_${arm}`]!;
    expect(outside(HAND_PIECES, art)).toEqual([]);
    const rgba = (file: string) => sharp(`public/assets/${file}`).ensureAlpha().raw().toBuffer();
    const [before, pieces] = await Promise.all([rgba(painted.file), rgba(art.file)]);
    // What the canvas does, its colours already multiplied by how much they cover: the hole first, then each finger under what is there.
    const now = Float32Array.from({ length: before.length }, (_, i) => (i % 4 === 3 ? 1 : before[i]!) * before[i - i % 4 + 3]! / 255);
    const was = Float32Array.from(now);
    for (const name of ['hole', ...FINGERS]) {
      const [sx, sy, w, h, left, top] = HAND_PIECES[`${arm}_${name}`]!;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const from = ((sy + y) * art.w + sx + x) * 4, to = ((top + y) * painted.w + left + x) * 4, cover = pieces[from + 3]! / 255, room = 1 - now[to + 3]!;
        for (let c = 0; c < 4; c++) now[to + c] = name === 'hole' ? now[to + c]! * (1 - cover) : now[to + c]! + (c === 3 ? cover : pieces[from + c]! * cover) * room;
      }
    }
    let apart = 0, furthest = 0, hand = 0;
    for (let i = 0; i < painted.w * 165 * 4; i += 4) {
      if (was[i + 3]! < .5) continue;
      const gap = (Math.abs(now[i]! - was[i]!) + Math.abs(now[i + 1]! - was[i + 1]!) + Math.abs(now[i + 2]! - was[i + 2]!)) / 3;
      hand++;
      apart += gap;
      furthest = Math.max(furthest, gap);
    }
    expect(hand).toBeGreaterThan(10000);
    expect(apart / hand).toBeLessThan(2);
    expect(furthest).toBeLessThan(45);
  });

  it('keeps still until the infection is a quarter of the way, and then jumps one finger at a time', () => {
    for (const t of times(0, WHOLE / 4)) expect(Object.values(unruly(t, infected(t), 1)).every(bent => bent === 0), `at ${t}`).toBe(true);
    const jumped = new Set<string>();
    let pauses = 0, still = 0;
    for (const t of times(0, 60)) {
      const hand = unruly(t, .5, 1);
      const far = FINGERS.filter(finger => Math.abs(hand[finger]) > .5);
      expect(far.length, `${far.join()} at ${t}`).toBeLessThan(2);
      for (const finger of far) jumped.add(finger);
      still = FINGERS.every(finger => Math.abs(hand[finger]) < .01) ? still + FRAME : 0;
      if (still > .5 && still <= .5 + FRAME) pauses++;
    }
    expect(jumped.size).toBe(FINGERS.length);
    expect(pauses).toBeGreaterThan(10);
  });

  it('closes slowly when it is further gone, never all the way by itself, and is forced open again', () => {
    // The least bent finger of the five: one that jumps does not close the hand.
    const shut = times(0, 60, .05).map(t => Math.min(...Object.values(unruly(t, 1, 1))));
    expect(Math.max(...shut)).toBeGreaterThan(.6);
    expect(Math.max(...shut)).toBeLessThan(.75);
    expect(Math.min(...shut)).toBeLessThan(.25);
    const closes = shut.flatMap((now, i) => (i > 0 && shut[i - 1]! < .55 && now >= .55 ? [i] : []));
    expect(closes.length).toBeGreaterThan(7);
    expect(new Set(closes.slice(1).map((at, i) => at - closes[i]!)).size).toBeGreaterThan(3);
  });

  it('bends no finger past what its drawing stands, and none of them pops', () => {
    let before = unruly(0, 0, 1);
    for (const t of times(0, 2 * WHOLE)) {
      const hand = unruly(t, infected(t), 1);
      for (const finger of FINGERS) {
        expect(Math.abs(hand[finger]), `${finger} at ${t}`).toBeLessThanOrEqual(1);
        const [now, last] = [onHand(hand, false)(...ENDS[finger]), onHand(before, false)(...ENDS[finger])];
        expect(Math.hypot(now[0] - last[0], now[1] - last[1]), `${finger} at ${t}`).toBeLessThan(7);
      }
      before = hand;
    }
  });

  it('has half its strength left once the arm is tied', () => {
    for (const t of times(20, 50, .11)) {
      const [free, tied] = [unruly(t, .8, 1), unruly(t, .8, .5)];
      for (const finger of FINGERS) expect(tied[finger]).toBeCloseTo(free[finger] / 2, 12);
    }
  });

  it('moves the ends of its fingers and not where they grow from', () => {
    for (const finger of FINGERS) for (const tied of [false, true]) {
      const bend = onHand({ ...PAINTED, [finger]: 1 }, tied);
      const went = ([x, y]: Pivot): number => {
        const aside = tied ? -5.4 : 0, [bx, by] = bend(x + aside, y);
        return Math.hypot(bx - x - aside, by - y);
      };
      expect(went(ROOTS[finger]), finger).toBeLessThan(.5);
      expect(went(ENDS[finger]), finger).toBeGreaterThan(5);
      expect(went(ENDS[finger]), finger).toBeLessThan(30);
      // The back of the hand, and the other fingers, stay where they are.
      expect(went([110, 130])).toBeCloseTo(0, 9);
      for (const other of FINGERS) if (other !== finger) expect(went(ENDS[other]), `${other} with ${finger}`).toBeCloseTo(0, 9);
    }
  });

  it('is left alone when it does not stir, and is the same picture at the same second', () => {
    expect(drawn(PAINTED)).toEqual([]);
    for (const t of [0, 12.3, 31, 600.1]) {
      const hand = unruly(t, .9, 1);
      expect(unruly(t, .9, 1)).toEqual(hand);
      expect(drawn(hand)).toEqual(drawn(hand));
    }
    for (const t of times(0, WHOLE, .05)) drawn(unruly(t, infected(t), 1), t > 20);
  });
});

describe('the veins on it', () => {
  const veins = (bend?: ReturnType<typeof onHand>, tied = false): Log => {
    const { ctx, log } = recorder({ canvas: { width: tied ? 228 : 210, height: 640 } });
    drawArmInfection(ctx, 1, .5, tied, bend);
    return log;
  };

  it('are where they always were while no finger moves', () => {
    for (const tied of [false, true]) {
      const [before, now] = [veins(undefined, tied), veins(onHand(PAINTED, tied), tied)];
      expect(now.length).toBe(before.length);
      for (const [i, [name, ...args]] of now.entries()) {
        expect(name).toBe(before[i]![0]);
        for (const [j, arg] of args.entries()) if (typeof arg === 'number') expect(arg).toBeCloseTo(before[i]![j + 1] as number, 9);
      }
    }
  });

  it('go with the finger they lie on', () => {
    const ends = (log: Log): Pivot[] => log.flatMap(([name, , , x, y]) => (name === 'quadraticCurveTo' ? [[x, y] as Pivot] : []));
    const rest = ends(veins());
    const moved = (finger: Finger): number =>
      Math.max(...ends(veins(onHand({ ...PAINTED, [finger]: 1 }, false))).map(([x, y], i) => Math.hypot(x - rest[i]![0], y - rest[i]![1])));
    // The one on the index stops at its joint, which hardly moves.
    expect(moved('index')).toBeGreaterThan(1);
    expect(moved('ring')).toBeGreaterThan(5);
    expect(moved('little')).toBe(0);
  });
});

describe('the arm he puts up', () => {
  /** What the scene takes out of the sheet of the fight, `clock` seconds after he put his arm up, or `fling` after he threw it off. */
  function shown(clock: number, fling: number | null = null): string[] {
    vi.stubGlobal('document', { createElement: () => ({ dataset: {}, getContext: () => recorder().ctx }) });
    const scene: OrchardScene = Object.assign(new OrchardScene({} as App), { orchard: { ...startOrchard(), beat: fling === null ? 'clamped' : 'loose', place: 'pole', clock }, phase: 'play', time: 9, hung: 0, fling });
    const { ctx, log } = recorder();
    scene['drawBody'](ctx);
    return log.flatMap(([name, img, x, y]) => (name === 'drawImage' && (img as { key?: string }).key === FIGHT_SPRITE ? Object.keys(FIGHT_PIECES).filter(one => FIGHT_PIECES[one]![0] === x && FIGHT_PIECES[one]![1] === y) : []));
  }

  it('has a whole sleeve until the teeth are in it, and a torn one from then on', () => {
    for (const clock of [0, .05, .1]) expect(shown(clock)).toEqual(['unbitten']);
    expect(shown(.4)).toContain('wound');
    expect(shown(.4)).not.toContain('unbitten');
    expect(shown(.2, .2)).not.toContain('unbitten');
    env.calm = true;
    expect(shown(.05)).toEqual([]);
  });
});

describe('the bitten arm in the scene', () => {
  const arm = { width: 0, height: 0, log: [] as Log };
  /** What the scene draws in the arm's own layer: the names of the sheets, one after the other. */
  function layer(orchard: Partial<Orchard>, parts: Record<string, unknown> = {}, knot = 0): string[] {
    vi.stubGlobal('document', {
      createElement: () => ({ width: 0, height: 0, getContext() { const { ctx, log } = recorder({ canvas: this }); arm.log = log; return ctx; } }),
    });
    const scene: OrchardScene = Object.assign(new OrchardScene({} as App), { orchard: { ...startOrchard(), beat: 'loose', ...orchard }, phase: 'play', time: 31, ...parts });
    scene['armLayer'](scene['orchard'].tied, scene['orchard'].infection, .5, knot);
    return arm.log.flatMap(([name, img]) => (name === 'drawImage' ? [(img as { key: string }).key] : []));
  }

  it('moves its fingers, tied or not', () => {
    for (const tied of [false, true]) {
      const [painted, ...more] = layer({ infection: .9, tied });
      expect(painted).toBe(tied ? 'orchard_arm_tied' : 'orchard_arm_bitten');
      expect(more.length).toBeGreaterThan(5);
      expect(new Set(more)).toEqual(new Set([HAND_SPRITE]));
    }
  });

  it('is the painted arm alone with motion reduced, without its fingers, while the knot is pulled, and before the infection is there', () => {
    const alone = ['orchard_arm_bitten'];
    expect(layer({ infection: .1 })).toEqual(alone);
    expect(layer({ infection: .9 }, { knotPose: .12 }, .12)).toEqual(alone);
    expect(layer({ infection: .9 }, { knotPose: .5 }, .5)).not.toContain(HAND_SPRITE);
    env.hidden.add(HAND_SPRITE);
    expect(layer({ infection: .9 })).toEqual(alone);
    env.hidden.clear();
    env.calm = true;
    expect(layer({ infection: .9 })).toEqual(alone);
  });
});
