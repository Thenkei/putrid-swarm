import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../public/assets/manifest.json';
import { fallenDeskPicture } from '../src/core/pictures';
import type { Piece, Pieces } from '../src/render/cutout';
import { backOfMist, drawVillage, rollingMist, shownDownTo, valleyMist } from '../src/render/finale-dawn';
import DAWN from '../src/render/finale-dawn.json';
import { CHAIR, closer, drawRush, lampLit, prepareRush } from '../src/render/finale-desk';
import LAYOUT from '../src/render/finale-desk.json';
import { outside, recorder } from './canvas';

const env = vi.hoisted(() => ({ hidden: new Set<string>() }));
type Key = keyof typeof manifest;
vi.mock('../src/engine/assets', () => ({
  sprite: (key: Key) => (env.hidden.has(key) ? undefined : { ...manifest[key], img: { key } }),
  warmArt: () => Promise.resolve(),
}));
/** What a night is prepared on. */
class Canvas {
  width = 0;
  height = 0;
  getContext() { return recorder({ canvas: this }).ctx; }
}
vi.stubGlobal('document', { createElement: () => new Canvas() });
vi.stubGlobal('Image', class { complete = true; naturalWidth = 1; });

beforeEach(() => env.hidden.clear());

/** The first night, and each one that brings a neighbour. */
const NIGHTS = [1, 2, 4, 5, 7];
/** As long as the shot lasts. */
const SECONDS = 5.6;
const every = (step: number, to = SECONDS): number[] => Array.from({ length: Math.floor(to / step) + 1 }, (_, i) => i * step);

type Box = readonly [x: number, y: number, w: number, h: number];
interface Drawn { readonly name: string; readonly from: Box; readonly to: Box; readonly turned: boolean }

const cuts = (part: 'shapes' | 'paint') => Object.entries(LAYOUT[part] as unknown as Record<string, Piece[]>);
const named = new Map((['shapes', 'paint'] as const).flatMap((part) => cuts(part).flatMap(([name, pieces]) => pieces.map(([x, y]) => [`${part} ${x} ${y}`, name] as const))));

/** The rush at a second of a night: what was drawn of whom, in pixels of the painting, and where the room was not painted. */
function rushAt(night: number, t: number) {
  const { ctx, log, depth } = recorder();
  expect(drawRush(ctx, fallenDeskPicture(night), { zoom: 1.04 + t * .07, focusX: .55, focusY: .4 }, t)).toBe(true);
  expect(depth(), `${t} leaves the canvas as it found it`).toBe(0);
  const drawn: Drawn[] = [];
  let turned = false;
  for (const [name, ...args] of log) {
    if (name === 'rotate') turned = true;
    if (name === 'restore') turned = false;
    if (name !== 'drawImage' || args.length < 9) continue;
    const [img, x, y, w, h, ...to] = args as [{ key?: string }, number, number, number, number, number, number, number, number];
    drawn.push({ name: named.get(`${img.key ? 'paint' : 'shapes'} ${x} ${y}`) ?? 'nobody', from: [x, y, w, h], to, turned });
  }
  // The first rectangle is everywhere; the others are left out of it.
  const holes = log.filter(([name]) => name === 'rect').slice(1).map(([, ...box]) => box as unknown as Box);
  return { log, drawn, holes };
}

/** How much larger than painted somebody is at each of some seconds. Who stretches gets half as much thinner as taller. */
const sizes = (name: string, seconds: readonly number[]): number[] =>
  seconds.map((t) => { const { from, to } = rushAt(1, t).drawn.find((piece) => piece.name === name)!; return (2 * to[2] / from[2] + to[3] / from[3]) / 3; });

describe('the people of a lost night', () => {
  it('lie inside their pictures, and hide the room only where they are solid', async () => {
    for (const [part, key] of [['shapes', 'finale_desk_shapes'], ['paint', 'finale_desk_paint']] as const) {
      const pieces: Pieces = Object.fromEntries(cuts(part).flatMap(([name, list]) => list.map((piece, i) => [`${name} ${i}`, piece])));
      expect(outside(pieces, manifest[key]), part).toEqual([]);
    }
    const { data, info } = await sharp(`public/assets/${manifest.finale_desk_shapes.file}`).ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
    for (const [name, boxes] of Object.entries(LAYOUT.solid)) {
      const pieces = cuts('shapes').find(([shape]) => shape === name)?.[1] ?? [];
      const inked = (x: number, y: number): boolean =>
        pieces.some(([sx, sy, w, h, left, top]) => x >= left && y >= top && x < left + w && y < top + h && data[(sy + y - top) * info.width + sx + x - left]! > 250);
      for (const [x = 0, y = 0, w = 0, h = 0] of boxes) {
        const bare = every(2, h - 1).flatMap((down) => every(2, w - 1).filter((along) => !inked(x + along, y + down)));
        expect(bare.length, `${name} ${x} ${y}`).toBe(0);
      }
    }
  });

  it('are those the painting of that night has', () => {
    const here = (night: number, t = 1): string[] => [...new Set(rushAt(night, t).drawn.map(({ name }) => name.split('_')[0]!))];
    expect(here(1)).toEqual(expect.arrayContaining(['woman', 'braces', 'beard', 'young', 'curls']));
    expect(here(2)).toEqual(expect.arrayContaining(['mower', 'beard', 'young']));
    expect(here(4)).toEqual(expect.arrayContaining(['mower', 'mechanic', 'young']));
    expect(here(7)).toEqual(expect.arrayContaining(['mower', 'mechanic', 'mail']));
    for (const night of [2, 4, 5, 7]) expect(here(night), `night ${night}`).not.toContain('braces');
    for (const night of NIGHTS) expect(here(night), `night ${night}`).not.toContain('nobody');
  });

  it('are the same at the same second, whatever was asked for in between', () => {
    for (const night of NIGHTS) for (const t of every(.35)) {
      const { log } = rushAt(night, t);
      rushAt(3, 2);
      expect(rushAt(night, t).log, `night ${night}, ${t}`).toEqual(log);
    }
  });

  it('only ever come nearer than they were painted', () => {
    for (const night of NIGHTS) for (const t of every(1 / 30)) {
      for (const { name, from, to, turned } of rushAt(night, t).drawn) {
        if (!turned) expect(Math.min(to[2] / from[2], to[3] / from[3]), `${name} at ${t}`).toBeGreaterThan(.99);
      }
    }
  });

  it('leave no hole: where the room is not painted, one of them is', () => {
    for (const night of NIGHTS) for (const t of every(.1)) {
      const { drawn, holes } = rushAt(night, t);
      const people = drawn.filter(({ name, turned }) => !turned && /_(body|head|hand)$/.test(name));
      expect(holes.length).toBeGreaterThan(20);
      for (const [x, y, w, h] of holes) {
        for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y + h / 2]] as const) {
          expect(people.some(({ to }) => px >= to[0] && py >= to[1] && px <= to[0] + to[2] && py <= to[1] + to[3]), `night ${night}, ${t}: ${px} ${py}`).toBe(true);
        }
      }
    }
  });
});

describe('the rush', () => {
  const first = [{ from: .2, to: .6, by: .7 }, { from: 1, to: 1.2, by: .3 }];

  it('starts slowly, runs into something, gives a little, and comes again', () => {
    expect(closer(.2, first)).toBe(0);
    // Half of the time is spent on less than a fifth of the way.
    expect(closer(.4, first)).toBeLessThan(.7 / 5);
    expect(closer(.6, first)).toBeCloseTo(.7, 5);
    expect(Math.min(...every(.01, .2).map((s) => closer(.6 + s, first)))).toBeLessThan(.66);
    expect(closer(1, first)).toBeCloseTo(.7, 1);
    expect(closer(3, first)).toBeCloseTo(1, 3);
  });

  it('is told before the arms come in: she is at his chair, screaming, and everybody has moved', () => {
    const [before = 0, after = 0] = sizes('woman_head', [0, .95]);
    expect(before).toBeCloseTo(1, 1);
    expect(after).toBeGreaterThan(1.25);
    const jaws = every(.05, CHAIR - .05).map((t) => rushAt(1, t).drawn.find(({ name }) => name.startsWith('woman_jaw'))!.name);
    const opening = jaws.map((name) => Number(name.split('_')[2] ?? 0));
    expect(opening).toEqual([...opening].sort((a, b) => a - b));
    expect(opening.at(-1)! - opening[0]!).toBeGreaterThan(25);
    for (const name of ['braces_body', 'beard_body', 'young_body', 'curls_body', 'fence', 'brows', 'apron', 'capped', 'arm']) {
      expect(sizes(name, [.95])[0], name).toBeGreaterThan(1.02);
    }
  });

  it('is led by her head, then come her shoulders, and her hand is late', () => {
    const seconds = every(.01, .8);
    /** When somebody first runs into something, and gives way. */
    const stops = (name: string): number => {
      const size = sizes(name, seconds);
      return seconds[size.findIndex((s, i) => s > 1.05 && (size[i + 1] ?? 0) < s)]!;
    };
    expect(stops('woman_body')).toBeCloseTo(CHAIR, 1);
    expect(stops('woman_head')).toBeLessThan(stops('woman_body') - .03);
    expect(stops('woman_hand')).toBeGreaterThan(stops('woman_body') + .05);
  });

  it('puts the wall lamp out', () => {
    expect(lampLit(0)).toBe(true);
    const lit = every(1 / 60, 1.4).map(lampLit);
    expect(lit.filter((on, i) => !on && lit[i - 1]).length).toBe(3);
    expect(every(1 / 60).filter((t) => t > 2.6).some(lampLit)).toBe(false);
  });

  it('does not paint the room behind them, and turns nothing but the ends of her scarf', () => {
    const stage = 1280 * 720;
    for (const night of NIGHTS) for (const t of every(.1, 2.5)) {
      const zoom = 1.04 + t * .07, left = -(1280 - 1280 * zoom) * .55 / zoom, top = -(720 - 853 * zoom) * .4 / zoom;
      const seen = ([x, y, w, h]: Box): number =>
        Math.max(0, Math.min(x + w, left + 1280 / zoom) - Math.max(x, left)) * Math.max(0, Math.min(y + h, top + 720 / zoom) - Math.max(y, top)) * zoom ** 2 / stage;
      const { drawn, holes } = rushAt(night, t);
      const people = drawn.reduce((sum, { to }) => sum + seen(to), 0), room = holes.reduce((sum, hole) => sum + seen(hole), 0);
      // Counted in stages full of paint. What a small piece costs on top of its size was measured in the game.
      expect(people - room, `night ${night}, ${t}`).toBeLessThan(1.25);
      expect(room, `night ${night}, ${t}`).toBeGreaterThan(.2);
      expect(drawn.filter(({ name, turned }) => turned && name !== 'woman_tails')).toEqual([]);
    }
  });
});

/** The last dawn at a second, as the scene frames it, with la Maire on her cart and those who were helped. */
function dawnAt(t: number) {
  const { ctx, log, depth } = recorder();
  expect(drawVillage(ctx, { zoom: 1.02 + t * .008, focusX: .5, focusY: .45 }, t, 'standing', ['baker', 'family'])).toBe(true);
  expect(depth(), `${t} leaves the canvas as it found it`).toBe(0);
  const drawn = log.flatMap(([name, img, ...at]) => (name === 'drawImage' ? [{ key: (img as { key?: string }).key ?? '', at: at as number[] }] : []));
  return { log, drawn, of: (key: string) => drawn.filter((one) => one.key === key).map(({ at }) => at) };
}

describe('the village of the last dawn', () => {
  const PLATE = { w: 1280, h: 853 };
  const whole = [0, 0, PLATE.w, PLATE.h];

  it('comes out of pieces that lie inside their pictures, and is drawn with nothing from outside of them', () => {
    for (const part of ['mist', 'before', 'wind'] as const) expect(outside(DAWN[part] as unknown as Pieces, manifest[`finale_dawn_${part}`]), part).toEqual([]);
    for (const t of every(.05, 3.4).map((s) => 3.4 + s)) {
      for (const [name, image, x, y, w, h, ...to] of dawnAt(t).log) {
        if (name !== 'drawImage' || to.length < 4) continue;
        const { key, width, height } = image as { key?: Key; width: number; height: number }, size = key ? manifest[key] : { w: width, h: height };
        expect(outside({ [`${key ?? 'a copy'} at ${t}`]: [x, y, w, h, 0, 0] as unknown as Piece }, size)).toEqual([]);
      }
    }
  });

  it('is nowhere before the mist, and its own painting when the mist has gone', () => {
    for (const t of [0, 1, 2.5, 3.5]) {
      expect(dawnAt(t).of('plate_victory'), `${t}`).toEqual([whole]);
      for (const key of ['plate_finale_dawn', 'boss_mayor_back', 'shed_baker_more_stand', 'finale_family']) expect(dawnAt(t).of(key), `${key} at ${t}`).toEqual([]);
    }
    for (const t of [6.7, 8, 30]) {
      expect(dawnAt(t).of('plate_finale_dawn'), `${t}`).toEqual([whole]);
      expect(dawnAt(t).of('plate_victory'), `${t}`).toEqual([]);
    }
  });

  it('is never seen to come, to move or to go', () => {
    const here = (t: number) => ['plate_finale_dawn', 'boss_mayor_back', 'shed_baker_more_stand', 'finale_family'].map(dawnAt(t).of);
    for (const t of [7, 9.3, 20]) expect(here(t)).toEqual(here(6.7));
    let before = shownDownTo(3.5);
    for (const t of every(1 / 30, 3.2).map((s) => 3.5 + s)) {
      const now = shownDownTo(t);
      // Nobody stands in the first hundred pixels, where the mist is still making up its mind.
      now.forEach((y, i) => expect(Math.max(y, 100), `column ${i} at ${t}`).toBeGreaterThanOrEqual(Math.min(before[i]!, PLATE.h)));
      before = now.map((y) => Math.max(y, 100));
    }
  });

  it('appears from the slope to us, each when the mist leaves it', () => {
    /** When the mist has passed somebody's hat. */
    const clear = (x: number, y: number): number => every(.01, 3.2).map((s) => 3.5 + s).find((t) => backOfMist(t, x) > y)!;
    const vegetables = clear(265, 240), porch = clear(1010, 265), path = clear(680, 424), nearest = clear(45, 625);
    expect(clear(250, 105)).toBeLessThan(4.4);
    expect(vegetables).toBeCloseTo(4.7, 0);
    expect([vegetables, porch, path, nearest]).toEqual([vegetables, porch, path, nearest].sort((a, b) => a - b));
    expect(nearest).toBeCloseTo(6, 1);
    // Nothing of it is left over the last line.
    expect(rollingMist(6.7)).toEqual([]);
  });

  it('changes places with the empty garden only where the mist hides both', async () => {
    const { data, info } = await sharp('public/assets/sprites/finale_dawn_mist.webp').ensureAlpha().extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
    const pieces = DAWN.mist as unknown as Record<string, Piece>;
    /** How much there is of a piece, `x`, `y` of its own pixels from the corner of what it was cut from. */
    const much = (name: string, x: number, y: number): number => {
      const [sx, sy, w, h, left, top] = pieces[name]!, [px, py] = [Math.round(x - left), Math.round(y - top)];
      return px < 0 || py < 0 || px >= w || py >= h ? 0 : data[(sy + py) * info.width + sx + px]! / 255;
    };
    let points = 0, bare = 0;
    for (const t of every(.05, 2.5).map((s) => 4.15 + s)) {
      const banks = [...rollingMist(t), ...valleyMist(t)];
      const line = shownDownTo(t), wide = 1280 / line.length;
      for (let x = 90; x < 1280; x += 20) {
        const y = line[Math.floor(x / wide)]!;
        // Over the sky, past the corner of the house and out of the frame there is nobody to hide.
        if (y < 100 || y > 770 || Math.abs(x - 720) < 30) continue;
        const through = banks.reduce((rest, bank) => rest * (1 - bank.much * much(bank.cel, (bank.flip ? -1 : 1) * (x - bank.x) * 200 / bank.wide + 100, (y - bank.y) * 200 / bank.wide + 34)), 1);
        const ground = 1 - (1 - much('valley', x / 5, y / 5)) * (1 - much('garden', x / 5, y / 5));
        points++;
        if ((1 - through) * ground < .9) bare++;
      }
    }
    expect(points).toBeGreaterThan(1000);
    expect(bare / points).toBeLessThan(.02);
  });

  it('keeps whoever was helped behind the mist with the others', () => {
    /** How far down the painting they are shown, where they stand: everywhere once nothing is cut. */
    const shown = (t: number, x: number): number => {
      const { log } = dawnAt(t), cut = log.filter(([name]) => name === 'rect').find(([, left, , wide]) => x >= (left as number) && x < (left as number) + (wide as number));
      return cut ? cut[4] as number : Infinity;
    };
    for (const [x, hat] of [[1190, 354], [728, 522], [1012, 377]] as const) {
      expect(shown(4.6, x)).toBeLessThan(hat);
      expect(shown(6.7, x)).toBe(Infinity);
    }
  });

  it('has the lectern out of both gardens when la Maire still stands, without hiding anybody', () => {
    for (const t of [4.6, 5.2, 5.7, 6]) {
      const pictures = dawnAt(t).log.filter(([name]) => name === 'drawImage').map(([, img]) => (img as { key?: string; src?: string }).key ?? (img as { src?: string }).src ?? '');
      const empty = pictures.findIndex((name) => name.includes('cleared-victory'));
      expect(empty, `${t}`).toBeGreaterThan(pictures.indexOf('plate_victory'));
      // That patch is wider than the lectern: who stands beside it is painted after it.
      expect(pictures.lastIndexOf('plate_finale_dawn'), `${t}`).toBeGreaterThan(empty);
      expect(pictures.filter((name) => name.includes('cleared-victory')), `${t}`).toHaveLength(1);
      const full = pictures.filter((name) => name.includes('cleared') && !name.includes('victory')).at(-1)!;
      expect(pictures.lastIndexOf(full), `${t}`).toBeGreaterThan(pictures.lastIndexOf('plate_finale_dawn'));
    }
  });

  it('is the same at the same second, whatever was asked for in between', () => {
    for (const t of every(.15, 9)) {
      const { log } = dawnAt(t);
      dawnAt(5);
      expect(dawnAt(t).log.map(([name, ...args]) => [name, ...args.filter((arg) => typeof arg !== 'object')]), `${t}`).toEqual(log.map(([name, ...args]) => [name, ...args.filter((arg) => typeof arg !== 'object')]));
    }
  });
});

describe('without its pictures', () => {
  it('the rush leaves the painting alone', () => {
    for (const key of ['finale_desk_shapes', 'finale_desk_paint', 'finale_desk_mechanic', 'plate_finale_desk_base']) {
      env.hidden = new Set([key]);
      const { ctx, log } = recorder();
      expect(prepareRush(fallenDeskPicture(7)), key).toBeUndefined();
      expect(drawRush(ctx, fallenDeskPicture(7), { zoom: 1.1, focusX: .55, focusY: .4 }, 1), key).toBe(false);
      expect(log, key).toEqual([]);
    }
  });

  it('the dawn leaves the two paintings to the scene', () => {
    for (const key of ['plate_victory', 'plate_finale_dawn', 'finale_dawn_mist', 'finale_dawn_before', 'finale_dawn_wind']) {
      env.hidden = new Set([key]);
      const { ctx, log } = recorder();
      expect(drawVillage(ctx, { zoom: 1.05, focusX: .5, focusY: .45 }, 5, null, []), key).toBe(false);
      expect(log, key).toEqual([]);
    }
  });
});
