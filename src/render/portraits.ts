// The people met on the way, alive over their painted portraits. tools/portraits.py cuts a portrait into pieces, and
// here they are put together again as they move: a head that turns on its neck as if it were round, eyes that go before it,
// hair and chains that come after. Somebody is one entry of PEOPLE, a painting one entry of PICTURES. What they do is an
// Act, told by its beats: the same second of it gives the same picture on every screen, and at rest that is the painting.

import camperSheet from '../assets/portrait-camper.webp';
import committeeSheet from '../assets/portrait-committee.webp';
import dealerSheet from '../assets/portrait-dealer.webp';
import guardedSheet from '../assets/portrait-guarded.webp';
import vanSheet from '../assets/portrait-van.webp';
import { clamp01 } from '../core/math';
import { pictureFor, warmPictures } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import { blink, breath, lidsDown, nod, sway } from './alive';
import { hinged, place, type Piece, type Pieces, type Pivot, type Sheet } from './cutout';
import { hash2, smoothstep } from './noise';
import LAYOUT from './portraits.json';
import { nearestMouth } from './talking';

// ───────────────────────────── Who they are ─────────────────────────────

/** How a head and its eyes are turned to something. What is left out is as it was painted. */
type Look = Partial<Pick<Pose, 'yaw' | 'pitch' | 'roll' | 'x' | 'y' | 'gazeX' | 'gazeY'>>;

interface Person {
  /** What sets them apart: no two people sway, breathe or blink together. */
  readonly seed: number;
  /** What they look at, by its name. `painted` is where the painter had them look. */
  readonly looks: Readonly<Record<string, Look>>;
  /** What their eyes go to when nothing more is said. */
  readonly glances: readonly string[];
}

const painted: Look = {};

export const PEOPLE: Readonly<Record<string, Person>> = {
  dealer: {
    seed: 3,
    glances: ['aside', 'lot'],
    looks: {
      painted,
      over: { pitch: 4, y: 1.5, roll: .025, gazeY: -.8 },
      chin: { pitch: -4, y: -1.5, roll: -.03, gazeY: .6 },
      glare: { pitch: 3.4, x: 1, y: 1.5, roll: .02, gazeY: -.6 },
      lot: { yaw: 4.5, pitch: 4.5, roll: .05, x: 1, y: 2, gazeX: 5, gazeY: 1.8 },
      aside: { yaw: 4, roll: .015, gazeX: 5.5 },
      away: { yaw: 5.5, pitch: -1.5, roll: .02, x: 1, gazeX: 6 },
      left: { yaw: -4.5, pitch: 4.5, roll: -.07, x: -2, y: 2.5 },
      right: { yaw: 5, pitch: 5, roll: .07, x: 2, y: 3, gazeX: 4 },
    },
  },
  camper: {
    seed: 11,
    glances: ['lot', 'aside'],
    looks: {
      painted,
      you: { yaw: 4.5, roll: .035, x: 1, gazeX: 4.5 },
      bow: { yaw: 4, pitch: 5, roll: .05, x: 1, y: 2.5, gazeX: 4, gazeY: -.4 },
      door: { yaw: -5, roll: -.045, x: -1, gazeX: -.3 },
      chin: { yaw: 3, pitch: -4, roll: -.01, y: -1.5, gazeX: 4.5, gazeY: .5 },
      lot: { yaw: -2, pitch: 5, roll: -.02, y: 2, gazeX: 1, gazeY: 2 },
      aside: { yaw: 2, roll: .01, gazeX: 1 },
      up: { yaw: 1, pitch: -4, roll: -.03, y: -1, gazeX: 1.5, gazeY: -1 },
      down: { yaw: 1.5, pitch: 5.5, roll: .03, y: 2.5, gazeX: 2, gazeY: 2 },
      right: { yaw: 5, pitch: 2, roll: .07, x: 2, gazeX: 6 },
    },
  },
  // The same man on another day: he was painted with his eyes on you, and knows all the looks of the other picture.
  guarded: {
    seed: 11,
    glances: ['lot', 'door'],
    looks: {
      painted,
      you: painted,
      chin: { pitch: -4, roll: -.02, y: -1.5 },
      bow: { pitch: 7, roll: .04, y: 3.5, gazeY: -.6 },
      lot: { yaw: -3, pitch: 6, roll: -.03, y: 2.5, gazeX: -3, gazeY: 2.2 },
      door: { yaw: -6, roll: -.045, x: -1, gazeX: -6 },
      down: { yaw: -1, pitch: 7, roll: .03, y: 3.5, gazeX: -2, gazeY: 2.4 },
      up: { yaw: -2, pitch: -5, roll: -.04, y: -1.5, gazeX: -3, gazeY: -1 },
      aside: { yaw: -3, roll: -.02, gazeX: -4.5 },
      right: { yaw: 2, pitch: 1.5, roll: .02, gazeX: 1 },
    },
  },
  rake: {
    seed: 17,
    glances: ['you', 'down', 'you'],
    looks: {
      painted,
      you: { yaw: -2.6, roll: -.02, x: -.6, gazeX: -3.6, gazeY: .3 },
      down: { yaw: -1, pitch: 3.6, roll: .03, y: 1.4, gazeX: -2, gazeY: 1.5 },
      road: { yaw: 2.6, roll: .03, x: 1, gazeX: .3 },
      apron: { yaw: 2.4, pitch: -2, roll: .05, x: .8, gazeX: .3, gazeY: -.7 },
    },
  },
  apron: {
    seed: 23,
    glances: ['road', 'chair'],
    looks: {
      painted,
      chin: { pitch: -2.4, roll: -.02, y: -.8 },
      chair: { yaw: -3.6, pitch: 3, roll: -.05, x: -1, y: 1, gazeX: -.7, gazeY: .8 },
      road: { yaw: 2.6, roll: .02, x: .6, gazeX: 4 },
      up: { yaw: 2, pitch: -2.6, roll: .02, y: -.6, gazeX: 3.4, gazeY: -.6 },
      down: { yaw: 1, pitch: 3.4, roll: .03, y: 1, gazeX: 2.4, gazeY: 1 },
    },
  },
  chair: {
    seed: 29,
    glances: ['sheet', 'road'],
    looks: {
      painted,
      chin: { pitch: -2.4, roll: -.02, y: -.8 },
      sheet: { yaw: -1, pitch: 3.8, roll: .03, y: 1.2, gazeX: .6, gazeY: .8 },
      rake: { yaw: -3.6, pitch: .6, roll: -.05, x: -1, gazeX: -1.6 },
      apron: { yaw: 3.6, pitch: -1.6, roll: .05, x: 1, gazeX: 3.4, gazeY: -.4 },
      road: { yaw: 3, roll: .02, x: .6, gazeX: 3.4 },
    },
  },
  driver: {
    seed: 31,
    glances: ['her', 'van'],
    looks: {
      painted,
      chin: { pitch: -2.6, roll: -.02, y: -.8 },
      you: { yaw: -1, pitch: 2.4, y: .8, gazeX: .3, gazeY: .3 },
      her: { yaw: 3.6, pitch: 2, roll: .05, x: 1, gazeX: 5.4, gazeY: .6 },
      van: { yaw: -4.4, pitch: -.6, roll: -.06, x: -1.4, gazeX: -.2 },
      down: { yaw: 1, pitch: 4, roll: .03, y: 1.4, gazeX: 2.6, gazeY: 1.1 },
    },
  },
  crowbar: {
    seed: 37,
    glances: ['him', 'aside'],
    looks: {
      painted,
      chin: { pitch: -2.4, roll: -.02, y: -.8 },
      you: { yaw: .6, pitch: 2, gazeX: 1.4, gazeY: .2 },
      him: { yaw: -3.8, pitch: -1, roll: -.05, x: -1, gazeX: 0 },
      van: { yaw: -4.4, roll: -.07, x: -1.4, gazeX: 0, gazeY: -.2 },
      aside: { yaw: 3, roll: .03, x: .8, gazeX: 5 },
      down: { yaw: 1.5, pitch: 3.6, roll: .03, y: 1.2, gazeX: 3, gazeY: 1.3 },
    },
  },
};

interface Picture {
  readonly sheet: string;
  /** Pixels of the painting the game ships, which everything else is counted in. */
  readonly size: readonly [w: number, h: number];
  /** From the back to the front. */
  readonly people: readonly string[];
}

export const PICTURES = {
  dealer: { sheet: dealerSheet, size: [305, 360], people: ['dealer'] },
  camper: { sheet: camperSheet, size: [311, 360], people: ['camper'] },
  guarded: { sheet: guardedSheet, size: [415, 480], people: ['guarded'] },
  committee: { sheet: committeeSheet, size: [414, 360], people: ['rake', 'apron', 'chair'] },
  van: { sheet: vanSheet, size: [401, 360], people: ['driver', 'crowbar'] },
} as const satisfies Readonly<Record<string, Picture>>;
export type PictureName = keyof typeof PICTURES;

const SHEETS = LAYOUT as unknown as Readonly<Record<PictureName, Pieces>>;

/** Has them ready before they are met. Until they are, and for good if they cannot be had, the painting stays as it was. */
export const warmPortraits = (...pictures: readonly PictureName[]): Promise<void> => warmPictures(pictures.map(name => PICTURES[name].sheet));

type Extent = readonly [low: number, mid: number, high: number];
interface Loose {
  readonly at: Pivot;
  /** Where its other end is held by the body. Without one it hangs free. */
  readonly to?: Pivot;
  readonly on: Part;
  readonly swing: number;
  /** How much of the head's lean it takes: 1 for a knot, little for what hangs. */
  readonly stiff: number;
}
type Part = 'head' | 'body';
/** How far a brow goes, and turns about its own end. */
type Goes = readonly [x: number, y: number, turn: number];
interface Brow { readonly at: Pivot; readonly up: Goes; readonly down: Goes }
interface Build {
  readonly neck: Pivot;
  /** Where the hair that falls behind the neck comes from. */
  readonly nape?: Pivot;
  readonly across: Extent;
  readonly down: Extent;
  readonly foot: Pivot;
  readonly brows: Readonly<Record<'left' | 'right', Brow>>;
  /** The mouths of those whose voice is heard: how far each is open, and how wide it is. */
  readonly says: Readonly<Record<string, readonly [open: number, wide: number]>>;
  readonly loose: Readonly<Record<string, Loose>>;
}

const BUILDS = LAYOUT.people as unknown as Readonly<Record<string, Build>>;

// ───────────────────────────── How they are drawn ─────────────────────────────

/** How somebody is at one moment, in pixels of their painting and in radians. All at nothing, they are as they were painted. */
export interface Pose {
  /** Their face turned to the right of the picture, and down. */
  readonly yaw: number;
  readonly pitch: number;
  /** Their head leant on their neck, clockwise, and carried. */
  readonly roll: number;
  readonly x: number;
  readonly y: number;
  /** Their irises, from where they were painted. */
  readonly gazeX: number;
  readonly gazeY: number;
  /** 0 as painted to 1 shut. */
  readonly lids: number;
  /** -1 down to 1 up. Left and right are those of the picture. */
  readonly browLeft: number;
  readonly browRight: number;
  /** -1 stern to 1 smiling. */
  readonly mouth: number;
  /** All of them: leant about their foot, moved, and how much nearer (0 as painted, .1 a tenth larger). */
  readonly lean: number;
  readonly goX: number;
  readonly goY: number;
  readonly near: number;
  /** 0 breathed out to 1 breathed in. */
  readonly breath: number;
}
export const PAINTED: Pose = {
  yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, gazeX: 0, gazeY: 0, lids: 0, browLeft: 0, browRight: 0, mouth: 0, lean: 0, goX: 0, goY: 0, near: 0, breath: 0,
};

/** Steps a lid comes down in, and a mouth turns in: down for a stern one, and up. */
const LIDS = 4, STEPS = 3;
const lidOf = ({ lids }: Pose): number => Math.round(clamp01(lids) * LIDS);
const bendOf = ({ mouth }: Pose): number => Math.round(Math.max(-1, Math.min(1, mouth)) * STEPS);
const SIDES = ['left', 'right'] as const;
/** What the head uncovers of the neck follows it by half. */
const FOLLOWS = .45;
/** In how many strips half of a face is turned by so many pixels: enough that nothing of it is further than a tenth of one from where it should be. */
const stripsOf = (by: number): number => Math.ceil(Math.sqrt(2.5 * Math.abs(by)));

function surface(w: number, h: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext('2d')!;
}

const bulge = (at: number, [low, mid, high]: Extent): number => Math.max(0, 1 - ((at - mid) / (at < mid ? mid - low : high - mid)) ** 2);

/** A face as if it were painted on a ball: what is in front goes further than what is at the edge. Strips lie on whole pixels, so that no seam shows, and each is stretched between its two ends. */
function turned(to: CanvasRenderingContext2D, from: CanvasRenderingContext2D, by: number, extent: Extent, down: boolean): void {
  const { width: w, height: h } = from.canvas, long = down ? h : w, strips = stripsOf(by), [low, mid, high] = extent;
  const source = (at: number): number => at - by * bulge(at, extent);
  const half = (start: number, end: number): number[] => Array.from({ length: strips }, (_, i) => start + (end - start) * (i + 1) / strips);
  to.clearRect(0, 0, w, h);
  let at = 0;
  // What is beside the face stays where it is, in one piece.
  for (const end of [low, ...half(low, mid), ...half(mid, high), long]) {
    const next = Math.min(long, Math.round(end)), thick = next - at;
    if (thick <= 0) continue;
    const start = source(at), size = source(next) - start;
    if (down) to.drawImage(from.canvas, 0, start, w, size, 0, at, w, thick);
    else to.drawImage(from.canvas, start, 0, size, h, at, 0, thick, h);
    at = next;
  }
}

/** The face of somebody, composed beside the picture so that all of it turns at once. */
class Face {
  private readonly flat: CanvasRenderingContext2D;
  private readonly half: CanvasRenderingContext2D;
  private readonly full: CanvasRenderingContext2D;
  private readonly head: Piece;
  private features = '';
  private turn = '';
  private shown: CanvasRenderingContext2D;

  constructor(private readonly who: string, private readonly pieces: Pieces, private readonly build: Build) {
    this.head = pieces[who + '-head']!;
    const [, , w, h] = this.head;
    this.flat = surface(w, h);
    this.half = surface(w, h);
    this.full = surface(w, h);
    this.shown = this.flat;
  }

  /** Puts the face together when something of it has changed. A mouth painted as it has to be is no piece: nothing is put over it. */
  private compose(art: Sheet, pose: Pose, letter: string): void {
    const lid = lidOf(pose), bend = bendOf(pose);
    const mouth = letter ? 'says-' + nearestMouth(letter, this.build.says) : bend ? `mouth-${bend > 0 ? 'smile' : 'stern'}-${Math.abs(bend)}` : '';
    const features = [pose.gazeX.toFixed(1), pose.gazeY.toFixed(1), pose.browLeft.toFixed(2), pose.browRight.toFixed(2), lid, mouth].join();
    if (features === this.features) return;
    this.features = features;
    this.turn = '';
    const ctx = this.flat, [, , w, h, left, top, fine = 1] = this.head;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(fine, 0, 0, fine, -left * fine, -top * fine);
    const put = (part: string, dx = 0, dy = 0): void => place(ctx, art, this.pieces[`${this.who}-${part}`], dx, dy);
    for (const side of SIDES) {
      put('white-' + side);
      put('iris-' + side, pose.gazeX, pose.gazeY);
    }
    put('head');
    if (mouth) put(mouth);
    if (lid) for (const side of SIDES) put(`lid-${side}-${lid}`);
    for (const [side, by] of [['left', pose.browLeft], ['right', pose.browRight]] as const) {
      const brow = this.build.brows[side], [x, y, turn] = by > 0 ? brow.up : brow.down, far = Math.abs(by);
      hinged(ctx, art, this.pieces[`${this.who}-brow-${side}`], brow.at, turn * far, x * far, y * far);
    }
  }

  /** Draws it where it was painted: whoever calls has set where the head is. */
  draw(ctx: CanvasRenderingContext2D, art: Sheet, pose: Pose, letter: string): void {
    this.compose(art, pose, letter);
    const [, , w, h, left, top, fine = 1] = this.head;
    // A tenth of a pixel is not seen: a head that only sways is not turned again at every frame.
    const yaw = Math.round(pose.yaw * 10) / 10, pitch = Math.round(pose.pitch * 10) / 10, turn = `${yaw} ${pitch}`;
    if (turn !== this.turn) {
      this.turn = turn;
      const inside = ([low, mid, high]: Extent, from: number): Extent => [(low - from) * fine, (mid - from) * fine, (high - from) * fine];
      this.shown = this.flat;
      if (yaw) {
        turned(this.half, this.shown, yaw * fine, inside(this.build.across, left), false);
        this.shown = this.half;
      }
      if (pitch) {
        turned(this.full, this.shown, pitch * fine, inside(this.build.down, top), true);
        this.shown = this.full;
      }
    }
    ctx.drawImage(this.shown.canvas, 0, 0, w, h, left, top, w / fine, h / fine);
  }
}

/** Six numbers, as a canvas and an SVG take them. */
type Matrix = readonly [number, number, number, number, number, number];

/** What a full breath adds to the height of a chest. */
const CHEST = .004;

/** Where their whole body has gone from the painting: their foot stays where it is when they lean or come nearer. */
function stance({ foot: [x, y] }: Build, { lean, goX, goY, near, breath }: Pose): Matrix {
  const wide = 1 + near, high = wide * (1 + CHEST * breath);
  const a = Math.cos(lean) * wide, b = Math.sin(lean) * wide, c = -Math.sin(lean) * high, d = Math.cos(lean) * high;
  return [a, b, c, d, x + goX - a * x - c * y, y + goY - b * x - d * y];
}

/** Where a point of the head has gone on the body. */
function carried(build: Build, [x, y]: Pivot, pose: Pose): Pivot {
  const dx = x + pose.yaw * bulge(x, build.across) - build.neck[0], dy = y + pose.pitch * bulge(y, build.down) - build.neck[1];
  const cos = Math.cos(pose.roll), sin = Math.sin(pose.roll);
  return [build.neck[0] + pose.x + dx * cos - dy * sin, build.neck[1] + pose.y + dx * sin + dy * cos];
}

/** What goes with a point of somebody, for a mark that was painted there. */
export function follows(who: string, on: Part, at: Pivot, pose: Pose): Matrix {
  const build = BUILDS[who]!, [a, b, c, d, e, f] = stance(build, pose);
  if (on === 'body') return [a, b, c, d, e, f];
  const [x, y] = carried(build, at, pose), cos = Math.cos(pose.roll), sin = Math.sin(pose.roll);
  const left = x - cos * at[0] + sin * at[1], top = y - sin * at[0] - cos * at[1];
  return [a * cos + c * sin, b * cos + d * sin, c * cos - a * sin, d * cos - b * sin, a * left + c * top + e, b * left + d * top + f];
}

const faces = new Map<string, Face>();

/** Somebody as they are in `pose`. `late` is how they were a moment ago, which what hangs from them still follows, and `letter` what their mouth is at while they speak (render/talking.ts). */
export function drawPerson(ctx: CanvasRenderingContext2D, art: Sheet, pieces: Pieces, who: string, pose: Pose, late: Pose, letter = ''): void {
  const build = BUILDS[who]!;
  let face = faces.get(who);
  if (!face) faces.set(who, face = new Face(who, pieces, build));
  ctx.save();
  ctx.transform(...stance(build, pose));
  place(ctx, art, pieces[who + '-hollow']);
  if (build.nape) {
    const [x, y] = build.nape, [nx, ny] = carried(build, build.nape, pose);
    hinged(ctx, art, pieces[who + '-nape'], build.nape, pose.roll, nx - x, ny - y);
  }
  hinged(ctx, art, pieces[who + '-neck'], build.neck, pose.roll * FOLLOWS, pose.x * FOLLOWS, pose.y * FOLLOWS);
  place(ctx, art, pieces[who + '-body']);
  const loose = (on: Part): void => {
    for (const [name, part] of Object.entries(build.loose)) if (part.on === on) hang(ctx, art, pieces[`${who}-${name}`], part, build, pose, late);
  };
  loose('body');
  ctx.save();
  ctx.translate(build.neck[0] + pose.x, build.neck[1] + pose.y);
  ctx.rotate(pose.roll);
  ctx.translate(-build.neck[0], -build.neck[1]);
  face.draw(ctx, art, pose, letter);
  ctx.restore();
  loose('head');
  ctx.restore();
}

/** Pixels by which what hangs is behind, at most: thrown forward, a chain bows and does not fly. */
const SLACK = 9;

/** Something that hangs: its top goes with what carries it, and the rest comes after. */
function hang(ctx: CanvasRenderingContext2D, art: Sheet, piece: Piece | undefined, part: Loose, build: Build, pose: Pose, late: Pose): void {
  if (!piece) return;
  const [x, y] = part.at, held = (when: Pose): Pivot => part.on === 'head' ? carried(build, part.at, when) : part.at;
  const seenAt = (when: Pose): number => { const [a, , c, , e] = stance(build, when), [px, py] = held(when); return a * px + c * py + e; };
  const now = held(pose), behind = SLACK * Math.tanh((seenAt(late) - seenAt(pose)) / SLACK);
  if (part.to) return rope(ctx, art, piece, part.at, part.to, [now[0] - x, now[1] - y], behind * part.swing);
  hinged(ctx, art, piece, part.at, (part.on === 'head' ? pose.roll * part.stiff : 0) - behind * .05 * part.swing, now[0] - x, now[1] - y);
}

/** In how many links a chain is drawn: enough that none leaves its curve by more than an eighth of a pixel, and one when it hangs straight. */
const linksOf = (bow: number): number => Math.max(1, Math.ceil(Math.sqrt(10 * Math.abs(bow))));

/** A chain or a strap held at both ends: its top has moved `by`, its foot has not, and its middle is `bow` pixels aside of the line between them. */
function rope(ctx: CanvasRenderingContext2D, art: Sheet, [sx, sy, w, h, left, top, fine = 1]: Piece, [, from]: Pivot, [, to]: Pivot, [dx, dy]: Pivot, bow: number): void {
  const down = (y: number): number => clamp01((y - from) / (to - from));
  const aside = (y: number): number => dx * (1 - down(y)) + bow * Math.sin(Math.PI * down(y));
  const low = (y: number): number => y + dy * (1 - down(y));
  for (let i = 0, links = linksOf(bow); i < links; i++) {
    const a = Math.round(h * i / links), b = Math.round(h * (i + 1) / links);
    const y0 = top + a / fine, y1 = top + b / fine, slant = (aside(y1) - aside(y0)) / (y1 - y0);
    ctx.save();
    ctx.transform(1, 0, slant, (low(y1) - low(y0)) / (y1 - y0), left + aside(y0), low(y0));
    // Each link laps over the next by half a pixel: no light comes through between them.
    const lap = i < links - 1 ? .5 : 0;
    ctx.drawImage(art.img, sx, sy + a, w, b - a + lap * fine, 0, 0, w / fine, (b - a) / fine + lap);
    ctx.restore();
  }
}

// ───────────────────────────── What they do ─────────────────────────────

/** Brows, left and right, and the corners of a mouth: -1 down to 1 up. Then how far the lids come down with them. */
const MOODS = {
  plain: [0, 0, 0, 0], firm: [-.5, -.5, -.5, 0], cross: [-1, -1, -1, .25], glad: [0, 0, .5, 0], smile: [.5, .5, 1, .25], joy: [1, 1, 1, 0],
  sorry: [1, 1, -.5, 0], wide: [1, 1, 0, 0], wry: [0, 1, .5, 0], sour: [-.5, 0, -1, .25],
} as const satisfies Readonly<Record<string, readonly [left: number, right: number, mouth: number, lids: number]>>;

/** What changes at one moment of an act. What it does not name goes on as it was. */
interface Doing {
  /** What they turn to, by its name in their looks. */
  readonly look?: string;
  readonly mood?: keyof typeof MOODS;
  /** How far their eyes stay shut, 0 to 1. */
  readonly lids?: number;
  /** Where they stand, from where they were painted. */
  readonly body?: Partial<Pick<Pose, 'lean' | 'goX' | 'goY' | 'near'>>;
  /** Seconds their head, or their body, takes to get there. */
  readonly takes?: number;
  /** Pixels their chin goes down with a word, and up again. */
  readonly nod?: number;
  /** How many times their head says no. */
  readonly shake?: number;
  /** Seconds they shake with fear or with anger. */
  readonly shiver?: number;
}

/** What somebody does while a card is up: once, then only what their eyes do. */
export interface Act {
  /** In their order, in seconds from when the card has come in. */
  readonly beats: readonly (readonly [at: number, does: Doing])[];
  /** What they glance at afterwards. Without it, what they always do. */
  readonly glances?: readonly string[];
  /** Seconds between two glances. */
  readonly every?: number;
  /** How much of the head goes with the eyes. */
  readonly turns?: number;
  /** What their eyes stay on while a reply is under the pointer, when those of the painting would tell something else. */
  readonly holds?: string;
}
/** What each of a group does: they do not do it together. */
export type Acts = Readonly<Record<string, Act>>;

const AT_EASE: Act = { beats: [] };

/** Seconds the eyes are ahead of the head, and each of them takes. */
const AHEAD = .12, EYES = .1, HEAD = .42, FACE = .2, BODY = .5;

const FEELS = ['browLeft', 'browRight', 'mouth', 'lids'] as const;
const GAZE = ['gazeX', 'gazeY'] as const, TURN = ['yaw', 'pitch', 'roll', 'x', 'y'] as const, STAND = ['lean', 'goX', 'goY', 'near'] as const;
const CHANNELS = Object.keys(PAINTED) as readonly (keyof Pose)[];

type Draft = { -readonly [K in keyof Pose]: Pose[K] };

/** 0 to 1, `since` seconds after leaving: quick to go, slow to arrive. */
const going = (since: number, takes: number): number => smoothstep(0, 1, clamp01(since / takes) ** .8);

function towards(now: Draft, to: Partial<Pose>, channels: readonly (keyof Pose)[], share: number): void {
  for (const channel of channels) now[channel] += ((to[channel] ?? 0) - now[channel]) * share;
}

/** They turn to something: the eyes at once, the head after them. It dips on its way, and they blink when it goes far. */
function turnTo(now: Draft, to: Look, since: number, takes: number): void {
  const far = Math.abs((to.yaw ?? 0) - now.yaw), way = clamp01((since - AHEAD) / takes);
  towards(now, to, GAZE, going(since, EYES));
  towards(now, to, TURN, going(since - AHEAD, takes));
  now.pitch += Math.sin(Math.PI * way) * Math.min(1, far * .15);
  if (far > 4) now.lids = Math.max(now.lids, lidsDown(since - .12));
}

const SHAKES = 1.9;
const shaken = (since: number, times: number): number =>
  Math.sin(Math.PI * 2 * SHAKES * since) * smoothstep(0, .1, since) * (1 - smoothstep(times / SHAKES - .25, times / SHAKES, since));

/** What they have been told to do, `t` seconds into it. If it says where they stand, they go there from where they stood. */
function acted(act: Act, looks: Person['looks'], t: number, stood: Pose): Draft {
  const now: Draft = { ...PAINTED };
  if (act.beats.some(([, does]) => does.body)) towards(now, stood, STAND, 1);
  let down = 0, aside = 0;
  for (const [at, does] of act.beats) {
    const since = t - at;
    if (since <= 0) break;
    if (does.look) turnTo(now, looks[does.look]!, since, does.takes ?? HEAD);
    if (does.mood) {
      const [browLeft, browRight, mouth, lids] = MOODS[does.mood];
      towards(now, { browLeft, browRight, mouth, lids }, FEELS, going(since, FACE));
    }
    if (does.lids !== undefined) now.lids += (does.lids - now.lids) * going(since, .16);
    if (does.body) towards(now, does.body, STAND, going(since, does.takes ?? BODY));
    if (does.nod) down += does.nod * nod(since - .1);
    if (does.shake) aside += 4 * shaken(since, does.shake);
    if (does.shiver) aside += .5 * Math.sin(since * 47) * smoothstep(0, .3, since) * (1 - smoothstep(does.shiver - .6, does.shiver, since));
  }
  now.pitch += down;
  now.y += down * .4;
  now.yaw += aside;
  // Whoever says yes or no keeps their eyes on you.
  now.gazeX -= aside * .3;
  now.gazeY -= down * .2;
  return now;
}

/** Between two cards their eyes go to something now and then, and come back. `turn` says whose it is in a group. */
function glanced(now: Draft, act: Act, { looks, glances: always, seed }: Person, t: number, turn: (nth: number) => boolean): void {
  const { glances = always, every = 7, turns = .5 } = act;
  const quiet = t - (act.beats.at(-1)?.[0] ?? 0) - 1.5, nth = Math.floor(quiet / every);
  if (nth < 0 || !glances.length || !turn(nth)) return;
  // What is said to come back every three seconds does; the rest keeps no beat.
  const since = quiet - nth * every - hash2(nth, seed, 5) * (every > 4 ? every * .4 : .2), long = .8 + .5 * hash2(nth, seed, 6);
  const to = looks[glances[Math.floor(hash2(nth, seed, 7) * glances.length)]!]!;
  const there = (ahead: number, takes: number): number => going(since - ahead, takes) * (1 - going(since - ahead - long, takes));
  towards(now, to, GAZE, there(0, EYES));
  towards(now, to, TURN, there(AHEAD, HEAD) * turns);
}

/** What nobody decides. `still` is how much they hold their pose, 0 to 1. No face turns for it: it would be put together again for less than a pixel. */
function living(now: Draft, { seed }: Person, t: number, still: number): void {
  const loose = 1 - still;
  now.x += .9 * sway(t, .07, seed) * loose;
  now.y += .5 * sway(t, .06, seed + 1) * loose;
  now.roll += .007 * sway(t, .06, seed + 2) * loose;
  now.goX += 1.3 * sway(t, .045, seed + 3) * loose;
  now.breath = breath(t + seed, 4 + seed % 3 * .3);
  now.lids = Math.max(now.lids, blink(t, seed));
}

/** A syllable that is leaned on takes the head down with it, and the brows up. */
function stressed(now: Draft, lean: number): void {
  now.pitch += 3 * lean;
  now.y += 1.2 * lean;
  now.browLeft += (1 - now.browLeft) * .5 * lean;
  now.browRight += (1 - now.browRight) * .5 * lean;
}

const mixed = (from: Pose, to: Pose, share: number): Draft => {
  const now: Draft = { ...from };
  towards(now, to, CHANNELS, share);
  return now;
};

// ───────────────────────────── On the page ─────────────────────────────

/** How much wider than the painting the canvas is on each side, in shares of it: room to come nearer. */
const ROOM = .16;
/** Seconds after which a card has come in, those one act takes to become the next, and a pose to be held or let go. */
const ENTERS = .3, BECOMES = .3, HELD = .18;
/** Seconds by which what hangs is late. */
const LATE = .13;
/** How many times coarser than what casts it a shadow is drawn: nobody sees the pixels of a blur. */
const COARSE = 4;

/** Pixels of the painting by which something has to have moved to be drawn again: less is not seen. People who only breathe are drawn ten times a second, not sixty. */
const SEEN = .1;
/** Seconds a picture of them stays, unless somebody has gone so many pixels since: thirty a second are enough for a glance, and not for a leap. */
const STAYS = .026, FAR = 2;
/** Seconds a shadow stays, and pixels by which it may be behind: it has no edge. */
const SHADES = .05, BLURRED = .5;
/** How many of those pixels one of each of these moves what it moves most: the top of a head, when it is the body that leans. */
const MOVES = { yaw: 1, pitch: 1, roll: 120, x: 1, y: 1, gazeX: 1, gazeY: 1, browLeft: 4, browRight: 4, lean: 360, goX: 1, goY: 1, near: 300, breath: 1.4 };
type Moving = keyof typeof MOVES;
const MOVING = Object.keys(MOVES) as readonly Moving[];
/** What takes somebody aside: what hangs from them feels nothing else. */
const ASIDE: readonly Moving[] = ['yaw', 'roll', 'x', 'lean', 'goX', 'near'];
const unmoved = (a: Pose, b: Pose, channels: readonly Moving[], by: number): boolean => channels.every(channel => Math.abs(a[channel] - b[channel]) * MOVES[channel] < by);

/** Somebody as they are to be drawn: as they are now, as they were a moment ago, and what their mouth is at while they speak. */
interface Figure { readonly who: string; readonly now: Pose; readonly late: Pose; readonly letter: string }
const alike = (a: Figure, b: Figure, by: number): boolean => a.letter === b.letter && lidOf(a.now) === lidOf(b.now) && bendOf(a.now) === bendOf(b.now) && unmoved(a.now, b.now, MOVING, by) && unmoved(a.late, b.late, ASIDE, by);
/** Who is on a canvas, and since which second of their clock. */
interface Drawn { readonly at: number; readonly people: readonly Figure[] }

interface Shadow { readonly x: number; readonly y: number; readonly soft: number; readonly ink: string }

/** What a page asks for in `--shadow`, written as in `drop-shadow`. */
function shadowOf(styles: CSSStyleDeclaration): Shadow | null {
  const [x, y, soft, ink] = styles.getPropertyValue('--shadow').trim().split(/\s+/);
  return x && y && soft && ink ? { x: parseFloat(x), y: parseFloat(y), soft: parseFloat(soft), ink } : null;
}

/** Between which shares of its height a picture goes out at its foot. */
type Foot = readonly [from: number, to: number];

/** What a page asks for in `--fades` and `--gone`, in hundredths: it masks the painting with them too. */
function footOf(styles: CSSStyleDeclaration): Foot | null {
  const from = parseFloat(styles.getPropertyValue('--fades')) / 100, to = parseFloat(styles.getPropertyValue('--gone')) / 100;
  return to > from ? [from, to] : null;
}

/**
 * People alive over their still picture. Cards are built again at every answer, and this outlives them: put over the
 * picture of the next one, they go on from the pose they were in. The still picture is shown whenever this cannot be
 * drawn: its sheet is not there, or less motion was asked for.
 */
export class Portrait {
  private readonly ctx = surface(0, 0);
  private readonly canvas = this.ctx.canvas;
  private readonly shade = surface(0, 0);
  private shadow: Shadow | null = null;
  /** What is on the canvas and what its shadow is of, as long as they may stay. */
  private drawn: Drawn | null = null;
  private shaded: Drawn | null = null;
  private foot: Foot | null = null;
  private readonly sizes = new ResizeObserver(() => this.measure());
  private painting: HTMLImageElement | null = null;
  private shows = false;
  private picture: PictureName = 'dealer';
  private acts: Acts = {};
  private box = { w: 0, h: 0 };
  /** Seconds they have lived, those of what they are doing, and when they began it. */
  private clock = 0;
  private told = 0;
  private since = 0;
  private from: Readonly<Record<string, Pose>> = {};
  private hold = { from: 0, to: 0, at: 0 };
  /** What the mouth of whoever is in front is at, how much they lean on the syllable, and how much they did a moment ago. */
  private word = { letter: '', lean: 0, late: 0 };

  /** `sharp` is how many pixels of the screen one of the page takes. */
  constructor(private readonly sharp: () => number) {}

  /** They do this over that picture of them, which is in the page or about to be. Given again what they are doing, they go on with it. */
  over(painting: HTMLImageElement, picture: PictureName, acts: Acts): void {
    if (acts !== this.acts) this.does(acts, ENTERS);
    if (picture !== this.picture) this.from = {};
    // The card that leaves keeps its picture to the end.
    if (this.painting) this.painting.style.visibility = '';
    this.picture = picture;
    this.painting = painting;
    this.holdStill(false);
    this.seen(this.shows);
    painting.after(this.canvas, this.shade.canvas);
    this.sizes.disconnect();
    // The page around a picture can move it without changing its size.
    for (const node of [painting, painting.parentElement]) if (node) this.sizes.observe(node);
    void warmPortraits(picture);
  }

  /** In `after` seconds they do something else, from the pose they are in. */
  does(acts: Acts, after = 0): void {
    this.from = this.shows ? this.poses(0) : {};
    this.acts = acts;
    this.told = -after;
    this.since = this.clock;
  }

  /** A voice of whoever is in front is heard: what their mouth is at (render/talking.ts), and how much they lean on the syllable. Without a letter, they are silent. */
  says(letter: string, lean: number): void {
    this.word = { ...this.word, letter, lean };
  }

  /** While a reply is held under the pointer they are as they were painted, so that what is drawn over the painting falls in place. */
  holdStill(on: boolean): void {
    if (this.hold.to === Number(on)) return;
    this.hold = { from: this.heldAt(this.clock), to: Number(on), at: this.clock };
  }

  /** One frame of `dt` seconds. Says whether anything is seen to have moved. */
  update(dt: number): boolean {
    const { painting } = this;
    if (!painting) return false;
    const art = { img: pictureFor(PICTURES[this.picture].sheet) };
    const shows = art.img.naturalWidth > 0 && !calmMotion() && this.box.w > 0, changes = shows !== this.shows;
    if (changes) {
      this.seen(shows);
      // They come from the painting that was there.
      this.from = {};
      this.since = this.clock;
    }
    if (!shows) return changes;
    this.clock += dt;
    if (!this.hold.to) this.told += dt;
    this.word.late += (this.word.lean - this.word.late) * (1 - Math.exp(-dt / LATE));
    return this.draw(art);
  }

  /** Either they are seen, or the painting is: never one over the other. */
  private seen(shows: boolean): void {
    this.shows = shows;
    this.drawn = this.shaded = null;
    this.canvas.hidden = !shows;
    this.shade.canvas.hidden = !shows || !this.shadow;
    this.painting!.style.visibility = shows ? 'hidden' : '';
  }

  /** What to give a mark painted on somebody, for an SVG: nothing while the painting itself is shown. */
  follows(who: string, on: Part, at: Pivot): string {
    return this.shows ? `matrix(${follows(who, on, at, this.pose(who, 0)).map(n => n.toFixed(4)).join(' ')})` : '';
  }

  /** The box of the picture, in pixels of the page: one that keeps its shape does not fill its own. */
  private measure(): void {
    const { painting } = this;
    if (!painting) return;
    const styles = getComputedStyle(painting), { width, height, objectFit } = styles, [w, h] = PICTURES[this.picture].size;
    // A picture that is not laid out still has a width, in what its styles ask for.
    const wide = painting.offsetWidth && parseFloat(width), high = painting.offsetHeight && parseFloat(height);
    const fits = objectFit === 'contain' ? Math.min(wide / w, high / h) : 0;
    this.box = fits ? { w: w * fits, h: h * fits } : { w: wide, h: high };
    const place = {
      position: 'absolute', width: `${this.box.w * (1 + ROOM * 2)}px`, height: `${this.box.h * (1 + ROOM * 2)}px`,
      left: `${painting.offsetLeft + (wide - this.box.w) / 2 - this.box.w * ROOM}px`, top: `${painting.offsetTop + (high - this.box.h) / 2 - this.box.h * ROOM}px`,
    };
    Object.assign(this.canvas.style, place);
    // Under everybody of the same figure, which has to be a layer of its own.
    Object.assign(this.shade.canvas.style, place, { zIndex: '-1' });
    this.shadow = shadowOf(styles);
    this.foot = footOf(styles);
    this.seen(this.shows);
  }

  private heldAt(clock: number): number {
    const { from, to, at } = this.hold;
    return from + (to - from) * going(clock - at, HELD);
  }

  private poses(back: number): Record<string, Pose> {
    return Object.fromEntries(PICTURES[this.picture].people.map(who => [who, this.pose(who, back)]));
  }

  /** How one of them was `back` seconds ago. */
  private pose(who: string, back: number): Pose {
    const people: readonly string[] = PICTURES[this.picture].people, person = PEOPLE[who]!, act = this.acts[who] ?? AT_EASE;
    const clock = this.clock - back, told = this.told - back, held = this.heldAt(clock), from = this.from[who] ?? PAINTED;
    const now = acted(act, person.looks, told, from);
    glanced(now, act, person, told, nth => people[Math.floor(hash2(nth, 7, 13) * people.length)] === who);
    living(now, person, clock, held);
    if (who === people.at(-1)) stressed(now, back ? this.word.late : this.word.lean);
    const come = going(clock - this.since, BECOMES);
    const pose = come < 1 ? mixed(from, now, come) : now;
    if (!held) return pose;
    // Where they stand is not theirs to take back: in a fight it is what the player has to read.
    const { lean, goX, goY, near, breath: breathed } = pose, { gazeX = 0, gazeY = 0 } = person.looks[act.holds ?? 'painted']!;
    return mixed(pose, { ...PAINTED, gazeX, gazeY, lean, goX, goY, near, breath: breathed, lids: blink(clock, person.seed) }, held);
  }

  /** Draws them as they are now, unless what is there may stay. */
  private draw(art: Sheet): boolean {
    const { ctx, canvas, box, picture, clock, drawn, shaded, shadow, word: { letter } } = this, { size: [w, h], people: names } = PICTURES[picture], sharp = this.sharp();
    const people = names.map((who, i) => ({ who, now: this.pose(who, 0), late: this.pose(who, LATE), letter: i === names.length - 1 ? letter : '' }));
    const wide = Math.round(box.w * (1 + ROOM * 2) * sharp), high = Math.round(box.h * (1 + ROOM * 2) * sharp);
    if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
    else if (drawn && people.every((one, i) => alike(one, drawn.people[i]!, clock - drawn.at < STAYS ? FAR : SEEN))) return false;
    this.drawn = { at: clock, people };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, wide, high);
    const [sx, sy] = [box.w * sharp / w, box.h * sharp / h];
    ctx.setTransform(sx, 0, 0, sy, ROOM * w * sx, ROOM * h * sy);
    for (const one of people) drawPerson(ctx, art, SHEETS[picture], one.who, one.now, one.late, one.letter);
    if (this.foot) this.goesOut(this.foot);
    const stays = shaded && (clock - shaded.at < SHADES || people.every((one, i) => unmoved(one.now, shaded.people[i]!.now, MOVING, BLURRED)));
    if (shadow && !stays) {
      this.shaded = this.drawn;
      this.cast(shadow);
    }
    return true;
  }

  // What the page does to the painting with a mask and a filter is done here to those who move: over a canvas, it would work them out again at every frame.

  /** The foot of the picture stays where it goes out, whoever moves over it. */
  private goesOut([from, to]: Foot): void {
    const { ctx } = this, [w, h] = PICTURES[this.picture].size, out = ctx.createLinearGradient(0, h * from, 0, h * to);
    out.addColorStop(0, '#0000');
    out.addColorStop(1, '#000');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = out;
    ctx.fillRect(-w, h * from, w * 3, h * (to - from) + 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(-w, h * to, w * 3, h);
  }

  /** Their shadow follows them. */
  private cast({ x, y, soft, ink }: Shadow): void {
    const { shade, canvas } = this, w = Math.ceil(canvas.width / COARSE), h = Math.ceil(canvas.height / COARSE), scale = this.sharp() / COARSE;
    if (shade.canvas.width !== w || shade.canvas.height !== h) Object.assign(shade.canvas, { width: w, height: h });
    shade.clearRect(0, 0, w, h);
    // They are drawn beside it, and only their shadow falls in.
    Object.assign(shade, { shadowColor: ink, shadowBlur: soft * scale * 2, shadowOffsetX: w + x * scale, shadowOffsetY: y * scale });
    shade.drawImage(canvas, -w, 0, w, h);
  }
}
