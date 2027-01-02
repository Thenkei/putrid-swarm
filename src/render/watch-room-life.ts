// The room Hugo watches the night from, on watch itself: the screens run, somebody passes behind the boards of the window,
// and he breathes in front of them. Everything is cut out of the two paintings of the room (tools/watch-room.py) and laid
// back over the one that is drawn. Coordinates are pixels of those paintings, 1280 by 853. At second zero every piece is
// where it was painted, and every second gives the same picture to whoever draws the room.

import { sprite, type Sprite } from '../engine/assets';
import { calmMotion } from '../engine/motion';
import { blink, breath, sway } from './alive';
import { DEGREE, hinged, place, type Piece, type Pieces, type Pivot } from './cutout';
import { clamp01, hash2, smoothstep, valueNoise } from './noise';
import LAYOUT from './watch-room-life.json';

type Ctx = CanvasRenderingContext2D;

/** The sheet of the manifest to warm before the room is shown. */
export const WATCH_ROOM_ART = 'watch_room_life';
const PIECES = LAYOUT.pieces as unknown as Pieces;
const GLASS = LAYOUT.glass as unknown as Readonly<Record<'tube' | 'gate' | 'orchard' | 'garden', readonly Pivot[]>>;
const PANES = LAYOUT.panes as unknown as Readonly<Record<'right' | 'lowerRight' | 'left' | 'lowerLeft', readonly Pivot[]>>;
const WIDE = 1280;

/** The pieces cut from one of the two paintings: with both his arms, or with the one he has left. */
type Cut = (name: string) => Piece | undefined;
const cutOf = (armless: boolean): Cut => name => PIECES[(armless ? 'one.' : 'two.') + name];

/** A piece that is only there in part, `share` from 0 to 1. */
function veil(ctx: Ctx, art: Sprite, piece: Piece | undefined, share: number): void {
  if (share <= 0) return;
  ctx.save();
  ctx.globalAlpha *= share;
  place(ctx, art, piece);
  ctx.restore();
}

function clipTo(ctx: Ctx, outline: readonly Pivot[]): void {
  ctx.beginPath();
  outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.clip();
}

function within(ctx: Ctx, outline: readonly Pivot[], draw: () => void): void {
  ctx.save();
  clipTo(ctx, outline);
  draw();
  ctx.restore();
}

// ---------------------------------------------------------------- the lane, on the big screen

interface Walker {
  readonly name: 'left' | 'middle' | 'right';
  readonly hip: Pivot;
  readonly neck: Pivot;
  /** The height of his soles. */
  readonly ground: number;
  /** Strides a second. */
  readonly pace: number;
  /** Seconds he would need to reach the camera. */
  readonly away: number;
  /** How much less he lifts the leg he drags: the left one of the picture below 0. */
  readonly limp: number;
  /** Pixels he strays to the side by the time he is half as large again. */
  readonly stray: number;
}

// Farthest first: the last one is in front of the others.
const WALKERS: readonly Walker[] = [
  { name: 'middle', hip: [759.4, 320], neck: [760.4, 309.4], ground: 338, pace: .5, away: 46, limp: .8, stray: -3 },
  { name: 'left', hip: [740.6, 323], neck: [742.4, 309.8], ground: 343, pace: .43, away: 36, limp: -.7, stray: -2 },
  { name: 'right', hip: [767.6, 326], neck: [768.4, 315.6], ground: 345.4, pace: .59, away: 40, limp: .3, stray: 12 },
];
/** Where the two fences of the lane would meet. */
const FAR_END: Pivot = [772, 292];

/** What the camera of the lane shows at a given second: how long this run of the picture has lasted, which one it is, and when it drops. */
export interface Take { readonly nth: number; readonly since: number; readonly lasts: number }

const takeLength = (nth: number): number => 12.5 + 5 * hash2(nth, 3, 41);

export function takeAt(time: number): Take {
  let nth = 0;
  let from = 0;
  while (time - from >= takeLength(nth)) from += takeLength(nth++);
  return { nth, since: time - from, lasts: takeLength(nth) };
}

/** A leg: its hip goes with the body and its sole stays on the ground, but for what it lifts. */
function drawLeg(ctx: Ctx, art: Sprite, piece: Piece | undefined, { hip: [x, y], ground }: Walker, dx: number, dy: number, lift: number): void {
  const long = ground - y;
  ctx.save();
  ctx.translate(x + dx, y + dy);
  ctx.transform(1, 0, -dx / long, (long - dy - lift) / long, 0, 0);
  ctx.translate(-x, -y);
  place(ctx, art, piece);
  ctx.restore();
}

function drawWalker(ctx: Ctx, art: Sprite, cut: Cut, walker: Walker, since: number): void {
  const { name, hip, neck, pace, away, limp, stray } = walker;
  const step = Math.PI * 2 * pace * since;
  // Nobody glides: he gets ahead while a leg swings, and hardly moves while both are down.
  const gone = Math.max(0, since - (.5 * Math.sin(2 * step) / 2 + .35 * Math.sin(step)) / (Math.PI * 2 * pace));
  const size = away / (away - gone);
  const going = smoothstep(0, 1.1, since);
  const over = Math.sin(step) * going;
  const dx = 1.15 * over;
  const dy = -.55 * (1 - Math.cos(2 * step)) / 2 * going;
  ctx.save();
  ctx.translate(FAR_END[0] + stray * (size - 1) * 2, FAR_END[1]);
  ctx.scale(size, size);
  ctx.translate(-FAR_END[0], -FAR_END[1]);
  place(ctx, art, cut(name + 'Shade'), dx * .4);
  drawLeg(ctx, art, cut(name + 'Left'), walker, dx, dy, 2.3 * Math.max(0, over) * (1 + Math.min(0, limp)));
  drawLeg(ctx, art, cut(name + 'Right'), walker, dx, dy, 2.3 * Math.max(0, -over) * (1 - Math.max(0, limp)));
  ctx.translate(dx, dy);
  const roll = (over * 2.6 + limp * 1.4 * going * (1 - Math.cos(step)) / 2) * DEGREE;
  hinged(ctx, art, cut(name), hip, roll);
  // The head comes after the shoulders.
  const late = Math.sin(step - .9) * going;
  ctx.translate(hip[0], hip[1]);
  ctx.rotate(roll);
  ctx.translate(-hip[0], -hip[1]);
  hinged(ctx, art, cut(name + 'Head'), neck, -late * 7 * DEGREE);
  ctx.restore();
}

/** His head as he looks round to the camera and back, `since` seconds after he starts to: 0 is as it was painted. */
export function turnedHead(since: number): 0 | 1 | 2 | 3 {
  if (since < 0 || since >= 2.2) return 0;
  if (since < .14 || since >= 2.02) return 1;
  return since < .3 || since >= 1.84 ? 2 : 3;
}

/** When in a run of the picture he looks round. In the first one he does it while the room is still new. */
const looksRoundAt = ({ nth, lasts }: Take): number => (nth === 0 ? 4.2 : 2 + (lasts - 6) * hash2(nth, 9, 41));

/** The one who waits for them with his back to us. */
function drawStander(ctx: Ctx, art: Sprite, cut: Cut, time: number, take: Take): void {
  const lean = .014 * sway(time, .09, 3) * smoothstep(0, 2, time);
  const turn = turnedHead(take.since - looksRoundAt(take));
  ctx.save();
  ctx.translate(751, 392);
  ctx.transform(1, 0, -lean, 1, 0, 0);
  ctx.translate(-751, -392);
  place(ctx, art, cut('man'));
  place(ctx, art, cut(turn ? `manTurn${turn}` : 'manHead'));
  ctx.restore();
}

function drawLane(ctx: Ctx, art: Sprite, cut: Cut, time: number): void {
  const take = takeAt(time);
  place(ctx, art, cut('lane'));
  for (const walker of WALKERS) drawWalker(ctx, art, cut, walker, take.since);
  drawStander(ctx, art, cut, time, take);
  // The grain of the painting round the pieces: whole while nobody has moved, and gone before they leave it behind.
  veil(ctx, art, cut('laneVeil'), 1 - smoothstep(0, .7, take.since));
}

// ---------------------------------------------------------------- the gate: a boar

const BOAR_NECK: Pivot = [991, 142];
const BOAR_FEET: Pivot = [1000, 166];

/** What the boar is about. `shove`: it pushes its snout into the mud, up to 1, and throws it up again, below 0. `listens`:
 * how far it holds its head up, 0 to 1. */
export function rooting(time: number): { readonly shove: number; readonly listens: number } {
  const every = 8.2;
  const nth = Math.floor(time / every);
  const since = time - nth * every;
  const beat = since / .86;
  const at = beat - Math.floor(beat);
  const hard = hash2(Math.floor(beat), nth, 51);
  const digs = 3 + 2.2 * hash2(nth, 0, 56);
  // One time out of four it only sniffs.
  const force = (hard < .25 ? .2 : .5 + .5 * hard) * smoothstep(.1, .6, since) * (1 - smoothstep(digs, digs + .4, since));
  return {
    shove: force * Math.sin(Math.PI * 2 * at) * (at < .5 ? 1 : .6),
    listens: smoothstep(digs + .9, digs + 1.3, since) * (1 - smoothstep(6.8, 7.7, since)),
  };
}

function drawGate(ctx: Ctx, art: Sprite, cut: Cut, time: number): void {
  const { shove, listens } = rooting(time);
  place(ctx, art, cut('yard'));
  ctx.save();
  ctx.translate(...BOAR_FEET);
  ctx.transform(1, 0, .07 * shove - .02 * listens, 1 + .016 * breath(time, 2.9) * smoothstep(0, 1, time), 0, 0);
  ctx.translate(-BOAR_FEET[0], -BOAR_FEET[1]);
  place(ctx, art, cut('boar'));
  hinged(ctx, art, cut('boarHead'), BOAR_NECK, (15 * listens - 11 * shove) * DEGREE, -2.2 * shove, 1.1 * shove);
  ctx.restore();
  veil(ctx, art, cut('yardVeil'), 1 - smoothstep(0, .5, time));
}

// ---------------------------------------------------------------- the orchard: two who wander

interface Stray { readonly name: 'strayLeft' | 'strayRight'; readonly feet: Pivot; readonly left: number; readonly right: number; readonly every: number; readonly seed: number }

/** How far each may go to either side, between the trunk of his tree and the belfry. */
const STRAYS: readonly Stray[] = [
  { name: 'strayLeft', feet: [966, 283], left: 10, right: 4, every: 6.1, seed: 7 },
  { name: 'strayRight', feet: [994, 286], left: 4, right: 12, every: 7.3, seed: 4 },
];
/** How far the ground of the orchard drops for each pixel to the right. */
const FIELD_SLOPE = .13;

/** Somebody who wanders and never gets anywhere: where he is between his two limits, -1 to 1, and how much he is walking. */
export function wandering(time: number, seed: number, every: number): { readonly at: number; readonly walks: number } {
  const nth = Math.floor(time / every);
  const spot = (n: number): number => (n === 0 ? 0 : 2 * hash2(n, seed, 45) - 1);
  const from = spot(nth);
  const to = spot(nth + 1);
  const gone = clamp01((time - nth * every - .5) / (1.2 + 1.9 * Math.abs(to - from)));
  return { at: from + (to - from) * smoothstep(0, 1, gone), walks: Math.sin(Math.PI * gone) };
}

function drawOrchard(ctx: Ctx, art: Sprite, cut: Cut, time: number): void {
  place(ctx, art, cut('field'));
  for (const { name, feet, left, right, every, seed } of STRAYS) {
    const { at, walks } = wandering(time, seed, every);
    const dx = at * (at < 0 ? left : right);
    const rocks = walks * 3.2 * Math.sin(Math.PI * 2 * 1.05 * time + seed) + .9 * sway(time, .11, seed) * smoothstep(0, 1.5, time);
    hinged(ctx, art, cut(name), feet, rocks * DEGREE, dx, dx * FIELD_SLOPE - .4 * walks * Math.abs(Math.sin(Math.PI * 2 * 1.05 * time + seed)));
  }
  veil(ctx, art, cut('fieldVeil'), 1 - smoothstep(0, .5, time));
}

// ---------------------------------------------------------------- the back garden: nobody, for a long time

/** Where he comes into the picture, where he stops, and where he leaves it. */
const CROSSING = { from: 1054, stops: 971, to: 902, pace: 25, waits: 1.5 } as const;
const CROSSES_EVERY = 34;

export interface PasserBy { readonly x: number; readonly gone: number; readonly looks: boolean }

/** Seconds since somebody last came into the garden. Below 0: until the first of them does. */
function sinceSomebody(time: number): number {
  const nth = Math.floor(time / CROSSES_EVERY);
  const comes = (n: number): number => n * CROSSES_EVERY + 6.5 + (n === 0 ? 0 : 14 * hash2(n, 1, 46));
  return time >= comes(nth) || nth === 0 ? time - comes(nth) : time - comes(nth - 1);
}
const COMES_IN = (CROSSING.from - CROSSING.stops) / CROSSING.pace;
const CROSSES_IN = (CROSSING.from - CROSSING.to) / CROSSING.pace + CROSSING.waits;

/** Who crosses the garden at a given second: nobody most of the time. Halfway he stops, and looks at the camera. */
export function inTheGarden(time: number): PasserBy | null {
  const since = sinceSomebody(time);
  if (since < 0 || since > CROSSES_IN) return null;
  const { from, pace, waits } = CROSSING;
  const gone = pace * (Math.min(since, COMES_IN) + Math.max(0, since - COMES_IN - waits));
  return { x: from - gone, gone, looks: since > COMES_IN + .25 && since < COMES_IN + waits - .2 };
}

/** The height of the ground he walks on: down to the corner of the fence, then along it, towards the house. */
const pathAt = (x: number): number => 393 + (x > 965 ? .14 : -.06) * (x - 965);

function drawGarden(ctx: Ctx, art: Sprite, time: number): void {
  const passer = inTheGarden(time);
  if (!passer) return;
  const step = passer.gone / 11;
  const cel = passer.looks ? 3 : Math.floor(step * 2) % 2 + 1;
  ctx.save();
  clipTo(ctx, GLASS.garden);
  // He is paler than the night and darker than the poles: he goes behind them.
  ctx.globalCompositeOperation = 'lighten';
  place(ctx, art, PIECES[`passer${cel}`], passer.x, pathAt(passer.x) - .8 * Math.abs(Math.sin(Math.PI * step)));
  ctx.restore();
}

// ---------------------------------------------------------------- the signal, on all four

interface Screen {
  readonly glass: readonly Pivot[];
  /** Its corner at the top left, how wide and how tall it is, and how far its lines drop for each pixel to the right. */
  readonly corner: Pivot;
  readonly wide: number;
  readonly tall: number;
  readonly slope: number;
  /** How coarse its snow is: one of its lines is one line whatever the size of the tube. */
  readonly grain: number;
  readonly seed: number;
  /** The picture of the garden is so dark that nobody would see its lines. */
  readonly unlined?: true;
}

const TUBE: Screen = { glass: GLASS.tube, corner: [656, 253], wide: 153, tall: 119, slope: .186, grain: 1.5, seed: 1 };
const GATE: Screen = { glass: GLASS.gate, corner: [926, 66], wide: 128, tall: 104, slope: .145, grain: 1.2, seed: 2 };
const ORCHARD: Screen = { glass: GLASS.orchard, corner: [917, 218], wide: 127, tall: 80, slope: .172, grain: 1.2, seed: 3 };
const GARDEN: Screen = { glass: GLASS.garden, corner: [913, 345], wide: 133, tall: 87, slope: .152, grain: 1.2, seed: 4, unlined: true };

/** The glass of a screen without its picture. */
const UNLIT = '#0c1f22';

/** A bar of light goes down a tube now and then: how far it is, 0 to 1, or nothing. */
function rollingBar(time: number, seed: number): number | null {
  const every = 9.5;
  const nth = Math.floor(time / every);
  const since = time - nth * every - 2 - (every - 6) * hash2(nth, seed, 42);
  return since > 0 && since < 2.6 ? since / 2.6 : null;
}

/** The snow of a screen that the current no longer feeds: each holds on a little longer than another, and gets its picture
 * back for a moment. Never more than three times a second: nobody should be hurt by a screen that flashes. */
const failing = (time: number, seed: number, low: number): number =>
  (hash2(Math.floor(time * 5), seed, 48) > .3 ? .9 * smoothstep(.34 + .1 * seed, .44 + .1 * seed, low) : 0);

/** A picture that is lost for an instant, `since` the second it goes. */
const lapse = (since: number): number => smoothstep(0, .04, since) * (1 - smoothstep(.12, .34, since));

/** The snow of a small screen, 0 to 1: it drops its picture now and then. */
export function dropped(time: number, seed: number, low = 0): number {
  const every = 21;
  const nth = Math.floor(time / every);
  return Math.max(lapse(time - nth * every - 5 - (every - 6) * hash2(nth, seed, 378)), failing(time, seed, low));
}

/** The snow of the big one, 0 to 1: all of it where one run of the lane gives way to the next. */
export function laneSnow(time: number, low = 0): number {
  const { nth, since, lasts } = takeAt(time);
  const leaves = smoothstep(.1, .02, lasts - since);
  const comes = nth === 0 ? 0 : 1 - smoothstep(.12, .44, since);
  return Math.max(leaves, comes, failing(time, TUBE.seed, low));
}

function drawSignal(ctx: Ctx, art: Sprite, screen: Screen, time: number, low: number, snow: number): void {
  const { glass, corner: [x, y], wide, tall, slope, grain, seed, unlined } = screen;
  const bar = rollingBar(time, seed);
  if (unlined && bar === null && snow <= 0 && low <= .02) return;
  const awake = smoothstep(0, 1.4, time);
  ctx.save();
  clipTo(ctx, glass);
  if (!unlined) {
    // The lines of the tile are as far apart as they move: it never ends before the glass does.
    const [sx, sy] = PIECES.lines!;
    const high = tall + slope * wide + 3;
    ctx.globalAlpha = .13 * awake;
    ctx.drawImage(art.img, sx, sy, wide, high, x, y + (time * 1.1) % 3 - 3, wide, high);
  }
  ctx.transform(1, slope, 0, 1, x, y);
  if (low > .02) {
    ctx.globalAlpha = .45 * low;
    ctx.fillStyle = UNLIT;
    ctx.fillRect(0, 0, wide, tall + 4);
  }
  if (bar !== null) {
    const [sx, sy, w, h] = PIECES.bar!;
    ctx.globalAlpha = .15 * awake;
    ctx.drawImage(art.img, sx, sy, w, h, 0, -h + (tall + h) * bar, wide, h);
  }
  if (snow > 0) {
    const [sx, sy, w, h] = PIECES.snow!;
    const shown = Math.floor(time * 24);
    const across = wide / grain;
    const down = (tall + 4) / grain;
    ctx.globalAlpha = .82 * snow;
    ctx.fillStyle = UNLIT;
    ctx.fillRect(0, 0, wide, tall + 4);
    ctx.globalAlpha = snow;
    ctx.drawImage(art.img, sx + Math.floor((w - across) * hash2(shown, seed, 43)), sy + Math.floor((h - down) * hash2(shown, seed, 44)), across, down, 0, 0, wide, tall + 4);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- outside, behind the boards of the window

const PROWLS_EVERY = 33;
/** How far a step takes him, in pixels along the wall, and for how long. */
const STRIDE = 14;
const STEP_SECONDS = .84;
/** How far the ground outside climbs for each pixel to the right, seen from the room. */
const WALL_SLOPE = -.3;

/** The stretches he walks, each from a second of his round: behind the frame on the right, in again from the left as far
 * as the first gap, where he stoops to look in, and back to the place he was painted at. */
const ROUND = [
  { at: 2.6, from: 0, to: 84 },
  { at: 10, from: -154, to: -84 },
  { at: 18.4, from: -84, to: 0 },
] as const;
const STOOPS = { from: 14.7, to: 17.9 } as const;

export interface Prowler {
  /** Pixels along the wall from the place he was painted at. */
  readonly along: number;
  /** How far he rises on his leg as he takes a step: on the good one above 0, on the one he drags below. */
  readonly rises: number;
  /** Pixels his right leg is ahead of where it hangs, and his left one behind. */
  readonly ahead: number;
  readonly stoops: number;
}

export function outsideAt(time: number): Prowler {
  const since = time % PROWLS_EVERY;
  const stoops = smoothstep(STOOPS.from, STOOPS.from + .9, since) * (1 - smoothstep(STOOPS.to - .7, STOOPS.to, since));
  const walk = ROUND.filter(({ at }) => since >= at).at(-1);
  if (!walk) return { along: 0, rises: 0, ahead: 0, stoops };
  const steps = Math.round((walk.to - walk.from) / STRIDE);
  const taken = Math.min(steps, (since - walk.at) / STEP_SECONDS);
  const step = Math.min(steps - 1, Math.floor(taken));
  const through = taken - step;
  // He drags one leg: every other step is shorter in time, and he rests on each.
  const gone = smoothstep(.12, step % 2 ? .7 : .9, through);
  // His legs are together before the first step and after the last one.
  const open = (step === 0 ? gone : 2 * gone - 1) - (step === steps - 1 ? gone : 0);
  const side = step % 2 ? -1 : 1;
  return {
    along: walk.from + STRIDE * (step + gone),
    rises: side * Math.sin(Math.PI * through),
    ahead: STRIDE * .25 * side * open,
    stoops,
  };
}

function drawOutside(ctx: Ctx, art: Sprite, cut: Cut, time: number): void {
  const { along, rises, ahead, stoops } = outsideAt(time);
  const inHisPlace = 1 - smoothstep(0, 1.5, Math.abs(along));
  const rolls = -(rises < 0 ? 2.6 : 1.8) * rises + .7 * sway(time, .13, 11) * smoothstep(0, 1.5, time);
  const dy = along * WALL_SLOPE - (rises < 0 ? .6 : 1.7) * Math.abs(rises) + 9 * stoops;
  const body = (): void => {
    hinged(ctx, art, cut('prowler'), [332, 268], (rolls + 5 * stoops) * DEGREE, along, dy);
    ctx.save();
    ctx.translate(along, dy);
    ctx.translate(332, 268);
    ctx.rotate((rolls + 5 * stoops) * DEGREE);
    ctx.translate(-332, -268);
    hinged(ctx, art, cut('prowlerHead'), [342, 245], (-1.6 * rolls + 3 * sway(time - .3, .17, 12) * smoothstep(0, 1.5, time) + 4 * stoops) * DEGREE);
    ctx.restore();
  };
  const legs = (): void => {
    place(ctx, art, cut('prowlerLegLeft'), along - ahead, along * WALL_SLOPE);
    place(ctx, art, cut('prowlerLegRight'), along + ahead, along * WALL_SLOPE);
  };
  place(ctx, art, cut('evening'));
  place(ctx, art, cut('ditch'));
  // Forty pixels wide and a little more as he rocks, he is in the gaps on the right, on the left, in both, or in none.
  if (along > -56 && along < 82) {
    within(ctx, PANES.right, body);
    within(ctx, PANES.lowerRight, legs);
  }
  if (along > -142 && along < -26) {
    within(ctx, PANES.left, body);
    within(ctx, PANES.lowerLeft, legs);
  }
  veil(ctx, art, cut('eveningVeil'), inHisPlace);
  veil(ctx, art, cut('ditchVeil'), inHisPlace);
}

// ---------------------------------------------------------------- Hugo

/** He bends at this height, and his shoulders are so far above it. */
const WAIST: Pivot = [560, 540];
const SHOULDERS = 195;
/** Where his neck goes into his collar. */
const NAPE: Pivot = [578, 352];
/** The finger that taps: on the mouse, or beside the red button for the hand he has left. */
const KNUCKLE: Readonly<Record<'two' | 'one', Pivot>> = { two: [665, 413.6], one: [695, 469] };

export interface Watcher {
  /** Pixels his shoulders are nearer to the screen than they were painted. Never less than 0. */
  readonly leans: number;
  /** Degrees his head is turned: his nose goes down above 0, and up below. */
  readonly nods: number;
  /** How high the finger is lifted, 0 to 1. */
  readonly lifts: number;
  /** How far his lids are down, 0 to 1. */
  readonly lids: number;
}

/** As near as he gets: farther, his sleeve would pull on the hand that lies on the desk. */
const LEANS = 6;

/** From 0 to 1 and back, each way in its own time. */
const during = (time: number, from: number, comes: number, to: number, goes: number): number =>
  smoothstep(from, from + comes, time) * (1 - smoothstep(to, to + goes, time));

/** What draws him to the glass, 0 to 1: they come nearer, or one of them looks round at him. The cut sends him back. */
function curious(time: number): number {
  const take = takeAt(Math.max(0, time));
  const looked = looksRoundAt(take);
  const before = take.nth === 0 ? 0 : 1 - smoothstep(0, .6, take.since);
  const nearer = .72 * Math.max(before, smoothstep(.34, .95, take.since / take.lasts));
  return 1 - (1 - nearer) * (1 - .86 * during(take.since, looked + .2, .2, looked + 2.3, .8));
}

/** Whether there is somebody in the garden for him to look up at. */
const looksUp = (time: number): number => during(sinceSomebody(time), .35, .5, CROSSES_IN + .2, .9);

const SPREAD = Array.from({ length: 12 }, (_, i) => Math.sin(Math.PI * (i + .5) / 12) ** 2 / 6);
/** What he means to do reaches him over `seconds`, softly, like anything that has a weight. */
const late = (wish: (time: number) => number, time: number, seconds: number): number =>
  SPREAD.reduce((sum, share, i) => sum + share * wish(time - seconds * (i + .5) / SPREAD.length), 0);

/** A tap of the finger, `since` seconds after it touches: it is lifted first, then falls. */
const tap = (since: number): number => smoothstep(-.34, -.16, since) * (1 - smoothstep(-.07, 0, since));

/** He cuts the picture himself: the finger falls just before it jumps. In between it is restless. */
function lifted(time: number): number {
  const { nth, since, lasts } = takeAt(time);
  const restless = 1.8 + 5 * hash2(nth, 5, 47);
  return Math.max(tap(since - lasts + .12), .6 * tap(since - restless), .5 * tap(since - restless - .42));
}

export function watcherAt(time: number): Watcher {
  const settled = smoothstep(0, 1.5, time);
  const { nth, since } = takeAt(time);
  const flash = nth === 0 ? -1 : since;
  // The head goes first, and the shoulders follow it.
  const near = late(curious, time, 1.5);
  const up = late(looksUp, time, .7);
  return {
    leans: LEANS * (1 - (1 - .94 * near) * (1 - .3 * late(looksUp, time, 1.6)) * (1 - .1 * settled * (1 + sway(time, .07, 21)))),
    nods: .5 * settled * sway(time, .1, 22) + 1.2 * late(curious, time, .8) - 3.4 * up - 1.5 * during(flash, .12, .13, .3, .9),
    lifts: lifted(time),
    lids: Math.max(blink(time, 23, 4.4), during(flash, .2, .06, .32, .12)),
  };
}

/** How much more light than usual the big screen throws on him, -1 to 1: it hums, a bar goes by, the cut is dark and the snow is bright. */
export function screenLight(time: number, low = 0): number {
  const take = takeAt(time);
  const { nth, since, lasts } = take;
  const dark = Math.max(smoothstep(.14, .08, lasts - since), nth === 0 ? 0 : 1 - smoothstep(.02, .1, since));
  const bar = rollingBar(time, TUBE.seed);
  const hum = .34 * (2 * valueNoise(time * 2.6, 3.1, 49) - 1) + .2 * (2 * valueNoise(time * 9, 7.7, 49) - 1);
  const snow = nth === 0 ? 0 : 1 - smoothstep(.2, .62, since);
  return Math.max(-1, Math.min(1, -.7 * low + smoothstep(0, 1, time) * (hum + (bar === null ? 0 : .4 * Math.sin(Math.PI * bar))) * (1 - snow) + snow * (1 - dark) - dark));
}

function drawLight(ctx: Ctx, art: Sprite, cut: Cut, name: 'head' | 'jacket' | 'desk', light: number): void {
  // Under a fiftieth of it nobody sees it.
  if (Math.abs(light) > .02) veil(ctx, art, cut(name + (light < 0 ? 'Dim' : 'Lit')), Math.abs(light));
}

function drawWatcher(ctx: Ctx, art: Sprite, cut: Cut, armless: boolean, time: number, low: number): void {
  const { leans, nods, lifts, lids } = watcherAt(time);
  const light = screenLight(time, low);
  const air = breath(time, 4.7) * smoothstep(0, 1.2, time);
  place(ctx, art, cut('room'));
  place(ctx, art, cut('roomBehind'));
  const higher = NAPE[1] - WAIST[1];
  ctx.save();
  ctx.translate(NAPE[0] - higher * leans / SHOULDERS, NAPE[1] + higher * .0095 * air);
  ctx.rotate(nods * DEGREE);
  ctx.translate(-NAPE[0], -NAPE[1]);
  place(ctx, art, cut('head'));
  drawLight(ctx, art, cut, 'head', light);
  veil(ctx, art, cut('lid'), lids);
  ctx.restore();
  ctx.save();
  ctx.translate(WAIST[0], WAIST[1]);
  ctx.transform(1 + .004 * air, 0, -leans / SHOULDERS, 1 + .0095 * air, 0, 0);
  ctx.translate(-WAIST[0], -WAIST[1]);
  place(ctx, art, cut('jacket'));
  drawLight(ctx, art, cut, 'jacket', light);
  ctx.restore();
  drawLight(ctx, art, cut, 'desk', light);
  if (lifts > 0) {
    place(ctx, art, cut('underFinger'));
    hinged(ctx, art, cut('finger'), KNUCKLE[armless ? 'one' : 'two'], (armless ? -12 : -18) * DEGREE * lifts);
  }
}

// ---------------------------------------------------------------- what hangs in the room, and what burns

interface Leaf { readonly name: string; readonly root: Pivot; readonly turns: number; readonly late: number }

/** The leaves that hold by a thread, the nearest to the gap in the boards first: how many degrees each turns, and how long the air takes to reach it. */
const LEAVES: readonly Leaf[] = [
  { name: 'leafHooked', root: [199.2, 252], turns: 6, late: 0 },
  { name: 'leafLow', root: [198.2, 262.6], turns: 6.5, late: .3 },
  { name: 'leafLarge', root: [200.6, 204], turns: 2.6, late: .45 },
  { name: 'leafGreen', root: [176, 333.6], turns: 3, late: .9 },
  { name: 'leafLast', root: [177.6, 336.4], turns: 4, late: 1.1 },
];
const HOOK: Pivot = [828.6, 86];

/** The air that comes through the boards, -1 to 1: next to nothing, then a breath of it, and what hangs takes its time to settle. */
export function draught(time: number): number {
  if (time <= 0) return 0;
  const every = 8.3;
  const nth = Math.floor(time / every);
  const since = time - nth * every - 1.4 - 3 * hash2(nth, 1, 52);
  const spent = smoothstep(every - .8, every, time - nth * every);
  const puff = since < 0 ? 0 : smoothstep(0, .7, since) * Math.exp(-.75 * since) * 1.9 * Math.cos(1.9 * since) * (1 - spent);
  return Math.max(-1, Math.min(1, puff + .2 * smoothstep(0, 1.5, time) * sway(time, .19, 31)));
}

/** The lamp of the recorder, 0 to 1: lit longer than it is out, and it goes out more slowly than it comes on. */
export function recording(time: number): number {
  const since = time % 1.9;
  return since < 1.2 ? (time < 1.9 ? 1 : smoothstep(0, .06, since)) : 1 - smoothstep(1.2, 1.38, since);
}

/** How low a lamp on an old battery burns, 0 as it was painted to 1: it sags and comes back, and now and then it stumbles. */
export function sagging(time: number, seed: number): number {
  const every = 11.5;
  const nth = Math.floor(time / every);
  const since = time - nth * every - 2.5 - (every - 4) * hash2(nth, seed, 53);
  const stumbles = Math.max(during(since, 0, .05, .07, .09), .7 * during(since, .24, .04, .05, .3));
  const sags = .6 * smoothstep(.25, .85, valueNoise(time * .55, seed * 3.7, 54)) + .16 * valueNoise(time * 6.5, seed * 5.1, 54);
  return smoothstep(0, 2, time) * Math.min(1, sags + .8 * stumbles);
}

interface Lamp { readonly at: Pivot; readonly reach: number; readonly seed: number }
const LAMPS: readonly Lamp[] = [
  { at: [530, 264], reach: 118, seed: 1 },
  { at: [1185, 540], reach: 66, seed: 2 },
];

/** What a lamp no longer gives: a shade over all it lights, as dark as it burns low. */
function drawSagging(ctx: Ctx, art: Sprite, { at: [x, y], reach, seed }: Lamp, time: number, low: number): void {
  const [sx, sy, w, h] = PIECES.shade!;
  ctx.save();
  ctx.globalAlpha = .22 * Math.min(1, sagging(time, seed) + .6 * low);
  ctx.drawImage(art.img, sx, sy, w, h, x - reach, y - reach, 2 * reach, 2 * reach);
  ctx.restore();
}

function drawHanging(ctx: Ctx, art: Sprite, cut: Cut, time: number): void {
  for (const { name, root, turns, late: slow } of LEAVES) {
    place(ctx, art, cut(name + 'Gap'));
    hinged(ctx, art, cut(name), root, turns * draught(time - slow) * DEGREE);
  }
  const settled = smoothstep(0, 2, time);
  place(ctx, art, cut('keysGap'));
  hinged(ctx, art, cut('tag'), HOOK, settled * .8 * sway(time, .23, 33) * DEGREE);
  hinged(ctx, art, cut('key'), HOOK, settled * (.9 * sway(time - .3, .23, 33) + .25 * sway(time, .51, 34)) * DEGREE);
  veil(ctx, art, cut('recorderOut'), 1 - recording(time));
}

// ---------------------------------------------------------------- the room

/** The second of the watch that each night opens on. On the first one the room is as it was painted. Every other night
 * somebody comes into the garden, never before it has been empty for a while. No night opens on a picture that is lost, and
 * none loses two at once while the player is likely to be there. */
const OPENS = [0, 471.5, 489.5, 20, 412.5, 503.5, 250] as const;
export const watchOpens = (night: number): number => OPENS[(night - 1) % OPENS.length]!;

/** Everything that moves in the room, over its painting, whose place on the stage is `rect`. `low` is how far the current has fallen, 0 to 1. */
export function drawWatchRoomLife(ctx: Ctx, rect: { readonly x: number; readonly y: number; readonly w: number }, armless: boolean, time: number, low = 0): void {
  const art = sprite(WATCH_ROOM_ART);
  if (!art || calmMotion()) return;
  const cut = cutOf(armless);
  ctx.save();
  ctx.translate(rect.x, rect.y);
  ctx.scale(rect.w / WIDE, rect.w / WIDE);
  drawOutside(ctx, art, cut, time);
  // On the lane they come so near that their feet leave the picture. Nobody gets to the edge of the two others.
  within(ctx, GLASS.tube, () => drawLane(ctx, art, cut, time));
  drawSignal(ctx, art, TUBE, time, low, laneSnow(time, low));
  drawGate(ctx, art, cut, time);
  drawSignal(ctx, art, GATE, time, low, dropped(time, GATE.seed, low));
  drawOrchard(ctx, art, cut, time);
  drawSignal(ctx, art, ORCHARD, time, low, dropped(time, ORCHARD.seed, low));
  drawGarden(ctx, art, time);
  // As he turns to the camera it loses him, and when it is back he looks at it.
  drawSignal(ctx, art, GARDEN, time, low, Math.max(lapse(sinceSomebody(time) - COMES_IN - .2), failing(time, GARDEN.seed, low)));
  drawHanging(ctx, art, cut, time);
  drawWatcher(ctx, art, cut, armless, time, low);
  for (const lamp of LAMPS) drawSagging(ctx, art, lamp, time, low);
  ctx.restore();
}
