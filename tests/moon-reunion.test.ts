import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import type { Pieces } from '../src/render/cutout';
import { cubCrossing, drawAtTheDoor, FRAME, pup, stragglers } from '../src/render/moon-hollow';
import { cub, CUB_MOVES, WOLF_LEAP, WOLF_SETTLE } from '../src/render/moon-pack';
import { CUB_ALIVE, drawCub, embraceAt, REUNION_SHEET } from '../src/render/moon-reunion';
import LAYOUT from '../src/render/moon-reunion.json';
import { drawRescue, drawReunion, RESCUE, rescueMoment, REUNION_AT } from '../src/render/pack-rescue';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
// Those the parents take apart are repainted on a canvas of their own. Nothing here looks at them.
vi.mock('../src/render/moonlight', () => ({ moonlit: () => undefined }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: Key) => (env.hidden.has(key) || !manifest[key] ? undefined : { ...manifest[key], img: { key } }),
}));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
});

type Matrix = readonly [number, number, number, number, number, number];
type At = readonly [x: number, y: number];
const through = ([a, b, c, d, e, f]: Matrix, [x, y]: At): At => [a * x + c * y + e, b * x + d * y + f];
const then = (m: Matrix, [a, b, c, d, e, f]: Matrix): Matrix => {
  const [x, y] = through(m, [e, f]);
  return [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, x, y];
};

/** A picture laid on the canvas: which one, what was taken of it, where that went, and under which transform. */
interface Laid { readonly key: string; readonly from: readonly number[]; readonly to: readonly number[]; readonly under: Matrix }
/** What a log drew, in order, with every transform followed: its pictures, how much of the canvas each flat or graded fill covers, and the eyes lit by an ellipse of `colour`. */
function seen(log: Log, colour = '') {
  const laid: Laid[] = [], fills: { readonly w: number; readonly h: number; readonly over: number }[] = [], lit: { readonly at: At; readonly over: number }[] = [], held: Matrix[] = [];
  let under: Matrix = [1, 0, 0, 1, 0, 0], fill: unknown;
  for (const [name, ...args] of log) {
    const [a = 0, b = 0] = args as number[];
    if (name === 'save') held.push(under);
    else if (name === 'restore') under = held.pop()!;
    else if (name === 'translate') under = then(under, [1, 0, 0, 1, a, b]);
    else if (name === 'scale') under = then(under, [a, 0, 0, b, 0, 0]);
    else if (name === 'rotate') under = then(under, [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]);
    else if (name === 'transform') under = then(under, args as unknown as Matrix);
    else if (name === '=fillStyle') fill = args[0];
    else if (name === 'fillRect') fills.push({ w: Math.abs(under[0] * (args[2] as number)), h: Math.abs(under[3] * (args[3] as number)), over: laid.length - 1 });
    else if (name === 'ellipse' && fill === colour) lit.push({ at: through(under, [a, b]), over: laid.length - 1 });
    else if (name === 'drawImage') {
      const [img, ...rect] = args as [{ key: string }, ...number[]];
      const whole = rect.length === 4;
      laid.push({ key: img.key, from: whole ? [] : rect.slice(0, 4), to: whole ? rect : rect.slice(4), under });
    }
  }
  return { laid, fills, lit };
}

type Rect = readonly (number | undefined)[];
const within = ([x = 0, y = 0, w = 0, h = 0]: Rect, [left = 0, top = 0, wide = 0, high = 0]: Rect): boolean =>
  x >= left - .01 && y >= top - .01 && x + w <= left + wide + .01 && y + h <= top + high + .01;
const every = (from: number, to: number, step: number): number[] => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
/** The seconds at which something comes to its fullest: it was less before, and is less after. */
const tops = (values: readonly number[], least: number): number[] =>
  values.flatMap((value, i) => (value > least && value > (values[i - 1] ?? Infinity) && value >= (values[i + 1] ?? Infinity) ? [i] : []));

/** How far apart, at most, two cells of one patch of fur that touch put the same point of their picture, in its own pixels:
 * no distance is enough when they do not lie a little over each other, for a line of what is under them would show. */
function widestSlip(cells: readonly Laid[], scale = 1): number {
  let widest = 0;
  cells.forEach((one, i) => cells.slice(i + 1).forEach(other => {
    const [ax = 0, ay = 0, aw = 0, ah = 0] = one.to, [bx = 0, by = 0, bw = 0, bh = 0] = other.to;
    const left = Math.max(ax, bx), right = Math.min(ax + aw, bx + bw), top = Math.max(ay, by), bottom = Math.min(ay + ah, by + bh);
    if (left > right || top > bottom) return;
    if (Math.min(right - left, bottom - top) < 1) widest = Infinity;
    for (const at of [[left, top], [right, top], [left, bottom], [right, bottom]] as const) {
      const [x, y] = through(one.under, at), [otherX, otherY] = through(other.under, at);
      widest = Math.max(widest, Math.hypot(x - otherX, y - otherY) / scale);
    }
  }));
  return widest;
}

const painting = { key: 'painting', naturalWidth: 1440 } as unknown as HTMLImageElement;
const LASTS = RESCUE.wide - RESCUE.close;
/** How far into the close shot the notebook takes its picture: the clock of the rescue has stopped twice before. */
const PICTURE = rescueMoment(REUNION_AT) - RESCUE.close;

function closeShot(since?: number): Log {
  const { ctx, log, depth } = recorder();
  drawReunion(ctx, painting, since);
  expect(depth(), `${since} leaves the canvas as it found it`).toBe(0);
  return log;
}

describe('what was cut out of the painting, and out of the cub', () => {
  const pieces = LAYOUT.pieces as unknown as Pieces, parts = LAYOUT.cub as unknown as Pieces;

  it('lies inside its sheets', () => {
    expect(outside(pieces, manifest[REUNION_SHEET])).toEqual([]);
    expect(outside(parts, manifest[CUB_ALIVE])).toEqual([]);
  });

  it('is all of it used, and never a strip of the piece beside it', () => {
    const used = (sheet: string, from: Pieces, logs: readonly Log[]): void => {
      const taken = logs.flatMap(log => seen(log).laid).filter(({ key }) => key === sheet).map(({ from: part }) => part);
      const cut = Object.entries(from);
      expect(cut.filter(([, piece]) => !taken.some(part => within(part, piece))).map(([name]) => name)).toEqual([]);
      expect(taken.filter(part => !cut.some(([, piece]) => within(part, piece)))).toEqual([]);
    };
    used(REUNION_SHEET, pieces, every(0, LASTS, 1 / 60).map(closeShot));
    used(CUB_ALIVE, parts, [0, 1, 2, 3, 4].flatMap(cel => [0, .5, 1].map(lid => cubAs(cel, { lid }))));
  });
});

describe('the mother and her cub, held close', () => {
  const shot = every(0, LASTS, 1 / 60);
  const frameAt = (since?: number): readonly number[] => seen(closeShot(since)).laid[0]!.from;

  it('has the moon and the father on his wall whole until their noses have met, and never shows the gate', () => {
    // In the painting: the moon, the father, and where the post of the gate and its chain begin.
    const moon = [1132, 11, 93, 93], father = [1173, 180, 70, 175], gate = { x: 1252, y: 532 };
    for (const t of shot) {
      const frame = frameAt(t), [x = 0, y = 0, w = 0, h = 0] = frame;
      if (t <= .66) expect([within(moon, frame), within(father, frame)], `${t}`).toEqual([true, true]);
      expect(x + w, `${t}`).toBeLessThanOrEqual(gate.x);
      expect(y + h, `${t}`).toBeLessThanOrEqual(gate.y);
      expect(w / h).toBeCloseTo(FRAME.w / FRAME.h, 5);
    }
  });

  it('is nose to nose with both pairs of eyes shut when the notebook takes its picture', () => {
    const { herLid, cubLid, her, cub: small } = embraceAt(PICTURE);
    expect([herLid, cubLid]).toEqual([1, 1]);
    expect(Math.hypot(her.x - small.x, her.y - small.y)).toBeLessThan(4);
    const shut = [LAYOUT.pieces.herLid4, LAYOUT.pieces.cubLid3];
    const laid = seen(closeShot(PICTURE)).laid.filter(({ key }) => key === REUNION_SHEET);
    for (const [x = 0, y = 0, w = 0, h = 0] of shut) expect(laid.some(({ from }) => String(from) === String([x, y, w, h]))).toBe(true);
  });

  it('comes down to him, and neither leaves the other once they have touched', () => {
    const apart = (t: number): number => { const { her, cub: small } = embraceAt(t); return Math.hypot(her.x - small.x, her.y - small.y); };
    expect(apart(0)).toBeGreaterThan(15);
    for (const t of shot) if (t >= .66) expect(apart(t), `${t}`).toBeLessThan(5);
  });

  it('turns no head by more than three degrees, and never by a jump', () => {
    let before = embraceAt(0);
    for (const t of shot) {
      const now = embraceAt(t);
      for (const who of ['her', 'cub'] as const) {
        expect(Math.abs(now[who].turn), `${who} at ${t}`).toBeLessThanOrEqual(3);
        expect(Math.abs(now[who].turn - before[who].turn), `${who} at ${t}`).toBeLessThan(.2);
        expect(Math.hypot(now[who].x - before[who].x, now[who].y - before[who].y), `${who} at ${t}`).toBeLessThan(1);
      }
      before = now;
    }
  });

  it('has her thumb where it was painted as the picture comes, then closing on him, and never by a jump', () => {
    const tip: At = [784, 476];
    /** How far the tip of its claw has gone, in pixels of the painting: the dark under it stays where it is. */
    const gone = (t: number): At => {
      const { laid } = seen(closeShot(t));
      const under = (piece: readonly number[]): Matrix => laid.find(({ from }) => String(from) === String(piece.slice(0, 4)))!.under;
      const hand = under(LAYOUT.pieces.underThumb), [x, y] = through(under(LAYOUT.pieces.thumb), tip), [wasX, wasY] = through(hand, tip);
      return [(x - wasX) / hand[0], (y - wasY) / hand[3]];
    };
    const path = shot.map(gone), across = path.map(([x]) => x);
    expect(Math.hypot(...path[0]!)).toBeLessThan(.01);
    expect(Math.min(...across)).toBeLessThan(-5);
    expect(Math.max(...across)).toBeLessThan(.01);
    for (let i = 1; i < path.length; i++) expect(Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]), `${shot[i]}`).toBeLessThan(.6);
  });

  it('has fur that gives as one: no hair is broken where two cells of it meet', () => {
    const { shoulder, mane, ruff } = LAYOUT.nets;
    for (const t of every(0, LASTS, 1 / 20)) {
      const [whole, ...cells] = seen(closeShot(t)).laid.filter(({ key }) => key === 'painting');
      expect(cells).toHaveLength(shoulder.length + mane.length + ruff.length);
      const patches = [cells.slice(0, shoulder.length), cells.slice(shoulder.length, -ruff.length), cells.slice(-ruff.length)];
      const scale = whole!.to[2]! / whole!.from[2]!;
      // While she comes down it goes by too fast for a little more to be seen.
      for (const patch of patches) expect(widestSlip(patch, scale), `${t}`).toBeLessThan(t < .62 ? 2 : 1.3);
    }
  });

  it('breathes, and never the two of them together', () => {
    const fullAt = (chest: 'herChest' | 'cubChest'): number[] => tops(shot.map(t => embraceAt(t)[chest]), .9).map(i => shot[i]!);
    const hers = fullAt('herChest'), his = fullAt('cubChest');
    expect(hers.length).toBeGreaterThanOrEqual(2);
    expect(his.length).toBeGreaterThan(hers.length);
    for (const mine of hers) for (const other of his) expect(Math.abs(mine - other)).toBeGreaterThan(.3);
  });

  it('is the same picture whenever that second is asked for', () => {
    const once = closeShot(1.3);
    closeShot(2.9);
    expect(closeShot(1.3)).toEqual(once);
  });

  it('is the painting and nothing else when nobody is to move, or before the pieces are there', () => {
    expect(seen(closeShot()).laid.map(({ key }) => key)).toEqual(['painting']);
    env.hidden.add(REUNION_SHEET);
    for (const t of [0, PICTURE, LASTS]) expect(seen(closeShot(t)).laid.map(({ key }) => key)).toEqual(['painting']);
  });
});

const RESTS = { chest: 0, lid: 0, ear: 0, head: 0, tail: 0 };
function cubAs(cel: number, life: Partial<typeof RESTS>): Log {
  const { ctx, log, depth } = recorder();
  drawCub(ctx, { img: { key: CUB_MOVES.sheet } as unknown as CanvasImageSource }, { img: { key: CUB_ALIVE } as unknown as CanvasImageSource }, cel, { ...RESTS, ...life });
  expect(depth()).toBe(0);
  return log;
}

describe('the cub of the hollow', () => {
  /** The cub as the scene draws it, from its first second on: crouched as far as `crouch` says, or greeting. */
  function kept(seconds: readonly number[], crouch: (t: number) => number, greets?: (t: number) => number): Laid[][] {
    return seconds.map(t => {
      const { ctx, log, depth } = recorder();
      pup(ctx, { x: 400, y: 300 }, 1, 1, t, false, crouch(t), 0, greets?.(t));
      expect(depth()).toBe(0);
      return seen(log).laid;
    });
  }
  const picture = (laid: readonly Laid[]): string => JSON.stringify(laid);
  /** How far its tail is raised, in degrees, whichever way it faces. */
  const raised = (laid: readonly Laid[]): number => Math.max(...laid.slice(0, LAYOUT.nets.tail.length).map(({ under: [a, b] }) => Math.atan2(b, Math.abs(a)) * 180 / Math.PI));

  it('is the drawing it was cut from when it has breathed out with its eyes open', async () => {
    const { data, info } = await sharp(`public/assets/${manifest[CUB_MOVES.sheet].file}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const cel of [0, 1, 2, 3, 4]) {
      const { laid } = seen(cubAs(cel, {}));
      for (const { under } of laid) under.forEach((value, i) => expect(value).toBeCloseTo([1, 0, 0, 1, 0, 0][i]!, 6));
      // Nothing of it is left out: each of its pixels is under one of the cells.
      let bare = 0;
      for (let y = 0; y < CUB_MOVES.height; y++) for (let x = 0; x < CUB_MOVES.width; x++) {
        const alpha = data[((y + Math.floor(cel / CUB_MOVES.columns) * CUB_MOVES.height) * info.width + x + cel % CUB_MOVES.columns * CUB_MOVES.width) * 4 + 3]!;
        if (alpha > 24 && !laid.some(({ to }) => within([x, y, 1, 1], to))) bare++;
      }
      expect(bare, `cel ${cel}`).toBe(0);
    }
  });

  it('has fur that gives as one, when it breathes and when it lifts its head and its tail', () => {
    const { tail, standing, rising, low } = LAYOUT.nets;
    for (const cel of [0, 1, 2, 3, 4]) {
      const body = [standing, rising][cel] ?? low, behind = cel === 0 ? tail.length : 0;
      const slips = (life: Partial<typeof RESTS>): number => widestSlip(seen(cubAs(cel, life)).laid.slice(behind, behind + body.length));
      expect(slips({ chest: 1 }), `${cel}`).toBeLessThan(.8);
      expect(slips({ chest: 1, head: 8 }), `${cel}`).toBeLessThan(1.1);
    }
    for (const beat of [-8, 18]) expect(widestSlip(seen(cubAs(0, { tail: beat })).laid.slice(0, tail.length)), `${beat}`).toBeLessThan(1.5);
  });

  it('breathes and blinks where it stands, and its blink goes through a half-shut eye', () => {
    const lids = Object.fromEntries(Object.entries(LAYOUT.cub).filter(([name]) => name.startsWith('lid0')).map(([name, [x, y, w, h]]) => [String([x, y, w, h]), name]));
    const watched = kept(every(0, 14, 1 / 60), () => 0);
    expect(new Set(watched.map(picture)).size).toBeGreaterThan(500);
    const eye = watched.map(laid => laid.map(({ from }) => lids[String(from)]).find(Boolean) ?? 'open');
    const blinks = eye.filter((now, i) => now !== 'open' && (eye[i - 1] ?? 'open') === 'open').length;
    expect(blinks).toBeGreaterThanOrEqual(3);
    expect(blinks).toBeLessThanOrEqual(7);
    eye.forEach((now, i) => { if (now === 'lid0shut' && eye[i - 1] !== 'lid0shut') expect(eye[i - 1]).toBe('lid0half'); });
  });

  it('gives nothing away before the drawing it crouches on does', () => {
    const seconds = every(50, 50.6, 1 / 60);
    const stands = kept(seconds, () => 0), hides = kept(seconds, t => (t > 50 ? 1 : 0));
    const lower = hides.findIndex(laid => !laid.some(({ from }) => within(from, LAYOUT.cub.standing)));
    expect(lower).toBeGreaterThan(1);
    expect(hides.slice(0, lower)).toEqual(stands.slice(0, lower));
  });

  it('lifts its head to those who wait for it and beats its tail twice', () => {
    const seconds = every(0, 1, 1 / 60);
    const greeting = kept(seconds.map(t => t + 90), () => 0, t => t - 90);
    const tail = greeting.map(raised);
    expect(tail[0]).toBeCloseTo(0, 1);
    expect(tops(tail, 10)).toHaveLength(2);
    expect(tail.at(-1)).toBeCloseTo(0, 1);
    /** How far its ear is laid back with its head up, in degrees. */
    const ear = (laid: readonly Laid[]): number => { const [a, b] = laid.at(-1)!.under; return -Math.atan2(b, a) * 180 / Math.PI; };
    expect(ear(greeting.at(-1)!) - ear(greeting[0]!)).toBeGreaterThan(12);
  });

  it('looks back once from the mouth of the arch, and beats its tail there and nowhere else', () => {
    const start = { bodies: stragglers('track', 9, 0), cub: cubCrossing(1) };
    const moments = every(RESCUE.gather, RESCUE.gone, 1 / 60);
    const tail = moments.map(moment => {
      const { ctx, log, depth } = recorder();
      drawRescue(ctx, painting, start, moment, 90 + moment);
      expect(depth()).toBe(0);
      return Math.max(0, raised(seen(log).laid.filter(({ key }) => key === CUB_ALIVE)));
    });
    const beats = tops(tail, 10).map(i => moments[i]!);
    expect(beats).toHaveLength(2);
    for (const beat of beats) expect(beat > RESCUE.look && beat < RESCUE.look + .8, `${beat}`).toBe(true);
  });

  it('is its plain drawing when movement is reduced, without its sheet, and wherever it holds no pose', () => {
    const plain = (running: boolean, pose?: number, lift = 0): string[] => {
      const { ctx, log } = recorder();
      cub(ctx, 0, 1, 3, running, lift, pose, { ...RESTS, chest: 1 });
      return seen(log).laid.map(({ key }) => key);
    };
    for (const springing of [5, 6, 7]) expect(plain(true, springing)).toEqual([CUB_MOVES.sheet]);
    expect(plain(false, 0).includes(CUB_ALIVE)).toBe(true);
    env.hidden.add(CUB_ALIVE);
    expect(plain(false, 0)).toEqual([CUB_MOVES.sheet]);
    env.hidden.clear();
    env.calm = true;
    expect(kept([1, 2], () => 0).flat().some(({ key }) => key === CUB_ALIVE)).toBe(false);
  });
});

describe('the parents at the door', () => {
  const house = { key: 'house', naturalWidth: 1536 } as unknown as HTMLImageElement;
  const EYE = '#f0b04a', LEAVES = 4.7;
  function door(t: number, still = false): Log {
    const { ctx, log, depth } = recorder();
    drawAtTheDoor(ctx, house, t, t, still);
    expect(depth(), `${t}`).toBe(0);
    return log;
  }
  const wolves = (log: Log): Laid[] => seen(log).laid.filter(({ key }) => key !== 'house' && key !== REUNION_SHEET);
  const breaths = (t: number): Laid[] => seen(door(t)).laid.filter(({ key }) => key === REUNION_SHEET);
  const snarling = (log: Log): number => wolves(log).filter(({ key, from }) => key === 'epic_pack_art' && from[0] === 2 * 384).length;

  it('have their eye in their face and their breath at their nose, in each drawing they take', async () => {
    const sheets = new Map<string, { readonly data: ArrayLike<number>; readonly width: number }>();
    for (const key of ['epic_pack_art', WOLF_LEAP.sheet, WOLF_SETTLE.sheet] as const) {
      const { data, info } = await sharp(`public/assets/${manifest[key].file}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      sheets.set(key, { data, width: info.width });
    }
    /** How solid the drawing is where a point of the canvas falls on it; nothing beside it. */
    const solid = ({ key, from: [sx = 0, sy = 0, sw = 1, sh = 1], to: [dx = 0, dy = 0, dw = 1, dh = 1], under: [a, b, c, d, e, f] }: Laid, [x, y]: At): number => {
      const size = a * d - b * c, px = (d * (x - e) - c * (y - f)) / size, py = (a * (y - f) - b * (x - e)) / size;
      const u = (px - dx) / dw, v = (py - dy) / dh, { data, width } = sheets.get(key)!;
      return u < 0 || u >= 1 || v < 0 || v >= 1 ? 0 : data[(Math.floor(sy + v * sh) * width + Math.floor(sx + u * sw)) * 4 + 3]!;
    };
    const check = (log: Log, at: string): void => {
      const { laid, lit } = seen(log, EYE);
      expect(lit.length, at).toBe(2);
      for (const eye of lit) {
        const wolf = laid.slice(0, eye.over + 1).filter(({ key }) => sheets.has(key)).at(-1)!;
        const face = Math.sign(wolf.under[0]);
        for (const [dx, dy] of [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]] as const) expect(solid(wolf, [eye.at[0] + dx, eye.at[1] + dy]), `${at}: the eye of the one facing ${face}`).toBeGreaterThan(200);
      }
    };
    for (const t of every(3.3, LEAVES, .05)) check(door(t), `${t}`);
    check(door(0, true), 'held still');
    env.hidden.add(WOLF_LEAP.sheet).add(WOLF_SETTLE.sheet);
    for (const t of every(3.3, LEAVES, .05)) check(door(t), `${t}, in the older drawings`);
    env.hidden.clear();

    // A breath starts at the front of the muzzle: the drawing is solid just behind it, and there is nothing just ahead.
    const times: number[] = [];
    let inTheAir: readonly At[] = [];
    for (const t of every(2.5, LEAVES, 1 / 60)) {
      const log = door(t);
      const breathing = log.flatMap(([name, left, top], i) => (name === 'translate' && log[i - 1]?.[0] === '=globalAlpha' ? [[left, top] as unknown as At] : []));
      const fresh = breathing.find(([x, y]) => !inTheAir.some(([wasX, wasY]) => wasX === x && Math.abs(wasY - y) < .5));
      inTheAir = breathing;
      if (!fresh) continue;
      times.push(t);
      const [x, y] = fresh;
      const nose = wolves(log).some(wolf => solid(wolf, [x - 3 * Math.sign(wolf.under[0]), y]) > 200 && solid(wolf, [x + 6 * Math.sign(wolf.under[0]), y]) < 60);
      expect(nose, `the breath let out at ${t}`).toBe(true);
    }
    expect(times).toHaveLength(4);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!, 'they breathe out of step').toBeGreaterThan(.3);
  });

  it('show their teeth once the growl is heard, and the first has left the ground when the door is struck', () => {
    expect(snarling(door(3.05))).toBe(0);
    expect(snarling(door(3.4))).toBe(2);
    const inTheAir = (t: number): number => wolves(door(t)).filter(({ key }) => key === WOLF_LEAP.sheet).length;
    expect(inTheAir(3.7)).toBe(0);
    expect(inTheAir(3.9)).toBe(1);
    const foot = (t: number): readonly [x: number, y: number] => [wolves(door(t))[0]!.under[4], wolves(door(t))[0]!.under[5]];
    const [stood, ground] = foot(3.7);
    expect(ground - foot(3.92)[1]).toBeGreaterThan(8);
    // It draws back for it, and lands no nearer the other than it stood: two that leap at each other would be fighting.
    expect(foot(3.81)[0]).toBeLessThan(stood - 5);
    for (const t of every(3.7, LEAVES, .05)) expect(foot(t)[0], `${t}`).toBeLessThan(stood + .1);
  });

  it('are left standing, one with its teeth still bare, the other with its head sunk, and a breath of its own before each', () => {
    const last = door(LEAVES);
    expect([snarling(door(4)), snarling(last)]).toEqual([1, 1]);
    const eyes = (t: number): number[] => seen(door(t), EYE).lit.map(({ at }) => at[1]);
    expect(eyes(LEAVES)[1]! - eyes(4)[1]!).toBeGreaterThan(8);
    expect(wolves(last).filter(({ key }) => key === WOLF_LEAP.sheet)).toEqual([]);
    const feet = (log: Log): number[] => wolves(log).map(({ under }) => under[5]);
    feet(last).forEach((y, i) => expect(y).toBeCloseTo(feet(door(3.6))[i]!, 0));
    // The breath of each keeps to its own side of the door: two clouds in one would be nobody's.
    const [left = 0, right = 0] = wolves(last).map(({ under }) => under[4]);
    /** The clouds in the air: which way the one that let it go faces (one drawing of the two is turned round), and how far ahead of the middle of the door it has got. */
    const clouds = (t: number) => breaths(t).map(({ from, to: [x = 0, y = 0, w = 0, h = 0], under }) => {
      const face = Math.sign(under[0]) * (String(from) === String(LAYOUT.pieces.cubBreath.slice(0, 4)) ? 1 : -1);
      return { face, past: (through(under, [x + w / 2, y + h / 2])[0] - (left + right) / 2) * face };
    });
    for (const t of every(3.5, LEAVES, .05)) for (const { past } of clouds(t)) expect(past, `${t}`).toBeLessThan(0);
    expect(new Set(clouds(LEAVES).map(({ face }) => face)).size).toBe(2);
  });

  it('dim the lantern and the ground it lights, and nothing else', () => {
    const dims = (log: Log): boolean => log.some(([name, value]) => name === '=globalCompositeOperation' && value === 'multiply');
    expect([dims(door(1)), dims(door(3.5))]).toEqual([false, true]);
    for (const t of every(0, LEAVES, .1)) {
      const over = seen(door(t)).fills.filter(fill => fill.over >= 0);
      expect(over.filter(({ w, h }) => w > FRAME.w / 3 || h > FRAME.h / 3), `${t}`).toEqual([]);
    }
  });

  it('are one picture, whatever the second, when movement is reduced', () => {
    env.calm = true;
    const held = JSON.stringify(door(.1, true));
    for (const t of [1, 3.9, 4.6]) expect(JSON.stringify(door(t, true))).toBe(held);
  });

  it('still come without the pieces of the close shot, only their breath is not seen', () => {
    env.hidden.add(REUNION_SHEET);
    for (const t of every(0, LEAVES, .1)) {
      expect(breaths(t)).toEqual([]);
      if (t > 3.3) expect(wolves(door(t)), `${t}`).toHaveLength(2);
    }
  });
});
