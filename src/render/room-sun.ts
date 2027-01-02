// The day going by behind the windows of the seven rooms of the village. The sheet of each room (tools/room-sun.py) has
// the glass of its window, without its bars nor what stands before it: the street turns from gold to blue behind them,
// its branches lean in the wind and its leaves come down. All of it is made once for each hour, and laid over the
// painting at its share of the moment. As long as it is morning and nothing stirs, nothing is drawn.

import { sprite, type Sprite } from '../engine/assets';
import { place, type Piece, type Pieces, type Pivot } from './cutout';
import { calmMotion } from './lighting';
import { windOn } from './living-plate';
import { hash2, smoothstep } from './noise';
import LAYOUT from './room-sun.json';

type Brush = CanvasRenderingContext2D;
type Rgb = readonly [r: number, g: number, b: number];

/** Somewhere leaves grow behind the glass: what is within `r` pixels of (x, y) leans together. */
type Bough = readonly [x: number, y: number, r: number];

interface Room {
  readonly boughs: readonly Bough[];
}

const SHED: Room = {
  // The window looks down on the village: nothing near enough to be seen moving.
  boughs: [],
};

// In pixels of the paintings.
const ROOMS: Readonly<Record<string, Room>> = {
  shed: SHED,
  shed_mower: SHED,
  garage: {
    boughs: [[95, 150, 28], [98, 192, 26], [135, 120, 28], [135, 172, 26], [170, 100, 26], [172, 150, 28], [208, 125, 28]],
  },
  hardware: {
    boughs: [[768, 66, 28], [786, 106, 20], [825, 76, 28], [840, 98, 22], [874, 92, 27], [872, 140, 22], [826, 160, 24], [828, 206, 28], [870, 180, 22], [870, 218, 26]],
  },
  grocery: {
    boughs: [[892, 48, 24], [892, 88, 24], [895, 124, 22], [925, 52, 24], [926, 94, 26], [925, 132, 22], [962, 68, 26], [960, 108, 24], [990, 78, 24], [962, 146, 18], [990, 138, 20]],
  },
  post: {
    boughs: [[690, 36, 28], [735, 36, 30], [694, 76, 26], [736, 78, 28], [736, 114, 24], [794, 52, 28], [800, 88, 26], [836, 78, 24], [840, 112, 24]],
  },
  police: {
    boughs: [[205, 140, 24], [205, 182, 24], [208, 222, 22], [235, 126, 24], [235, 168, 26], [235, 214, 26], [268, 110, 24], [268, 152, 26], [270, 196, 24], [298, 96, 22], [298, 140, 22], [300, 186, 22]],
  },
  townhall: {
    boughs: [[205, 140, 30], [236, 132, 30], [232, 196, 26], [272, 114, 30], [268, 186, 28], [305, 96, 26], [305, 158, 32], [308, 206, 26], [304, 262, 28]],
  },
};

// ───────────────────────────── The hours ─────────────────────────────

interface Hour {
  readonly at: number;
  /** The colours the street is seen through, at the top and at the foot of the glass, and how much of the night lies over it. */
  readonly high: Rgb;
  readonly low: Rgb;
  readonly night: number;
}

const DAY: readonly Hour[] = [
  { at: 11, high: [1, 1, 1], low: [1, 1, 1], night: 0 },
  { at: 13, high: [1, .99, .95], low: [1, .97, .88], night: 0 },
  { at: 15, high: [1, .93, .78], low: [1, .9, .68], night: 0 },
  { at: 16, high: [1, .87, .66], low: [1, .81, .5], night: 0 },
  { at: 17, high: [1, .74, .66], low: [1, .72, .42], night: 0 },
  { at: 17.5, high: [.88, .63, .75], low: [1, .74, .55], night: .1 },
  { at: 18, high: [.5, .48, .82], low: [1, .62, .68], night: .18 },
  { at: 18.5, high: [.22, .29, .5], low: [.42, .42, .58], night: .2 },
  { at: 19, high: [.14, .2, .38], low: [.24, .29, .46], night: .24 },
];
/** Up to here the rooms are as they were painted. */
const PAINTED = DAY[0]!.at;
const NIGHT_BLUE = '58, 84, 150';
const OVERCAST: Rgb = [.66, .7, .76];

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const css = ([r, g, b]: Rgb): string => `rgb(${[r, g, b].map(v => Math.round(Math.min(1, v) * 255)).join(', ')})`;

function hourAt(at: number): Hour {
  const next = DAY.findIndex(hour => hour.at >= at);
  if (next === 0) return DAY[0]!;
  const b = DAY[next] ?? DAY[DAY.length - 1]!;
  const a = DAY[next - 1] ?? b;
  const t = a === b ? 0 : (at - a.at) / (b.at - a.at);
  return {
    at, high: blend(a.high, b.high, t), low: blend(a.low, b.low, t), night: mix(a.night, b.night, t),
  };
}

// ───────────────────────────── Air ─────────────────────────────

/** Seconds from one cloud to the next, and how long one takes to go by. */
const CLOUD_EVERY = 37;
const CLOUD_LASTS = 7;
/** What a cloud takes of the sun. */
const CLOUDED = .84;

/** How far a passing cloud has come over the sun, 0 to 1. None passes as one comes in. */
function cloudAt(t: number): number {
  const nth = Math.floor(t / CLOUD_EVERY);
  const since = t - nth * CLOUD_EVERY - 11 - hash2(nth, 5, 41) * (CLOUD_EVERY - CLOUD_LASTS - 12);
  return smoothstep(0, 2.4, since) * (1 - smoothstep(CLOUD_LASTS - 2.8, CLOUD_LASTS, since));
}

/** How much of the sun gets through at a second of the room's clock: 1, and next to nothing behind a cloud. */
export const sunshine = (t: number): number => 1 - CLOUDED * cloudAt(t);

/** How far the gust that goes by leans what grows outside, 0 to 1. Between two gusts the wind only breathes, and nothing moves. */
const gust = (root: Pivot, t: number, late = 0): number => Math.max(0, windOn(root, t, late) - .13) / .87;

// ───────────────────────────── Pictures made once ─────────────────────────────

/** A picture as large as a part of the painting, which one draws in with the painting's own pixels. */
interface Layer { readonly img: HTMLCanvasElement; readonly c: Brush; readonly piece: Piece }

function blank([, , w, h, left, top]: Piece): Layer {
  const img = document.createElement('canvas');
  img.width = w;
  img.height = h;
  const c = img.getContext('2d')!;
  c.translate(-left, -top);
  return { img, c, piece: [0, 0, w, h, left, top] };
}

const lay = (c: Brush, layer: Layer, dx = 0, dy = 0): void => place(c, layer, layer.piece, dx, dy);

/** As many pixels as the screen ever gives to one of the stage (engine/app.ts). With more, somebody leans over a thing in the room. */
const STAGE_DENSITY = 2;

/**
 * A picture as it falls on the pixels of the screen. The paintings lie half a pixel off: what is laid over one would be
 * worked out anew at each frame. Printed once, it is only copied.
 */
class Print {
  private readonly img = document.createElement('canvas');
  private readonly c = this.img.getContext('2d')!;
  private under = '';
  private x = 0;
  private y = 0;

  constructor(private readonly layer: Layer) {}

  lay(ctx: Brush): void {
    const { a: scale, e: x, f: y } = ctx.getTransform();
    if (scale > STAGE_DENSITY) return lay(ctx, this.layer);
    const under = [scale, x, y].join(' ');
    if (under !== this.under) this.develop(scale, x, y);
    this.under = under;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.img, this.x, this.y);
    ctx.restore();
  }

  private develop(scale: number, x: number, y: number): void {
    const [, , w, h, left, top] = this.layer.piece;
    this.x = Math.floor(x + left * scale);
    this.y = Math.floor(y + top * scale);
    this.img.width = Math.ceil(x + (left + w) * scale) - this.x;
    this.img.height = Math.ceil(y + (top + h) * scale) - this.y;
    this.c.setTransform(scale, 0, 0, scale, x - this.x, y - this.y);
    lay(this.c, this.layer);
  }
}

/** Lays a print at a share of itself, or not at all where no one would see it. */
function faded(ctx: Brush, share: number, print: Print | undefined): void {
  if (!print || share < .004) return;
  ctx.globalAlpha = Math.min(1, share);
  print.lay(ctx);
  ctx.globalAlpha = 1;
}

/** Draws in a layer with one of the canvas's ways of mixing, and leaves it ready for plain paint. */
function mixed(layer: Layer, how: GlobalCompositeOperation, draw: (c: Brush) => void): Layer {
  layer.c.globalCompositeOperation = how;
  draw(layer.c);
  layer.c.globalCompositeOperation = 'source-over';
  return layer;
}

const copied = (layer: Layer): Layer => mixed(blank(layer.piece), 'copy', c => lay(c, layer));
const within = (layer: Layer, mask: Layer): Layer => mixed(layer, 'destination-in', c => lay(c, mask));

/** Seen through a colour, or through one at its top that turns into another at its foot. `copy` leaves the colour alone. */
const tinted = (layer: Layer, high: Rgb, low = high, how: 'multiply' | 'copy' = 'multiply'): Layer => mixed(layer, how, c => {
  const [, , w, h, left, top] = layer.piece;
  const down = c.createLinearGradient(0, top, 0, top + h);
  down.addColorStop(0, css(high));
  down.addColorStop(1, css(low));
  c.fillStyle = down;
  c.fillRect(left, top, w, h);
});

/** The painting itself, as much of it as a layer holds. */
const painted = (plate: Sprite, piece: Piece): Layer => mixed(blank(piece), 'copy', c => c.drawImage(plate.img, 0, 0, plate.w, plate.h));

/** The smallest part of the painting with all of the `pieces` in it. */
function around(...pieces: readonly Piece[]): Piece {
  const left = Math.min(...pieces.map(p => p[4]));
  const top = Math.min(...pieces.map(p => p[5]));
  return [0, 0, Math.max(...pieces.map(p => p[4] + p[2])) - left, Math.max(...pieces.map(p => p[5] + p[3])) - top, left, top];
}

/** A round spot, whole as far as `core` of its radius and gone at its edge. */
function spot(c: Brush, x: number, y: number, r: number, core: number): void {
  const soft = c.createRadialGradient(x, y, r * core, x, y, r);
  soft.addColorStop(0, '#fff');
  soft.addColorStop(1, '#fff0');
  c.fillStyle = soft;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}

// ───────────────────────────── The street behind the glass ─────────────────────────────

/** Panes through which one sees the ground of the yard and no sky: they take only a share of the sky's colour. */
const YARD: readonly string[] = ['court', 'wagon'];
const YARD_SHARE = .7;

/** A gust leans the branches a pixel at a time. Two pictures a pixel apart, one fading into the other, are one that moves, and stay sharp. */
const LEAN: readonly Pivot[] = [[1, 0], [2, 1]];

/** The view at one hour: as it is, unless it is as painted, each half of its branches at each step of their lean, and under a cloud. */
interface View { readonly now: Print | undefined; readonly leaning: readonly (readonly Print[])[]; readonly overcast: Print }

class Pane {
  private readonly painting: Layer;
  private readonly glass: Layer;
  private readonly street: Layer;
  /** Where the branches are, every other one in each half, and where the wind takes hold of them. */
  private readonly halves: readonly { readonly root: Pivot; readonly spots: Layer }[];
  private readonly leaves: Leaves | undefined;
  private view: View;
  private before: View | undefined;

  constructor(plate: Sprite, sheet: Sprite, piece: Piece, boughs: readonly Bough[], private readonly share: number, hour: Hour) {
    const all = around(piece);
    this.painting = painted(plate, all);
    this.glass = blank(all);
    place(this.glass.c, sheet, piece);
    this.street = within(copied(this.painting), this.glass);
    this.halves = [0, 1].map(half => boughs.filter((_, i) => i % 2 === half)).filter(some => some.length).map(some => {
      const spots = blank(all);
      for (const [x, y, r] of some) spot(spots.c, x, y, r, .45);
      return { root: [some[0]![0], some[0]![1]], spots };
    });
    this.leaves = boughs.length ? new Leaves(this.glass) : undefined;
    this.view = this.seenAt(hour);
  }

  turn(hour: Hour): void {
    this.before = this.view;
    this.view = this.seenAt(hour);
  }

  private seenAt(hour: Hour): View {
    return {
      now: hour.at > PAINTED ? new Print(this.through(copied(this.painting), hour)) : undefined,
      leaning: this.halves.map(({ spots }) => LEAN.map(to => new Print(within(this.through(this.leaned(to), hour), spots)))),
      overcast: new Print(this.through(copied(this.painting), hour, .5)),
    };
  }

  /** Only what is seen through the glass leans: the bars stay where they are. */
  private leaned(to: Pivot): Layer {
    const view = copied(this.painting);
    lay(view.c, this.street, ...to);
    return view;
  }

  /** The street in the colours of an hour and of the weather, cut to the glass. */
  private through(view: Layer, { high, low, night }: Hour, cloudy = 0): Layer {
    const sky = (colour: Rgb): Rgb => blend([1, 1, 1], blend(colour, OVERCAST, cloudy), this.share);
    tinted(view, sky(high), sky(low));
    const [, , w, h, left, top] = view.piece;
    view.c.fillStyle = `rgba(${NIGHT_BLUE}, ${night * this.share})`;
    view.c.fillRect(left, top, w, h);
    return within(view, this.glass);
  }

  draw(ctx: Brush, hour: Hour, t: number, cloud: number, turned: number, still: boolean): void {
    if (this.before && turned < 1) this.lay(ctx, this.before, t, cloud, 1, 1 - turned);
    this.lay(ctx, this.view, t, cloud, turned, turned);
    if (!still) this.leaves?.draw(ctx, hour, t);
  }

  private lay(ctx: Brush, { now, leaning, overcast }: View, t: number, cloud: number, there: number, moving: number): void {
    faded(ctx, there, now);
    for (const [i, steps] of leaning.entries()) {
      const far = gust(this.halves[i]!.root, t, .4 * i) * steps.length;
      for (const [step, print] of steps.entries()) faded(ctx, moving * Math.min(1, far - step), print);
    }
    faded(ctx, moving * cloud, overcast);
  }
}

// ───────────────────────────── Leaves on their way down ─────────────────────────────

/** How many come down at the same time, at most. */
const LEAVES = 5;
const LEAF_COLOURS: readonly Rgb[] = [[.78, .45, .1], [.66, .28, .11], [.85, .6, .18], [.56, .24, .1]];
/** Half the side of the picture a leaf is cut out in: it holds the largest, however it turns. */
const LEAF_ROOM = 7;

/** They fall in the street: behind the bars, and behind whatever stands before the window. */
class Leaves {
  private readonly one = blank([0, 0, 2 * LEAF_ROOM, 2 * LEAF_ROOM, 0, 0]);

  constructor(private readonly glass: Layer) {}

  /** One now and then in the morning, a few at a time by the afternoon, fewer again at night. */
  draw(ctx: Brush, hour: Hour, t: number): void {
    const often = mix(.16, .62, smoothstep(10, 14, hour.at)) * (1 - .6 * smoothstep(17, 18.5, hour.at));
    for (let i = 0; i < LEAVES; i++) {
      const every = 7.5 + 1.3 * i;
      const turn = t / every + i * .37;
      const nth = Math.floor(turn);
      const down = (turn - nth) * every / (3.1 + 1.2 * hash2(nth, i, 12));
      const seen = Math.min(1, 9 * (often - hash2(nth, i, 11)));
      if (seen <= 0 || down >= 1) continue;
      ctx.globalAlpha = .82 * seen;
      this.fall(ctx, hour, t, i, nth, down);
    }
    ctx.globalAlpha = 1;
  }

  private fall(ctx: Brush, hour: Hour, t: number, i: number, nth: number, down: number): void {
    const [, , w, h, left, top] = this.glass.piece;
    const size = 2.3 + 1.5 * hash2(nth, i, 13);
    const swing = Math.sin(t * 2.1 + i * 2.3);
    const x = left + w * (.08 + .84 * hash2(nth, i, 14)) + 13 * down * (hash2(nth, i, 15) - .3) + 5 * swing;
    const y = top - 6 + (h + 12) * down;
    // Cut out in whole pixels of the painting, so that the glass stays sharp.
    const ox = Math.round(x) - LEAF_ROOM, oy = Math.round(y) - LEAF_ROOM;
    const { c, img } = this.one;
    c.clearRect(0, 0, 2 * LEAF_ROOM, 2 * LEAF_ROOM);
    c.save();
    c.translate(x - ox, y - oy);
    c.rotate(.9 * swing + 5 * down * (hash2(nth, i, 16) - .5));
    c.scale(size, size * (.3 + .7 * Math.abs(Math.cos(t * 1.7 + i))));
    const [r, g, b] = LEAF_COLOURS[(nth + i) % LEAF_COLOURS.length]!;
    const sky = blend(hour.high, hour.low, down);
    c.fillStyle = css([r * sky[0], g * sky[1], b * sky[2]]);
    c.beginPath();
    c.moveTo(-1.25, 0);
    c.quadraticCurveTo(-.3, -.95, 1.15, 0);
    c.quadraticCurveTo(-.3, .95, -1.25, 0);
    c.fill();
    c.restore();
    mixed(this.one, 'destination-in', () => c.drawImage(this.glass.img, left - ox, top - oy));
    ctx.drawImage(img, ox, oy);
  }
}

// ───────────────────────────── A room ─────────────────────────────

/** Seconds the light takes to change, when a search has cost an hour. */
const TURNING = 1.6;
/** What one sees of the window of the town hall through the frame of its boards, once they are emptied. */
const BEHIND_BOARDS = 'boards-seen';

class RoomSun {
  private readonly panes: readonly Pane[];
  private readonly gap: Layer | undefined;
  /** The hour the light turns from, and the second it began to. */
  private from: number;
  private since = -TURNING;
  private seen = 0;
  /** The hour it was last drawn at. */
  private shown: Hour;

  constructor(private readonly painting: string, readonly plateKey: string, plate: Sprite, private readonly sheet: Sprite, private hours: number) {
    const pieces = PIECES[painting]!;
    const { boughs } = ROOMS[painting]!;
    const hour = this.shown = hourAt(hours);
    this.from = hours;
    const names = Object.keys(pieces);
    this.panes = names.filter(name => !name.includes('-'))
      .map(name => new Pane(plate, sheet, pieces[name]!, name === 'glass' ? boughs : [], YARD.includes(name) ? YARD_SHARE : 1, hour));
    const gap = pieces[BEHIND_BOARDS];
    this.gap = gap && blank(around(gap));
  }

  /** Follows the hour. It changes at once for somebody who comes in, or who asked for less motion, and before the eyes of the others. */
  private follow(hours: number, t: number, still: boolean): void {
    const entering = t < this.seen;
    this.seen = t;
    if (entering) this.since = -TURNING;
    if (hours === this.hours) return;
    const atOnce = entering || still;
    this.from = atOnce ? hours : this.hours;
    this.since = atOnce ? t - TURNING : t;
    this.hours = hours;
    for (const pane of this.panes) pane.turn(hourAt(hours));
  }

  draw(ctx: Brush, hours: number, t: number): void {
    const still = calmMotion();
    this.follow(hours, t, still);
    const turned = still ? 1 : smoothstep(0, TURNING, t - this.since);
    this.shown = hourAt(mix(this.from, hours, turned));
    const cloud = still ? 0 : cloudAt(t) * (1 - smoothstep(16.5, 17.5, this.shown.at));
    for (const pane of this.panes) pane.draw(ctx, this.shown, t, cloud, turned, still);
  }

  behindBoards(ctx: Brush): void {
    if (!this.gap || this.shown.at <= PAINTED) return;
    tinted(this.gap, this.shown.high, this.shown.low, 'copy');
    mixed(this.gap, 'destination-in', c => place(c, this.sheet, PIECES[this.painting]![BEHIND_BOARDS]));
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    lay(ctx, this.gap);
    ctx.restore();
  }
}

const PIECES = LAYOUT as unknown as Readonly<Record<string, Pieces>>;

/** The room one is in: its pictures are made again on entering another. */
let held: RoomSun | undefined;

/**
 * What the day does to a room at `hours` (7 to 19), laid over its painting `plateKey` in the painting's own pixels.
 * `painting` names its sheet, and `t` is the room's own second: it stops while somebody talks or searches.
 * Without the sheet or the painting nothing is drawn.
 */
export function drawRoomSun(ctx: Brush, painting: string, plateKey: string, hours: number, t: number): void {
  const sheet = sprite(`${painting}_sun`);
  const plate = sprite(plateKey);
  if (!sheet || !plate || !PIECES[painting]) return;
  // Art that is there only once somebody has looked at the painting for a while turns its light before his eyes.
  if (held?.plateKey !== plateKey) held = new RoomSun(painting, plateKey, plate, sheet, t < 1 ? hours : Math.min(hours, PAINTED));
  held.draw(ctx, hours, t);
}

/** The emptied boards are painted in the sun of the morning: this gives what shows through them the light the room was last drawn in. */
export function drawBehindBoards(ctx: Brush): void {
  held?.behindBoards(ctx);
}
