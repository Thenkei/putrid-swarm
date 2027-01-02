import sharp from 'sharp';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { locationPlate } from '../src/core/pictures';
import { LOCATION_IDS } from '../src/core/types';
import * as assets from '../src/engine/assets';
import type { Piece, Pieces } from '../src/render/cutout';
import { drawBehindBoards, drawRoomSun, sunshine } from '../src/render/room-sun';
import LAYOUT from '../src/render/room-sun.json';
import { outside, recorder, type Log } from './canvas';

const motion = vi.hoisted(() => ({ calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => motion.calm }));

const ROOMS = LAYOUT as unknown as Record<string, Pieces>;
const SHEETS = manifest as unknown as Record<string, { file: string; w: number; h: number }>;
const PAINTINGS = Object.keys(ROOMS);

type Canvas = ReturnType<typeof recorder>;
/** What a room draws from: art of the game by its key, or a canvas it has made, with all that was drawn in it. */
interface Source { readonly key?: string; readonly id?: number; readonly canvas?: Canvas }

/** The canvases a room makes for itself: their drawing counts as well. */
let made: Canvas[] = [];
let count = 0;
const sprite = vi.spyOn(assets, 'sprite');
/** The stage as the rooms find it: the paintings are higher than it, and lie half a pixel off. */
const stage = () => recorder({ getTransform: () => ({ a: 1, d: 1, e: 0, f: -66.5 }) });

beforeEach(() => {
  made = [];
  motion.calm = false;
  vi.stubGlobal('document', {
    createElement() {
      const canvas = recorder();
      made.push(canvas);
      return { id: count++, canvas, getContext: () => canvas.ctx };
    },
  });
  sprite.mockImplementation(key => ({ img: { key } as unknown as HTMLImageElement, w: 1280, h: 853 }) as assets.Sprite);
});
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** One picture of a room, and all that was drawn to make it. */
function draw(painting: string, hours: number, t: number): { stage: Log; within: Log } {
  const before = made.map(({ log }) => log.length);
  const { ctx, log, depth } = stage();
  drawRoomSun(ctx, painting, `plate_loc_${painting}`, hours, t);
  expect(depth()).toBe(0);
  for (const canvas of made) expect(canvas.depth()).toBe(0);
  return { stage: log, within: made.flatMap((canvas, i) => canvas.log.slice(before[i])) };
}

/** Somebody comes in at that hour: the room's clock starts again. */
function enter(painting: string, hours: number): void {
  draw(painting, hours, 1);
  draw(painting, hours, 0);
}

const pictures = (log: Log): Log => log.filter(([name]) => name === 'drawImage');
const told = (drawing: Log): string => JSON.stringify(drawing.map(call => call.map(part => (part as Source | undefined)?.id ?? part)));

/** Each picture laid over the room, and at what share of itself. */
function laid(log: Log): { readonly img: Source; readonly share: number }[] {
  let share = 1;
  return log.flatMap(([name, value]) => {
    if (name === '=globalAlpha') share = value as number;
    return name === 'drawImage' ? [{ img: value as Source, share }] : [];
  });
}

/** The pieces of the sheet that a picture was made from, however many canvases lie between. */
function madeOf({ canvas }: Source, painting: string): string[] {
  const names = pictures(canvas?.log ?? []).flatMap(([, from, sx, sy]) => ((from as Source).key === `${painting}_sun`
    ? Object.entries(ROOMS[painting]!).filter(([, piece]) => piece[0] === sx && piece[1] === sy).map(([name]) => name)
    : madeOf(from as Source, painting)));
  return [...new Set(names)];
}

/** How much of its sun a cloud takes from the room: the share at which the surfaces without any lie over it. */
function clouded(painting: string, hours: number, t: number): number {
  const bare = laid(draw(painting, hours, t).stage).filter(({ img }) => madeOf(img, painting).join() === 'floor-shade');
  return Math.max(0, ...bare.map(({ share }) => share));
}

const seconds = (from: number, to: number, step = .25): number[] => Array.from({ length: Math.round((to - from) / step) }, (_, i) => from + i * step);
/** The shares at which the pictures of a second lie over the room. */
const shares = (painting: string, hours: number, t: number): number[] => laid(draw(painting, hours, t).stage).map(({ share }) => share);
const whole = (all: readonly number[]): boolean => all.every(share => share === 1);
/** A second from which there is neither gust nor cloud nor leaf for two more. */
function stillness(painting: string, hours: number): number {
  enter(painting, hours);
  return seconds(8, 90).find(from => seconds(from, from + 2.25).every(t => whole(shares(painting, hours, t))))!;
}
/** The first second when a cloud hides the sun altogether. */
const overcast = seconds(0, 40).find(t => sunshine(t) < .2)!;

it('has the sun of every painting a room can show, each piece within its sheet and within the painting', () => {
  for (const id of LOCATION_IDS) {
    for (let day = 1; day <= 14; day++) expect(PAINTINGS).toContain(locationPlate(id, day).replace('plate_loc_', ''));
  }
  for (const painting of PAINTINGS) {
    expect(outside(ROOMS[painting]!, SHEETS[`${painting}_sun`]!)).toEqual([]);
    for (const [, , w, h, left, top, fine = 1] of Object.values(ROOMS[painting]!)) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      // A light without drawing is kept four times smaller, and may end a little past the edge.
      expect(left + w / fine).toBeLessThanOrEqual(1284);
      expect(top + h / fine).toBeLessThanOrEqual(857);
    }
  }
});

it('takes every pane of the window, and neither its bars nor what stands before it', async () => {
  const covered = async (painting: string, points: readonly (readonly [x: number, y: number])[]) => {
    const { data, info } = await sharp(`public/assets/sprites/${painting}_sun.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const [sx, sy, w, h, left, top] = ROOMS[painting]!.glass as Piece;
    return points.map(([x, y]) => (x >= left && y >= top && x < left + w && y < top + h ? data[4 * (info.width * (sy + y - top) + sx + x - left) + 3] : 0));
  };
  // The town hall, from the first pane to the last, then a bar, the election boards and the sill.
  expect(await covered('townhall', [[200, 170], [232, 160], [276, 170], [305, 110], [305, 205], [305, 255]])).toEqual([255, 255, 255, 255, 255, 255]);
  expect(await covered('townhall', [[214, 160], [272, 150], [240, 262], [262, 300], [262, 272], [330, 305]])).toEqual([0, 0, 0, 0, 0, 0]);
  // The shed: the sky, the steeple and the hill, then a bar, the flowers in their jug, the lavender and a leaf of the ivy.
  for (const shed of ['shed', 'shed_mower']) {
    expect(await covered(shed, [[200, 120], [197, 140], [140, 200]])).toEqual([255, 255, 255]);
    expect(await covered(shed, [[104, 220], [120, 300], [125, 345], [203, 325], [125, 125]])).toEqual([0, 0, 0, 0, 0]);
  }
});

it('leaves the room as it was painted in the morning while nothing stirs', () => {
  for (const painting of PAINTINGS) {
    enter(painting, 9);
    const quiet = seconds(0, 150, 1).filter(t => !pictures(draw(painting, 9, t).stage).length);
    expect(quiet.length).toBeGreaterThan(12);
    expect(quiet.length).toBeLessThan(75);
  }
});

it('draws the same second the same way, whatever was drawn in between', () => {
  for (const painting of PAINTINGS) {
    for (const [hours, t] of [[9, 3.6], [9, overcast], [16, 3.6], [18.5, 4]] as const) {
      enter(painting, hours);
      const once = told(draw(painting, hours, t).stage);
      draw(painting, hours, t + .3);
      draw(painting, hours, t + .7);
      enter(painting, hours);
      expect(told(draw(painting, hours, t).stage)).toBe(once);
    }
  }
});

it('gives back the brush as it found it at any hour, and never draws at a place that is none', () => {
  for (const painting of PAINTINGS) {
    for (const hours of [7, 11.3, 14, 16.75, 17.8, 19]) {
      enter(painting, hours);
      for (const t of [3.6, overcast, 61.3]) draw(painting, hours, t);
    }
  }
});

it('works its pictures out once, and then only copies them', () => {
  enter('townhall', 16);
  // Once around: still air, a gust and a cloud, each leaf in a canvas of its own.
  const around = [3.6, overcast];
  for (const t of around) draw('townhall', 16, t);
  for (const t of around) {
    const { stage: log, within } = draw('townhall', 16, t);
    const leaves = log.filter(([name, , , , w]) => name === 'drawImage' && w === undefined).length;
    expect(leaves).toBeGreaterThan(0);
    expect(pictures(within).length).toBeLessThanOrEqual(5);
    for (const [, , x, y] of pictures(log).slice(0, 4)) expect([x, y].every(Number.isInteger)).toBe(true);
  }
});

it('shakes the sun in a gust, and puts it out while a cloud goes by', () => {
  enter('townhall', 9);
  const gust = seconds(2, 6, .1).map(t => shares('townhall', 9, t));
  expect(new Set(gust.map(all => all.join())).size).toBeGreaterThan(30);
  expect(Math.max(...gust.flat())).toBeGreaterThan(.6);
  // Out of step: the two halves of a surface are seldom as far from their place as each other.
  expect(gust.filter(all => new Set(all.map(share => share.toFixed(2))).size > 3).length).toBeGreaterThan(20);
  expect(clouded('townhall', 9, 3)).toBe(0);
  expect(clouded('townhall', 9, overcast)).toBeGreaterThan(.75);
  expect(clouded('townhall', 9, overcast)).toBeLessThan(1);
});

it('lets the sun through most of the time, and always when one comes in', () => {
  expect(seconds(0, 11).every(t => sunshine(t) === 1)).toBe(true);
  const hour = seconds(0, 3600);
  const clear = hour.filter(t => sunshine(t) === 1);
  expect(clear.length / hour.length).toBeGreaterThan(.75);
  // Clouds do not come by the clock.
  const comings = hour.filter(t => sunshine(t) < 1 && sunshine(t - .25) === 1);
  expect(new Set(comings.slice(1).map((t, i) => Math.round(t - comings[i]!))).size).toBeGreaterThan(8);
});

it('carries the sun further into the room as the day passes, and has none of it left by evening', () => {
  const [sx, sy] = ROOMS.townhall!['floor-sun']!;
  const places = [13, 15, 16, 17].map(hours => {
    enter('townhall', 9);
    draw('townhall', 9, 1);
    const { within } = draw('townhall', hours, 2);
    return within.find(([name, , x, y]) => name === 'drawImage' && x === sx && y === sy)![6] as number;
  });
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(places.at(-1)! - places[0]!).toBeGreaterThan(4);
  // In the same gust, nothing is left on the floor or the walls to tremble.
  const trembling = (hours: number) => {
    enter('townhall', hours);
    return seconds(2, 6, .4).flatMap(t => laid(draw('townhall', hours, t).stage)).filter(({ img, share }) => share < 1 && madeOf(img, 'townhall').some(name => name.endsWith('-ground'))).length;
  };
  expect(trembling(16)).toBeGreaterThan(20);
  expect(trembling(18.5)).toBe(0);
});

it('turns the light before the eyes of somebody in the room, and at once for somebody who comes in', () => {
  const still = stillness('townhall', 14);
  enter('townhall', 14);
  const settled = shares('townhall', 14, still);
  // The moment the hour has gone by nothing has changed yet. Halfway the new light lies over the old, in part.
  expect(shares('townhall', 14.5, still)).toEqual(settled);
  const between = shares('townhall', 14.5, still + .8);
  expect(between).toHaveLength(2 * settled.length);
  expect(between.filter(share => share > .2 && share < .8)).toHaveLength(settled.length);
  expect(shares('townhall', 14.5, still + 2)).toEqual(settled);
  // Whoever comes in finds the light of the hour whole. Some leaves may be on their way down before it.
  expect(shares('townhall', 15, 0).slice(0, settled.length)).toEqual(settled);
});

it('turns the light of a room whose art comes in late, instead of changing it at once', () => {
  const still = stillness('shed', 16);
  enter('police', 16);
  expect(shares('shed', 16, still)).toEqual([]);
  const between = shares('shed', 16, still + .8);
  expect(between.length).toBeGreaterThan(2);
  expect(between.every(share => share > .2 && share < .8)).toBe(true);
  expect(whole(shares('shed', 16, still + 2))).toBe(true);
});

it('keeps still for somebody who asked for less motion, and still shows the hour', () => {
  motion.calm = true;
  for (const painting of PAINTINGS) {
    enter(painting, 9);
    for (const t of [0, 3.6, overcast]) expect(draw(painting, 9, t).stage).toEqual([]);
    enter(painting, 16);
    const afternoon = draw(painting, 16, 0);
    expect(pictures(afternoon.stage).length).toBeGreaterThan(2);
    for (const t of [3.6, overcast]) expect(told(draw(painting, 16, t).stage)).toBe(told(afternoon.stage));
    expect(told(draw(painting, 18.5, 0).stage)).not.toBe(told(afternoon.stage));
  }
});

it('leaves the painting alone as long as its art is not there', () => {
  for (const missing of [/_sun$/, /^plate/]) {
    sprite.mockImplementation(key => (missing.test(key) ? undefined : { img: {} as HTMLImageElement, w: 1280, h: 853 }) as assets.Sprite | undefined);
    for (const painting of PAINTINGS) expect(draw(painting, 16, 3.6).stage).toEqual([]);
  }
  sprite.mockImplementation(() => ({ img: {} as HTMLImageElement, w: 1280, h: 853 }) as assets.Sprite);
  expect(draw('cellar', 16, 3.6).stage).toEqual([]);
});

it('shows the one-armed hero the garage in the same sun', () => {
  const { ctx, log } = stage();
  drawRoomSun(ctx, 'garage', 'plate_loc_garage_one_arm', 16, 3.6);
  const sheets = new Set([log, ...made.map(canvas => canvas.log)].flat().filter(([name]) => name === 'drawImage').map(([, img]) => (img as { key?: string }).key));
  expect(sheets).toContain('plate_loc_garage_one_arm');
  expect(sheets).toContain('garage_sun');
  expect(sheets).not.toContain('plate_loc_garage');
});

it('gives the light of the hour to what shows of the window through the emptied boards', () => {
  const through = (painting: string, hours: number) => {
    enter(painting, hours);
    const { ctx, log } = stage();
    drawBehindBoards(ctx);
    return pictures(log).length;
  };
  expect(through('townhall', 9)).toBe(0);
  expect(through('townhall', 17)).toBe(1);
  expect(through('police', 17)).toBe(0);
});
