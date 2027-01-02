import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AROUND, GARDEN, GROWN, NOBODY, PAINTED, PIECES, drawBreath, drawGrownBack, drawWicketGarden, drawWicketMan, hiding, manAtWicket, poseOn, type Crossing, type WicketPage,
} from '../src/render/wicket-man';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ calm: false, come: true, outline: '0', close: false, moving: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm }));

beforeEach(() => { Object.assign(env, { calm: false, come: true, outline: '0', close: false, moving: false }); });
afterEach(() => { vi.unstubAllGlobals(); });

const PAGES: readonly WicketPage[] = ['sees the lamp', 'sees the curtain', 'hears them', 'waits', 'holds the latch', 'is left'];
const ART = { img: {} as CanvasImageSource };
/** Every tenth of a second of the first minute of a page. */
const MINUTE = Array.from({ length: 600 }, (_, i) => i / 10);

type Point = readonly [x: number, y: number];
interface Laid { readonly name: string; readonly corners: readonly Point[] }

/** What a canvas was given to draw, by the name of each piece, and where its corners came out. */
function laidBy(log: Log): Laid[] {
  let [a, b, c, d, e, f] = [1, 0, 0, 1, 0, 0];
  const saved: number[][] = [], laid: Laid[] = [];
  const by = (A: number, B: number, C: number, D: number, E: number, F: number): void => {
    [a, b, c, d, e, f] = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
  };
  for (const [call, ...given] of log) {
    const [p, q, r, s, t, u] = given as number[] as [number, number, number, number, number, number];
    if (call === 'save') saved.push([a, b, c, d, e, f]);
    if (call === 'restore') [a, b, c, d, e, f] = saved.pop() as [number, number, number, number, number, number];
    if (call === 'translate') by(1, 0, 0, 1, p, q);
    if (call === 'rotate') by(Math.cos(p), Math.sin(p), -Math.sin(p), Math.cos(p), 0, 0);
    if (call === 'scale') by(p, 0, 0, q, 0, 0);
    if (call === 'transform') by(p, q, r, s, t, u);
    if (call !== 'drawImage') continue;
    const [, sx, sy, , , x, y, w, h] = given as number[] as [number, number, number, number, number, number, number, number, number];
    const name = Object.keys(PIECES).find(key => PIECES[key]![0] === sx && PIECES[key]![1] <= sy && sy < PIECES[key]![1] + PIECES[key]![3])!;
    laid.push({ name, corners: ([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as const).map(([X, Y]) => [a * X + c * Y + e, b * X + d * Y + f] as const) });
  }
  return laid;
}

const painted = (name: string): Point[] => {
  const [, , w, h, x, y, fine = 1] = PIECES[name]!;
  return [[x, y], [x + w / fine, y], [x + w / fine, y + h / fine], [x, y + h / fine]];
};
/** The farthest a corner went from one place to another. */
const apart = (from: readonly Point[], to: readonly Point[]): number => Math.max(...from.map(([x, y], i) => Math.hypot(to[i]![0] - x, to[i]![1] - y)));

/** His left arm is drawn twice, up and on the gate. */
const ARMS = ['forearm', 'resting_arm'];
/** What of a picture is his, and not the air he breathes out. */
const his = (picture: readonly Laid[]): Laid[] => picture.filter(({ name }) => name !== 'breath');

/** The garden and the man of a page, `since` seconds into it, while somebody crosses behind him or nobody does. */
function pictureOf(page: WicketPage, since: number, crossing: Crossing = NOBODY) {
  const garden = recorder(), man = recorder();
  const pose = poseOn(page, since);
  drawWicketGarden(garden.ctx, ART, since, crossing);
  drawWicketMan(man.ctx, ART, pose);
  drawBreath(man.ctx, ART, pose, pose, since, crossing);
  expect([garden.depth(), man.depth()], `${page}, ${since}: the canvas is left as it was found`).toEqual([0, 0]);
  return { garden: garden.log, man: man.log };
}

describe('what was cut out of his painting', () => {
  it('lies inside its sheet', async () => {
    const { width, height } = await sharp('src/assets/wicket-man.webp').metadata();
    expect(outside(PIECES, { w: width!, h: height! })).toEqual([]);
  });

  it('comes back to where it was painted when he stands as he was', () => {
    const { ctx, log } = recorder();
    drawGrownBack(ctx, ART);
    drawWicketMan(ctx, ART, PAINTED);
    const laid = laidBy(log);
    expect(laid.map(({ name }) => name)).toEqual(['garden', 'sky', 'field', 'hedge', 'legs', 'jacket', 'arm', 'fist', 'right_cuff', 'head', 'forearm', 'hand', 'cuff']);
    for (const { name, corners } of laid) expect(apart(painted(name), corners), name).toBeLessThan(1e-9);
  });

  it('is drawn whole, whatever he and his garden do', () => {
    const beyond = (log: Log, [left, top, wide, high]: readonly [number, number, number, number], when: string): string[] => laidBy(log)
      .filter(({ corners }) => corners.some(([x, y]) => x < left || y < top || x > left + wide || y > top + high))
      .map(({ name }) => `${name}, ${when}`);
    const grown = recorder();
    drawGrownBack(grown.ctx, ART);
    expect(beyond(grown.log, GROWN, 'always')).toEqual([]);
    for (const page of PAGES) for (const t of MINUTE) {
      const { garden, man } = pictureOf(page, t, { nth: 1 + Math.floor(t / 20), since: t % 20 });
      expect([...beyond(garden, GARDEN, `${page}, ${t}`), ...beyond(man, AROUND, `${page}, ${t}`)]).toEqual([]);
    }
  });

  it('gives the same picture for the same second', () => {
    for (const page of PAGES) for (const t of [0, 1.7, 3.3, 12.6]) {
      expect(pictureOf(page, t, { nth: 1, since: t })).toEqual(pictureOf(page, t, { nth: 1, since: t }));
    }
  });
});

describe('what he does', () => {
  const FINE = Array.from({ length: 1200 }, (_, i) => i / 100);
  /** The moments something of his turns back on its way to the right, between lifting his arm and letting it down. */
  const turnsBack = (value: (t: number) => number): number[] => FINE.filter(t => t > 3 && t < 5 && value(t) > .02 && value(t) > value(t - .01) && value(t) >= value(t + .01));

  it('lifts his face to the light before he lifts his hand, and rests his arm on the gate again', () => {
    for (const page of ['sees the lamp', 'sees the curtain'] as const) {
      expect(poseOn(page, 0)).toMatchObject({ arm: 0, hope: 0 });
      expect(poseOn(page, 0).down).toBeGreaterThan(15);
      const faceUp = FINE.find(t => poseOn(page, t).down < 1)!, handUp = FINE.find(t => poseOn(page, t).arm > .1)!;
      expect(faceUp, page).toBeLessThan(handUp);
      expect(poseOn(page, 11.9).arm, page).toBe(0);
    }
  });

  it('waves three times in two seconds, each weaker than the one before, and his hand comes after his arm', () => {
    const arm = turnsBack(t => poseOn('sees the lamp', t).wave), hand = turnsBack(t => poseOn('sees the lamp', t).wave + poseOn('sees the lamp', t).hand);
    expect(arm).toHaveLength(3);
    expect(arm[2]! - arm[0]!).toBeLessThan(1.8);
    const wide = arm.map(t => poseOn('sees the lamp', t).wave);
    expect(wide[0]).toBeGreaterThan(wide[1]!);
    expect(wide[1]).toBeGreaterThan(wide[2]!);
    expect(hand).toHaveLength(3);
    arm.forEach((t, i) => { expect(hand[i]).toBeGreaterThan(t); });
  });

  it('turns his forearm no further than his elbow bears, and keeps clear of what is pointed at on the page where he waits', () => {
    for (const t of MINUTE) {
      for (const page of PAGES) expect(Math.abs(poseOn(page, t).wave), `${page}, ${t}`).toBeLessThan(.35);
      expect(Math.abs(poseOn('waits', t).wave), `${t}`).toBeLessThan(.25);
    }
  });

  it('keeps low for as long as somebody is behind him, and lets no breath go before it has gone, then a long one', () => {
    const SECONDS = Array.from({ length: 120 }, (_, i) => i / 10);
    const roamer = (since: number): number => {
      const { corners } = laidBy(pictureOf('hears them', since, { nth: 1, since }).garden).find(({ name }) => name === 'brown')!;
      return (corners[0]![0] + corners[1]![0]) / 2;
    };
    const [, , wide, , left, , fine = 1] = PIECES.head!;
    const behind = SECONDS.filter(t => roamer(t) > left && roamer(t) < left + wide / fine);
    expect(behind.length).toBeGreaterThan(10);
    for (const t of behind) expect(hiding({ nth: 1, since: t }), `${t}`).toBeGreaterThan(.8);
    for (const since of [0, 11.9]) expect(hiding({ nth: 1, since })).toBe(0);
    expect(hiding(NOBODY)).toBe(0);
    // Whatever second of the night it sets out at.
    for (const setOut of [0, .7, 1.4, 2.1, 2.8, 3.5]) {
      const breaths = (since: number): number => laidBy(pictureOf('hears them', setOut + since, { nth: 1, since }).man).filter(({ name }) => name === 'breath').length;
      const letGo = SECONDS.filter(t => t > 0 && breaths(t) > breaths(t - .1));
      expect(letGo.filter(t => t > behind[0]! && t < behind.at(-1)!), `${setOut}`).toEqual([]);
      expect(letGo.some(t => t > behind.at(-1)! && t < behind.at(-1)! + 1), `${setOut}`).toBe(true);
    }
  });
});

/** His painting in the pages of the game, and the frames of the browser. */
function inThePage() {
  const waiting: FrameRequestCallback[] = [];
  let now = 1000;
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => waiting.push(run));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('getComputedStyle', () => ({ strokeOpacity: env.outline }));
  vi.stubGlobal('Image', class { src = ''; get complete() { return env.come; } get naturalWidth() { return env.come ? 512 : 0; } });
  const canvases: ReturnType<typeof recorder>[] = [];
  const canvas = () => {
    const kept = recorder();
    canvases.push(kept);
    return { style: {}, setAttribute: () => {}, isConnected: true, closest: () => null, getContext: () => kept.ctx };
  };
  const frame = () => ({ style: {}, holds: 0, isConnected: false, append(...canvases: unknown[]) { this.holds = canvases.length; }, remove() { this.isConnected = false; } });
  vi.stubGlobal('document', { createElement: (tag: string) => (tag === 'canvas' ? canvas() : frame()) });
  const neighbour = manAtWicket();
  const [grown, garden, man] = canvases;
  /** What was laid behind him since his first page: what was grown back there, and what stirs. */
  const behind = { grown: [] as string[], garden: [] as string[] };
  /** Turns to a page, which may hold its painting enlarged, and gives how the painting is seen there and where his canvases lie. */
  const turnTo = (told: WicketPage, enlarged: Partial<CSSStyleDeclaration> = {}) => {
    const view = { transform: '', transformOrigin: '', ...enlarged }, put = { inIt: 0, over: 0, style: {} };
    const layer = {
      style: view, querySelector: () => ({}), classList: { contains: () => env.close }, getAnimations: () => (env.moving ? [{}] : []),
      after(laid: ReturnType<typeof frame>) { laid.isConnected = true; Object.assign(put, { inIt: 0, over: laid.holds, style: { ...laid.style } }); },
    };
    neighbour.stand({ parentElement: layer, after: (...given: unknown[]) => { Object.assign(put, { inIt: given.length, over: 0, style: {} }); } } as unknown as HTMLImageElement, told);
    return { view, put };
  };
  let shown: Laid[] = [];
  /** What is seen of him at each frame of some seconds, in the painting's pixels: as he was drawn last, for as long as he is not drawn again. */
  const pass = (seconds: number): Laid[][] => Array.from({ length: Math.round(seconds * 60) }, () => {
    now += 1000 / 60;
    for (const run of waiting.splice(0)) run(now);
    behind.grown.push(...laidBy(grown!.log).map(({ name }) => name));
    behind.garden.push(...laidBy(garden!.log).map(({ name }) => name));
    const wiped = man!.log.map(([call]) => call).lastIndexOf('clearRect');
    if (wiped >= 0) shown = laidBy(man!.log.slice(wiped)).map(({ name, corners }) => ({ name, corners: corners.map(([x, y]) => [x / 2 + AROUND[0], y / 2 + AROUND[1]] as const) }));
    for (const { log } of canvases) log.length = 0;
    return shown;
  });
  return { turnTo, pass, behind };
}

/** The farthest one of his pieces goes between two pictures, and when. One drawing of his arm only gives way to the other where both are seen. */
function longestStep(pictures: readonly Laid[][]): { readonly far: number; readonly of: string } {
  let longest = { far: 0, of: '' };
  pictures.slice(1).forEach((picture, i) => {
    const before = new Map(pictures[i]!.map(({ name, corners }) => [name, corners]));
    for (const { name, corners } of his(picture)) {
      const far = before.has(name) ? apart(before.get(name)!, corners) : 0;
      if (far > longest.far) longest = { far, of: `${name}, picture ${i + 1}` };
    }
    if (!picture.some(({ name }) => ARMS.includes(name) && before.has(name))) longest = { far: Infinity, of: `his arm, picture ${i + 1}` };
  });
  return longest;
}

describe('the man on the pages of his night', () => {
  it('lies over a painting that stands enlarged, enlarged alike, and in it otherwise', () => {
    const { turnTo, pass } = inThePage();
    const enlarged = { transform: 'scale(1.7)', transformOrigin: '53% 51%' };
    const inIt = { inIt: 3, over: 0, style: {} }, over = { inIt: 0, over: 3, style: enlarged };
    expect(turnTo('sees the lamp', enlarged).put).toEqual(over);
    const { view, put } = turnTo('waits');
    expect(put).toEqual(inIt);
    // Somebody leans in on him, and steps back: he goes with the painting for as long as it moves.
    Object.assign(view, enlarged);
    env.moving = true;
    pass(.1);
    expect(put).toEqual(inIt);
    env.moving = false;
    pass(.1);
    expect(put).toEqual(over);
    view.transform = '';
    pass(.1);
    expect(put).toEqual(inIt);
  });

  it('goes from one page to the next without a jump, somebody crossing behind him or not', () => {
    const { turnTo, pass } = inThePage();
    const pictures: Laid[][] = [];
    for (const [told, seconds] of [['sees the lamp', 3.3], ['hears them', 3.5], ['waits', 2.4], ['holds the latch', 1.1], ['waits', 1.6], ['holds the latch', .3], ['is left', 5]] as const) {
      turnTo(told);
      pictures.push(...pass(seconds));
    }
    expect(pictures.every(picture => picture.length >= 8)).toBe(true);
    // His arm on its way up is the fastest thing of his.
    const { far, of } = longestStep(pictures);
    expect(far, of).toBeLessThan(5);
  });

  it('stands as he was painted while his outline is lit, and goes back to what he was doing', () => {
    const { turnTo, pass } = inThePage();
    turnTo('hears them');
    pass(4);
    const off = (picture: readonly Laid[]): number => Math.max(...his(picture).map(({ name, corners }) => apart(painted(name), corners)));
    expect(off(pass(.1).at(-1)!)).toBeGreaterThan(3);
    env.outline = '.6';
    const lit = pass(3);
    expect(longestStep(lit).far).toBeLessThan(9);
    for (const picture of lit.slice(40)) {
      expect(picture.map(({ name }) => name)).toEqual(expect.arrayContaining(['forearm', 'hand']));
      expect(off(picture)).toBeLessThan(1);
    }
    env.outline = '0';
    expect(pass(2).at(-1)!.map(({ name }) => name)).toContain('resting_arm');
  });

  it('ducks for whoever looks at him closely', () => {
    const { turnTo, pass } = inThePage();
    turnTo('waits');
    pass(5);
    env.close = true;
    const heads = new Set(pass(5).flatMap(picture => picture.map(({ name }) => name)));
    expect(heads).toContain('head_down_5');
  });

  it('leaves the painting as it is until his pieces have come, and goes on from it then', () => {
    env.come = false;
    const { turnTo, pass, behind } = inThePage();
    turnTo('sees the lamp');
    expect(pass(2).every(picture => picture.length === 0)).toBe(true);
    expect(behind).toEqual({ grown: [], garden: [] });
    env.come = true;
    const pictures = pass(4);
    turnTo('hears them');
    pictures.push(...pass(1));
    expect(behind.grown).toEqual(['garden', 'sky', 'field', 'hedge']);
    for (const { name, corners } of his(pictures[0]!)) expect(apart(painted(name), corners), name).toBeLessThan(3);
    expect(longestStep(pictures).far).toBeLessThan(5);
  });

  it('leaves the painting as it is for somebody who asked for less motion, from the start or on the way', () => {
    const moving = inThePage();
    moving.turnTo('sees the lamp');
    expect(moving.pass(1).at(-1)!.length).toBeGreaterThan(0);
    env.calm = true;
    expect(moving.pass(1).every(picture => picture.length === 0)).toBe(true);
    const still = inThePage();
    for (const page of ['sees the lamp', 'waits'] as const) expect(still.turnTo(page).put).toMatchObject({ inIt: 0, over: 0 });
    expect(still.pass(3).every(picture => picture.length === 0)).toBe(true);
    expect(still.behind).toEqual({ grown: [], garden: [] });
  });
});
