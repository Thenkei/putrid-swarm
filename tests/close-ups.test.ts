import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newGame, type NeighborMeeting } from '../src/core/game';
import type { App } from '../src/engine/app';
import { audio } from '../src/engine/audio';
import { Beat, drawBill, drawBoots, drawDoor, drawHands, drawPalm, drawWelcome, empty, STARTLED, type Picture } from '../src/render/close-ups';
import LAYOUT from '../src/render/close-ups.json';
import type { Pieces, Sheet } from '../src/render/cutout';
import { MOUTHS, SHUT } from '../src/render/talking';
import { ChiefStation } from '../src/scenes/chief-station';
import { GarageShutter } from '../src/scenes/garage-shutter';
import { MechanicVisit } from '../src/scenes/mechanic-visit';
import { outside, recorder, type Log } from './canvas';

const env = vi.hoisted(() => ({ calm: false }));
vi.mock('../src/engine/motion', () => ({ calmMotion: () => env.calm, reduceMotion: () => undefined }));

type Page = 'mechanic' | 'mechanic-bill' | 'chief' | 'shutter';
type Point = readonly [x: number, y: number];
type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
/** A piece as it came out: which one, and where its four corners went on the painting. */
interface Shown { readonly name: string; readonly corners: readonly Point[] }

const art = { img: { key: 'sheet' } } as unknown as Sheet;
const piecesOf = (page: Page): Pieces => LAYOUT[page] as unknown as Pieces;
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** What a page would show of its sheet, each piece where the canvas was told to put it. */
function shown(page: Page, log: Log): Shown[] {
  const names = new Map(Object.entries(piecesOf(page)).map(([name, [sx, sy]]) => [`${sx},${sy}`, name]));
  let now: Matrix = [1, 0, 0, 1, 0, 0];
  const held: Matrix[] = [], seen: Shown[] = [];
  for (const [call, ...args] of log) {
    const n = args as number[];
    if (call === 'save') held.push(now);
    else if (call === 'restore') now = held.pop()!;
    else if (call === 'translate') now = times(now, [1, 0, 0, 1, n[0]!, n[1]!]);
    else if (call === 'scale') now = times(now, [n[0]!, 0, 0, n[1]!, 0, 0]);
    else if (call === 'rotate') now = times(now, [Math.cos(n[0]!), Math.sin(n[0]!), -Math.sin(n[0]!), Math.cos(n[0]!), 0, 0]);
    else if (call === 'transform') now = times(now, n as unknown as Matrix);
    else if (call === 'drawImage') {
      const [, sx, sy, , , x, y, w, h] = n as [number, number, number, number, number, number, number, number, number];
      const [a, b, c, d, e, f] = now;
      // Only what is left of a furrow is drawn from further down its piece: it has no name here.
      seen.push({
        name: names.get(`${sx},${sy}`) ?? 'furrow',
        corners: ([[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as const).map(([u, v]) => [a * u + c * v + e, b * u + d * v + f] as const),
      });
    }
  }
  return seen;
}

const logged = (draw: (ctx: CanvasRenderingContext2D) => void): Log => {
  const { ctx, log, depth } = recorder();
  draw(ctx);
  expect(depth(), 'the canvas is left as it was found').toBe(0);
  return log;
};
/** Where a piece lies on the painting it was cut from. */
function home(page: Page, name: string): readonly Point[] {
  const [, , w, h, left, top, fine = 1] = piecesOf(page)[name]!;
  return [[left, top], [left + w / fine, top], [left + w / fine, top + h / fine], [left, top + h / fine]];
}
const apart = (a: readonly Point[], b: readonly Point[]): number => Math.max(...a.map(([x, y], i) => Math.hypot(x - b[i]![0], y - b[i]![1])));
const every = (seconds: number, step: number): number[] => Array.from({ length: Math.round(seconds / step) }, (_, i) => i * step);
const lowest = (piece: Shown | undefined): number => Math.max(...piece!.corners.map(([, y]) => y));
const named = (pieces: readonly Shown[], name: string): Shown | undefined => pieces.find(piece => piece.name === name);

/** The time of the long visit and of the short one, from which the chain rasps. */
const LONG = 4.83, SHORT = 1.35;
/** Each picture, how long it is watched here, and how far something of it may go in a sixtieth of a second. */
const PICTURES: readonly (readonly [string, Page, seconds: number, leap: number, (ctx: CanvasRenderingContext2D, t: number) => void])[] = [
  ['his palm', 'mechanic', LONG, 4, (ctx, t) => drawPalm(ctx, art, t, LONG)],
  ['his palm, on a later visit', 'mechanic', SHORT, 4, (ctx, t) => drawPalm(ctx, art, t, SHORT)],
  ['his bill', 'mechanic-bill', 90, 2.5, (ctx, t) => drawBill(ctx, art, t, 'aqjhd'[Math.floor(t * 9) % 5]!, 0)],
  ['the Chief’s welcome', 'chief', 90, 2.5, (ctx, t) => drawWelcome(ctx, art, t)],
  ['the Chief’s door', 'chief', 90, 12, (ctx, t) => drawDoor(ctx, art, t)],
  ['the hands', 'shutter', 90, 3, (ctx, t) => drawHands(ctx, art, t)],
  ['the hands, looked at', 'shutter', 90, 8, (ctx, t) => drawHands(ctx, art, t, t < 7.3 ? Infinity : (t - 7.3) % 9)],
  ['the boots', 'shutter', 90, 2.5, (ctx, t) => drawBoots(ctx, art, t)],
];

describe('what was cut out of the close-ups', () => {
  it('lies inside its sheets', async () => {
    for (const page of ['mechanic', 'mechanic-bill', 'chief', 'shutter'] as const) {
      const { width, height } = await sharp(`src/assets/${page}-alive.webp`).metadata();
      expect(outside(piecesOf(page), { w: width!, h: height! }), page).toEqual([]);
    }
  });

  it.each([
    ['palm', 'mechanic', ['loops', 'hook', 'body', 'head', 'hand']],
    ['bill', 'mechanic-bill', ['head', 'arm']],
    ['welcome', 'chief', ['head', 'whistle', 'chain']],
    ['door', 'chief', ['pointing', 'sleeve']],
  ] as const satisfies readonly (readonly [Picture, Page, readonly string[]])[])('is taken off the painting before it moves, or it would be seen twice: %s', (picture, page, moving) => {
    const laid = shown(page, logged(ctx => empty(ctx, art, picture)));
    for (const { name, corners } of laid) expect(apart(corners, home(page, name)), name).toBe(0);
    for (const name of moving) {
      const [[left, top], , [right, bottom]] = home(page, name) as [Point, Point, Point, Point];
      const shared = laid.map(({ corners: [a, , c] }) => Math.max(0, Math.min(right, c![0]) - Math.max(left, a![0])) * Math.max(0, Math.min(bottom, c![1]) - Math.max(top, a![1])));
      expect(Math.max(...shared) / ((right - left) * (bottom - top)), name).toBeGreaterThan(.9);
    }
  });

  it.each(PICTURES)('always gives the same picture for the same second: %s', (_, __, seconds, ___, draw) => {
    for (const t of every(seconds, .1)) {
      expect(JSON.stringify(logged(ctx => draw(ctx, t))) === JSON.stringify(logged(ctx => draw(ctx, t))), String(t)).toBe(true);
    }
  });

  it.each(PICTURES)('goes from one place to the next without a leap: %s', (_, page, seconds, leap, draw) => {
    let before = new Map<string, readonly Point[]>();
    for (const t of every(seconds, 1 / 60)) {
      const now = new Map(shown(page, logged(ctx => draw(ctx, t))).filter(({ name }) => name !== 'furrow').map(({ name, corners }) => [name, corners]));
      for (const [name, corners] of now) {
        const was = before.get(name);
        if (was && apart(corners, was) > leap) throw new Error(`${name} leaps ${apart(corners, was).toFixed(1)} px at ${t.toFixed(3)}`);
      }
      before = now;
    }
  });
});

describe('what lives in a still picture', () => {
  it('is painted some thirty times a second on any screen, and at every frame of a slow machine', () => {
    const painted = (rate: number): number => {
      const beat = new Beat();
      return every(10, 1 / rate).filter(() => beat.due(1 / rate)).length / 10;
    };
    for (const rate of [60, 75, 90, 120, 144]) {
      expect(painted(rate), `${rate} a second`).toBeGreaterThan(24);
      expect(painted(rate), `${rate} a second`).toBeLessThan(34);
    }
    for (const rate of [10, 24, 30]) expect(painted(rate)).toBe(rate);
  });
});

describe('Gérard holds up his palm', () => {
  it('is back on the painting when the chain rasps, which takes over from there', () => {
    for (const until of [LONG, SHORT]) for (const t of [until, until + .1]) {
      const last = shown('mechanic', logged(ctx => drawPalm(ctx, art, t, until)));
      expect(last.map(({ name }) => name)).toEqual(['loops', 'hook', 'body', 'head', 'hand']);
      for (const { name, corners } of last) expect(apart(corners, home('mechanic', name)), `${name} at ${t}`).toBeLessThan(.01);
    }
  });

  it('brings it forward, but not once it was seen there: then everything starts from the painting', () => {
    const away = (t: number, late = 0): number =>
      apart(named(shown('mechanic', logged(ctx => drawPalm(ctx, art, t, LONG, late))), 'hand')!.corners, home('mechanic', 'hand'));
    expect(away(0)).toBeGreaterThan(18);
    expect(away(1.2)).toBeLessThan(3);
    for (const late of [.3, 2.1, 4.1]) {
      for (const { name, corners } of shown('mechanic', logged(ctx => drawPalm(ctx, art, late, LONG, late)))) {
        expect(apart(corners, home('mechanic', name)), `${name} at ${late}`).toBeLessThan(.01);
      }
      for (const t of every(.7, .05)) expect(away(late + t, late)).toBeLessThan(5);
    }
  });

  it('looks up at his hoist just before it is heard, on every visit', () => {
    for (const until of [LONG, SHORT]) {
      const looks = every(until, 1 / 60).filter(t => shown('mechanic', logged(ctx => drawPalm(ctx, art, t, until))).some(({ name }) => name.startsWith('near.look')));
      expect(until - looks[0]!).toBeLessThan(1);
      expect(looks.length / 60).toBeGreaterThan(.4);
    }
  });
});

describe('Gérard bills', () => {
  const bill = (t: number, mouth: string, comes = false): string[] => shown('mechanic-bill', logged(ctx => drawBill(ctx, art, t, mouth, 0, comes))).map(({ name }) => name);

  it('has a mouth for every sound of his line, and is the painting when he says nothing', () => {
    for (const letter of Object.keys(MOUTHS)) {
      const [open] = MOUTHS[letter]!;
      const mouths = bill(.4, letter).filter(name => name.startsWith('mouth'));
      if (letter === SHUT) expect(mouths).toEqual([]);
      if (open >= .18) expect(mouths, letter).toHaveLength(1);
    }
  });

  it('does not write while the painted cels bring his hand, nor while he speaks', () => {
    // Over a cel his head has to bring with it what is behind it.
    expect(bill(.3, 'j', true)).toEqual(['behind.head', 'head', 'mouth.j']);
    for (const t of every(1.4, .05)) {
      const arm = named(shown('mechanic-bill', logged(ctx => drawBill(ctx, art, t, 'j', 1))), 'arm');
      expect(apart(arm!.corners, home('mechanic-bill', 'arm'))).toBeLessThan(.01);
    }
  });

  it('lifts his head once, between two things he writes', () => {
    const lifted = every(8, 1 / 30).filter(t => apart(named(shown('mechanic-bill', logged(ctx => drawBill(ctx, art, t, SHUT, 0))), 'head')!.corners, home('mechanic-bill', 'head')) > 4);
    expect(lifted.length / 30).toBeGreaterThan(.6);
    expect(lifted.at(-1)! - lifted[0]!).toBeCloseTo((lifted.length - 1) / 30, 5);
  });
});

describe('the Chief', () => {
  it('has on his watch a hand that goes round in a minute', () => {
    const turnsAt = (t: number): number => logged(ctx => drawWelcome(ctx, art, t)).filter(([call]) => call === 'rotate').at(-1)![1] as number;
    for (const t of [.5, 12.5, 59.5]) expect(turnsAt(t + 1) - turnsAt(t)).toBeCloseTo(Math.PI / 30, 2);
  });

  it('looks at it and back at you, again and again, and never for long', () => {
    const looking = every(60, 1 / 30).map(t => shown('chief', logged(ctx => drawWelcome(ctx, art, t))).some(({ name }) => name.startsWith('near.look')));
    const looks = looking.filter((is, i) => is && !looking[i - 1]).length;
    expect(looks).toBeGreaterThan(6);
    expect(looking.filter(Boolean).length / looking.length).toBeLessThan(.4);
    expect(looking[0]).toBe(false);
  });

  it('is at the door as long in his cheek as his whistle is heard', () => {
    const blowing = every(4, 1 / 60).filter(t => shown('chief', logged(ctx => drawDoor(ctx, art, t))).some(({ name }) => name.startsWith('cheek')));
    expect(blowing[0]).toBe(0);
    expect(blowing.at(-1)).toBeGreaterThan(.7);
    expect(blowing.at(-1)).toBeLessThan(1);
  });

  it('has no breath left once his whistle is cut short', () => {
    const cheeks = (t: number, hushed?: number): string[] =>
      shown('chief', logged(ctx => drawDoor(ctx, art, t, hushed))).filter(({ name }) => name.startsWith('cheek')).map(({ name }) => name);
    expect(cheeks(.3, .3)).toEqual(cheeks(.3));
    expect(cheeks(.5)).toHaveLength(1);
    expect(cheeks(.5, .3)).toEqual([]);
  });

  it('throws his arm out to the exit, then holds it there', () => {
    const hand = (t: number) => named(shown('chief', logged(ctx => drawDoor(ctx, art, t))), 'pointing')!.corners;
    expect(apart(hand(0), home('chief', 'pointing'))).toBeGreaterThan(25);
    for (const t of every(1, .05)) expect(apart(hand(.16 + t), home('chief', 'pointing'))).toBeLessThan(18);
    for (const t of every(.4, .05)) expect(apart(hand(1 + t), home('chief', 'pointing'))).toBeLessThan(3);
  });
});

describe('under the shutter', () => {
  const hands = (t: number, looked = Infinity): Shown[] => shown('shutter', logged(ctx => drawHands(ctx, art, t, looked)));
  const tips = (pieces: readonly Shown[], side: string): Shown[] => pieces.filter(({ name }) => name.startsWith(side) && name.endsWith('tip'));
  /** The lower edge of the steel, where the second hand is. */
  const STEEL = 1112;

  it('keeps both hands in sight: they are what tells him not to honk', () => {
    for (const t of [...every(20, .25), 47.3]) for (const looked of [Infinity, ...every(STARTLED, 1 / 30)]) {
      const now = hands(t, looked);
      for (const side of ['left', 'right']) {
        expect(tips(now, side).length).toBeGreaterThan(3);
        expect(Math.max(...tips(now, side).map(lowest)), `${side}, ${looked} after he looks`).toBeGreaterThan(STEEL + 12);
      }
    }
  });

  it('has the second one slip under the steel when he looks, out of the light for less than half a second', () => {
    const at = (looked: number): number => Math.max(...tips(hands(1, looked), 'right').map(lowest));
    const gone = every(STARTLED, 1 / 60).filter(looked => at(Infinity) - at(looked) > 16);
    expect(gone.length).toBeGreaterThan(10);
    expect(gone.length / 60).toBeLessThan(.5);
  });

  it('moves one finger after the other', () => {
    for (const side of ['left', 'right']) {
      const furthest = tips(hands(0), side).map(({ name }) => every(5, 1 / 60).reduce((best, t) => (lowest(named(hands(t), name)) > lowest(named(hands(best), name)) ? t : best), 0));
      expect([...furthest].sort((a, b) => a - b)).toEqual(furthest);
      expect(new Set(furthest).size).toBe(furthest.length);
    }
  });

  it('leaves a furrow behind each nail, also of the hand that has just come out again', () => {
    const furrows = (t: number, looked?: number): number => hands(t, looked).filter(({ name }) => name.endsWith('furrow')).length;
    expect(furrows(.5)).toBe(0);
    expect(Math.max(...every(1.7, .05).map(t => furrows(.5 + t)))).toBe(4);
    expect(furrows(.4, 1.9)).toBe(5);
    expect(furrows(.4, STARTLED)).toBe(0);
  });

  it('lays the steel over whatever goes back behind it', () => {
    for (const looked of every(1.5, .05)) {
      const now = hands(3, looked), steel = now.pop()!, [[left, top], , [right]] = steel.corners as [Point, Point, Point, Point];
      expect(steel.name).toBe('over.hands');
      for (const { name, corners } of now) for (const [x, y] of corners) {
        if (y < top) expect(x > left && x < right, `${name}, ${looked} after he looks`).toBe(true);
      }
    }
    expect(shown('shutter', logged(ctx => drawBoots(ctx, art, 1))).at(-1)!.name).toBe('over.boot');
  });

  it('has his toe tap now and then, and his heel never leave the ground', () => {
    const lifted = every(60, 1 / 60).map(t => named(shown('shutter', logged(ctx => drawBoots(ctx, art, t))), 'boot')!).map(({ corners }) => apart(corners, home('shutter', 'boot')));
    const taps = lifted.filter((up, i) => up > 1 && !(lifted[i - 1]! > 1)).length;
    expect(taps).toBeGreaterThan(20);
    expect(taps).toBeLessThan(50);
    expect(lifted.filter(up => up === 0).length / lifted.length).toBeGreaterThan(.5);
  });

  it('lets a drop fall between his boots, then another, and the ground dry', () => {
    const drawn = every(47, 1 / 60).map(t => logged(ctx => drawBoots(ctx, art, t)));
    // A drop breaks in a ring, which is the only thing round that is ever drawn here.
    const rings = drawn.map(log => log.filter(([call]) => call === 'arc').length);
    const lands = rings.flatMap((n, i) => (n > (rings[i - 1] ?? 0) ? [i / 60] : []));
    expect(lands).toHaveLength(20);
    for (let i = 0; i < lands.length; i += 2) expect(lands[i + 1]! - lands[i]!).toBeLessThan(1.3);
    for (let i = 2; i < lands.length; i += 2) expect(lands[i]! - lands[i - 1]!).toBeGreaterThan(1.3);
    // What is wet fades: it is never there at one picture and gone at the next.
    const wet = drawn.map(log => log.reduce((sum, [call, at, color]) => sum + (call === 'stop' && at === .55 ? Number(/([\d.e-]+)\)$/.exec(String(color))?.[1]) : 0), 0));
    expect(Math.max(...wet)).toBeGreaterThan(.3);
    wet.forEach((now, i) => expect((wet[i - 1] ?? 0) - now, `dries at ${i / 60}`).toBeLessThan(.02));
  });
});

describe('the three pages', () => {
  interface Element { readonly className: string; readonly log: Log; readonly style: Partial<CSSStyleDeclaration> }
  let elements: Element[] = [], gone = '', focused = true;

  /** An element keeps what it is told and answers nothing. A canvas also says what was drawn on it. */
  function element(): Element {
    const { ctx, log } = recorder();
    const held: Record<string, unknown> = { className: '', textContent: '', style: {}, dataset: {}, log, isConnected: true, classList: { add() {}, remove() {}, toggle() {} }, getContext: () => ctx };
    const made = new Proxy(held, { get: (of, name: string) => (name in of ? of[name] : () => undefined) }) as unknown as Element;
    elements.push(made);
    return made;
  }

  /** A picture comes at once, unless it is `gone`. */
  class Picture {
    src = '';
    readonly complete = true;
    readonly naturalHeight = 920;
    get naturalWidth(): number { return this.lost ? 0 : 2070; }
    private get lost(): boolean { return gone !== '' && this.src.includes(gone); }
    addEventListener(_: 'load', loaded: () => void): void { queueMicrotask(() => { if (!this.lost) loaded(); }); }
    decode(): Promise<void> { return this.lost ? Promise.reject(new Error(this.src)) : Promise.resolve(); }
  }

  beforeEach(() => {
    [elements, gone, focused, env.calm] = [[], '', true, false];
    vi.stubGlobal('Image', Picture);
    vi.stubGlobal('HTMLImageElement', Picture);
    vi.stubGlobal('document', { createElement: element, createElementNS: element, getElementById: () => null, documentElement: element(), hidden: false, hasFocus: () => focused });
    vi.spyOn(audio, 'sayOn').mockReturnValue(1.7);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  const nothing = (): void => undefined;
  const host = (): HTMLElement => element() as unknown as HTMLElement;
  const first: NeighborMeeting = { neighbor: 'mechanic', first: true, gift: { springs: 2 }, hoursLost: 0, visit: 1 };
  const shutter = (hoursLeft: number): GarageShutter => {
    const scene = new GarageShutter({ ui: host() } as unknown as App, { ...newGame(33), day: 4, hoursLeft });
    scene.enter();
    return scene;
  };
  /** Each page, the canvas it is on, and its paintings. */
  const PAGES: readonly (readonly [string, string, readonly string[], () => { update(dt: number): void }])[] = [
    ['Gérard', 'mechanic-cels', ['mechanic-workshop.webp', 'mechanic-workshop-moves.webp'], () => new MechanicVisit(host(), first, nothing, nothing)],
    ['the Chief’s welcome', 'chief-cel', ['chief-station.webp'], () => new ChiefStation(host(), '', '', false, nothing, nothing)],
    ['the Chief’s door', 'chief-cel', ['chief-station.webp', 'chief-station-glare.webp'], () => new ChiefStation(host(), null, '', false, nothing, nothing)],
    ['the boots', '', [], () => shutter(8)],
    ['the hands', '', [], () => shutter(2)],
  ];
  const canvas = (name: string): Element => elements.find(({ className }) => className === name)!;
  /** The files a canvas was painted from. What is kept of a painting is a canvas itself, and has no file. */
  const files = ({ log }: Element): string[] =>
    log.filter(([call]) => call === 'drawImage').map(([, from]) => (from instanceof Picture ? from.src.split('/').at(-1)! : 'kept'));
  /** The canvas that lies over the shutter goes by where it was put. */
  const over = (): Element | undefined => elements.find(({ style }) => style.translate);
  const settle = (): Promise<void> => new Promise(done => { setTimeout(done); });
  async function live(scene: { update(dt: number): void }, seconds: number): Promise<void> {
    await settle();
    for (const _ of every(seconds, 1 / 60)) scene.update(1 / 60);
  }

  it.each(PAGES)('live: %s', async (_, name, paintings, open) => {
    await live(open(), 22);
    const painted = files(name ? canvas(name) : over()!);
    expect(new Set(painted).size).toBeGreaterThan(name ? 2 : 0);
    expect(painted.filter(file => /-alive\.webp$/.test(file)).length).toBeGreaterThan(300);
    for (const file of paintings) expect(painted).toContain(file);
  });

  it.each(PAGES)('are their paintings, and still, for whoever asks for less motion: %s', async (_, name, paintings, open) => {
    env.calm = true;
    await live(open(), 22);
    expect(over()).toBeUndefined();
    if (!name) return;
    const painted = files(canvas(name));
    expect(new Set(painted)).toEqual(new Set(paintings.slice(0, 1)));
    expect(painted.length).toBeLessThan(8);
  });

  it.each(PAGES)('are their paintings when what moves never comes: %s', async (_, name, paintings, open) => {
    gone = '-alive.webp';
    await live(open(), 22);
    expect(name ? new Set(files(canvas(name))) : over()!.log.length).toEqual(name ? new Set(paintings) : 0);
  });

  it.each(PAGES.slice(0, 3))('wait while the window is not looked at: %s', async (_, name, __, open) => {
    const scene = open();
    await live(scene, 2);
    const { log } = canvas(name), held = log.length;
    focused = false;
    await live(scene, 2);
    expect(log).toHaveLength(held);
  });

  it('shuts Gérard’s mouth when his line is cut', async () => {
    const visit = new MechanicVisit(host(), first, nothing, nothing);
    await settle();
    const { log } = canvas('mechanic-cels');
    const mouths = (from: number): number => shown('mechanic-bill', log.slice(from)).filter(({ name }) => name.startsWith('mouth')).length;
    const frame = (): boolean => { const from = log.length; visit.update(1 / 60); return mouths(from) > 0; };
    expect(every(20, 1 / 60).some(frame)).toBe(true);
    expect(every(.5, 1 / 60).filter(frame).length, 'his line goes on').toBeGreaterThan(5);
    visit.pause();
    expect(every(2, 1 / 60).some(frame)).toBe(false);
  });
});
