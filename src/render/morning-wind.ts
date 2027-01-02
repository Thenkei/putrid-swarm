// The garden of the morning after has air in it while the report is read. A gust comes in by the gate, turns the leaves
// there, crosses the tall grass to the porch and is gone; a weaker one follows when it wants to. Nothing that was built
// bends, and neither does what the night left: what would lean over it stays as it is painted. Everything here is a
// function of the second it is given. The pieces are cut out of the painting by tools/morning-wind.py and lie over it: at
// rest they are it. They are laid on a copy of the painting, part by part, and only where something has moved.

import type { Picture } from '../core/pictures';
import { sprite, type Sprite } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import { sway } from './alive';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import layout from './morning-wind.json';
import { clamp01, hash2, smoothstep } from './noise';

/** In pixels of plate_morning_base, as every number of this file that is a place. */
const PIECES = layout.pieces as unknown as Pieces;
/** The grass that the strip takes away, in its own sheet. */
const TALL = layout.tall as unknown as Pieces;
const ROOTS = layout.roots as unknown as Readonly<Record<string, Pivot>>;
/** What would touch a layer of the painting if it moved. */
const BESIDE = layout.beside as Readonly<Record<string, readonly string[]>>;
export const GARDEN = { w: 1280, h: 853 } as const;
const STRIP = 'morning_strip';

interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** The pieces as they are painted, and as the light that the wind turns on their blades. */
interface Art { readonly art: Sprite; readonly tall: Sprite; readonly lit: { readonly art: Sheet; readonly tall: Sheet } }

const isMown = (picture: Picture): boolean => picture.over.includes(STRIP);
/** The sheets that a garden takes its pieces from: they are warmed with its painting. */
export const windArt = (picture: Picture): string[] => (isMown(picture) ? ['morning_wind'] : ['morning_wind', 'morning_wind_tall']);

// ───────────────────────────── The wind ─────────────────────────────

/** Between the posts of the gate, where a gust comes in. */
const GATE: Pivot = [330, 600];
/** From there to the porch: along it a gust goes this many pixels a second. */
const WAY = { x: .93, y: -.37, pace: 190 };
/** Seconds between two gusts, give or take two. */
const EVERY = 11.4;
/** The first gust is at the gate as the hare leaves it. */
const FIRST = 1.5;

/** The air of a morning: how many gusts it has, and how hard each of them blows. */
interface Air { readonly gusts: number; readonly force: (nth: number) => number }
const WINDY: Air = { gusts: Infinity, force: (nth) => (nth === 0 ? 1 : .5 + .35 * hash2(nth, 7, 62)) };
/** The morning whose report says that the wind has dropped: it drops as one reads it. */
const DROPPING: Air = { gusts: 1, force: () => .85 };

/** When the gust `nth` is at the gate: they keep no beat. */
const comes = (nth: number): number => (nth === 0 ? FIRST : FIRST + nth * EVERY + 4.4 * (hash2(nth, 5, 61) - .5));

/** The last gust to have been at the gate by a second: -1 before the first of them. */
function lastBy({ gusts }: Air, time: number): number {
  let nth = Math.floor((time - FIRST) / EVERY) + 1;
  while (nth >= 0 && comes(nth) > time) nth--;
  return Math.min(nth, gusts - 1);
}

/** Seconds that a gust pushes what it has reached. */
const PUSHES = 3.2;
/** How hard, `since` seconds after it arrived: it comes at once, shakes, and lets go slowly. */
const push = (since: number): number =>
  smoothstep(0, .7, since) * (1 - smoothstep(1, PUSHES, since)) * (1 + .18 * Math.sin(since * 7.6 + .5) * smoothstep(.1, .8, since));

/** What a gust makes of something, by the seconds since it arrived, until it is at rest. */
interface Spring { readonly at: (since: number) => number; readonly rests: number }

/** Something that springs: `rate` is how often it swings in a second, `settles` how soon it stops. It gives, is held down, goes back past where it stood, and comes to rest. */
function sprung(rate: number, settles: number): Spring {
  const steps = 60, fine = 4, turn = Math.PI * 2 * rate, table = [0], rests = PUSHES + 4.6 / settles;
  let at = 0, speed = 0;
  for (let i = 1; i <= rests * steps * fine; i++) {
    speed += (turn * turn * (push(i / steps / fine) - at) - 2 * settles * speed) / steps / fine;
    at += speed / steps / fine;
    if (i % fine === 0) table.push(at * (1 - smoothstep(rests - 1.5, rests, i / steps / fine)));
  }
  return {
    rests,
    at: (since) => {
      if (since <= 0 || since >= rests) return 0;
      const i = since * steps, low = Math.floor(i), from = table[low] ?? 0;
      return from + ((table[low + 1] ?? 0) - from) * (i - low);
    },
  };
}
const GRASS = sprung(.95, 1.9), STALK = sprung(.62, 1.15), WOOD = sprung(.5, .95), LEAF = sprung(1.35, 1.9);

/** The seconds a gust takes from the gate to a place: less than 0 for what it goes over before it. */
const arrives = ([x, y]: Pivot): number => ((x - GATE[0]) * WAY.x + (y - GATE[1]) * WAY.y) / WAY.pace;

/** What the last gust, and what is left of the one before it, make of something that they reach `late` seconds after the gate. */
function blown(air: Air, spring: Spring, late: number, time: number): number {
  const last = lastBy(air, time - late);
  let bend = 0;
  for (let nth = Math.max(0, last - 1); nth <= last; nth++) bend += air.force(nth) * spring.at(time - late - comes(nth));
  return bend;
}

function canvas(w: number, h: number): CanvasRenderingContext2D | null {
  return Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d');
}

/** Something that the wind moves. */
interface Moving {
  readonly name: string;
  /** All of the painting that it ever covers. */
  readonly reaches: Box;
  /** In seconds after a gust is at the gate: when it begins to move, when it goes slower, when it hardly goes any more, and when it is at rest. */
  readonly goes: readonly [from: number, slower: number, slow: number, rests: number];
  readonly draw: (ctx: CanvasRenderingContext2D, art: Art, air: Air, time: number) => void;
}
/** What a gust does to most things, `late` seconds after it is at the gate. */
const shaken = (late: number, { rests }: Spring): Moving['goes'] => [late, late + 2.6, late + 3.6, late + rests];

// ───────────────────────────── What stands ─────────────────────────────

/** A tuft of grass, a foxglove, an umbel. */
interface Stem {
  readonly name: string;
  /** From the lowest to the highest. */
  readonly bands: readonly Piece[];
  /** Whether they are in the sheet of what the strip takes away. */
  readonly tall: boolean;
  /** The row it is held at, how high it stands above it, and the pixels its tip goes aside at the height of the first gust. */
  readonly held: number;
  readonly high: number;
  readonly reach: number;
  /** Seconds after the gate. */
  readonly late: number;
  readonly spring: Spring;
  readonly seed: number;
}

function stemOf(name: string): Stem {
  const foot = ROOTS[name] as Pivot, tall = name.startsWith('tall-'), stalk = /^(fox|umbel)-/.test(name);
  const bands = Object.entries(tall ? TALL : PIECES).filter(([band]) => band.startsWith(`${name}.`)).map(([, piece]) => piece);
  const held = Math.max(...bands.map(([, , , h, , top]) => top + h)), high = held - Math.min(...bands.map(([, , , , , top]) => top));
  const seed = hash2(Math.round(foot[0]), Math.round(foot[1]), 9);
  return {
    name, bands, tall, held, high, seed,
    reach: stalk ? .11 * high : Math.min(11, .22 * high) * (.8 + .4 * hash2(Math.round(foot[1]), Math.round(foot[0]), 11)),
    late: arrives(foot) + .22 * (seed - .5) + (stalk ? .2 : 0),
    spring: stalk ? STALK : GRASS,
  };
}
/** From the farthest to the nearest. */
const STEMS = Object.entries(ROOTS).filter(([name]) => /^(tuft|mown|tall|fox|umbel)-/.test(name)).sort(([, a], [, b]) => a[1] - b[1]).map(([name]) => stemOf(name));

/** Seconds that the tip of a stem is behind its foot. */
const TRAILS = .2;
/** How far a stem has gone aside at a row of the painting, and how much lower that row has come: its foot holds, and its tip goes the farthest and the latest. */
function bowed({ held, high, late, reach, seed, spring }: Stem, row: number, air: Air, time: number): Pivot {
  const up = Math.max(0, held - row) / high, at = time - TRAILS * up;
  const wind = blown(air, spring, late, at);
  const flutter = .13 * clamp01(wind) * Math.sin(Math.PI * 2 * (1.5 + .6 * seed) * at + seed * 40);
  const aside = reach * up ** 1.7 * (wind + flutter);
  return [aside, up > 0 ? 1.2 * aside * aside / (up * high) : 0];
}

/** A band that slants by less than this many pixels is drawn upright: nobody sees it, and it takes half the time. */
const UPRIGHT = .35;
/** How much light the wind turns on the tips of the grass, and the least of it that is worth drawing. */
const SHINES = .2;
const SHOWS = .015;
/** A stem bows: each of its bands is slanted to where the next one begins. In the wind the blades turn, and catch the light. */
function drawStem(ctx: CanvasRenderingContext2D, { art, tall, lit }: Art, stem: Stem, air: Air, time: number): void {
  const sheet = stem.tall ? tall : art, light = stem.tall ? lit.tall : lit.art;
  const shine = stem.spring === GRASS ? SHINES * clamp01(blown(air, stem.spring, stem.late, time - TRAILS) - .15) : 0;
  let low = stem.held, x = 0, y = 0;
  for (const band of stem.bands) {
    const top = band[5], [nextX, nextY] = bowed(stem, top, air, time);
    if (Math.abs(x - nextX) < UPRIGHT) place(ctx, sheet, band, (x + nextX) / 2);
    else {
      const slant = (x - nextX) / (low - top), squeeze = (y - nextY) / (low - top);
      ctx.save();
      ctx.transform(1, 0, slant, 1 + squeeze, x - slant * low, y - squeeze * low);
      place(ctx, sheet, band);
      if (shine * (stem.held - top) / stem.high > SHOWS) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = shine;
        place(ctx, light, band);
      }
      ctx.restore();
    }
    [low, x, y] = [top, nextX, nextY];
  }
}

/** The pieces of a sheet as that light: a blade has none at its foot, and the most at its tip. */
function litOf(sheet: Sprite, stems: readonly Stem[]): Sheet | undefined {
  const ctx = canvas(sheet.w, sheet.h);
  if (!ctx) return undefined;
  ctx.drawImage(sheet.img, 0, 0, sheet.w, sheet.h);
  ctx.globalCompositeOperation = 'destination-out';
  for (const { bands, held, high } of stems) for (const [x, y, w, h, , top] of bands) {
    const foot = y + held - top, dark = ctx.createLinearGradient(0, foot - high, 0, foot);
    dark.addColorStop(0, '#0000');
    dark.addColorStop(1, '#000');
    ctx.fillStyle = dark;
    ctx.fillRect(x, y, w, h);
  }
  return { img: ctx.canvas };
}

const STANDING: readonly Moving[] = STEMS.map((stem) => {
  const { name, bands, reach, held, high, late, spring } = stem;
  const left = Math.min(...bands.map(([, , , , x]) => x)), right = Math.max(...bands.map(([, , w, , x]) => x + w));
  return {
    name,
    reaches: { x: left - .6 * reach, y: held - high, w: right - left + 2.2 * reach, h: high },
    goes: shaken(late + TRAILS, spring),
    draw: (ctx, art, air, time) => drawStem(ctx, art, stem, air, time),
  };
});

// ───────────────────────────── What hangs ─────────────────────────────

/** A twig with its leaves, or a leaf: it turns about where it holds. */
interface Hung {
  readonly name: string;
  readonly piece: Piece;
  readonly root: Pivot;
  /** Radians the first gust turns it, by the side it takes it from. */
  readonly lean: number;
  readonly late: number;
  readonly spring: Spring;
  readonly seed: number;
  readonly leaves: readonly Hung[];
}

/** The leaves that go with a twig. */
const ON: Readonly<Record<string, readonly string[]>> = {
  bough: ['leaf-n', 'leaf-o', 'leaf-p', 'leaf-q'],
  'twig-a': ['leaf-a', 'leaf-b'],
  'twig-b': ['leaf-d'],
};
/** Degrees the first gust turns them: wood gives little, a leaf on its own stalk a lot. */
const TURNS: readonly (readonly [start: string, degrees: number, late: number])[] = [
  ['bough', 2.6, 0], ['twig', 6, .1], ['leaf', 17, .3], ['ivy', 12, .15], ['bush', 13, .15], ['sprig', 10, .15],
];

function hungOf(name: string): Hung {
  const root = ROOTS[name] as Pivot, piece = PIECES[name] as Piece, [, , w, h, left, top] = piece;
  const [, degrees, after] = TURNS.find(([start]) => name.startsWith(start)) as (typeof TURNS)[number];
  const x = left + w / 2 - root[0], y = top + h / 2 - root[1], far = Math.hypot(x, y) || 1;
  const across = (x * WAY.y - y * WAY.x) / far, seed = hash2(Math.round(root[0] * 2), Math.round(root[1] * 2), 13);
  return {
    name, root, piece, seed,
    lean: degrees * DEGREE * Math.sign(across) * Math.max(.5, Math.abs(across)) * (.8 + .4 * seed),
    late: arrives(root) + after + .25 * seed,
    spring: ON[name] ? WOOD : LEAF,
    leaves: (ON[name] ?? []).map(hungOf),
  };
}

/** A leaf never comes to rest in a gust, and no two keep time. */
function drawHung(ctx: CanvasRenderingContext2D, art: Sheet, { root, piece, lean, late, spring, seed, leaves }: Hung, air: Air, time: number): void {
  const wind = blown(air, spring, late, time), shakes = leaves.length ? .12 : .4;
  const turn = lean * (wind + shakes * clamp01(wind) * sway(time, 1.6 + .7 * seed, seed * 50));
  ctx.save();
  ctx.translate(root[0], root[1]);
  ctx.rotate(turn);
  ctx.translate(-root[0], -root[1]);
  place(ctx, art, piece);
  for (const leaf of leaves) drawHung(ctx, art, leaf, air, time);
  ctx.restore();
}

/** Pixels that a leaf goes past where it is painted. */
const SWINGS = 18;
const CARRIED = new Set(Object.values(ON).flat());
const HUNG: readonly Moving[] = Object.keys(ROOTS).filter((name) => /^(bough|twig|leaf|ivy|bush|sprig)/.test(name) && !CARRIED.has(name)).map((name) => {
  const hung = hungOf(name), pieces = [hung, ...hung.leaves].map(({ piece }) => piece);
  const x = Math.min(...pieces.map(([, , , , left]) => left)), y = Math.min(...pieces.map(([, , , , , top]) => top));
  return {
    name,
    reaches: {
      x: x - SWINGS, y: y - SWINGS,
      w: Math.max(...pieces.map(([, , w, , left]) => left + w)) - x + 2 * SWINGS,
      h: Math.max(...pieces.map(([, , , h, , top]) => top + h)) - y + 2 * SWINGS,
    },
    goes: shaken(hung.late, hung.spring),
    draw: (ctx, { art }, air, time) => drawHung(ctx, art, hung, air, time),
  };
});

// ───────────────────────────── The valley ─────────────────────────────

/** What is seen of the valley between the oak and the fence. */
const AIR = PIECES.air as Piece;
const BANK = PIECES.bank as Piece;
/** Two banks behind the fence: where the first stands, how wide and tall it is drawn, the pixels it goes in a second, and how much of it is seen. */
const BANKS = [
  { from: 0, top: 56, wide: 600, tall: 210, pace: 6, alpha: .75 },
  { from: 250, top: 70, wide: 410, tall: 170, pace: 11, alpha: .6 },
] as const;
/** Seconds of its own way that a gust hurries the mist along. */
const HURRIES = 2.6;

/** How long the mist has been sliding, gusts and all. */
function slid(air: Air, time: number): number {
  let seconds = time;
  for (let nth = lastBy(air, time); nth >= 0; nth--) seconds += HURRIES * air.force(nth) * smoothstep(0, 4.5, time - 1 - comes(nth));
  return seconds;
}

/** Where the mist is seen: in the air of the painting, short of what the nights have put before it since. */
function openAir(art: Sheet, layers: readonly Sprite[]): CanvasRenderingContext2D | null {
  const [, , w, h, left, top] = AIR, ctx = canvas(w, h);
  if (!ctx) return null;
  ctx.translate(-left, -top);
  place(ctx, art, AIR);
  ctx.globalCompositeOperation = 'destination-out';
  for (const layer of layers) ctx.drawImage(layer.img, layer.x ?? 0, layer.y ?? 0, layer.w, layer.h);
  return ctx;
}

/** A bank as large as it is drawn: it is only moved after that. */
function bankOf(art: Sheet, { wide, tall, alpha }: (typeof BANKS)[number]): CanvasRenderingContext2D | null {
  const [sx, sy, w, h] = BANK, ctx = canvas(wide, tall);
  if (!ctx) return null;
  ctx.globalAlpha = alpha;
  ctx.drawImage(art.img, sx, sy, w, h, 0, 0, wide, tall);
  return ctx;
}

/** The mist behind the fence of a garden. It is drawn aside, and comes up slowly, so that the painting does not change as the report opens. */
function mistOf(picture: Picture): Moving {
  const [, , w, h, left, top] = AIR;
  let drawn = -1, aside: CanvasRenderingContext2D | null = null, open: CanvasRenderingContext2D | null = null, banks: (CanvasRenderingContext2D | null)[] = [];
  const fill = (to: CanvasRenderingContext2D, seconds: number): void => {
    to.globalCompositeOperation = 'source-over';
    to.clearRect(0, 0, w, h);
    BANKS.forEach(({ from, top: high, wide, pace }, n) => {
      const bank = banks[n];
      if (bank) for (let x = Math.round(from + seconds * pace - left) % wide - wide; x < w; x += wide) to.drawImage(bank.canvas, x, high - top);
    });
    to.globalCompositeOperation = 'destination-in';
    if (open) to.drawImage(open.canvas, 0, 0);
  };
  return {
    name: 'mist',
    reaches: { x: left, y: top, w, h },
    goes: [0, 0, 0, Infinity],
    draw: (ctx, { art }, air, time) => {
      aside ??= canvas(w, h);
      open ??= openAir(art, picture.over.flatMap((name) => sprite(name) ?? []));
      if (!banks.length) banks = BANKS.map((bank) => bankOf(art, bank));
      if (!aside) return;
      const step = Math.floor(time * STIRS);
      if (step !== drawn) fill(aside, slid(air, step / STIRS));
      drawn = step;
      ctx.save();
      ctx.globalAlpha = smoothstep(0, 4, time);
      ctx.drawImage(aside.canvas, left, top);
      ctx.restore();
    },
  };
}

// ───────────────────────────── The crow ─────────────────────────────

const STANDS = ROOTS.crow as Pivot;
const NECK = ROOTS['crow-head'] as Pivot;
const PERCHED = sprung(1.25, 3);
/** Seconds after the first gust has reached it that it shakes its feathers back into place. */
const SHAKES = 3.6;

/** Which way it holds its head, from -1 for up to 1 for down: it turns it at once, keeps it there, and mostly looks ahead. */
function looks(time: number): number {
  const beat = time / 2.1, nth = Math.floor(beat);
  const look = (n: number): number => (n < 1 || hash2(n, 3, 71) < .5 ? 0 : hash2(n, 8, 72) * 2 - 1);
  return look(nth) + (look(nth + 1) - look(nth)) * smoothstep(0, .06, beat - nth - .2 - .7 * hash2(nth, 4, 73));
}

/** The wind takes it from behind: it bends down, keeps its head level, and once the gust is over ruffles its feathers. */
function drawCrow(ctx: CanvasRenderingContext2D, { art }: Art, air: Air, time: number): void {
  const late = arrives(STANDS), wind = blown(air, PERCHED, late, time), since = time - comes(0) - late - SHAKES;
  const ruffled = smoothstep(0, .16, since) * (1 - smoothstep(.6, 1.2, since)), shake = ruffled * Math.sin(since * 34);
  const bent = wind * (5 + Math.sin(time * 9.5)) * DEGREE;
  ctx.save();
  ctx.translate(STANDS[0], STANDS[1]);
  ctx.rotate(bent + 2.4 * DEGREE * shake);
  ctx.scale(1 + .1 * ruffled, 1 + .07 * ruffled - .05 * clamp01(wind));
  ctx.translate(-STANDS[0], -STANDS[1]);
  place(ctx, art, PIECES.crow);
  hinged(ctx, art, PIECES['crow-head'], NECK, -.8 * bent + (9 * looks(time) * (1 - ruffled) + 7 * ruffled - 5 * shake) * DEGREE);
  ctx.restore();
}
const CROW: Moving = {
  name: 'crow',
  reaches: { x: STANDS[0] - 27, y: STANDS[1] - 32, w: 50, h: 40 },
  goes: [arrives(STANDS), arrives(STANDS) + SHAKES + 1.2, arrives(STANDS) + SHAKES + 1.2, Infinity],
  draw: drawCrow,
};

// ───────────────────────────── The puddles ─────────────────────────────

/** Water is stirred at once, and is long in coming to rest. */
const WATER: Spring = { at: (since) => smoothstep(0, .6, since) * (1 - smoothstep(1.4, 6, since)), rests: 6 };
/** Ripples that pass a place in a second. */
const RIPPLES = .55;

/** Each puddle, with the sky in its ripples in three steps: as one goes over into the next, the light runs over the water. */
const PUDDLES: readonly Moving[] = ['gleam-a', 'gleam-b', 'gleam-c', 'gleam-d'].map((name) => {
  const steps = [0, 1, 2].map((step) => PIECES[`${name}-${step}`] as Piece);
  const x = Math.min(...steps.map(([, , , , left]) => left)), y = Math.min(...steps.map(([, , , , , top]) => top));
  const w = Math.max(...steps.map(([, , wide, , left]) => left + wide)) - x, h = Math.max(...steps.map(([, , , tall, , top]) => top + tall)) - y;
  const late = arrives([x + w / 2, y + h / 2]);
  return {
    name,
    reaches: { x, y, w, h },
    goes: [late, late + WATER.rests, late + WATER.rests, late + WATER.rests],
    draw: (ctx, { art }, air, time) => {
      // The first gust is over the farthest of them before the report is on the table.
      const light = .62 * clamp01(blown(air, WATER, late, time)) * smoothstep(0, 1.5, time);
      ctx.save();
      steps.forEach((piece, step) => {
        ctx.globalAlpha = light * Math.max(0, Math.cos(Math.PI * 2 * (RIPPLES * time - step / 3)));
        place(ctx, art, piece);
      });
      ctx.restore();
    },
  };
});

// ───────────────────────────── The garden ─────────────────────────────

/** A part of the painting that is drawn anew by itself, with all that reaches into it. */
interface Plot {
  readonly box: Box;
  readonly moving: readonly Moving[];
  readonly goes: Moving['goes'];
  /** The second it shows. */
  at: number;
}
/** None lies over another: the twigs of the trunk, the bough, the crow and the rest of the valley, then the ivy, the puddles, and the grass from the gate to the porch. */
const PLOTS: readonly Box[] = [
  { x: 0, y: 60, w: 100, h: 212 }, { x: 100, y: 60, w: 130, h: 212 }, { x: 230, y: 60, w: 68, h: 212 }, { x: 298, y: 60, w: 184, h: 212 },
  { x: 0, y: 380, w: 166, h: 220 },
  { x: 0, y: 640, w: 200, h: 140 },
  ...[0, 1, 2, 3, 4, 5].map((n) => ({ x: 384 + 139 * n, y: 436, w: 139, h: 346 })),
];
/** Times in a second that a plot is drawn anew: nearly as often as a film while something in it goes fast, half as often while it still shakes, and now and then until it is at rest. */
const FAST = 20;
const SHAKING = 10;
const STIRS = 4;

const meets = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** What is above everything that moves in a box stays out of it. */
function plotOf(box: Box, moving: readonly Moving[]): Plot {
  const y = Math.max(box.y, Math.floor(Math.min(...moving.map(({ reaches }) => reaches.y))));
  const [from, slower, slow, rests] = [0, 1, 2, 3].map((n) => moving.map(({ goes }) => goes[n] as number)) as [number[], number[], number[], number[]];
  return { box: { ...box, y, h: box.y + box.h - y }, moving, goes: [Math.min(...from), Math.max(...slower), Math.max(...slow), Math.max(...rests)], at: -1 };
}

/** The second that a plot shows at a given one. */
function shownAt({ goes: [from, slower, slow, rests] }: Plot, air: Air, time: number): number {
  // Both of the quicker paces keep this one: a plot that goes from one to another never goes back.
  const step = Math.floor(time * STIRS) / STIRS, nth = lastBy(air, step - from), since = step - comes(nth);
  if (nth >= 0 && since < slow) {
    const pace = since < slower ? FAST : SHAKING;
    return Math.floor(time * pace) / pace;
  }
  return rests === Infinity ? step : Math.min(step, nth < 0 ? 0 : comes(nth) + rests);
}

/** What a garden keeps from its first picture on: the painting without what moves in it, the one that is seen, and the light of its blades. */
interface Kept { readonly bare: HTMLCanvasElement; readonly seen: CanvasRenderingContext2D; readonly lit: Art['lit'] }

/** The wind over one state of the garden, for as long as its report is on the table. */
export class MorningWind {
  private kept: Kept | undefined;
  private readonly mown: boolean;
  private readonly still: ReadonlySet<string>;
  private readonly plots: readonly Plot[];
  private readonly air: Air;

  /** `drops`: the report says that the wind has dropped. */
  constructor(private readonly picture: Picture, drops = false) {
    this.mown = isMown(picture);
    this.air = drops ? DROPPING : WINDY;
    const beside = picture.over.flatMap((layer) => BESIDE[layer] ?? []);
    // A twig stays with its leaves: where one of them may not move, none does.
    this.still = new Set(beside.flatMap((name) => Object.entries(ON).find(([twig, leaves]) => twig === name || leaves.includes(name))?.flat(2) ?? name));
    const moving = [...PUDDLES, mistOf(picture), CROW, ...HUNG, ...STANDING].filter(({ name }) => this.has(name) && !this.still.has(name));
    this.plots = PLOTS.flatMap((box) => {
      const here = moving.filter(({ reaches }) => meets(reaches, box));
      return here.length ? plotOf(box, here) : [];
    });
  }

  /** Whether a piece belongs to this morning: along the strip, the grass is cut out once for before it is mown and once for after. */
  private has(name: string): boolean {
    return !name.includes(this.mown ? 'tall' : 'mown');
  }

  /**
   * The painting without what moves in it: what is behind the pieces is laid on a copy of it, then the pieces that stay
   * still, and over them what the night left. Undefined while any of it is missing.
   */
  private bared(art: Sprite, tall: Sprite): CanvasRenderingContext2D | undefined {
    const plate = sprite(this.picture.plate), layers = this.picture.over.map((name) => ({ name, layer: sprite(name) }));
    if (!plate || layers.some(({ layer }) => !layer)) return undefined;
    const ctx = canvas(GARDEN.w, GARDEN.h);
    if (!ctx) return undefined;
    ctx.drawImage(plate.img, 0, 0, plate.w, plate.h);
    const lay = (strip: boolean): void => {
      for (const { name, layer } of layers) if (layer && (name === STRIP) === strip) ctx.drawImage(layer.img, layer.x ?? 0, layer.y ?? 0, layer.w, layer.h);
    };
    lay(true);
    const pieces = ([[art, PIECES], [tall, TALL]] as const).flatMap(([sheet, all]) => Object.entries(all).filter(([name]) => this.has(name)).map(([name, piece]) => ({ sheet, name, piece })));
    for (const { sheet, name, piece } of pieces) if (name.startsWith('floor-')) place(ctx, sheet, piece);
    for (const name of Object.keys(ROOTS)) if (this.still.has(name)) for (const { sheet, name: band, piece } of pieces) if (band.split('.')[0] === name) place(ctx, sheet, piece);
    lay(false);
    return ctx;
  }

  private keeps(art: Sprite, tall: Sprite): Kept | undefined {
    const bare = this.bared(art, tall)?.canvas, seen = bare && canvas(GARDEN.w, GARDEN.h);
    const near = litOf(art, STEMS.filter((stem) => !stem.tall)), far = this.mown ? near : litOf(tall, STEMS.filter((stem) => stem.tall));
    if (!seen || !near || !far) return undefined;
    seen.drawImage(bare, 0, 0);
    return { bare, seen, lit: { art: near, tall: far } };
  }

  /** Draws the garden and its wind where the painting goes. False when there is no wind to see, for want of its sheets or by wish: the painting itself is shown then. */
  draw(ctx: CanvasRenderingContext2D, frame: Box, time: number, alpha = 1): boolean {
    if (calmMotion()) return false;
    // Once the strip is mown, nothing of this morning is in the second sheet.
    const art = sprite('morning_wind'), tall = this.mown ? art : sprite('morning_wind_tall');
    if (!art || !tall) return false;
    this.kept ??= this.keeps(art, tall);
    if (!this.kept) return false;
    const { bare, seen, lit } = this.kept;
    for (const plot of this.plots) {
      const at = shownAt(plot, this.air, time);
      if (at !== plot.at) this.drawPlot(seen, bare, { art, tall, lit }, plot, at);
      plot.at = at;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(seen.canvas, frame.x, frame.y, frame.w, frame.h);
    ctx.restore();
    return true;
  }

  private drawPlot(ctx: CanvasRenderingContext2D, bare: HTMLCanvasElement, art: Art, { box: { x, y, w, h }, moving }: Plot, time: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(bare, x, y, w, h, x, y, w, h);
    for (const { draw } of moving) draw(ctx, art, this.air, time);
    ctx.restore();
  }
}
