import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { newGame } from '../src/core/game';
import type { Pieces } from '../src/render/cutout';
import { brownout } from '../src/render/refuge';
import {
  WATCH_ROOM_ART, draught, drawWatchRoomLife, dropped, inTheGarden, laneSnow, outsideAt, recording, rooting, sagging, screenLight, takeAt, turnedHead, wandering, watchOpens,
  watcherAt,
} from '../src/render/watch-room-life';
import LAYOUT from '../src/render/watch-room-life.json';
import { drawControlRoom } from '../src/scenes/common';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>(), calm: false }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));
vi.mock('../src/engine/assets', () => ({
  sprite: (key: Key) => (env.hidden.has(key) || !manifest[key] ? undefined : { ...manifest[key], img: { key } }),
}));

beforeEach(() => {
  env.hidden.clear();
  env.calm = false;
});

const PIECES = LAYOUT.pieces as unknown as Pieces;
const NAMES = new Map(Object.entries(PIECES).map(([name, [x, y]]) => [`${x},${y}`, name]));
const WHOLE = { x: 0, y: 0, w: 1280 };
/** Every `step` seconds of the watch, for longer than anybody stays before it. */
const seconds = (step: number, until = 90): number[] => Array.from({ length: Math.floor(until / step) + 1 }, (_, i) => i * step);

function pictureAt(time: number, armless = false, low = 0): Log {
  const { ctx, log, depth } = recorder();
  drawWatchRoomLife(ctx, WHOLE, armless, time, low);
  expect(depth(), `${time} leaves the canvas as it found it`).toBe(0);
  return log;
}

type Spot = readonly [number, number];
/** Where the four corners of each piece are on the painting at a given second, by its name. */
function cornersAt(time: number, armless = false): Map<string, readonly Spot[]> {
  const places = new Map<string, readonly Spot[]>();
  const saved: number[][] = [];
  let m = [1, 0, 0, 1, 0, 0];
  const by = (a: number, b: number, c: number, d: number, e: number, f: number): void => {
    const [A, B, C, D, E, F] = m as [number, number, number, number, number, number];
    m = [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F];
  };
  for (const [name, ...args] of pictureAt(time, armless)) {
    const n = args as number[];
    if (name === 'save') saved.push(m);
    if (name === 'restore') m = saved.pop()!;
    if (name === 'translate') by(1, 0, 0, 1, n[0]!, n[1]!);
    if (name === 'scale') by(n[0]!, 0, 0, n[1]!, 0, 0);
    if (name === 'rotate') by(Math.cos(n[0]!), Math.sin(n[0]!), -Math.sin(n[0]!), Math.cos(n[0]!), 0, 0);
    if (name === 'transform') by(n[0]!, n[1]!, n[2]!, n[3]!, n[4]!, n[5]!);
    if (name !== 'drawImage') continue;
    const piece = NAMES.get(`${n[1]},${n[2]}`);
    const [left, top, right, bottom] = [n[5]!, n[6]!, n[5]! + n[7]!, n[6]! + n[8]!];
    const now = m;
    if (piece) places.set(piece, [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => [now[0]! * x! + now[2]! * y! + now[4]!, now[1]! * x! + now[3]! * y! + now[5]!] as const));
  }
  return places;
}

/** Where the middle of each piece is. */
const piecesAt = (time: number, armless = false): Map<string, Spot> =>
  new Map([...cornersAt(time, armless)].map(([name, corners]) => [name, [corners.reduce((sum, [x]) => sum + x / 4, 0), corners.reduce((sum, [, y]) => sum + y / 4, 0)]]));

const inside = (outline: readonly Spot[], [x, y]: Spot): boolean =>
  outline.reduce((odd, [ax, ay], i) => {
    const [bx, by] = outline.at(i - 1)!;
    return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !odd : odd;
  }, false);

/** How many screens show snow at a given second. */
function snowing(time: number): number {
  const [left, top, wide, high] = PIECES.snow!;
  return pictureAt(time).filter(([name, , x, y]) => name === 'drawImage' && (x as number) >= left && (x as number) < left + wide && (y as number) >= top && (y as number) < top + high).length;
}

/** What the screens share, and who crosses the garden, were not cut from a place of the painting. */
const painted = (name: string): boolean => name.includes('.');

describe('what was cut out of the watch room', () => {
  it('lies inside its sheet, and as much of it for the man with one arm', () => {
    expect(outside(PIECES, manifest[WATCH_ROOM_ART])).toEqual([]);
    const of = (who: string): string[] => Object.keys(PIECES).filter((name) => name.startsWith(who)).map((name) => name.slice(who.length)).sort();
    expect(of('one.')).toEqual(of('two.'));
    expect(of('two.').length).toBeGreaterThan(40);
  });
});

describe('the watch room at rest', () => {
  it('has every piece where it was painted when the scene opens', () => {
    for (const armless of [false, true]) {
      const places = piecesAt(0, armless);
      expect(places.size).toBeGreaterThan(40);
      for (const [name, [x, y]] of places) {
        if (!painted(name)) continue;
        const [, , w, h, left, top, fine = 1] = PIECES[name]!;
        expect(Math.hypot(x - left - w / fine / 2, y - top - h / fine / 2), name).toBeLessThan(.01);
      }
    }
    expect(laneSnow(0)).toBe(0);
    expect(recording(0)).toBe(1);
    expect(sagging(0, 1)).toBe(0);
    expect(screenLight(0)).toBeCloseTo(0);
  });

  it('is the painting alone under reduced motion, and until its sheet is there', () => {
    env.calm = true;
    expect(pictureAt(5)).toEqual([]);
    env.calm = false;
    env.hidden.add(WATCH_ROOM_ART);
    expect(pictureAt(5)).toEqual([]);
  });
});

describe('the watch room through the night', () => {
  it('is the same picture at the same second, whoever draws it', () => {
    for (const time of [0, 3.3, 10.1, 13.05, 26]) {
      for (const armless of [false, true]) expect(JSON.stringify(pictureAt(time, armless, .8))).toBe(JSON.stringify(pictureAt(time, armless, .8)));
    }
  });

  it('draws nothing but its pieces, each whole or a part of it, and never a number that is none', () => {
    const boxes = Object.values(PIECES);
    for (const time of seconds(.5, 240)) {
      for (const [name, img, x, y, w, h] of pictureAt(time, time % 1 === 0, brownout(6, time)) as [string, { key: string }, ...number[]][]) {
        if (name !== 'drawImage') continue;
        expect(img.key).toBe(WATCH_ROOM_ART);
        expect(boxes.some(([left, top, wide, high]) => x! >= left && y! >= top && x! + w! <= left + wide && y! + h! <= top + high), `${time}: ${[x, y, w, h]}`).toBe(true);
      }
    }
  });

  it('opens on another moment of the watch each night, with a picture on every screen and nobody in the garden yet', () => {
    const nights = [1, 2, 3, 4, 5, 6, 7].map(watchOpens);
    expect(nights[0], 'the first is the painting').toBe(0);
    for (const opens of nights) {
      for (const since of seconds(.05, 4.5)) {
        const time = opens + since;
        expect(snowing(time), `${opens} and ${since}`).toBe(0);
        expect(inTheGarden(time), `${opens} and ${since}`).toBeNull();
      }
      for (const since of seconds(.05, 20)) expect(snowing(opens + since), `${opens} and ${since}: one screen at a time`).toBeLessThan(2);
    }
    expect(new Set(nights.map((opens) => JSON.stringify(pictureAt(opens + 2.5)))).size).toBe(nights.length);
    const crossed = nights.filter((opens) => seconds(.05, 10).some((since) => inTheGarden(opens + since)));
    expect(crossed.length, 'it stays rare').toBeLessThan(5);
  });

  it('moves without a jump, but for what snow or a board hides', () => {
    const lane = /\.(left|middle|right|man)/;
    let before = piecesAt(0);
    for (const time of seconds(1 / 30, 34).slice(1)) {
      const now = piecesAt(time);
      const cut = laneSnow(time) > .95;
      const behindTheWall = Math.abs(outsideAt(time).along - outsideAt(time - 1 / 30).along) > 100;
      for (const [name, [x, y]] of now) {
        const was = before.get(name);
        if (!was || !painted(name) || (cut && lane.test(name)) || (behindTheWall && name.includes('prowler'))) continue;
        expect(Math.hypot(x - was[0], y - was[1]), `${name} at ${time}`).toBeLessThan(2.5);
      }
      before = now;
    }
  });
});

describe('the screens', () => {
  it('jump back to the empty lane under snow, and only then', () => {
    let cuts = 0;
    for (const time of seconds(1 / 60, 60).slice(1)) {
      const snow = laneSnow(time);
      const since = takeAt(time).since;
      if (since > 1 && takeAt(time).lasts - since > .5) expect(snow, `${time}`).toBe(0);
      if (takeAt(time).nth === takeAt(time - 1 / 60).nth) continue;
      cuts++;
      expect(Math.min(snow, laneSnow(time - 1 / 60)), `${time}`).toBeGreaterThan(.95);
    }
    expect(cuts).toBeGreaterThan(2);
  });

  it('have the man on the lane look round and turn back before the cut', () => {
    const faces = seconds(.05, 42).map((time) => ({ ...takeAt(time), turned: [1, 2, 3].filter((turn) => piecesAt(time).has(`two.manTurn${turn}`))[0] ?? 0 }));
    for (const nth of [0, 1, 2]) {
      const run = faces.filter((face) => face.nth === nth);
      expect(Math.max(...run.map(({ turned }) => turned))).toBe(3);
      expect([run[0]!.turned, run.at(-1)!.turned]).toEqual([0, 0]);
      run.slice(1).forEach(({ turned }, i) => expect(Math.abs(turned - run[i]!.turned)).toBeLessThan(2));
    }
    expect([turnedHead(-1), turnedHead(1), turnedHead(9)]).toEqual([0, 3, 0]);
  });

  it('leave the back garden empty for most of the night', () => {
    expect(seconds(.1, 6).every((time) => inTheGarden(time) === null)).toBe(true);
    const night = seconds(.1, 600);
    const passes = night.filter((time) => inTheGarden(time));
    expect(passes.length / night.length).toBeGreaterThan(.1);
    expect(passes.length / night.length).toBeLessThan(.35);
    expect(passes.some((time) => inTheGarden(time)!.looks)).toBe(true);
  });

  it('keep the boar at its roots and the two in the orchard in their place', () => {
    const night = seconds(.05, 60);
    const shoves = night.map((time) => rooting(time).shove);
    expect(Math.max(...shoves)).toBeGreaterThan(.7);
    expect(Math.min(...shoves), 'it throws the mud up').toBeLessThan(-.4);
    expect(Math.max(...night.map((time) => Math.abs(rooting(time).shove) * rooting(time).listens)), 'it listens without digging').toBeLessThan(.01);
    for (const time of night) expect(Math.abs(wandering(time, 7, 6.1).at)).toBeLessThanOrEqual(1);
  });

  it('have the boar dig and lift its head far enough to be seen from where the player sits', () => {
    const snout = seconds(.05, 24).map((time) => cornersAt(time).get('two.boarHead')![3]![1]);
    expect(Math.max(...snout) - snout[0]!, 'into the mud').toBeGreaterThan(3);
    expect(snout[0]! - Math.min(...snout), 'up, to listen').toBeGreaterThan(4);
  });

  it('never show the boar or the two in the orchard past the edge of their glass, where nothing would stop them', () => {
    const glass = LAYOUT.glass as unknown as Readonly<Record<'gate' | 'orchard', readonly Spot[]>>;
    for (const time of seconds(.2, 200)) {
      for (const [name, corners] of cornersAt(time, time > 100)) {
        const screen = /\.boar/.test(name) ? glass.gate : /\.stray/.test(name) ? glass.orchard : null;
        if (screen) expect(corners.every((corner) => inside(screen, corner)), `${name} at ${time}`).toBe(true);
      }
    }
  });

  it('fail when the current is low, and never flash more than three times a second', () => {
    expect(seconds(.1, 30).every((time) => brownout(5, time) === 0)).toBe(true);
    const deepest = seconds(.05, 5).reduce((low, time) => (brownout(6, time) > brownout(6, low) ? time : low));
    for (const seed of [1, 2, 3, 4]) {
      expect(seconds(.02, 2).some((time) => dropped(time, seed, brownout(6, deepest)) > .8)).toBe(true);
      const shown = seconds(.02, 60).map((time) => dropped(time, seed, 1) > .45);
      const changes = shown.flatMap((on, i) => (i > 0 && on !== shown[i - 1] ? [i * .02] : []));
      for (const time of changes) expect(changes.filter((other) => other >= time && other < time + 1).length).toBeLessThanOrEqual(6);
    }
    expect(screenLight(4, 1)).toBeLessThan(screenLight(4, 0));
  });
});

describe('the one outside', () => {
  it('goes from one gap to the next, stops to look in, and comes back to his place', () => {
    const round = seconds(.05, 33).map(outsideAt);
    expect(Math.max(...round.map(({ along }) => along))).toBe(84);
    const looksIn = round.filter(({ stoops }) => stoops > .9);
    expect(looksIn.length).toBeGreaterThan(20);
    for (const { along, ahead, rises } of looksIn) expect([along, Math.abs(ahead), Math.abs(rises) < 1e-9]).toEqual([-84, 0, true]);
    expect(round.at(-1)).toMatchObject({ along: 0, stoops: 0 });
  });
});

describe('Hugo', () => {
  const acting = seconds(1 / 30).map((time) => ({ time, ...watcherAt(time) }));

  it('only ever leans to the glass, and most of all when somebody on it looks round at him', () => {
    for (const { time, leans } of acting) {
      expect(leans, `${time}`).toBeGreaterThanOrEqual(0);
      expect(leans, `${time}`).toBeLessThanOrEqual(6);
    }
    expect(watcherAt(4.2).leans).toBeLessThan(1.5);
    expect(watcherAt(6).leans).toBeGreaterThan(4);
  });

  it('looks up at the garden once somebody is in it, not before', () => {
    const comes = acting.find(({ time }) => inTheGarden(time))!.time;
    expect(watcherAt(comes).nods).toBeGreaterThan(-1);
    expect(watcherAt(comes + .3).nods).toBeGreaterThan(-1);
    expect(watcherAt(comes + 1.6).nods).toBeLessThan(-2);
  });

  it('cuts the picture himself: his finger falls just before it jumps', () => {
    const cuts = acting.filter(({ time }, i) => i > 0 && takeAt(time).nth !== takeAt(acting[i - 1]!.time).nth);
    expect(cuts.length).toBeGreaterThan(4);
    for (const { time } of cuts) {
      expect(Math.max(...seconds(.01, .4).map((ago) => watcherAt(time - ago).lifts)), `${time}`).toBeGreaterThan(.9);
      expect(watcherAt(time - 1 / 30).lifts, `${time}`).toBeLessThan(.05);
    }
  });

  it('has the light of the screen on him: none at the cut, all of it under the snow', () => {
    const cut = acting.find(({ time }) => takeAt(time).nth === 1)!.time;
    expect(screenLight(cut - .04)).toBeLessThan(-.9);
    expect(screenLight(cut + .15)).toBeGreaterThan(.9);
    expect(Math.abs(screenLight(cut - 5))).toBeLessThan(.95);
  });
});

describe('the draught', () => {
  it('never tears a leaf off its stem', () => {
    for (const time of seconds(.05, 120)) expect(Math.abs(draught(time))).toBeLessThanOrEqual(1);
  });
});

describe('the room as the scenes draw it', () => {
  const room = (patch: object): Log => {
    const { ctx, log } = recorder();
    drawControlRoom(ctx, { ...newGame(54), phase: 'night', ...patch }, 1.02, 3);
    return log;
  };
  const cutFrom = (log: Log): Set<string | undefined> => new Set(log.flatMap(([name, , x, y]) => {
    const piece = name === 'drawImage' ? NAMES.get(`${x},${y}`) : undefined;
    return piece && painted(piece) ? [piece.slice(0, 3)] : [];
  }));

  it('has what moves over the painting, and under what the days left in it', () => {
    vi.stubGlobal('Path2D', class {});
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => recorder().ctx }) });
    const log = room({ day: 7 });
    const from = (key: string | undefined): number[] => log.flatMap(([name, img], i) => (name === 'drawImage' && (img as { key?: string }).key === key ? [i] : []));
    const [plate, moving, left] = [from('plate_control_room'), from(WATCH_ROOM_ART), from(undefined)];
    expect([plate.length, left.length]).toEqual([1, 1]);
    expect(Math.min(...moving)).toBeGreaterThan(plate[0]!);
    expect(Math.max(...moving)).toBeLessThan(left[0]!);
    vi.unstubAllGlobals();
  });

  it('takes its pieces from the painting that is shown', () => {
    expect(cutFrom(room({}))).toEqual(new Set(['two']));
    expect(cutFrom(room({ orchard: 'maimed' }))).toEqual(new Set(['one']));
    env.hidden.add('plate_control_room_one_arm');
    expect(cutFrom(room({ orchard: 'maimed' }))).toEqual(new Set(['two']));
  });
});
